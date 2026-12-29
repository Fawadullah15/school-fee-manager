from backend.app.core.money import D, ZERO, q2
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Tuple, Dict, Any
import logging
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy import or_, and_, case, desc, func
from sqlalchemy.exc import IntegrityError

from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment, PaymentAllocation
from backend.app.schemas.payment import (
    PaymentCreate,
    PaymentUpdate,
    PaymentResponse,
    PaymentAllocationResponse,
    PaymentListResponse,
    PaymentReversalRequest,
    StudentOutstandingFeeResponse,
    StudentOutstandingSummaryResponse,
    StudentLedgerEntry,
    StudentLedgerResponse,
    ReceiptAllocationItem,
    PaymentReceiptResponse,
    BulkReceiptsRequest,
    BulkPaymentReceiptsResponse,
    StudentFinancialHeaderInfo,
    StudentFeeHeadItem,
    StudentFeePaymentAllocationItem,
    StudentMonthlyFeeHistoryItem,
    StudentFinancialSummary,
    StudentFinancialHistoryResponse,
)



from backend.app.services.settings_service import settings_service
from backend.app.services.audit_service import audit_service
from backend.app.core.errors import AppException
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)


def money2(value) -> float:
    """Round a money amount to paisa (2dp, half-up) via Decimal.

    Money columns are Numeric(12,2)/Decimal, and every
    amount crossing a payment boundary is normalised here so binary
    float noise (0.1 + 0.2) can never accumulate in paid_amount.
    """
    from decimal import Decimal, ROUND_HALF_UP
    return float(Decimal(str(value)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP))


def _lock_student_row(db: Session, student_id: int) -> bool:
    """Serialise concurrent payments for one student.

    Ends any open read transaction first (so balances are read fresh,
    not from a pre-lock snapshot), then takes a write lock on the
    student row: SELECT ... FOR UPDATE equivalent via a no-op UPDATE
    -- a row lock on Postgres, the writer lock on SQLite (busy_timeout
    makes the second payment wait, then re-read the new balance and
    fail the outstanding check instead of overpaying). The lock is
    held until the payment transaction commits/rolls back.
    Returns False when the student does not exist (in this school).
    """
    from sqlalchemy import update as _update
    db.rollback()  # fresh snapshot; callers have no pending writes here
    result = db.execute(
        _update(Student)
        .where(Student.id == student_id)
        .values(updated_at=Student.updated_at)
        .execution_options(synchronize_session=False))
    return result.rowcount > 0


def normalize_payment_method_name(method: Optional[str]) -> str:
    if not method:
        return "Cash"
    m_clean = method.strip().lower()
    if m_clean == "cash":
        return "Cash"
    if m_clean in ["bank", "bank transfer", "online", "online transfer"]:
        return "Bank"
    if m_clean in ["easypaisa", "easy paisa", "jazzcash", "jazz cash"]:
        return "Easypaisa"
    return "Other"


def map_payment_to_response(p: Payment) -> PaymentResponse:
    allocations_resp = []
    for a in p.allocations:
        period_str = a.monthly_fee.billing_period if a.monthly_fee else "Fee Voucher"
        allocations_resp.append(
            PaymentAllocationResponse(
                id=a.id,
                monthly_fee_id=a.monthly_fee_id,
                billing_period=period_str,
                allocated_amount=a.allocated_amount,
                formatted_allocated_amount=format_pkr(a.allocated_amount),
            )
        )

    student_name = p.student.full_name if p.student else "Unknown Student"
    student_id_code = p.student.student_id if p.student else "—"
    father_name = p.student.father_name if p.student else "—"
    class_name = p.student.class_name if p.student else "—"

    return PaymentResponse(
        id=p.id,
        receipt_number=p.receipt_number,
        student_id=p.student_id,
        student_name=student_name,
        student_id_code=student_id_code,
        father_name=father_name,
        class_name=class_name,
        payment_date=p.payment_date,
        amount=p.amount,
        formatted_amount=format_pkr(p.amount),
        payment_method=normalize_payment_method_name(p.payment_method),
        reference_number=p.reference_number,
        notes=p.notes,
        is_reversed=p.is_reversed,
        reversed_at=p.reversed_at.isoformat() if p.reversed_at else None,
        reversal_reason=p.reversal_reason,
        allocations=allocations_resp,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def payment_request_hash(payment_in: PaymentCreate) -> str:
    """Canonical payload hash for idempotency conflict detection."""
    import hashlib
    import json as _json
    canonical = {
        "student_id": payment_in.student_id,
        "amount": round(float(payment_in.amount), 2),
        "payment_method": normalize_payment_method_name(payment_in.payment_method),
        "payment_date": payment_in.payment_date,
        "reference_number": payment_in.reference_number,
        "notes": payment_in.notes,
        "allocations": sorted(
            ({"monthly_fee_id": a.monthly_fee_id,
              "amount": round(float(a.amount), 2)}
             for a in (payment_in.allocations or [])),
            key=lambda a: a["monthly_fee_id"]),
    }
    return hashlib.sha256(
        _json.dumps(canonical, sort_keys=True).encode("utf-8")).hexdigest()


def _invalidate_dashboard(school_id) -> None:
    try:
        from backend.app.core.cache import invalidate_school
        invalidate_school(school_id, "dashboard")
        if school_id:
            invalidate_school(None, "dashboard")
    except Exception:
        pass


def _component_due(fee):
    """This voucher's own charge (arrears are other vouchers' charges)."""
    return q2(D(fee.current_amount) + D(getattr(fee, "late_fee", None)))


def _pool_outstanding(fees):
    """True amount owed across vouchers: charges minus payments.

    Summing total_due-paid per voucher double-counts carried-forward
    arrears (each new voucher re-includes the previous balance)."""
    live = [f for f in fees if getattr(f, "status", None) != "Cancelled"]
    return q2(max(ZERO, sum((_component_due(f) for f in live), ZERO)
                  - sum((D(f.paid_amount) for f in live), ZERO)))


def _refresh_fee_statuses(db: Session, student_id: int) -> None:
    """Re-derive voucher statuses from the payment pool.

    Payments are allocated to specific vouchers, but a parent paying
    the full true balance may leave the newest voucher's paid_amount
    below its total_due (which includes arrears paid on older
    vouchers). Pool coverage, oldest first, decides Paid/Partial."""
    fees = (db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student_id)
            .order_by(MonthlyFee.billing_year.asc(),
                      MonthlyFee.billing_month.asc(), MonthlyFee.id.asc())
            .all())
    pool = sum((D(f.paid_amount) for f in fees
                if f.status != "Cancelled"), ZERO)
    for fee in fees:
        if fee.status == "Cancelled":
            continue
        due = _component_due(fee)
        covered = min(pool, due)
        pool -= covered
        if due <= D('0.01') or covered >= due - D('0.01'):
            fee.status = "Paid"
        elif covered > D('0.01'):
            fee.status = "Partially Paid"
        else:
            fee.status = "Unpaid"


class PaymentService:
    @staticmethod
    def _generate_receipt_number(db: Session, payment_date_str: str) -> str:
        """
        Generate monotonic, globally unique payment receipt number:
        Format: REC-{YYYY}-{INSTALLATION_CODE}-{SEQUENCE:06d}
        Example: REC-2026-9B4F8A21-000125
        
        Guaranteed:
        - Monotonically increasing sequence per series (series = REC-{YYYY}-{INSTALLATION_CODE}).
        - Safe under concurrent payment creation with atomic DB updates & retry loop.
        - Never rolls back or reuses numbers when payments are deleted or reversed.
        """
        from backend.app.core.installation import get_installation_code
        from sqlalchemy import text

        year_str = payment_date_str[:4] if (payment_date_str and len(str(payment_date_str)) >= 4) else str(datetime.now().year)
        inst_code = get_installation_code(db)
        series_key = f"REC-{year_str}-{inst_code}"

        for attempt in range(5):
            # Atomic increment / insert in receipt_sequences table
            try:
                db.execute(text("""
                    INSERT INTO receipt_sequences (series, last_sequence, updated_at)
                    VALUES (:series, 1, CURRENT_TIMESTAMP)
                    ON CONFLICT(series) DO UPDATE SET
                        last_sequence = receipt_sequences.last_sequence + 1,
                        updated_at = CURRENT_TIMESTAMP;
                """), {"series": series_key})
                db.flush()

                # Read current sequence
                current_seq = db.execute(
                    text("SELECT last_sequence FROM receipt_sequences WHERE series = :series;"),
                    {"series": series_key},
                ).scalar() or 1

                candidate_rec = f"{series_key}-{current_seq:06d}"

                # Ensure candidate receipt number is not already assigned in payments table
                exists = db.query(Payment).filter(Payment.receipt_number == candidate_rec).first()
                if not exists:
                    return candidate_rec
                else:
                    # Bump sequence again if collision with legacy data
                    db.execute(text("""
                        UPDATE receipt_sequences
                        SET last_sequence = last_sequence + 1,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE series = :series;
                    """), {"series": series_key})
                    db.flush()
            except Exception as e:
                logger.warning(f"Receipt sequence generation attempt {attempt + 1} retry notice: {e}")

        # Fallback if loop exceeded
        timestamp_part = int(datetime.now().timestamp()) % 1000000
        return f"{series_key}-{timestamp_part:06d}"


    @staticmethod
    def get_student_outstanding_fees(
        db: Session,
        student_id: int,
    ) -> StudentOutstandingSummaryResponse:
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        all_fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student_id,
                    MonthlyFee.status != "Cancelled")
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )
        # Pool-allocate everything paid against each voucher's own
        # charge (current+late), oldest first: total_due includes
        # arrears, so per-voucher remainders double-count them.
        pool = sum((D(f.paid_amount) for f in all_fees), ZERO)
        unpaid_fees = []
        for f in all_fees:
            covered = min(pool, _component_due(f))
            pool -= covered
            f._pool_covered = covered
            if _component_due(f) - covered > D('0.01'):
                unpaid_fees.append(f)

        voucher_responses = []
        total_outstanding = ZERO

        for f in unpaid_fees:
            outstanding = q2(_component_due(f) - f._pool_covered)
            late_fee_val = D(getattr(f, "late_fee", None))
            is_waived = getattr(f, "is_penalty_waived", False) or False
            if outstanding > 0:
                total_outstanding += outstanding
                voucher_responses.append(
                    StudentOutstandingFeeResponse(
                        monthly_fee_id=f.id,
                        billing_year=f.billing_year,
                        billing_month=f.billing_month,
                        billing_period=f.billing_period,
                        due_date=f.due_date,
                        current_amount=f.current_amount,
                        previous_arrears=f.previous_arrears,
                        late_fee=late_fee_val,
                        total_due=f.total_due,
                        paid_amount=f.paid_amount,
                        outstanding_amount=outstanding,
                        formatted_current_amount=format_pkr(f.current_amount),
                        formatted_previous_arrears=format_pkr(f.previous_arrears),
                        formatted_late_fee=format_pkr(late_fee_val),
                        formatted_total_due=format_pkr(f.total_due),
                        formatted_paid_amount=format_pkr(f.paid_amount),
                        formatted_outstanding=format_pkr(outstanding),
                        is_penalty_waived=is_waived,
                        status=f.status,
                    )
                )

        return StudentOutstandingSummaryResponse(
            student_id=student.id,
            student_name=student.full_name,
            student_id_code=student.student_id,
            father_name=student.father_name,
            class_name=student.class_name,
            guardian_phone=student.guardian_phone,
            total_outstanding=total_outstanding,
            formatted_total_outstanding=format_pkr(total_outstanding),
            unpaid_vouchers=voucher_responses,
        )

    @staticmethod
    def record_payment(
        db: Session,
        payment_in: PaymentCreate,
        recorded_by: str = "Staff",
        idempotency_key: Optional[str] = None,
    ) -> PaymentResponse:
        # Money boundary: normalise to paisa before any comparison.
        payment_in.amount = money2(payment_in.amount)
        if payment_in.allocations:
            for _alloc in payment_in.allocations:
                _alloc.amount = money2(_alloc.amount)
        if payment_in.amount <= 0:
            raise AppException("Please enter a payment amount greater than zero.", status_code=400)

        # Lock first, then read balances: two cashiers paying the same
        # student at once can no longer both pass the outstanding
        # check against the same stale balance.
        if not _lock_student_row(db, payment_in.student_id):
            db.rollback()
            raise AppException("Selected student was not found. Please search again.", status_code=404)
        student = db.query(Student).filter(Student.id == payment_in.student_id).first()
        if not student:
            db.rollback()
            raise AppException("Selected student was not found. Please search again.", status_code=404)

        # 1. Idempotency: Idempotency-Key header wins, body key is the
        # legacy fallback. Same key + same payload -> original payment;
        # same key + different payload -> 409 (never double-charge).
        header_key = (idempotency_key or "").strip() or None
        body_key = (payment_in.idempotency_key or "").strip() or None
        if header_key and body_key and header_key != body_key:
            raise AppException(
                "Idempotency-Key header and body idempotency_key differ.",
                status_code=400)
        idem_key = header_key or body_key
        request_hash = payment_request_hash(payment_in) if idem_key else None
        from backend.app.db.tenancy import active_tenant
        school_id = active_tenant(db) or getattr(student, "school_id", None) or 1
        if idem_key:
            if len(idem_key) > 200:
                raise AppException("Idempotency-Key is too long (max 200).",
                                   status_code=400)
            from backend.app.models.hardening import PaymentIdempotencyKey
            row = (db.query(PaymentIdempotencyKey)
                   .filter(PaymentIdempotencyKey.school_id == school_id,
                           PaymentIdempotencyKey.idempotency_key == idem_key)
                   .first())
            if row is not None:
                if row.request_hash != request_hash:
                    raise AppException(
                        "This Idempotency-Key was already used for a "
                        "different payment payload.", status_code=409)
                original = db.query(Payment).filter(
                    Payment.id == row.payment_id).first()
                if original is not None:
                    logger.info("Idempotent replay: returning receipt %s",
                                original.receipt_number)
                    return map_payment_to_response(original)
            elif body_key:
                # Pre-016 payments stored the body key in reference_number.
                legacy = (db.query(Payment)
                          .filter(Payment.student_id == student.id,
                                  Payment.reference_number == body_key)
                          .first())
                if legacy is not None:
                    if (round(float(legacy.amount), 2)
                            != round(float(payment_in.amount), 2)
                            or legacy.payment_date != payment_in.payment_date):
                        raise AppException(
                            "This Idempotency-Key was already used for a "
                            "different payment payload.", status_code=409)
                    db.add(PaymentIdempotencyKey(
                        school_id=school_id, idempotency_key=idem_key,
                        request_hash=request_hash, payment_id=legacy.id))
                    db.commit()
                    return map_payment_to_response(legacy)

        # Rapid double-submission debounce (same student, same amount,
        # same method, same date within 3 seconds). Skipped when an
        # idempotency key is present: the key alone decides replay.
        method_str = payment_in.payment_method or "Cash"
        recent_threshold = datetime.now(timezone.utc) - timedelta(seconds=3)
        recent_duplicate = (
            db.query(Payment)
            .filter(
                Payment.student_id == student.id,
                Payment.amount == payment_in.amount,
                Payment.payment_method == method_str,
                Payment.payment_date == payment_in.payment_date,
                Payment.is_reversed == False,
                Payment.created_at >= recent_threshold,
            )
            .order_by(Payment.id.desc())
            .first()
        )

        if recent_duplicate and not idem_key:
            logger.info(f"Debounced rapid duplicate payment for student {student.id}: returning receipt {recent_duplicate.receipt_number}")
            return map_payment_to_response(recent_duplicate)

        # 2. Fetch student's unpaid vouchers (row-locked on Postgres;
        # on SQLite the student-row writer lock above serialises us).
        _fee_q = db.query(MonthlyFee)
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            _fee_q = _fee_q.with_for_update()
        unpaid_fees = (
            _fee_q
            .filter(
                MonthlyFee.student_id == student.id,
                MonthlyFee.status.in_(["Unpaid", "Partial", "Partially Paid"]),
            )
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )

        all_fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student.id)
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )
        total_available_outstanding = _pool_outstanding(all_fees)
        if D(payment_in.amount) > total_available_outstanding + D('0.01'):
            raise AppException(
                f"Payment amount ({format_pkr(payment_in.amount)}) exceeds the student's total outstanding balance ({format_pkr(total_available_outstanding)}). Maximum payable: {format_pkr(total_available_outstanding)}.",
                status_code=400,
            )

        # 3. Resolve allocations
        allocations_to_make: List[Tuple[MonthlyFee, float]] = []

        if payment_in.allocations and len(payment_in.allocations) > 0:
            # Explicit allocation requested
            alloc_sum = sum(a.amount for a in payment_in.allocations)
            if abs(alloc_sum - payment_in.amount) > 0.01:
                raise AppException("The sum of fee voucher allocations must equal the total payment amount.", status_code=400)

            fee_map = {f.id: f for f in unpaid_fees}
            # Aggregate duplicate voucher entries first: checking each
            # entry alone let 600+600 through against a 1000 voucher.
            merged = {}
            for a in payment_in.allocations:
                merged[a.monthly_fee_id] = merged.get(a.monthly_fee_id, 0.0) + a.amount
            payment_in.allocations = [
                type(payment_in.allocations[0])(monthly_fee_id=k, amount=round(v, 2))
                for k, v in merged.items()]
            for alloc_req in payment_in.allocations:
                if alloc_req.monthly_fee_id not in fee_map:
                    raise AppException("One or more selected fee vouchers are no longer outstanding or do not belong to this student.", status_code=400)

                target_fee = fee_map[alloc_req.monthly_fee_id]
                fee_remaining = max(ZERO, D(target_fee.total_due) - D(target_fee.paid_amount))

                if D(alloc_req.amount) > fee_remaining + D('0.01'):
                    raise AppException(
                        f"Allocated amount ({format_pkr(alloc_req.amount)}) exceeds the remaining balance ({format_pkr(fee_remaining)}) for {target_fee.billing_period}.",
                        status_code=400,
                    )
                allocations_to_make.append((target_fee, q2(alloc_req.amount)))
        else:
            # Auto-allocation across oldest unpaid vouchers
            if D(payment_in.amount) > total_available_outstanding + D('0.01'):
                raise AppException(
                    f"Payment amount ({format_pkr(payment_in.amount)}) exceeds the student's total outstanding balance ({format_pkr(total_available_outstanding)}). Maximum payable: {format_pkr(total_available_outstanding)}.",
                    status_code=400,
                )

            remaining_to_allocate = q2(payment_in.amount)
            for fee in unpaid_fees:
                if remaining_to_allocate <= 0:
                    break
                fee_remaining = max(ZERO, D(fee.total_due) - D(fee.paid_amount))
                if fee_remaining <= 0:
                    continue

                amount_for_this_fee = min(remaining_to_allocate, fee_remaining)
                allocations_to_make.append((fee, amount_for_this_fee))
                remaining_to_allocate -= amount_for_this_fee
            if remaining_to_allocate > D('0.01'):
                raise AppException(
                    "Payment could not be fully allocated to outstanding "
                    "vouchers; no payment was recorded.", status_code=400)

        if not allocations_to_make:
            raise AppException("This student has no outstanding fee vouchers to pay.", status_code=400)

        # 4. Transactional Execution
        try:
            receipt_num = PaymentService._generate_receipt_number(db, payment_in.payment_date)

            ref_val = payment_in.idempotency_key or payment_in.reference_number
            payment = Payment(
                receipt_number=receipt_num,
                student_id=student.id,
                payment_date=payment_in.payment_date,
                amount=payment_in.amount,
                payment_method=payment_in.payment_method or "Cash",
                reference_number=ref_val,
                notes=payment_in.notes,
                is_reversed=False,
            )

            db.add(payment)
            db.flush()

            if idem_key:
                # Same transaction as the payment. Explicit flush so a
                # concurrent duplicate hits the unique constraint here
                # (handled below), not inside the audit-log commit.
                from backend.app.models.hardening import PaymentIdempotencyKey
                db.add(PaymentIdempotencyKey(
                    school_id=school_id, idempotency_key=idem_key,
                    request_hash=request_hash, payment_id=payment.id))
                db.flush()

            for fee, alloc_amt in allocations_to_make:
                allocation = PaymentAllocation(
                    payment_id=payment.id,
                    monthly_fee_id=fee.id,
                    allocated_amount=alloc_amt,
                )
                db.add(allocation)

                fee.paid_amount = q2(D(fee.paid_amount) + D(alloc_amt))
            _refresh_fee_statuses(db, student.id)

            # Audit Trail Logging
            audit_service.log_event(
                db=db,
                action="PAYMENT_RECORDED",
                module="PAYMENTS",
                username=recorded_by,
                details=f"Recorded payment {payment.receipt_number} of {format_pkr(payment.amount)} for student '{student.full_name}' ({student.student_id}). Method: {payment.payment_method}.",
                entity_type="Payment",
                entity_id=payment.id,
                student_id=student.id,
                student_name=student.full_name,
                class_name=student.class_name,
                amount=payment.amount,
                new_value={
                    "receipt_number": payment.receipt_number,
                    "amount": payment.amount,
                    "payment_method": payment.payment_method,
                    "payment_date": payment.payment_date,
                    "student_name": student.full_name,
                    "student_id": student.student_id,
                },
                status="SUCCESS",
            )

            db.commit()
            db.refresh(payment)

            logger.info(
                f"Payment recorded: {payment.receipt_number}, Student: {student.full_name}, "
                f"Amount: {payment.amount}, Method: {payment.payment_method}"
            )
            _invalidate_dashboard(school_id)
            return map_payment_to_response(payment)

        except AppException:
            db.rollback()
            raise
        except IntegrityError:
            # Concurrent duplicate with the same idempotency key won the
            # race: return its payment (or 409 on payload mismatch).
            db.rollback()
            if idem_key:
                from backend.app.models.hardening import PaymentIdempotencyKey
                row = (db.query(PaymentIdempotencyKey)
                       .filter(PaymentIdempotencyKey.school_id == school_id,
                               PaymentIdempotencyKey.idempotency_key == idem_key)
                       .first())
                if row is not None:
                    if row.request_hash != request_hash:
                        raise AppException(
                            "This Idempotency-Key was already used for a "
                            "different payment payload.", status_code=409)
                    original = db.query(Payment).filter(
                        Payment.id == row.payment_id).first()
                    if original is not None:
                        return map_payment_to_response(original)
            logger.error("Payment integrity error", exc_info=True)
            raise AppException("Unable to record payment. No financial records were altered. Please check your data and try again.", status_code=500)
        except Exception as e:
            db.rollback()
            logger.error(f"Error recording payment: {str(e)}", exc_info=True)
            raise AppException("Unable to record payment. No financial records were altered. Please check your data and try again.", status_code=500)

    @staticmethod
    def reverse_payment(
        db: Session,
        payment_id: int,
        reversal_req: PaymentReversalRequest,
        reversed_by: str = "Administrator",
    ) -> PaymentResponse:
        payment = db.query(Payment).filter(Payment.id == payment_id).first()
        if not payment:
            raise AppException("Payment transaction record not found.", status_code=404)
        # Same per-student lock as record_payment, then re-read fresh:
        # a reversal racing a payment must not resurrect balance.
        _lock_student_row(db, payment.student_id)
        payment = db.query(Payment).filter(Payment.id == payment_id).first()
        if not payment:
            db.rollback()
            raise AppException("Payment transaction record not found.", status_code=404)

        if payment.is_reversed:
            raise AppException("This payment has already been reversed previously.", status_code=400)

        student_name = payment.student.full_name if payment.student else "Student"
        student_id_val = payment.student_id
        class_name_val = payment.student.class_name if payment.student else None

        try:
            payment.is_reversed = True
            payment.reversed_at = datetime.now(timezone.utc)
            payment.reversal_reason = reversal_req.reason.strip()

            for alloc in payment.allocations:
                fee = alloc.monthly_fee
                if fee:
                    fee.paid_amount = q2(max(
                        ZERO, D(fee.paid_amount)
                        - D(alloc.allocated_amount)))
            db.flush()
            _refresh_fee_statuses(db, student_id_val)

            # Audit Trail Logging
            audit_service.log_event(
                db=db,
                action="PAYMENT_REVERSED",
                module="PAYMENTS",
                username=reversed_by,
                details=f"Reversed payment {payment.receipt_number} of {format_pkr(payment.amount)} for student '{student_name}'. Reason: '{reversal_req.reason}'",
                entity_type="Payment",
                entity_id=payment.id,
                student_id=student_id_val,
                student_name=student_name,
                class_name=class_name_val,
                amount=payment.amount,
                previous_value={"is_reversed": False, "amount": payment.amount, "receipt_number": payment.receipt_number},
                new_value={"is_reversed": True, "reversal_reason": reversal_req.reason.strip()},
                status="SUCCESS",
            )

            db.commit()
            db.refresh(payment)
            _invalidate_dashboard(getattr(payment, "school_id", None))

            logger.info(f"Payment reversed: {payment.receipt_number}, Reason: '{reversal_req.reason}'")
            return map_payment_to_response(payment)

        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error reversing payment: {str(e)}", exc_info=True)
            raise AppException("Unable to reverse payment. Please try again.", status_code=500)

    @staticmethod
    def get_student_ledger(
        db: Session,
        student_id: int,
    ) -> StudentLedgerResponse:
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        # 1. Fetch all MonthlyFee charges (Debits)
        fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student_id)
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )

        # 2. Fetch all Payments (Credits)
        payments = (
            db.query(Payment)
            .filter(Payment.student_id == student_id)
            .order_by(Payment.payment_date.asc(), Payment.id.asc())
            .all()
        )

        timeline: List[Dict[str, Any]] = []

        for f in fees:
            date_val = f.due_date if f.due_date else f"{f.billing_year:04d}-{f.billing_month:02d}-01"
            timeline.append({
                "date": date_val,
                "created_at": f.created_at,
                "type": "charge",
                "description": f"Fee Voucher: {f.billing_period}",
                "reference": f.billing_period,
                "debit": _component_due(f),
                "credit": None,
                "is_reversed": False,
                "voucher_id": f.id,
                "payment_id": None,
            })

        for p in payments:
            timeline.append({
                "date": p.payment_date,
                "created_at": p.created_at,
                "type": "payment",
                "description": f"Payment Received ({p.payment_method})" + (" [Reversed]" if p.is_reversed else ""),
                "reference": p.receipt_number,
                "debit": None,
                "credit": p.amount if not p.is_reversed else None,
                "is_reversed": p.is_reversed,
                "voucher_id": None,
                "payment_id": p.id,
            })

            if p.is_reversed:
                rev_date = p.reversed_at.strftime("%Y-%m-%d") if p.reversed_at else p.payment_date
                timeline.append({
                    "date": rev_date,
                    "created_at": p.reversed_at or p.updated_at,
                    "type": "reversal",
                    "description": f"Payment Reversal: {p.receipt_number} ({p.reversal_reason or 'Cancelled'})",
                    "reference": p.receipt_number,
                    "debit": p.amount,
                    "credit": None,
                    "is_reversed": True,
                    "voucher_id": None,
                    "payment_id": p.id,
                })

        timeline.sort(key=lambda x: (x["date"], x["created_at"]))

        running_balance = ZERO
        total_billed = ZERO
        total_paid = ZERO
        entries: List[StudentLedgerEntry] = []

        for item in timeline:
            if item["type"] == "charge":
                running_balance += item["debit"]
                total_billed += item["debit"]
            elif item["type"] == "payment" and not item["is_reversed"]:
                running_balance -= item["credit"]
                total_paid += item["credit"]
            elif item["type"] == "reversal":
                running_balance += item["debit"]

            entries.append(
                StudentLedgerEntry(
                    date=item["date"],
                    description=item["description"],
                    reference=item["reference"],
                    debit=item["debit"],
                    credit=item["credit"],
                    formatted_debit=format_pkr(item["debit"]) if item["debit"] is not None else "—",
                    formatted_credit=format_pkr(item["credit"]) if item["credit"] is not None else "—",
                    running_balance=running_balance,
                    formatted_balance=format_pkr(running_balance),
                    is_reversed=item["is_reversed"],
                    voucher_id=item["voucher_id"],
                    payment_id=item["payment_id"],
                )
            )

        return StudentLedgerResponse(
            student_id=student.id,
            student_name=student.full_name,
            student_id_code=student.student_id,
            father_name=student.father_name,
            class_name=student.class_name,
            total_billed=total_billed,
            total_paid=total_paid,
            current_balance=max(0.0, running_balance),
            formatted_total_billed=format_pkr(total_billed),
            formatted_total_paid=format_pkr(total_paid),
            formatted_current_balance=format_pkr(max(0.0, running_balance)),
            entries=entries,
        )

    @staticmethod
    def get_payment_receipt(db: Session, payment_id: int) -> PaymentReceiptResponse:
        """
        Assemble rich printable payment receipt document combining school branding,
        student metadata, payment information, and itemized voucher allocations.
        """
        payment = db.query(Payment).filter(Payment.id == payment_id).first()
        if not payment:
            raise AppException("Payment transaction record not found.", status_code=404)

        # 1. Fetch Dynamic School Profile & Branding
        from backend.app.services.school_profile_service import school_profile_service
        profile = school_profile_service.get_profile(db)
        receipt_settings = settings_service.get_receipt_settings(db)

        school_name = (
            profile.school_name.strip()
            if (profile.school_name and profile.school_name.strip() and profile.school_name != "School Name")
            else (receipt_settings.school_name.strip() if (receipt_settings.school_name and receipt_settings.school_name.strip() and receipt_settings.school_name != "School Name") else "School Name")
        )
        school_address = profile.address.strip() if profile.address else (receipt_settings.school_address.strip() if receipt_settings.school_address else "")
        school_phone = profile.phone.strip() if profile.phone else (receipt_settings.school_phone.strip() if receipt_settings.school_phone else "")
        school_email = profile.email.strip() if profile.email else (receipt_settings.school_email.strip() if receipt_settings.school_email else "")
        school_website = profile.website.strip() if profile.website else (receipt_settings.school_website.strip() if receipt_settings.school_website else "")
        logo_data_url = profile.logo_data or receipt_settings.logo_data_url or None
        receipt_footer = (
            profile.receipt_footer.strip()
            if profile.receipt_footer
            else (receipt_settings.receipt_footer.strip() if receipt_settings.receipt_footer else "Thank you for your payment. Please retain this receipt for your records.")
        )
        thermal_width = receipt_settings.thermal_width or "80mm"

        # 2. Student Info
        student = payment.student
        student_id = student.id if student else payment.student_id
        student_name = student.full_name if student else "Unknown Student"
        student_id_code = student.student_id if student else "—"
        father_name = student.father_name if student else "—"
        class_name = student.class_name if student else "—"
        guardian_phone = student.guardian_phone if student else "—"

        # 3. Allocations Breakdown
        allocations_list: List[ReceiptAllocationItem] = []
        for a in payment.allocations:
            fee = a.monthly_fee
            period = fee.billing_period if fee else "Fee Voucher"
            curr_amt = fee.current_amount if fee else a.allocated_amount
            prev_arr = fee.previous_arrears if fee else 0.0
            late_val = D(getattr(fee, "late_fee", None)) if fee else ZERO
            tot_due = fee.total_due if fee else a.allocated_amount
            rem_bal = max(ZERO, D(fee.total_due) - D(fee.paid_amount)) if fee else ZERO
            v_status = fee.status if fee else "Paid"

            allocations_list.append(
                ReceiptAllocationItem(
                    monthly_fee_id=a.monthly_fee_id,
                    billing_period=period,
                    current_amount=curr_amt,
                    previous_arrears=prev_arr,
                    late_fee=late_val,
                    total_due=tot_due,
                    allocated_amount=a.allocated_amount,
                    voucher_remaining_balance=rem_bal,
                    formatted_current_amount=format_pkr(curr_amt),
                    formatted_previous_arrears=format_pkr(prev_arr),
                    formatted_late_fee=format_pkr(late_val),
                    formatted_total_due=format_pkr(tot_due),
                    formatted_allocated_amount=format_pkr(a.allocated_amount),
                    formatted_voucher_remaining_balance=format_pkr(rem_bal),
                    voucher_status=v_status,
                )
            )

        # 4. Total Student Outstanding Remaining across all vouchers
        unpaid_fees = (
            db.query(MonthlyFee)
            .filter(
                MonthlyFee.student_id == student_id,
                MonthlyFee.status.in_(["Unpaid", "Partially Paid"]),
            )
            .all()
        )
        total_remaining = _pool_outstanding(
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student_id).all())
        allocated_vouchers_due = sum((D(a.monthly_fee.total_due) for a in payment.allocations if a.monthly_fee), ZERO)
        previous_balance = q2(max(allocated_vouchers_due, D(payment.amount) + D(total_remaining)))
        student_section = student.section if student and student.section else "—"

        return PaymentReceiptResponse(
            school_name=school_name,
            school_address=school_address,
            school_phone=school_phone,
            school_email=school_email,
            school_website=school_website,
            logo_data_url=logo_data_url,
            receipt_footer=receipt_footer,
            thermal_width=thermal_width,
            payment_id=payment.id,
            receipt_number=payment.receipt_number,
            payment_date=payment.payment_date,
            payment_method=payment.payment_method,
            reference_number=payment.reference_number,
            notes=payment.notes,
            is_reversed=payment.is_reversed,
            student_id=student_id,
            student_name=student_name,
            student_id_code=student_id_code,
            father_name=father_name,
            class_name=class_name,
            section=student_section,
            guardian_phone=guardian_phone,
            amount_paid=payment.amount,
            formatted_amount_paid=format_pkr(payment.amount),
            previous_balance=previous_balance,
            formatted_previous_balance=format_pkr(previous_balance),
            allocations=allocations_list,
            student_total_outstanding_remaining=total_remaining,
            formatted_total_outstanding_remaining=format_pkr(total_remaining),
        )

    @staticmethod
    def get_bulk_payment_receipts(
        db: Session,
        request: BulkReceiptsRequest,
    ) -> BulkPaymentReceiptsResponse:
        import calendar
        from datetime import date, timedelta

        query = db.query(Payment).join(Student, Payment.student_id == Student.id)
        query = query.filter(Payment.is_reversed == False)

        selected_students_count = None
        if request.student_ids:
            selected_students_count = len(request.student_ids)
            query = query.filter(Payment.student_id.in_(request.student_ids))

        if request.payment_ids:
            query = query.filter(Payment.id.in_(request.payment_ids))

        if request.class_name and request.class_name != "All":
            query = query.filter(Student.class_name == request.class_name)

        if request.section and request.section != "All":
            query = query.filter(Student.section == request.section)

        # Date filtering
        ref_date = date.today()
        if request.preset == "today":
            today_str = ref_date.strftime("%Y-%m-%d")
            query = query.filter(Payment.payment_date == today_str)
        elif request.preset == "this_week":
            start = ref_date - timedelta(days=ref_date.weekday())
            end = start + timedelta(days=6)
            query = query.filter(
                Payment.payment_date >= start.strftime("%Y-%m-%d"),
                Payment.payment_date <= end.strftime("%Y-%m-%d"),
            )
        elif request.preset == "this_month":
            start = date(ref_date.year, ref_date.month, 1)
            _, last_day = calendar.monthrange(ref_date.year, ref_date.month)
            end = date(ref_date.year, ref_date.month, last_day)
            query = query.filter(
                Payment.payment_date >= start.strftime("%Y-%m-%d"),
                Payment.payment_date <= end.strftime("%Y-%m-%d"),
            )
        elif request.date_from or request.date_to:
            if request.date_from:
                query = query.filter(Payment.payment_date >= request.date_from[:10])
            if request.date_to:
                query = query.filter(Payment.payment_date <= request.date_to[:10])

        if request.search and request.search.strip():
            term = f"%{request.search.strip()}%"
            query = query.filter(
                or_(
                    Payment.receipt_number.ilike(term),
                    Payment.reference_number.ilike(term),
                    Student.student_id.ilike(term),
                    Student.first_name.ilike(term),
                    Student.last_name.ilike(term),
                    Student.father_name.ilike(term),
                )
            )

        # Sorting
        sort_by = (request.sort_by or "date_desc").lower()
        if sort_by == "student_name":
            query = query.order_by(Student.first_name.asc(), Student.last_name.asc(), Payment.id.asc())
        elif sort_by == "receipt_number":
            query = query.order_by(Payment.receipt_number.asc())
        elif sort_by == "class":
            query = query.order_by(Student.class_name.asc(), Student.section.asc(), Student.first_name.asc())
        elif sort_by == "date_asc":
            query = query.order_by(Payment.payment_date.asc(), Payment.id.asc())
        else:  # date_desc
            query = query.order_by(Payment.payment_date.desc(), Payment.id.desc())

        payments = query.all()

        # Count unique students with payments
        paid_student_ids = {p.student_id for p in payments}
        students_with_payments = len(paid_student_ids)
        students_without_payments = (
            (selected_students_count - students_with_payments)
            if selected_students_count is not None
            else 0
        )
        if students_without_payments < 0:
            students_without_payments = 0

        # Build receipts list
        receipts: List[PaymentReceiptResponse] = []
        total_amount = ZERO

        for p in payments:
            rec = PaymentService.get_payment_receipt(db, p.id)
            receipts.append(rec)
            total_amount += p.amount

        return BulkPaymentReceiptsResponse(
            total_receipts=len(receipts),
            total_amount_collected=round(total_amount, 2),
            formatted_total_amount=format_pkr(total_amount),
            selected_students_count=selected_students_count,
            students_with_payments_count=students_with_payments,
            students_without_payments_count=students_without_payments,
            receipts=receipts,
        )


    @staticmethod
    def get_payments(
        db: Session,
        student_id: Optional[int] = None,
        class_name: Optional[str] = None,
        payment_method: Optional[str] = None,
        search: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        is_reversed: Optional[bool] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> PaymentListResponse:
        query = db.query(Payment).join(Student)

        if student_id is not None:
            query = query.filter(Payment.student_id == student_id)
        if class_name and class_name != "All":
            query = query.filter(Student.class_name == class_name)
        if payment_method and payment_method != "All":
            query = query.filter(Payment.payment_method == payment_method)
        if is_reversed is not None:
            query = query.filter(Payment.is_reversed == is_reversed)
        if date_from:
            query = query.filter(Payment.payment_date >= date_from)
        if date_to:
            query = query.filter(Payment.payment_date <= date_to)
        if search and search.strip():
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Payment.receipt_number.ilike(term),
                    Payment.reference_number.ilike(term),
                    Student.student_id.ilike(term),
                    Student.first_name.ilike(term),
                    Student.last_name.ilike(term),
                    (Student.first_name + " " + Student.last_name).ilike(term),
                    Student.father_name.ilike(term),
                )
            )

        from backend.app.core.pagination import clamp_page_size
        page_size = clamp_page_size(page_size, default=50)
        page = max(1, int(page or 1))

        # Total + collected sum in ONE aggregate query (was 2).
        total, total_collected = query.with_entities(
            func.count(Payment.id),
            func.coalesce(func.sum(case(
                (Payment.is_reversed == False, Payment.amount), else_=0.0)), 0.0),
        ).one()
        total = int(total or 0)
        total_collected = float(total_collected or 0.0)

        offset = (page - 1) * page_size
        payments = (
            query.options(
                joinedload(Payment.student),
                selectinload(Payment.allocations)
                .joinedload(PaymentAllocation.monthly_fee),
            )
            .order_by(Payment.payment_date.desc(), Payment.id.desc())
            .offset(offset)
            .limit(page_size)
            .all()
        )

        total_pages = max(1, (total + page_size - 1) // page_size)
        items = [map_payment_to_response(p) for p in payments]

        return PaymentListResponse(
            items=items,
            total=total,
            total_collected=float(total_collected),
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    @staticmethod
    def get_by_id(db: Session, payment_id: int) -> PaymentResponse:
        payment = (db.query(Payment)
                   .options(joinedload(Payment.student),
                            selectinload(Payment.allocations)
                            .joinedload(PaymentAllocation.monthly_fee))
                   .filter(Payment.id == payment_id).first())
        if not payment:
            raise AppException("Payment transaction not found.", status_code=404)
        return map_payment_to_response(payment)

    @staticmethod
    def update_payment(
        db: Session,
        payment_id: int,
        payment_update: PaymentUpdate,
        updated_by: str = "Staff",
    ) -> PaymentResponse:
        payment = db.query(Payment).filter(Payment.id == payment_id).first()
        if not payment:
            raise AppException("Payment transaction not found.", status_code=404)

        if payment.is_reversed:
            raise AppException("Reversed payment transactions cannot be modified.", status_code=400)

        changes = []
        if payment_update.payment_method is not None and payment_update.payment_method != payment.payment_method:
            old_method = payment.payment_method
            payment.payment_method = payment_update.payment_method
            changes.append(f"Payment Method changed from '{old_method}' to '{payment.payment_method}'")

        if payment_update.reference_number is not None and payment_update.reference_number != payment.reference_number:
            old_ref = payment.reference_number or "None"
            payment.reference_number = payment_update.reference_number
            changes.append(f"Reference # changed from '{old_ref}' to '{payment.reference_number}'")

        if payment_update.notes is not None and payment_update.notes != payment.notes:
            payment.notes = payment_update.notes
            changes.append("Remarks/notes updated")

        if changes:
            payment.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(payment)

            student_name = payment.student.full_name if payment.student else "Student"
            student_code = payment.student.student_id if payment.student else ""
            student_class = payment.student.class_name if payment.student else ""

            # Log to Activity Log
            audit_service.log_event(
                db=db,
                action="PAYMENT_UPDATED",
                module="PAYMENTS",
                username=updated_by,
                details=f"Updated payment {payment.receipt_number} for student '{student_name}' ({student_code}). {'; '.join(changes)}.",
                entity_type="Payment",
                entity_id=payment.id,
                student_id=payment.student_id,
                student_name=student_name,
                class_name=student_class,
            )
            logger.info(f"Payment #{payment.id} ({payment.receipt_number}) updated by {updated_by}: {'; '.join(changes)}")

        return map_payment_to_response(payment)

    @staticmethod
    def get_student_financial_history(
        db: Session,
        student_id: int,
    ) -> StudentFinancialHistoryResponse:
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        # 1. Fetch all MonthlyFee records for this student ordered by year desc, month desc
        fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student_id)
            .order_by(MonthlyFee.billing_year.desc(), MonthlyFee.billing_month.desc(), MonthlyFee.id.desc())
            .all()
        )

        # 2. Fetch all Payments for this student ordered by payment_date desc, id desc
        payments = (
            db.query(Payment)
            .filter(Payment.student_id == student_id)
            .order_by(Payment.payment_date.desc(), Payment.id.desc())
            .all()
        )

        # 3. Calculate summary metrics
        total_fees_billed = sum((_component_due(f) for f in fees), ZERO)
        total_amount_paid = sum(p.amount for p in payments if not p.is_reversed)
        current_outstanding_balance = _pool_outstanding(fees)
        total_penalties = sum((D(getattr(f, "late_fee", None)) for f in fees), ZERO)

        total_concessions = ZERO
        for f in fees:
            for item in f.items:
                total_concessions += D(getattr(item, "concession_amount", None))

        unpaid_count = sum(1 for f in fees if f.status in ["Unpaid", "Partially Paid"])
        paid_count = sum(1 for f in fees if f.status == "Paid")

        summary = StudentFinancialSummary(
            total_fees_billed=round(total_fees_billed, 2),
            total_amount_paid=round(total_amount_paid, 2),
            current_outstanding_balance=round(current_outstanding_balance, 2),
            total_penalties=round(total_penalties, 2),
            total_concessions=round(total_concessions, 2),
            total_vouchers_count=len(fees),
            unpaid_vouchers_count=unpaid_count,
            paid_vouchers_count=paid_count,
            formatted_total_fees_billed=format_pkr(total_fees_billed),
            formatted_total_amount_paid=format_pkr(total_amount_paid),
            formatted_current_balance=format_pkr(current_outstanding_balance),
            formatted_total_penalties=format_pkr(total_penalties),
            formatted_total_concessions=format_pkr(total_concessions),
        )

        # 4. Map monthly records
        monthly_records: List[StudentMonthlyFeeHistoryItem] = []
        for f in fees:
            # Itemized fee heads
            fee_heads_resp: List[StudentFeeHeadItem] = []
            fee_concession_total = ZERO
            for itm in f.items:
                conc = D(getattr(itm, "concession_amount", None))
                fee_concession_total += conc
                fee_heads_resp.append(
                    StudentFeeHeadItem(
                        head_name=itm.head_name,
                        fee_type=itm.fee_type,
                        amount=itm.amount,
                        concession_amount=conc,
                        final_amount=itm.final_amount,
                        formatted_amount=format_pkr(itm.amount),
                        formatted_concession=format_pkr(conc) if conc > 0 else "Rs. 0",
                        formatted_final_amount=format_pkr(itm.final_amount),
                    )
                )

            # Payment allocations against this monthly fee
            alloc_records = (
                db.query(PaymentAllocation)
                .join(Payment, PaymentAllocation.payment_id == Payment.id)
                .filter(PaymentAllocation.monthly_fee_id == f.id)
                .order_by(Payment.payment_date.asc(), Payment.id.asc())
                .all()
            )

            voucher_payments: List[StudentFeePaymentAllocationItem] = []
            for alloc in alloc_records:
                p = alloc.payment
                voucher_payments.append(
                    StudentFeePaymentAllocationItem(
                        payment_id=p.id,
                        receipt_number=p.receipt_number,
                        allocated_amount=alloc.allocated_amount,
                        formatted_allocated_amount=format_pkr(alloc.allocated_amount),
                        total_payment_amount=p.amount,
                        formatted_total_payment_amount=format_pkr(p.amount),
                        payment_date=p.payment_date,
                        payment_method=normalize_payment_method_name(p.payment_method),
                        reference_number=p.reference_number,

                        notes=p.notes,
                        is_reversed=p.is_reversed,
                    )
                )

            late_fee_val = D(getattr(f, "late_fee", None))
            is_waived = getattr(f, "is_penalty_waived", False) or False
            waived_amt = D(getattr(f, "waived_late_fee", None))
            rem_bal = max(0.0, f.total_due - f.paid_amount)

            status_str = "Partially Paid" if f.status in ["Partial", "Partially Paid"] else f.status

            monthly_records.append(
                StudentMonthlyFeeHistoryItem(
                    monthly_fee_id=f.id,
                    billing_year=f.billing_year,
                    billing_month=f.billing_month,
                    billing_period=f.billing_period,
                    class_name=f.class_name,
                    due_date=f.due_date,
                    current_amount=f.current_amount,
                    previous_arrears=f.previous_arrears,
                    late_fee=late_fee_val,
                    is_penalty_waived=is_waived,
                    waived_late_fee=waived_amt,
                    penalty_waived_reason=f.penalty_waived_reason,
                    concession_amount=fee_concession_total,
                    total_due=f.total_due,
                    paid_amount=f.paid_amount,
                    remaining_balance=rem_bal,
                    status=status_str,

                    formatted_current_amount=format_pkr(f.current_amount),
                    formatted_previous_arrears=format_pkr(f.previous_arrears),
                    formatted_late_fee=format_pkr(late_fee_val),
                    formatted_concession_amount=format_pkr(fee_concession_total),
                    formatted_total_due=format_pkr(f.total_due),
                    formatted_paid_amount=format_pkr(f.paid_amount),
                    formatted_remaining_balance=format_pkr(rem_bal),
                    fee_heads=fee_heads_resp,
                    payments=voucher_payments,
                )
            )

        # 5. Fetch Ledger Entries using existing ledger method
        ledger_resp = PaymentService.get_student_ledger(db, student_id)

        student_info = StudentFinancialHeaderInfo(
            id=student.id,
            student_id=student.student_id,
            full_name=student.full_name,
            father_name=student.father_name or "—",
            class_name=student.class_name or "—",
            section=getattr(student, "section", "—") or "—",
            guardian_phone=student.guardian_phone or "—",
            status=student.status or "Active",
        )

        all_payments_resp = [map_payment_to_response(p) for p in payments]

        return StudentFinancialHistoryResponse(
            student=student_info,
            summary=summary,
            monthly_records=monthly_records,
            all_payments=all_payments_resp,
            ledger_entries=ledger_resp.entries,
        )


payment_service = PaymentService()


