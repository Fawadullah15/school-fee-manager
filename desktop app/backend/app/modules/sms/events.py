import logging
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session

from backend.app.modules.sms.service import sms_service
from backend.app.modules.sms.templates import SMSTemplateEngine
from backend.app.modules.sms.models import SMSTemplate

logger = logging.getLogger(__name__)


def notify_payment_recorded(
    db: Session,
    student_name: str,
    class_name: str,
    amount: float,
    receipt_number: str,
    guardian_phone: Optional[str],
    school_name: str = "The City Grammar School",
):
    """
    Decoupled helper to trigger a Payment Acknowledgment SMS if enabled.
    Wrapped in try/except so financial callers NEVER fail due to SMS issues.
    """
    try:
        settings = sms_service.get_settings(db)
        if not settings.is_enabled or not settings.auto_payment_ack:
            return

        if not guardian_phone:
            return

        tpl = db.query(SMSTemplate).filter(SMSTemplate.template_type == "payment_ack", SMSTemplate.is_active == True).first()
        body_template = tpl.body_template if tpl else "Dear Parent, payment of Rs. {amount} for {student_name} received. Receipt: {receipt_number}. {school_name}"

        context = {
            "student_name": student_name,
            "class_name": class_name,
            "amount": f"{amount:,.0f}",
            "receipt_number": receipt_number,
            "school_name": school_name,
        }

        rendered = SMSTemplateEngine.render(body_template, context)
        idempotency_key = f"PAY_ACK_{receipt_number}"

        sms_service.queue_sms(
            db=db,
            recipient=guardian_phone,
            message=rendered,
            message_type="Payment Acknowledgment",
            related_entity_type="payment",
            idempotency_key=idempotency_key,
        )
    except Exception as e:
        logger.warning(f"Optional SMS notification for payment {receipt_number} failed gracefully: {e}")
