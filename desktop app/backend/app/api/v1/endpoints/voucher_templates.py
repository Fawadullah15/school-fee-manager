"""
Endpoints for managing Voucher Customization templates, Paper & Grid calculations,
and ReportLab PDF generation.
"""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.core.auth_deps import require_admin, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.models.voucher_template import VoucherTemplate
from backend.app.schemas.voucher_template import (
    VoucherTemplateCreate,
    VoucherTemplateUpdate,
    VoucherTemplateResponse,
    VoucherTemplateListResponse,
    LayoutFitRequest,
    LayoutFitResponse,
    CustomVoucherPDFRequest,
    CustomVoucherPDFResponse,
)
from backend.app.services.voucher_template_service import voucher_template_service
from backend.app.services.custom_voucher_pdf_service import custom_voucher_pdf_service

router = APIRouter()


@router.get(
    "",
    response_model=VoucherTemplateListResponse,
    summary="List all voucher and receipt customization templates",
)
def list_voucher_templates(
    template_type: Optional[str] = Query(None, description="Filter by template type: FEE_VOUCHER or PAYMENT_RECEIPT"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateListResponse:
    items = voucher_template_service.get_templates(db=db, template_type=template_type)
    return VoucherTemplateListResponse(items=items, total=len(items))


@router.get(
    "/active",
    response_model=VoucherTemplateResponse,
    summary="Get active production voucher or receipt template",
)
def get_active_voucher_template(
    template_type: str = Query("FEE_VOUCHER", description="Template type: FEE_VOUCHER or PAYMENT_RECEIPT"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateResponse:
    template = voucher_template_service.get_active_template(db=db, template_type=template_type)
    return template


@router.get(
    "/{template_id}",
    response_model=VoucherTemplateResponse,
    summary="Get voucher template by ID",
)
def get_voucher_template(
    template_id: int,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateResponse:
    return voucher_template_service.get_template_by_id(db=db, template_id=template_id)


@router.post(
    "",
    response_model=VoucherTemplateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new voucher customization template",
)
def create_voucher_template(
    payload: VoucherTemplateCreate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateResponse:
    return voucher_template_service.create_template(db=db, data=payload)


@router.put(
    "/{template_id}",
    response_model=VoucherTemplateResponse,
    summary="Update an existing voucher template",
)
def update_voucher_template(
    template_id: int,
    payload: VoucherTemplateUpdate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateResponse:
    return voucher_template_service.update_template(
        db=db, template_id=template_id, data=payload
    )


@router.post(
    "/{template_id}/activate",
    response_model=VoucherTemplateResponse,
    summary="Set template as the active system voucher template",
)
def activate_voucher_template(
    template_id: int,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateResponse:
    return voucher_template_service.set_active_template(db=db, template_id=template_id)


@router.post(
    "/{template_id}/reset",
    response_model=VoucherTemplateResponse,
    summary="Reset template to factory defaults",
)
def reset_voucher_template(
    template_id: int,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> VoucherTemplateResponse:
    return voucher_template_service.reset_template(db=db, template_id=template_id)


@router.post(
    "/calculate-fit",
    response_model=LayoutFitResponse,
    summary="Calculate Paper & Grid automatic fit and capacity",
)
def calculate_layout_fit(
    payload: LayoutFitRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
) -> LayoutFitResponse:
    return voucher_template_service.calculate_layout_fit(req=payload)


@router.post(
    "/preview-pdf",
    response_model=CustomVoucherPDFResponse,
    summary="Generate multi-voucher preview PDF with sample data",
)
def preview_custom_voucher_pdf(
    payload: CustomVoucherPDFRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> CustomVoucherPDFResponse:
    res = custom_voucher_pdf_service.generate_preview_pdf(
        db=db,
        template_id=payload.template_id,
        template_override=payload.template_override,
        lang=payload.lang,
    )
    return CustomVoucherPDFResponse(**res)


@router.post(
    "/generate-pdf",
    response_model=CustomVoucherPDFResponse,
    summary="Generate physical multi-up PDF with real student data",
)
def generate_real_custom_voucher_pdf(
    payload: CustomVoucherPDFRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> CustomVoucherPDFResponse:
    res = custom_voucher_pdf_service.generate_real_vouchers_pdf(
        db=db,
        template_id=payload.template_id,
        template_override=payload.template_override,
        student_ids=[payload.student_id] if payload.student_id else payload.student_ids,
        class_name=payload.class_name,
        section=payload.section,
        billing_month=payload.billing_month,
        lang=payload.lang,
    )
    return CustomVoucherPDFResponse(**res)


@router.get(
    "/download-pdf/{file_id}",
    summary="Download / Print Generated Custom Voucher PDF",
    description="Streams the generated custom voucher PDF file.",
)
def download_custom_voucher_pdf(
    file_id: str,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
):
    target_path = custom_voucher_pdf_service.get_custom_voucher_file_path(file_id)
    return FileResponse(
        path=str(target_path),
        filename=target_path.name,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"inline; filename=\"{target_path.name}\"",
            "Cache-Control": "no-cache, no-store, must-revalidate",
        },
    )
