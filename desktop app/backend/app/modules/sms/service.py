import logging
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, desc, func

from backend.app.models.settings import SystemSetting
from backend.app.modules.sms.models import SMSMessage, SMSTemplate
from backend.app.modules.sms.schemas import (
    SMSSettings,
    SMSSettingsUpdate,
    SMSHardwareStatus,
    SMSMessageResponse,
    SMSMessageListResponse,
    SMSTemplateResponse,
    SMSTemplateUpdate,
    SMSTestResponse,
)
from backend.app.modules.sms.adapters.gsm import GSMModemAdapter
from backend.app.modules.sms.templates import SMSTemplateEngine, DEFAULT_TEMPLATES
from backend.app.modules.sms.queue import sms_queue_engine
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)

SETTINGS_KEY = "sms_settings"


class SMSService:
    """
    Orchestrator for SMS operations, templates, queue management, and hardware checks.
    """

    def __init__(self):
        self.adapter = GSMModemAdapter()

    # ==========================================
    # 1. Settings (per school: "<base>:<school_id>", school 1 = legacy)
    # ==========================================
    def _key(self, db):
        from backend.app.db.tenancy import scoped_setting_key
        return scoped_setting_key(db, SETTINGS_KEY)

    def get_settings(self, db: Session) -> SMSSettings:
        setting = db.query(SystemSetting).filter(SystemSetting.key == self._key(db)).first()
        if not setting or not setting.value:
            default_settings = SMSSettings()
            self._save_settings(db, default_settings.model_dump())
            return default_settings

        try:
            import json
            data = json.loads(setting.value)
            return SMSSettings(**data)
        except Exception as e:
            logger.warning(f"Failed to parse SMS settings JSON: {e}")
            return SMSSettings()

    def update_settings(self, db: Session, update_data: SMSSettingsUpdate) -> SMSSettings:
        current = self.get_settings(db)
        updated_dict = current.model_dump()
        for k, v in update_data.model_dump(exclude_unset=True).items():
            updated_dict[k] = v

        self._save_settings(db, updated_dict)
        return SMSSettings(**updated_dict)

    def _save_settings(self, db: Session, settings_dict: Dict[str, Any]):
        import json
        setting = db.query(SystemSetting).filter(SystemSetting.key == self._key(db)).first()
        val_str = json.dumps(settings_dict)
        if setting:
            setting.value = val_str
            setting.updated_at = datetime.now(timezone.utc)
        else:
            setting = SystemSetting(
                key=self._key(db),
                value=val_str,
            )
            db.add(setting)
        db.commit()

    # ==========================================
    # 2. Hardware Status & Connection Test
    # ==========================================
    def get_hardware_status(self, db: Session) -> SMSHardwareStatus:
        settings = self.get_settings(db)
        raw_status = self.adapter.check_connection(
            port=settings.com_port,
            baud_rate=settings.baud_rate,
        )
        return SMSHardwareStatus(**raw_status)

    def send_test_sms(self, db: Session, recipient: str, message: str) -> SMSTestResponse:
        settings = self.get_settings(db)
        norm_phone = SMSTemplateEngine.normalize_phone_number(recipient, settings.country_code)

        if not norm_phone:
            raise AppException("Invalid recipient phone number. Please enter a valid mobile number (e.g. 03001234567).", status_code=400)

        # Queue test message
        msg = self.queue_sms(
            db=db,
            recipient=norm_phone,
            message=message,
            message_type="Test",
            force_send=True,
        )

        # Process immediately
        sms_queue_engine.process_pending_messages(db, com_port=settings.com_port, baud_rate=settings.baud_rate)
        db.refresh(msg)

        if msg.status == "Sent":
            return SMSTestResponse(
                success=True,
                message=f"Test SMS successfully delivered to {norm_phone}.",
                details={"message_id": msg.id, "status": msg.status, "sent_at": str(msg.sent_at)},
            )
        else:
            return SMSTestResponse(
                success=False,
                message=f"Test SMS queued but transmission failed: {msg.last_error or 'Hardware offline'}",
                details={"message_id": msg.id, "status": msg.status, "last_error": msg.last_error},
            )

    # ==========================================
    # 3. Templates
    # ==========================================
    def seed_default_templates(self, db: Session):
        for t_type, t_info in DEFAULT_TEMPLATES.items():
            exists = db.query(SMSTemplate).filter(SMSTemplate.template_type == t_type).first()
            if not exists:
                tpl = SMSTemplate(
                    name=t_info["name"],
                    template_type=t_type,
                    body_template=t_info["body_template"],
                    description=t_info["description"],
                    is_active=True,
                )
                db.add(tpl)
        db.commit()

    def get_templates(self, db: Session) -> List[SMSTemplateResponse]:
        self.seed_default_templates(db)
        templates = db.query(SMSTemplate).order_by(SMSTemplate.id.asc()).all()
        return [SMSTemplateResponse.model_validate(t) for t in templates]

    def update_template(self, db: Session, template_id: int, data: SMSTemplateUpdate) -> SMSTemplateResponse:
        tpl = db.query(SMSTemplate).filter(SMSTemplate.id == template_id).first()
        if not tpl:
            raise AppException("SMS template not found.", status_code=404)

        if data.name is not None:
            tpl.name = data.name.strip()
        if data.body_template is not None:
            tpl.body_template = data.body_template.strip()
        if data.description is not None:
            tpl.description = data.description.strip()
        if data.is_active is not None:
            tpl.is_active = data.is_active

        tpl.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(tpl)
        return SMSTemplateResponse.model_validate(tpl)

    # ==========================================
    # 4. Message Queue & Dispatch
    # ==========================================
    def queue_sms(
        self,
        db: Session,
        recipient: str,
        message: str,
        message_type: str = "Custom",
        related_entity_type: Optional[str] = None,
        related_entity_id: Optional[int] = None,
        idempotency_key: Optional[str] = None,
        force_send: bool = False,
    ) -> SMSMessage:
        """
        Validates, normalizes phone, enforces idempotency, and queues message.
        """
        settings = self.get_settings(db)
        if not settings.is_enabled and not force_send:
            logger.info(f"SMS notifications are disabled globally. Message to {recipient} ignored.")
            return None

        norm_phone = SMSTemplateEngine.normalize_phone_number(recipient, settings.country_code)
        if not norm_phone:
            logger.warning(f"Cannot queue SMS: Invalid phone number format for '{recipient}'")
            return None

        # Check duplicate idempotency key
        if idempotency_key:
            existing = db.query(SMSMessage).filter(SMSMessage.idempotency_key == idempotency_key).first()
            if existing:
                logger.info(f"Duplicate SMS prevented for idempotency key '{idempotency_key}' (Message ID {existing.id})")
                return existing

        sms_record = SMSMessage(
            recipient=norm_phone,
            message=message.strip(),
            status="Pending",
            message_type=message_type,
            related_entity_type=related_entity_type,
            related_entity_id=related_entity_id,
            idempotency_key=idempotency_key,
            attempt_count=0,
            max_retries=settings.max_retries,
        )

        db.add(sms_record)
        db.commit()
        db.refresh(sms_record)

        # Trigger background processing
        sms_queue_engine.process_queue_async(com_port=settings.com_port, baud_rate=settings.baud_rate)
        return sms_record

    def get_messages(
        self,
        db: Session,
        search: Optional[str] = None,
        status: Optional[str] = None,
        message_type: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> SMSMessageListResponse:
        query = db.query(SMSMessage).order_by(SMSMessage.id.desc())

        if status and status != "All":
            query = query.filter(SMSMessage.status == status)
        if message_type and message_type != "All":
            query = query.filter(SMSMessage.message_type == message_type)

        if search:
            s_term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    SMSMessage.recipient.like(s_term),
                    SMSMessage.message.like(s_term),
                )
            )

        total = query.count()
        total_pages = max(1, (total + page_size - 1) // page_size)
        offset = (page - 1) * page_size

        items = query.offset(offset).limit(page_size).all()

        pending_cnt = db.query(SMSMessage).filter(SMSMessage.status.in_(["Pending", "Sending"])).count()
        sent_cnt = db.query(SMSMessage).filter(SMSMessage.status == "Sent").count()
        failed_cnt = db.query(SMSMessage).filter(SMSMessage.status == "Failed").count()

        return SMSMessageListResponse(
            items=[SMSMessageResponse.model_validate(m) for m in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            pending_count=pending_cnt,
            sent_count=sent_cnt,
            failed_count=failed_cnt,
        )

    def retry_message(self, db: Session, message_id: int) -> SMSMessageResponse:
        msg = db.query(SMSMessage).filter(SMSMessage.id == message_id).first()
        if not msg:
            raise AppException("SMS message record not found.", status_code=404)

        msg.status = "Pending"
        msg.attempt_count = 0
        msg.last_error = None
        msg.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(msg)

        settings = self.get_settings(db)
        sms_queue_engine.process_queue_async(com_port=settings.com_port, baud_rate=settings.baud_rate)
        return SMSMessageResponse.model_validate(msg)

    def retry_failed_messages(self, db: Session) -> dict:
        """
        Resets all Failed messages back to Pending and triggers background queue processing.
        Never touches messages that are already Sent or Cancelled.
        """
        failed_msgs = db.query(SMSMessage).filter(SMSMessage.status == "Failed").all()
        retried_count = 0

        for msg in failed_msgs:
            msg.status = "Pending"
            msg.attempt_count = 0
            msg.last_error = None
            msg.updated_at = datetime.now(timezone.utc)
            retried_count += 1

        db.commit()

        if retried_count > 0:
            settings = self.get_settings(db)
            sms_queue_engine.process_queue_async(com_port=settings.com_port, baud_rate=settings.baud_rate)

        return {
            "retried_count": retried_count,
            "message": f"Successfully queued {retried_count} failed SMS messages for retry.",
        }

    def cancel_message(self, db: Session, message_id: int) -> SMSMessageResponse:
        msg = db.query(SMSMessage).filter(SMSMessage.id == message_id).first()
        if not msg:
            raise AppException("SMS message record not found.", status_code=404)

        if msg.status in ["Pending", "Sending"]:
            msg.status = "Cancelled"
            msg.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(msg)

        return SMSMessageResponse.model_validate(msg)


sms_service = SMSService()
