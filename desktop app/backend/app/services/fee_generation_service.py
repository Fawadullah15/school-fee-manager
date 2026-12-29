from datetime import datetime, timezone, date, timedelta
from typing import List, Optional, Tuple, Dict, Any
import json
import logging
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy import or_, and_, desc, func

from backend.app.models.student import Student
from backend.app.models.fee_structure import (
    FeeStructure,
    FeeStructureItem,
    FeeHead,
    StudentConcession,
)
from backend.app.models.monthly_fee import (
    MonthlyFee,
    MonthlyFeeItem,
    FeeGenerationBatch,
)
from backend.app.models.settings import SystemSetting
from backend.app.models.audit import AuditLog
from backend.app.models.user import User
from backend.app.schemas.monthly_fee import (
    FeeGenerationPreviewRequest,
    FeeGenerationPreviewResponse,
    FeeGenerationRequest,
    FeeGenerationSummaryResponse,
    FeeGenerationExceptionItem,
    MonthlyFeeResponse,
    MonthlyFeeItemResponse,
    MonthlyFeeListResponse,
    FeeGenerationBatchResponse,
    LateFeeSettings,
    LateFeeSettingsUpdate,
    WaivePenaltyRequest,
    WaivePenaltyResponse,
)
from backend.app.core.errors import AppException
from backend.app.core.class_names import canonical_class_name, class_aliases
from backend.app.core.cache import invalidate_dashboard_cache as _invalidate_dashboard_cache
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)

LATE_FEE_SETTINGS_KEY = "late_fee_settings"

MONTH_NAMES = [
    "",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]


def get_billing_period_name(year: int, month: int) -> str:
    month_name = MONTH_NAMES[month] if 1 <= month <= 12 else f"Month {month}"
    return f"{month_name} {year}"


def map_monthly_fee_to_response(fee: MonthlyFee) -> MonthlyFeeResponse:
    item_responses = []
    for it in fee.items:
        item_responses.append(
            MonthlyFeeItemResponse(
                id=it.id,
                fee_head_id=it.fee_head_id,
                head_name=it.head_name,
                fee_type=it.fee_type,
                amount=it.amount,
                concession_amount=it.concession_amount,
                final_amount=it.final_amount,
                formatted_amount=format_pkr(it.amount),
                formatted_concession=format_pkr(it.concession_amount),
                formatted_final_amount=format_pkr(it.final_amount),
            )
        )

    rem_balance = fee.remaining_balance

    student_name = fee.student.full_name if fee.student else "Unknown Student"
    student_id_code = fee.student.student_id if fee.student else "—"
    father_name = fee.student.father_name if fee.student else "—"
    guardian_phone = fee.student.guardian_phone if fee.student else "—"

    late_fee_val = getattr(fee, "late_fee", 0.0) or 0.0
    is_waived = getattr(fee, "is_penalty_waived", False) or False
    waived_val = getattr(fee, "waived_late_fee", 0.0) or 0.0
    waived_reason = getattr(fee, "penalty_waived_reason", None)
    waived_at = getattr(fee, "penalty_waived_at", None)

    return MonthlyFeeResponse(
        id=fee.id,
        student_id=fee.student_id,
        student_name=student_name,
        student_id_code=student_id_code,
        father_name=father_name,
        class_name=fee.class_name,
        guardian_phone=guardian_phone,
        billing_year=fee.billing_year,
        billing_month=fee.billing_month,
        billing_period=fee.billing_period,
        due_date=fee.due_date,
        current_amount=fee.current_amount,
        previous_arrears=fee.previous_arrears,
        late_fee=late_fee_val,
        total_due=fee.total_due,
        paid_amount=fee.paid_amount,
        remaining_balance=rem_balance,
        formatted_current_amount=format_pkr(fee.current_amount),
        formatted_previous_arrears=format_pkr(fee.previous_arrears),
        formatted_late_fee=format_pkr(late_fee_val),
        formatted_total_due=format_pkr(fee.total_due),
        formatted_paid_amount=format_pkr(fee.paid_amount),
        formatted_remaining_balance=format_pkr(rem_balance),
        is_penalty_waived=is_waived,
        waived_late_fee=waived_val,
        formatted_waived_late_fee=format_pkr(waived_val),
        penalty_waived_reason=waived_reason,
        penalty_waived_at=waived_at,
        status=fee.status,
        items=item_responses,
        created_at=fee.created_at,
        updated_at=fee.updated_at,
    )


class FeeGenerationService:
    @staticmethod
    def _charged_one_time_heads(db, student_id):
        return {
            row[0] for row in db.query(MonthlyFeeItem.fee_head_id)
            .join(MonthlyFee,
                  MonthlyFeeItem.monthly_fee_id == MonthlyFee.id)
            .filter(MonthlyFee.student_id == student_id,
                    MonthlyFeeItem.fee_type == "One-Time").all()}

    # ── Late Fee / Penalty Settings ──

    @staticmethod
    def _late_fee_key(db):
        from backend.app.db.tenancy import scoped_setting_key
        return scoped_setting_key(db, LATE_FEE_SETTINGS_KEY)

    @staticmethod
    def get_late_fee_settings(db: Session) -> LateFeeSettings:
        try:
            setting = db.query(SystemSetting).filter(SystemSetting.key == FeeGenerationService._late_fee_key(db)).first()
            if not setting or not setting.value:
                return LateFeeSettings()
            data = json.loads(setting.value)
            return LateFeeSettings(**data)
        except Exception as e:
            logger.error(f"Error reading late fee settings: {e}")
            return LateFeeSettings()

    @staticmethod
    def update_late_fee_settings(
        db: Session,
        payload: LateFeeSettingsUpdate,
        current_user: Optional[User] = None,
    ) -> LateFeeSettings:
        current = FeeGenerationService.get_late_fee_settings(db)
        data = current.model_dump()

        if payload.is_enabled is not None:
            data["is_enabled"] = payload.is_enabled
        if payload.penalty_type is not None:
            data["penalty_type"] = payload.penalty_type
        if payload.penalty_value is not None:
            data["penalty_value"] = payload.penalty_value
        if payload.frequency is not None:
            data["frequency"] = payload.frequency
        if payload.apply_after_days is not None:
            data["apply_after_days"] = payload.apply_after_days

        updated = LateFeeSettings(**data)
        key = FeeGenerationService._late_fee_key(db)
        setting = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if not setting:
            setting = SystemSetting(key=key, value=json.dumps(updated.model_dump()))
            db.add(setting)
        else:
            setting.value = json.dumps(updated.model_dump())

        db.commit(); _invalidate_dashboard_cache(db)

        # Audit Trail
        audit_entry = AuditLog(
            user_id=current_user.id if current_user else None,
            username=current_user.username if current_user else "System",
            action="LATE_FEE_SETTINGS_UPDATED",
            module="SETTINGS",
            details=f"Late fee settings updated: Enabled={updated.is_enabled}, Type={updated.penalty_type}, Value={updated.penalty_value}, Frequency={updated.frequency}",
            status="SUCCESS",
        )
        db.add(audit_entry)
        db.commit(); _invalidate_dashboard_cache(db)

        return updated

    @staticmethod
    def calculate_voucher_penalty(
        fee: MonthlyFee,
        settings: LateFeeSettings,
        ref_date: Optional[date] = None,
    ) -> float:
        """
        Calculates penalty for an overdue unpaid voucher.
        Deterministic, pure function: no side effects.
        """
        if not settings.is_enabled:
            return 0.0

        if fee.is_penalty_waived:
            return 0.0

        # Fully paid vouchers do not accrue further penalties
        if fee.status == "Paid":
            return getattr(fee, "late_fee", 0.0) or 0.0

        if not ref_date:
            ref_date = date.today()

        # Parse due date
        due_d = None
        if fee.due_date:
            try:
                due_d = date.fromisoformat(fee.due_date.strip())
            except Exception:
                pass

        if not due_d:
            due_d = date(fee.billing_year, fee.billing_month, 10)

        # Check if due date has passed (plus grace days)
        effective_due_date = due_d + timedelta(days=settings.apply_after_days)
        if ref_date <= effective_due_date:
            return 0.0

        # Calculate overdue multiplier
        if settings.frequency == "One Time":
            overdue_cycles = 1
        else:
            # Monthly frequency: count months overdue
            # e.g., August fee (month 8) in August after due date -> 1 cycle
            # in September (month 9) -> 2 cycles
            # in October (month 10) -> 3 cycles
            months_diff = (ref_date.year - fee.billing_year) * 12 + (ref_date.month - fee.billing_month)
            if months_diff == 0:
                overdue_cycles = 1
            else:
                # If reference date day is past the due date day in the current month, count that month as well
                overdue_cycles = max(1, months_diff + (1 if ref_date.day > due_d.day else 0))

        # Base penalty rate
        if settings.penalty_type == "Fixed":
            base_rate = float(settings.penalty_value)
        else:  # Percentage
            base_rate = round(float(fee.current_amount) * (float(settings.penalty_value) / 100.0), 2)

        return round(base_rate * overdue_cycles, 2)

    @staticmethod
    def _get_default_tuition_fee_head(db: Session) -> FeeHead:
        """
        Finds or creates the primary default Recurring Tuition Fee Head in the database.
        Ensures fee_head_id is NEVER None and always references a valid fee_heads record.
        """
        # 1. Look for exact or case-insensitive match for Tuition Fee / Monthly Tuition Fee
        head = (
            db.query(FeeHead)
            .filter(
                or_(
                    FeeHead.name == "Tuition Fee",
                    FeeHead.name == "Monthly Tuition Fee",
                    FeeHead.name.ilike("%tuition%"),
                ),
                FeeHead.is_active == True,
            )
            .order_by(FeeHead.id.asc())
            .first()
        )
        if head:
            return head

        # 2. Look for any active Recurring fee head
        head = (
            db.query(FeeHead)
            .filter(
                FeeHead.fee_type == "Recurring",
                FeeHead.is_active == True,
            )
            .order_by(FeeHead.id.asc())
            .first()
        )
        if head:
            return head

        # 3. Look for any active fee head
        head = db.query(FeeHead).filter(FeeHead.is_active == True).order_by(FeeHead.id.asc()).first()
        if head:
            return head

        # 4. If no fee head exists at all in database, create the standard 'Tuition Fee' head
        head = FeeHead(
            name="Tuition Fee",
            fee_type="Recurring",
            default_amount=0.0,
            is_active=True,
            description="Standard Monthly Tuition Fee",
        )
        db.add(head)
        db.flush()
        return head

    @staticmethod
    def _find_applicable_structure(
        db: Session,
        class_name: str,
        billing_date_str: str,
    ) -> Optional[FeeStructure]:
        return (
            db.query(FeeStructure)
            .filter(
                FeeStructure.class_name.in_(class_aliases(class_name)),
                FeeStructure.is_active == True,
                FeeStructure.effective_from <= billing_date_str,
                or_(
                    FeeStructure.effective_to == None,
                    FeeStructure.effective_to == "",
                    FeeStructure.effective_to >= billing_date_str,
                ),
            )
            .order_by(FeeStructure.id.desc())
            .first()
        )

    @staticmethod
    def _plain_student_discount(student) -> float:
        """Student.discount that is NOT the mirror of a sibling
        concession (sibling apply sets both discount and a
        StudentConcession record; applying both would double-count)."""
        if (getattr(student, "sibling_concession_type", None)
                not in (None, "", "None")):
            return 0.0
        return max(0.0, float(student.discount or 0.0))

    @staticmethod
    def _calculate_previous_arrears(
        db: Session,
        student_id: int,
        year: int,
        month: int,
        late_fee_settings: Optional[LateFeeSettings] = None,
        ref_date: Optional[date] = None,
        mutate: bool = True,
    ) -> Tuple[float, float]:
        """
        True unpaid balance from ALL prior billing records.

        Each voucher's total_due already carries the previous voucher's
        arrears forward, so summing (or taking the latest voucher's)
        total_due-paid double-counts whenever a parent pays an older
        voucher separately. The arrears owed are therefore the pool
        balance: sum(current_amount + late_fee) - sum(paid_amount)
        over every prior voucher, clamped at zero.
        Returns: (prior_arrears_amount, prior_late_fee_amount)
        With mutate=False (preview) late fees are computed
        hypothetically and nothing is written to the session.
        """
        prior_fees = (
            db.query(MonthlyFee)
            .filter(
                MonthlyFee.student_id == student_id,
                MonthlyFee.status != "Cancelled",
                or_(
                    MonthlyFee.billing_year < year,
                    and_(
                        MonthlyFee.billing_year == year,
                        MonthlyFee.billing_month < month,
                    ),
                ),
            )
            .order_by(
                MonthlyFee.billing_year.asc(),
                MonthlyFee.billing_month.asc(),
            )
            .all()
        )
        if not prior_fees:
            return 0.0, 0.0
        charges = 0.0
        paid = 0.0
        late_total = 0.0
        for prior_fee in prior_fees:
            late = getattr(prior_fee, "late_fee", 0.0) or 0.0
            if (late_fee_settings and late_fee_settings.is_enabled
                    and not prior_fee.is_penalty_waived
                    and prior_fee.status != "Paid"):
                calc_late = FeeGenerationService.calculate_voucher_penalty(
                    prior_fee, late_fee_settings, ref_date)
                if mutate and calc_late != late:
                    prior_fee.late_fee = calc_late
                    prior_fee.total_due = round(
                        prior_fee.current_amount
                        + prior_fee.previous_arrears + calc_late, 2)
                late = calc_late
            charges += float(prior_fee.current_amount or 0.0) + float(late)
            paid += float(prior_fee.paid_amount or 0.0)
            late_total += float(late)
        return round(max(0.0, charges - paid), 2), round(late_total, 2)

    @staticmethod
    def preview_generation(
        db: Session,
        request: FeeGenerationPreviewRequest,
    ) -> FeeGenerationPreviewResponse:
        year = request.billing_year
    @staticmethod
    def preview_generation(
        db: Session,
        request: FeeGenerationPreviewRequest,
    ) -> FeeGenerationPreviewResponse:
        year = request.billing_year
        month = request.billing_month
        period_str = get_billing_period_name(year, month)
        billing_date_str = f"{year:04d}-{month:02d}-01"
        ref_date = date(year, month, 1)

        late_fee_settings = FeeGenerationService.get_late_fee_settings(db)

        # 1. Fetch eligible active students with filters
        student_query = db.query(Student).filter(Student.status == "Active")
        if request.student_ids and len(request.student_ids) > 0:
            student_query = student_query.filter(Student.id.in_(request.student_ids))
        else:
            if request.class_name and request.class_name != "All":
                student_query = student_query.filter(Student.class_name.in_(class_aliases(request.class_name)))
            if getattr(request, "section", None) and request.section != "All":
                student_query = student_query.filter(Student.section == request.section)

        active_students = student_query.order_by(Student.class_name.asc(), Student.section.asc(), Student.id.asc()).all()

        students_eligible = len(active_students)
        already_generated_count = 0
        to_generate_count = 0
        with_previous_dues = 0
        with_penalty = 0
        with_concession = 0
        est_current = 0.0
        est_arrears = 0.0
        est_late_fee = 0.0
        student_preview_items: List[Dict[str, Any]] = []
        exceptions: List[FeeGenerationExceptionItem] = []

        structure_cache: Dict[str, Optional[FeeStructure]] = {}

        for student in active_students:
            existing = (
                db.query(MonthlyFee)
                .filter(
                    MonthlyFee.student_id == student.id,
                    MonthlyFee.billing_year == year,
                    MonthlyFee.billing_month == month,
                )
                .first()
            )

            student_id_code = student.student_id or f"STU-{student.id:04d}"
            student_name = student.full_name
            father_name = student.father_name or "—"
            section_str = student.section or "—"

            if existing:
                already_generated_count += 1
                cur_amt = float(existing.current_amount or 0.0)
                arr_amt = float(existing.previous_arrears or 0.0)
                lat_amt = float(existing.late_fee or 0.0)
                tot_amt = float(existing.total_due or 0.0)
                if arr_amt > 0:
                    with_previous_dues += 1
                if lat_amt > 0:
                    with_penalty += 1

                student_preview_items.append({
                    "student_id": student.id,
                    "student_id_code": student_id_code,
                    "student_name": student_name,
                    "father_name": father_name,
                    "class_name": student.class_name,
                    "section": section_str,
                    "monthly_fee": cur_amt,
                    "previous_dues": arr_amt,
                    "penalty": lat_amt,
                    "concession": float(student.discount or 0.0),
                    "total": tot_amt,
                    "already_generated": True,
                    "status": "Already Generated",
                })
                continue

            if student.class_name not in structure_cache:
                structure_cache[student.class_name] = FeeGenerationService._find_applicable_structure(
                    db, student.class_name, billing_date_str
                )

            struct = structure_cache[student.class_name]
            student_current = 0.0
            total_conc = 0.0

            if struct and struct.items:
                concessions = (
                    db.query(StudentConcession)
                    .filter(
                        StudentConcession.student_id == student.id,
                        StudentConcession.is_active == True,
                        StudentConcession.effective_from <= billing_date_str,
                        or_(
                            StudentConcession.effective_to == None,
                            StudentConcession.effective_to == "",
                            StudentConcession.effective_to >= billing_date_str,
                        ),
                    )
                    .order_by(StudentConcession.id.asc())
                    .all()
                )
                concession_map = {c.fee_head_id: c for c in concessions}

                _charged_one_time = (
                    FeeGenerationService._charged_one_time_heads(
                        db, student.id))
                for item in struct.items:
                    if (item.fee_head
                            and item.fee_head.fee_type == "One-Time"
                            and item.fee_head_id in _charged_one_time):
                        continue
                    base_amt = float(item.amount)
                    conc_amt = 0.0
                    if item.fee_head_id in concession_map:
                        conc = concession_map[item.fee_head_id]
                        if conc.concession_type == "Percentage":
                            conc_amt = round(base_amt * (conc.value / 100.0), 2)
                        else:
                            conc_amt = min(base_amt, float(conc.value))

                    final_amt = max(0.0, base_amt - conc_amt)
                    student_current += final_amt
                    total_conc += conc_amt
            else:
                # Fallback to student base monthly fee
                base_amt = float(student.monthly_fee or 0.0)
                conc_amt = min(base_amt, float(student.discount or 0.0))
                student_current = max(0.0, base_amt - conc_amt)
                total_conc = conc_amt

            # Plain student discount also applies under a fee structure
            # (previously silently ignored; net_fee already showed it).
            if struct and struct.items:
                _disc = FeeGenerationService._plain_student_discount(student)
                if _disc > 0:
                    _apply = min(_disc, student_current)
                    student_current = round(student_current - _apply, 2)
                    total_conc += _apply
            # Transport fee: preview must match execute_generation.
            # Skip when the structure already charges a Transport Fee
            # head, otherwise transport is billed twice.
            _has_transport_head = bool(struct and struct.items) and any(
                (getattr(it.fee_head, "name", "") or "").strip().lower()
                == "transport fee" for it in struct.items)
            try:
                from backend.app.services.phase4c_service import transport_fee_for_student
                transport_fee = (None if _has_transport_head else
                                 transport_fee_for_student(db, student.id, ref_date))
            except Exception:
                transport_fee = None
            if transport_fee:
                student_current += float(transport_fee)

            student_arrears, prior_late = FeeGenerationService._calculate_previous_arrears(
                db, student.id, year, month, late_fee_settings, ref_date,
                mutate=False,
            )

            student_total = round(student_current + student_arrears, 2)
            est_current += student_current
            est_arrears += student_arrears
            est_late_fee += prior_late
            to_generate_count += 1

            if student_arrears > 0:
                with_previous_dues += 1
            if prior_late > 0:
                with_penalty += 1
            if total_conc > 0:
                with_concession += 1

            student_preview_items.append({
                "student_id": student.id,
                "student_id_code": student_id_code,
                "student_name": student_name,
                "father_name": father_name,
                "class_name": student.class_name,
                "section": section_str,
                "monthly_fee": float(student_current),
                "previous_dues": student_arrears,
                "penalty": prior_late,
                "concession": total_conc,
                "total": student_total,
                "already_generated": False,
                "status": "Ready to Generate",
            })

        est_total = est_current + est_arrears

        return FeeGenerationPreviewResponse(
            billing_year=year,
            billing_month=month,
            billing_period=period_str,
            target_class=request.class_name or "All",
            students_eligible=students_eligible,
            already_generated=already_generated_count,
            to_generate=to_generate_count,
            with_previous_dues=with_previous_dues,
            with_penalty=with_penalty,
            with_concession=with_concession,
            estimated_current_amount=round(est_current, 2),
            formatted_estimated_current=format_pkr(est_current),
            estimated_arrears_amount=round(est_arrears, 2),
            formatted_estimated_arrears=format_pkr(est_arrears),
            estimated_late_fee_amount=round(est_late_fee, 2),
            formatted_estimated_late_fee=format_pkr(est_late_fee),
            estimated_total_due=round(est_total, 2),
            formatted_estimated_total=format_pkr(est_total),
            student_items=student_preview_items,
            exceptions=exceptions,
        )

    @staticmethod
    def execute_generation(
        db: Session,
        request: FeeGenerationRequest,
    ) -> FeeGenerationSummaryResponse:
        year = request.billing_year
        month = request.billing_month
        period_str = get_billing_period_name(year, month)
        billing_date_str = f"{year:04d}-{month:02d}-01"
        due_date = request.due_date or f"{year:04d}-{month:02d}-10"
        ref_date = date(year, month, 1)

        late_fee_settings = FeeGenerationService.get_late_fee_settings(db)

        student_query = db.query(Student).filter(Student.status == "Active")
        if request.student_ids and len(request.student_ids) > 0:
            student_query = student_query.filter(Student.id.in_(request.student_ids))
        else:
            if request.class_name and request.class_name != "All":
                student_query = student_query.filter(Student.class_name.in_(class_aliases(request.class_name)))
            if getattr(request, "section", None) and request.section != "All":
                student_query = student_query.filter(Student.section == request.section)

        active_students = student_query.order_by(Student.class_name.asc(), Student.section.asc(), Student.id.asc()).all()

        if not active_students:
            raise AppException("No active students found matching the selected criteria.", status_code=400)

        students_eligible = len(active_students)
        fees_generated_count = 0
        already_existed_count = 0
        total_current = 0.0
        total_arrears = 0.0
        total_late_fee = 0.0
        exceptions: List[FeeGenerationExceptionItem] = []

        structure_cache: Dict[str, Optional[FeeStructure]] = {}

        default_tuition_head = FeeGenerationService._get_default_tuition_fee_head(db)

        try:
            batch = FeeGenerationBatch(
                billing_year=year,
                billing_month=month,
                billing_period=period_str,
                target_class=request.class_name or "All",
                students_eligible=students_eligible,
                remarks=request.remarks,
            )
            db.add(batch)
            db.flush()

            for student in active_students:
                # Idempotency check: skip already generated records (DUPLICATE PROTECTION)
                existing = (
                    db.query(MonthlyFee)
                    .filter(
                        MonthlyFee.student_id == student.id,
                        MonthlyFee.billing_year == year,
                        MonthlyFee.billing_month == month,
                    )
                    .first()
                )

                if existing:
                    already_existed_count += 1
                    continue

                if student.class_name not in structure_cache:
                    structure_cache[student.class_name] = FeeGenerationService._find_applicable_structure(
                        db, student.class_name, billing_date_str
                    )

                struct = structure_cache[student.class_name]
                student_current = 0.0
                fee_items: List[MonthlyFeeItem] = []

                if struct and struct.items:
                    concessions = (
                        db.query(StudentConcession)
                        .filter(
                            StudentConcession.student_id == student.id,
                            StudentConcession.is_active == True,
                            StudentConcession.effective_from <= billing_date_str,
                            or_(
                                StudentConcession.effective_to == None,
                                StudentConcession.effective_to == "",
                                StudentConcession.effective_to >= billing_date_str,
                            ),
                        )
                        .all()
                    )
                    concession_map = {c.fee_head_id: c for c in concessions}

                    # One-Time heads (admission etc.) are charged once
                    # per student, not every month the structure runs.
                    _charged_one_time = (
                        FeeGenerationService._charged_one_time_heads(
                            db, student.id))

                    for item in struct.items:
                        _head_type = (item.fee_head.fee_type
                                      if item.fee_head else None)
                        if (_head_type == "One-Time"
                                and item.fee_head_id in _charged_one_time):
                            continue
                        base_amt = float(item.amount)
                        conc_amt = 0.0
                        if item.fee_head_id in concession_map:
                            conc = concession_map[item.fee_head_id]
                            if conc.concession_type == "Percentage":
                                conc_amt = round(base_amt * (conc.value / 100.0), 2)
                            else:
                                conc_amt = min(base_amt, float(conc.value))

                        final_amt = max(0.0, base_amt - conc_amt)
                        student_current += final_amt

                        head_id = item.fee_head_id or default_tuition_head.id
                        head_name = (item.fee_head.name if item.fee_head else None) or default_tuition_head.name or "Tuition Fee"
                        fee_type = (item.fee_head.fee_type if item.fee_head else None) or default_tuition_head.fee_type or "Recurring"

                        fee_item = MonthlyFeeItem(
                            fee_head_id=head_id,
                            head_name=head_name,
                            fee_type=fee_type,
                            amount=base_amt,
                            concession_amount=conc_amt,
                            final_amount=final_amt,
                        )
                        fee_items.append(fee_item)
                else:
                    # Fallback to student monthly fee
                    base_amt = float(student.monthly_fee or 0.0)
                    conc_amt = min(base_amt, float(student.discount or 0.0))
                    final_amt = max(0.0, base_amt - conc_amt)
                    student_current = final_amt

                    fee_item = MonthlyFeeItem(
                        fee_head_id=default_tuition_head.id,
                        head_name=default_tuition_head.name or "Tuition Fee",
                        fee_type=default_tuition_head.fee_type or "Recurring",
                        amount=base_amt,
                        concession_amount=conc_amt,
                        final_amount=final_amt,
                    )
                    fee_items.append(fee_item)

                # Plain student discount under a fee structure: apply
                # to the tuition item (else first item), capped.
                if struct and struct.items and fee_items:
                    _disc = FeeGenerationService._plain_student_discount(student)
                    if _disc > 0:
                        _target = next(
                            (fi for fi in fee_items
                             if "tuition" in (fi.head_name or "").lower()),
                            fee_items[0])
                        _apply = min(_disc, float(_target.final_amount or 0.0))
                        if _apply > 0:
                            _target.concession_amount = round(
                                float(_target.concession_amount or 0.0) + _apply, 2)
                            _target.final_amount = round(
                                float(_target.final_amount) - _apply, 2)
                            student_current = round(student_current - _apply, 2)

                # Phase 4C: monthly transport fee for assigned students.
                # Skip when the structure already charges Transport Fee.
                _has_transport_head = any(
                    (fi.head_name or "").strip().lower() == "transport fee"
                    for fi in fee_items)
                try:
                    from backend.app.services.phase4c_service import transport_fee_for_student
                    transport_fee = (None if _has_transport_head else
                                     transport_fee_for_student(db, student.id, ref_date))
                except Exception:
                    transport_fee = None
                if transport_fee:
                    transport_head = db.query(FeeHead).filter(FeeHead.name == "Transport Fee").first()
                    if not transport_head:
                        # Seed any missing standard heads too, so creating
                        # Transport first never blocks default-head seeding.
                        from backend.app.services.fee_head_service import DEFAULT_FEE_HEADS
                        existing_names = {h.name for h in db.query(FeeHead).all()}
                        for item in DEFAULT_FEE_HEADS:
                            if item["name"] not in existing_names:
                                db.add(FeeHead(**item, is_active=True))
                        db.flush()
                        transport_head = db.query(FeeHead).filter(FeeHead.name == "Transport Fee").first()
                    student_current += float(transport_fee)
                    fee_items.append(MonthlyFeeItem(
                        fee_head_id=transport_head.id, head_name="Transport Fee",
                        fee_type="Optional", amount=transport_fee,
                        concession_amount=0.0, final_amount=transport_fee))

                # Previous arrears (refreshes any prior late fees on overdue vouchers)
                student_arrears, prior_late = FeeGenerationService._calculate_previous_arrears(
                    db, student.id, year, month, late_fee_settings, ref_date
                )

                student_total_due = round(student_current + student_arrears, 2)

                monthly_fee = MonthlyFee(
                    student_id=student.id,
                    billing_year=year,
                    billing_month=month,
                    billing_period=period_str,
                    class_name=canonical_class_name(student.class_name),
                    due_date=due_date,
                    current_amount=student_current,
                    previous_arrears=student_arrears,
                    late_fee=0.0,  # Current new voucher starts with 0 late fee
                    total_due=student_total_due,
                    paid_amount=0.0,
                    is_penalty_waived=False,
                    waived_late_fee=0.0,
                    status="Unpaid",
                    batch_id=batch.id,
                    items=fee_items,
                )
                db.add(monthly_fee)

                total_current += student_current
                total_arrears += student_arrears
                total_late_fee += prior_late
                fees_generated_count += 1

            batch.fees_generated = fees_generated_count
            batch.already_existed = already_existed_count
            batch.exceptions_count = len(exceptions)
            batch.total_current_amount = round(total_current, 2)
            batch.total_arrears_amount = round(total_arrears, 2)
            batch.total_due_amount = round(total_current + total_arrears, 2)
            batch.status = "Completed" if fees_generated_count > 0 else ("Already Existed" if already_existed_count > 0 else "Failed")

            db.commit(); _invalidate_dashboard_cache(db)

            # Automatically log fee generation activity
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="FEES_GENERATED",
                    module="FEES",
                    details=f"Generated monthly fees for {request.class_name or 'All Classes'} for {period_str} ({fees_generated_count} vouchers created, total {format_pkr(total_current + total_arrears)}).",
                    class_name=request.class_name if request.class_name and request.class_name != "All" else None,
                    amount=round(total_current + total_arrears, 2),
                    metadata={
                        "billing_period": period_str,
                        "fees_generated_count": fees_generated_count,
                        "target_class": request.class_name or "All",
                        "total_due_amount": round(total_current + total_arrears, 2),
                    },
                )
            except Exception as e:
                logger.warning(f"Failed to log fee generation activity: {e}")

            return FeeGenerationSummaryResponse(
                batch_id=batch.id,
                billing_year=year,
                billing_month=month,
                billing_period=period_str,
                target_class=request.class_name or "All",
                students_eligible=students_eligible,
                fees_generated=fees_generated_count,
                already_existed=already_existed_count,
                exceptions_count=len(exceptions),
                total_current_amount=round(total_current, 2),
                formatted_current_amount=format_pkr(total_current),
                total_arrears_amount=round(total_arrears, 2),
                formatted_arrears_amount=format_pkr(total_arrears),
                total_late_fee_amount=round(total_late_fee, 2),
                formatted_late_fee_amount=format_pkr(total_late_fee),
                total_due_amount=round(total_current + total_arrears, 2),
                formatted_total_due=format_pkr(total_current + total_arrears),
                status=batch.status,
                exceptions=exceptions,
                created_at=batch.created_at,
            )
        except Exception as e:
            db.rollback()
            logger.error(f"Monthly fee generation execution failed: {e}", exc_info=True)
            raise AppException(f"Monthly fee generation failed: {str(e)}", status_code=500)

    @staticmethod
    def waive_penalty(
        db: Session,
        fee_id: int,
        reason: Optional[str] = None,
        current_user: Optional[User] = None,
    ) -> WaivePenaltyResponse:
        fee = db.query(MonthlyFee).filter(MonthlyFee.id == fee_id).first()
        if not fee:
            raise AppException("Monthly fee voucher not found.", status_code=404)

        if fee.is_penalty_waived:
            raise AppException("Penalty on this voucher has already been waived.", status_code=400)

        waived_amount = float(getattr(fee, "late_fee", 0.0) or 0.0)
        if waived_amount <= 0:
            raise AppException("No late fee/penalty is currently applied to this voucher to waive.", status_code=400)

        # Apply waiver
        fee.waived_late_fee = waived_amount
        fee.late_fee = 0.0
        fee.total_due = max(0.0, round(float(fee.current_amount + fee.previous_arrears), 2))
        fee.is_penalty_waived = True
        fee.penalty_waived_reason = reason.strip() if reason and reason.strip() else "Waived by administrator"
        fee.penalty_waived_by = current_user.id if current_user else None
        fee.penalty_waived_at = datetime.now(timezone.utc)

        # Update status if paid amount satisfies new total due
        if fee.paid_amount >= fee.total_due and fee.total_due > 0:
            fee.status = "Paid"
        elif fee.paid_amount > 0:
            fee.status = "Partially Paid"

        db.commit(); _invalidate_dashboard_cache(db)
        db.refresh(fee)

        # Audit Trail
        student_name = fee.student.full_name if fee.student else f"Student #{fee.student_id}"
        try:
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db,
                user_id=current_user.id if current_user else None,
                username=current_user.username if current_user else "System",
                action="PENALTY_WAIVED",
                module="FEES",
                details=f"Waived late penalty of {format_pkr(waived_amount)} for {student_name} ({fee.billing_period}). Reason: {fee.penalty_waived_reason}",
                entity_type="MonthlyFee",
                entity_id=fee.id,
                student_id=fee.student_id,
                student_name=student_name,
                class_name=fee.class_name,
                amount=waived_amount,
                previous_value={"late_fee": waived_amount, "is_penalty_waived": False},
                new_value={"late_fee": 0.0, "is_penalty_waived": True, "reason": fee.penalty_waived_reason},
                status="SUCCESS",
            )
        except Exception as e:
            logger.warning(f"Failed to log penalty waiver activity: {e}")

        return WaivePenaltyResponse(
            success=True,
            monthly_fee_id=fee.id,
            waived_amount=waived_amount,
            formatted_waived_amount=format_pkr(waived_amount),
            new_total_due=fee.total_due,
            formatted_new_total_due=format_pkr(fee.total_due),
            message=f"Late fee of {format_pkr(waived_amount)} was waived successfully.",
        )

    @staticmethod
    def get_monthly_fees(
        db: Session,
        student_id: Optional[int] = None,
        class_name: Optional[str] = None,
        billing_year: Optional[int] = None,
        billing_month: Optional[int] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> MonthlyFeeListResponse:
        query = db.query(MonthlyFee).join(Student)

        if student_id is not None:
            query = query.filter(MonthlyFee.student_id == student_id)
        if class_name and class_name != "All":
            query = query.filter(MonthlyFee.class_name.in_(class_aliases(class_name)))
        if billing_year is not None:
            query = query.filter(MonthlyFee.billing_year == billing_year)
        if billing_month is not None:
            query = query.filter(MonthlyFee.billing_month == billing_month)
        if status and status != "All":
            query = query.filter(MonthlyFee.status == status)
        if search and search.strip():
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Student.student_id.ilike(term),
                    Student.first_name.ilike(term),
                    Student.last_name.ilike(term),
                    Student.father_name.ilike(term),
                    Student.guardian_phone.ilike(term),
                )
            )

        from backend.app.core.pagination import clamp_page_size
        page_size = clamp_page_size(page_size, default=50)
        page = max(1, int(page or 1))

        # Count + all four totals in ONE aggregate query (was 5 queries).
        total, total_curr, total_arr, total_late, total_due = query.with_entities(
            func.count(MonthlyFee.id),
            func.coalesce(func.sum(MonthlyFee.current_amount), 0.0),
            func.coalesce(func.sum(MonthlyFee.previous_arrears), 0.0),
            func.coalesce(func.sum(MonthlyFee.late_fee), 0.0),
            func.coalesce(func.sum(MonthlyFee.total_due), 0.0),
        ).one()
        total = int(total or 0)
        total_curr, total_arr = float(total_curr), float(total_arr)
        total_late, total_due = float(total_late), float(total_due)

        offset = (page - 1) * page_size
        fees = (
            query.options(
                joinedload(MonthlyFee.student),
                # selectin (not joined) for the collection: one extra
                # query total, no row multiplication per fee item.
                selectinload(MonthlyFee.items),
            )
            .order_by(
                MonthlyFee.billing_year.desc(),
                MonthlyFee.billing_month.desc(),
                MonthlyFee.id.desc(),
            )
            .offset(offset)
            .limit(page_size)
            .all()
        )

        total_pages = max(1, (total + page_size - 1) // page_size)
        items = [map_monthly_fee_to_response(f) for f in fees]

        return MonthlyFeeListResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            total_current_amount=round(total_curr, 2),
            formatted_total_current=format_pkr(total_curr),
            total_arrears_amount=round(total_arr, 2),
            formatted_total_arrears=format_pkr(total_arr),
            total_late_fee_amount=round(total_late, 2),
            formatted_total_late_fee=format_pkr(total_late),
            total_due_amount=round(total_due, 2),
            formatted_total_due=format_pkr(total_due),
        )

    @staticmethod
    def get_by_id(db: Session, fee_id: int) -> MonthlyFeeResponse:
        fee = (db.query(MonthlyFee)
               .options(joinedload(MonthlyFee.student),
                        selectinload(MonthlyFee.items))
               .filter(MonthlyFee.id == fee_id).first())
        if not fee:
            raise AppException("Monthly fee voucher not found.", status_code=404)
        return map_monthly_fee_to_response(fee)

    @staticmethod
    def get_student_monthly_fees(db: Session, student_id: int,
                                 limit: int = 200, offset: int = 0) -> List[MonthlyFeeResponse]:
        from backend.app.core.pagination import clamp_limit, clamp_offset
        fees = (
            db.query(MonthlyFee)
            .options(joinedload(MonthlyFee.student),
                     selectinload(MonthlyFee.items))
            .filter(MonthlyFee.student_id == student_id)
            .order_by(MonthlyFee.billing_year.desc(), MonthlyFee.billing_month.desc())
            .offset(clamp_offset(offset))
            .limit(clamp_limit(limit, default=200, maximum=500))
            .all()
        )
        return [map_monthly_fee_to_response(f) for f in fees]

    @staticmethod
    def get_batches(db: Session, limit: int = 20) -> List[FeeGenerationBatchResponse]:
        batches = (
            db.query(FeeGenerationBatch)
            .order_by(FeeGenerationBatch.id.desc())
            .limit(limit)
            .all()
        )
        return [
            FeeGenerationBatchResponse(
                id=b.id,
                billing_year=b.billing_year,
                billing_month=b.billing_month,
                billing_period=b.billing_period,
                target_class=b.target_class,
                students_eligible=b.students_eligible,
                fees_generated=b.fees_generated,
                already_existed=b.already_existed,
                exceptions_count=b.exceptions_count,
                total_current_amount=b.total_current_amount,
                formatted_current_amount=format_pkr(b.total_current_amount),
                total_arrears_amount=b.total_arrears_amount,
                formatted_arrears_amount=format_pkr(b.total_arrears_amount),
                total_due_amount=b.total_due_amount,
                formatted_total_due=format_pkr(b.total_due_amount),
                status=b.status,
                remarks=b.remarks,
                created_at=b.created_at,
            )
            for b in batches
        ]


fee_generation_service = FeeGenerationService()
