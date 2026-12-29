from typing import List, Optional
from fastapi import APIRouter, Depends, Header, Query, Path, status, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.payment import (
    PaymentCreate,
    PaymentUpdate,
    PaymentResponse,
    PaymentListResponse,
    PaymentReversalRequest,
    StudentOutstandingSummaryResponse,
    StudentLedgerResponse,
    PaymentReceiptResponse,
    BulkReceiptsRequest,
    BulkPaymentReceiptsResponse,
    BulkReceiptPDFResponse,
    StudentFinancialHistoryResponse,
)

from backend.app.services.payment_service import payment_service
from backend.app.services import role_flow_service as flow

router = APIRouter()


@router.post(
    "",
    response_model=PaymentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record a fee payment",
    description="Atomically record a payment transaction and allocate against outstanding monthly fee vouchers.",
)
def record_payment(
    payment_in: PaymentCreate,
    idempotency_key: Optional[str] = Header(
        None, alias="Idempotency-Key", max_length=200,
        description="Replay-safe key: same key + same payload returns "
                    "the original payment; different payload -> 409"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> PaymentResponse:
    recorder_name = current_user.username if current_user else "Staff"
    # Capture before record_payment: its per-student lock ends the
    # read transaction, expiring ORM objects.
    from backend.app.db.tenancy import active_tenant
    school_id = active_tenant(db) or (
        current_user.school_id if current_user else None) or 1
    result = payment_service.record_payment(
        db=db, payment_in=payment_in, recorded_by=recorder_name,
        idempotency_key=idempotency_key)
    flow.safe(flow.on_payment_received, db, school_id, result.id)
    return result


@router.get(
    "",
    response_model=PaymentListResponse,
    summary="List payment transactions",
    description="Retrieve paginated payment history with filters for student, class, payment method, date range, reversal status, and search query.",
)
def list_payments(
    student_id: Optional[int] = Query(None, ge=1, le=2147483647, description="Filter by student ID"),
    class_name: Optional[str] = Query(None, description="Filter by student class name"),
    payment_method: Optional[str] = Query(None, description="Filter by payment method: Cash, Bank, Easypaisa, Other"),
    search: Optional[str] = Query(None, description="Search across receipt #, student name/ID"),
    date_from: Optional[str] = Query(None, description="Payment date from (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="Payment date to (YYYY-MM-DD)"),
    is_reversed: Optional[bool] = Query(None, description="Filter by reversal status"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=200, description="Items per page"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentListResponse:
    return payment_service.get_payments(
        db=db,
        student_id=student_id,
        class_name=class_name,
        payment_method=payment_method,
        search=search,
        date_from=date_from,
        date_to=date_to,
        is_reversed=is_reversed,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{payment_id}",
    response_model=PaymentResponse,
    summary="Get payment details by ID",
)
def get_payment(
    payment_id: int = Path(..., ge=1, le=2147483647, description="Payment database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentResponse:
    return payment_service.get_by_id(db=db, payment_id=payment_id)


@router.put(
    "/{payment_id}",
    response_model=PaymentResponse,
    summary="Update payment details (e.g. payment method, reference, notes)",
    description="Update payment method or administrative notes with full audit trail logging.",
)
def update_payment(
    payment_id: int = Path(..., ge=1, le=2147483647, description="Payment database ID"),
    payment_update: PaymentUpdate = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> PaymentResponse:
    updater_name = current_user.username if current_user else "Staff"
    return payment_service.update_payment(db=db, payment_id=payment_id, payment_update=payment_update, updated_by=updater_name)



@router.get(
    "/{payment_id}/receipt",
    response_model=PaymentReceiptResponse,
    summary="Get printable payment receipt payload",
    description="Assemble institutional branding, student info, allocated vouchers, and remaining balances for printing.",
)
def get_payment_receipt(
    payment_id: int = Path(..., ge=1, le=2147483647, description="Payment database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentReceiptResponse:
    return payment_service.get_payment_receipt(db=db, payment_id=payment_id)


@router.post(
    "/{payment_id}/reverse",
    response_model=PaymentResponse,
    summary="Reverse a payment transaction",
    description="Perform a controlled reversal of a payment, restoring the outstanding balance on associated fee vouchers with an audit justification.",
)
def reverse_payment(
    payment_id: int = Path(..., ge=1, le=2147483647, description="Payment database ID"),
    reversal_req: PaymentReversalRequest = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> PaymentResponse:
    reverser_name = current_user.username if current_user else "Administrator"
    return payment_service.reverse_payment(db=db, payment_id=payment_id, reversal_req=reversal_req, reversed_by=reverser_name)


@router.get(
    "/students/{student_id}/outstanding-fees",
    response_model=StudentOutstandingSummaryResponse,
    summary="Get student outstanding fees for rapid payment entry",
    description="Retrieve all unpaid and partially paid fee vouchers for an individual student.",
)
def get_student_outstanding_fees(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentOutstandingSummaryResponse:
    return payment_service.get_student_outstanding_fees(db=db, student_id=student_id)


@router.get(
    "/students/{student_id}/ledger",
    response_model=StudentLedgerResponse,
    summary="Get student statement of account / ledger",
    description="Retrieve chronological Debit (Charge) / Credit (Payment) statement of account and mathematical running balance.",
)
def get_student_ledger(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentLedgerResponse:
    return payment_service.get_student_ledger(db=db, student_id=student_id)


@router.get(
    "/students/{student_id}/financial-history",
    response_model=StudentFinancialHistoryResponse,
    summary="Get comprehensive student financial history",
    description="Retrieve month-by-month financial summary, fee head breakdowns, previous arrears, penalties, concessions, payments, and statement ledger.",
)
def get_student_financial_history(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentFinancialHistoryResponse:
    return payment_service.get_student_financial_history(db=db, student_id=student_id)



# ==========================================
# Bulk Payment Receipts Endpoints
# ==========================================

@router.post(
    "/bulk-receipts",
    response_model=BulkPaymentReceiptsResponse,
    summary="Get bulk payment receipts",
    description="Retrieve a batch of payment receipts filtered by selected payments, students, class, section, or date range.",
)
def get_bulk_payment_receipts(
    request: BulkReceiptsRequest,
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkPaymentReceiptsResponse:
    return payment_service.get_bulk_payment_receipts(db=db, request=request)


@router.post(
    "/bulk-receipts/pdf",
    response_model=BulkReceiptPDFResponse,
    summary="Generate bulk payment receipts PDF",
    description="Generate a consolidated printable multi-page PDF document for all matching payment receipts.",
)
def generate_bulk_receipts_pdf(
    request: BulkReceiptsRequest,
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkReceiptPDFResponse:
    from backend.app.services.receipt_pdf_service import receipt_pdf_service
    return receipt_pdf_service.generate_bulk_receipts_pdf(db=db, request=request)


@router.get(
    "/bulk-receipts/download-pdf/{file_id}",
    summary="Download bulk receipts PDF file",
    description="Download a previously generated bulk receipts PDF document.",
)
def download_bulk_receipts_pdf(
    file_id: str = Path(..., min_length=5, max_length=100, description="Receipt PDF file ID"),
    current_user: Optional[User] = Depends(get_current_user),
):
    from fastapi.responses import FileResponse
    from backend.app.core.config import get_temp_vouchers_dir
    from backend.app.core.errors import AppException

    clean_file_id = "".join(c for c in file_id if c.isalnum() or c in ("-", "_"))
    file_path = get_temp_vouchers_dir() / f"{clean_file_id}.pdf"
    if not file_path.exists():
        raise AppException("Receipts PDF file not found or expired.", status_code=404)

    return FileResponse(
        path=str(file_path),
        filename=f"payment_receipts_{clean_file_id}.pdf",
        media_type="application/pdf",
    )




# ---------------------------------------------------------------------------
# Receipt QR verification + WhatsApp receipt (Phase 2)
# ---------------------------------------------------------------------------

def receipt_verify_token(receipt_number: str) -> str:
    """HMAC token so a printed QR cannot be forged or enumerated."""
    import hashlib
    import hmac as _hmac

    from backend.app.core.security import get_auth_secret_key

    return _hmac.new(
        get_auth_secret_key().encode("utf-8"),
        f"receipt-verify:{receipt_number}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:32]


def _receipt_verify_url(request: Request, receipt_number: str) -> str:
    base = str(request.base_url).rstrip("/")
    return f"{base}/api/v1/payments/verify/{receipt_number}?t={receipt_verify_token(receipt_number)}"


def _get_payment_or_404(db: Session, payment_id: int):
    from backend.app.core.errors import AppException
    from backend.app.models.payment import Payment

    payment = db.query(Payment).filter(Payment.id == payment_id).first()
    if not payment:
        raise AppException("Payment not found.", status_code=404)
    return payment


@router.get(
    "/{payment_id}/receipt-qr.svg",
    summary="QR code (SVG) linking to public receipt verification",
)
def get_receipt_qr_svg(
    request: Request,
    payment_id: int = Path(..., ge=1, le=2147483647),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    import io

    payment = _get_payment_or_404(db, payment_id)
    url = _receipt_verify_url(request, payment.receipt_number)
    try:
        import segno
    except ImportError:
        from backend.app.core.errors import AppException
        raise AppException("QR generation is not available on this server.", status_code=500)
    out = io.BytesIO()
    segno.make(url, error="m").save(out, kind="svg", scale=6, border=2)
    return Response(content=out.getvalue(), media_type="image/svg+xml")


@router.get(
    "/verify/{receipt_no}",
    summary="Public receipt verification (QR target; signed token required)",
)
def verify_receipt(
    receipt_no: str = Path(..., min_length=3, max_length=50),
    t: Optional[str] = Query(None, description="Verification token from the QR code"),
    db: Session = Depends(get_db),
):
    import hmac as _hmac

    from backend.app.core.errors import AppException
    from backend.app.models.payment import Payment

    if not t or not _hmac.compare_digest(t, receipt_verify_token(receipt_no)):
        raise AppException("Invalid receipt verification link.", status_code=403)
    payment = (
        db.query(Payment).filter(Payment.receipt_number == receipt_no).first()
    )
    if not payment:
        raise AppException("Receipt not found.", status_code=404)
    return {
        "receipt_number": payment.receipt_number,
        "student_name": payment.student.full_name if payment.student else None,
        "amount": payment.amount,
        "payment_date": payment.payment_date,
        "status": "Reversed" if payment.is_reversed else "Paid",
    }


@router.get(
    "/{payment_id}/whatsapp-receipt",
    summary="WhatsApp deep link with receipt text for the guardian",
)
def get_whatsapp_receipt(
    request: Request,
    payment_id: int = Path(..., ge=1, le=2147483647),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from backend.app.core.errors import AppException
    from backend.app.core.whatsapp_utils import (
        WhatsAppNumberError,
        build_whatsapp_message_url,
        normalize_phone_number,
    )

    payment = _get_payment_or_404(db, payment_id)
    student = payment.student
    try:
        phone = normalize_phone_number(student.guardian_phone if student else None)
    except WhatsAppNumberError as exc:
        raise AppException(str(exc), status_code=400)
    status_text = "Reversed" if payment.is_reversed else "Paid"
    message = (
        f"Fee receipt {payment.receipt_number}\n"
        f"Student: {student.full_name if student else ''}"
        f" ({student.class_name if student else ''})\n"
        f"Amount: Rs. {payment.amount:,.0f}\n"
        f"Date: {payment.payment_date}\n"
        f"Status: {status_text}\n"
        f"Verify: {_receipt_verify_url(request, payment.receipt_number)}"
    )
    return {
        "whatsapp_url": build_whatsapp_message_url(phone, message),
        "phone": phone,
        "message": message,
        "receipt_number": payment.receipt_number,
    }
