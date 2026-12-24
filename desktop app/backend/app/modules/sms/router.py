from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import require_admin, require_cashier_or_admin
from backend.app.models.user import User

from backend.app.modules.sms.schemas import (
    SMSSettings,
    SMSSettingsUpdate,
    SMSHardwareStatus,
    SMSMessageCreate,
    SMSMessageResponse,
    SMSMessageListResponse,
    SMSTemplateResponse,
    SMSTemplateUpdate,
    TemplatePreviewRequest,
    TemplatePreviewResponse,
    SMSTestRequest,
    SMSTestResponse,
    SMSBulkDispatchRequest,
    SMSBulkDispatchResponse,
)
from backend.app.modules.sms.service import sms_service
from backend.app.modules.sms.templates import SMSTemplateEngine

router = APIRouter()


@router.get(
    "/status",
    response_model=SMSHardwareStatus,
    summary="Get GSM/LTE modem hardware and network status",
)
def get_hardware_status(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSHardwareStatus:
    return sms_service.get_hardware_status(db=db)


@router.get(
    "/settings",
    response_model=SMSSettings,
    summary="Get SMS module configuration and triggers",
)
def get_sms_settings(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSSettings:
    return sms_service.get_settings(db=db)


@router.put(
    "/settings",
    response_model=SMSSettings,
    summary="Update SMS module settings (Master Switch, Port, Baud Rate, Triggers)",
)
def update_sms_settings(
    update_data: SMSSettingsUpdate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSSettings:
    return sms_service.update_settings(db=db, update_data=update_data)


@router.post(
    "/test",
    response_model=SMSTestResponse,
    summary="Send a test SMS to verify GSM modem operation",
)
def send_test_sms(
    payload: SMSTestRequest,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSTestResponse:
    return sms_service.send_test_sms(
        db=db,
        recipient=payload.recipient,
        message=payload.message or "Test SMS from School Fee Management System.",
    )


@router.get(
    "/templates",
    response_model=List[SMSTemplateResponse],
    summary="List all configurable SMS templates",
)
def get_templates(
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> List[SMSTemplateResponse]:
    return sms_service.get_templates(db=db)


@router.put(
    "/templates/{template_id}",
    response_model=SMSTemplateResponse,
    summary="Update an SMS template body and description",
)
def update_template(
    template_id: int,
    data: SMSTemplateUpdate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSTemplateResponse:
    return sms_service.update_template(db=db, template_id=template_id, data=data)


@router.post(
    "/templates/preview",
    response_model=TemplatePreviewResponse,
    summary="Preview rendered template with sample values and segment count",
)
def preview_template(
    payload: TemplatePreviewRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
) -> TemplatePreviewResponse:
    rendered = SMSTemplateEngine.render(payload.template_text, payload.sample_data)
    chars, segments = SMSTemplateEngine.calculate_length_and_segments(rendered)
    return TemplatePreviewResponse(
        rendered_text=rendered,
        character_count=chars,
        sms_segments=segments,
    )


@router.get(
    "/messages",
    response_model=SMSMessageListResponse,
    summary="Get paginated list of queued and historical SMS messages",
)
def get_messages(
    search: Optional[str] = Query(None, description="Search by recipient or message text"),
    status: Optional[str] = Query(None, description="Filter by status: Pending, Sending, Sent, Failed, Cancelled"),
    message_type: Optional[str] = Query(None, description="Filter by type: Test, Payment Acknowledgment, Fee Reminder, Overdue Alert"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> SMSMessageListResponse:
    return sms_service.get_messages(
        db=db,
        search=search,
        status=status,
        message_type=message_type,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/messages/{message_id}/retry",
    response_model=SMSMessageResponse,
    summary="Retry a failed or pending SMS message",
)
def retry_message(
    message_id: int,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSMessageResponse:
    return sms_service.retry_message(db=db, message_id=message_id)


@router.post(
    "/messages/{message_id}/cancel",
    response_model=SMSMessageResponse,
    summary="Cancel a pending SMS message",
)
def cancel_message(
    message_id: int,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSMessageResponse:
    return sms_service.cancel_message(db=db, message_id=message_id)


@router.post(
    "/messages/retry-failed",
    summary="Retry all failed SMS messages in the local queue",
)
def retry_failed_messages(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return sms_service.retry_failed_messages(db=db)


@router.post(
    "/bulk-dispatch",
    response_model=SMSBulkDispatchResponse,
    summary="Queue a batch of custom or reminder SMS messages",
)
def bulk_dispatch(
    payload: SMSBulkDispatchRequest,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SMSBulkDispatchResponse:
    queued = 0
    skipped = 0

    for item in payload.messages:
        msg = sms_service.queue_sms(
            db=db,
            recipient=item.recipient,
            message=item.message,
            message_type=item.message_type,
            related_entity_type=item.related_entity_type,
            related_entity_id=item.related_entity_id,
            idempotency_key=item.idempotency_key,
        )
        if msg:
            queued += 1
        else:
            skipped += 1

    return SMSBulkDispatchResponse(
        queued_count=queued,
        skipped_count=skipped,
        message=f"Queued {queued} messages ({skipped} skipped/invalid).",
    )
