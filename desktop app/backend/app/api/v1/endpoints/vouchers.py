"""
Voucher API endpoints for generating and downloading fee voucher PDFs.
Replaced with the customized voucher template engine as the authoritative production system.
"""

from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.core.auth_deps import require_cashier_or_admin
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.schemas.voucher import VoucherGenerateRequest, VoucherGenerateResponse
from backend.app.services.custom_voucher_pdf_service import custom_voucher_pdf_service
from backend.app.services.voucher_pdf_service import voucher_pdf_service

router = APIRouter()


@router.post(
    "/generate",
    response_model=VoucherGenerateResponse,
    summary="Generate Production Fee Voucher PDF (Customized Template)",
    description="Assembles authoritative student and fee records and generates a customized fee voucher PDF using the active voucher customization template.",
)
def generate_fee_voucher(
    payload: VoucherGenerateRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> VoucherGenerateResponse:
    student = db.query(Student).filter(Student.id == payload.student_id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student record not found.")

    # Use customized voucher PDF engine as the official production system
    custom_res = custom_voucher_pdf_service.generate_real_vouchers_pdf(
        db=db,
        student_ids=[payload.student_id],
        billing_month=payload.billing_month,
        lang=payload.lang,
    )

    # Resolve target student voucher data from the latest real
    # voucher (student.monthly_tuition_fee does not exist; the old
    # getattr silently reported Rs. 0 for every amount).
    from backend.app.models.monthly_fee import MonthlyFee
    fee = (db.query(MonthlyFee)
           .filter(MonthlyFee.student_id == student.id,
                   MonthlyFee.status != "Cancelled")
           .order_by(MonthlyFee.billing_year.desc(),
                     MonthlyFee.billing_month.desc(), MonthlyFee.id.desc())
           .first())
    if fee is not None:
        _monthly = float(fee.current_amount or 0.0)
        _late = float(getattr(fee, "late_fee", 0.0) or 0.0)
        _prev = float(fee.previous_arrears or 0.0)
        _total = float(fee.total_due or 0.0)
        _paid = float(fee.paid_amount or 0.0)
        _waived = bool(getattr(fee, "is_penalty_waived", False))
        _waived_amt = float(getattr(fee, "waived_late_fee", 0.0) or 0.0)
    else:
        _monthly = max(0.0, float(student.monthly_fee or 0.0)
                       - float(student.discount or 0.0))
        _late = _prev = _paid = _waived_amt = 0.0
        _total = _monthly
        _waived = False
    return VoucherGenerateResponse(
        success=True,
        voucher_id=custom_res["file_id"],
        voucher_number=f"VCH-{student.id:04d}-{custom_res['file_id'][:6].upper()}",
        filename=custom_res["filename"],
        student_id=student.id,
        student_name=student.full_name,
        student_id_code=student.student_id,
        guardian_name=student.father_name or "Parent",
        guardian_phone=student.guardian_phone,
        class_name=student.class_name or "N/A",
        billing_month=payload.billing_month or datetime.now().strftime("%B %Y"),
        monthly_fee=_monthly,
        late_penalty=_late,
        previous_due=_prev,
        is_penalty_waived=_waived,
        waived_late_fee=_waived_amt,
        total_fee=_total,
        paid_amount=_paid,
        remaining_amount=max(0.0, round(_total - _paid, 2)),
        currency_symbol="Rs.",
        file_size_bytes=int(custom_res.get("file_size_bytes", 0)),
        created_at=datetime.now().isoformat(),
    )


@router.get(
    "/download/{voucher_id}",
    summary="Download / Preview Production Voucher PDF",
    description="Safely retrieves the generated fee voucher PDF by identifier.",
)
def download_fee_voucher(
    voucher_id: str,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
):
    try:
        target_path = custom_voucher_pdf_service.get_custom_voucher_file_path(voucher_id)
    except Exception:
        target_path = voucher_pdf_service.get_voucher_file_path(voucher_id)
    return FileResponse(
        path=str(target_path),
        filename=target_path.name,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"inline; filename=\"{target_path.name}\"",
            "Cache-Control": "no-cache, no-store, must-revalidate",
        },
    )

