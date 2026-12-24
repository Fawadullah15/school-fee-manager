from typing import Optional
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.whatsapp import (
    WhatsAppSettings,
    WhatsAppSettingsUpdate,
    WhatsAppReminderPreviewRequest,
    WhatsAppReminderResponse,
)
from backend.app.services.whatsapp_service import whatsapp_service

router = APIRouter()


@router.get(
    "/settings",
    response_model=WhatsAppSettings,
    summary="Get WhatsApp Configuration",
    description="Returns current WhatsApp feature configuration and reminder template.",
)
def get_whatsapp_settings(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WhatsAppSettings:
    return whatsapp_service.get_settings(db=db)


@router.put(
    "/settings",
    response_model=WhatsAppSettings,
    summary="Update WhatsApp Configuration",
    description="Updates and persists WhatsApp configuration and reminder message template.",
)
def update_whatsapp_settings(
    payload: WhatsAppSettingsUpdate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> WhatsAppSettings:
    return whatsapp_service.update_settings(db=db, update_data=payload)


@router.post(
    "/prepare-reminder",
    response_model=WhatsAppReminderResponse,
    summary="Prepare WhatsApp Fee Reminder",
    description="Resolves guardian contact, compiles student fee balance, formats message, and generates WhatsApp deep-link destination URL.",
)
def prepare_fee_reminder(
    payload: WhatsAppReminderPreviewRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> WhatsAppReminderResponse:
    return whatsapp_service.prepare_fee_reminder(
        db=db,
        student_id=payload.student_id,
        billing_month=payload.billing_month,
        custom_template=payload.custom_template,
    )

