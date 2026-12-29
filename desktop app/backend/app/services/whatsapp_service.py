from backend.app.core.money import D
import json
import logging
from datetime import datetime, timezone
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session

from backend.app.models.settings import SystemSetting
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.schemas.whatsapp import (
    WhatsAppSettings,
    WhatsAppSettingsUpdate,
    WhatsAppReminderResponse,
)
from backend.app.core.whatsapp_utils import (
    normalize_phone_number,
    build_whatsapp_message_url,
    WhatsAppNumberError,
)
from backend.app.services.school_profile_service import SchoolProfileService
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)

WHATSAPP_SETTINGS_KEY = "whatsapp_settings"


class WhatsAppService:
    """
    Core backend service managing WhatsApp communication preparation,
    phone number resolution, message rendering, and settings persistence.
    """

    # ==========================================
    # 1. Configuration & Settings Persistence
    # ==========================================
    @staticmethod
    def _key(db):
        from backend.app.db.tenancy import scoped_setting_key
        return scoped_setting_key(db, WHATSAPP_SETTINGS_KEY)

    @staticmethod
    def get_settings(db: Session) -> WhatsAppSettings:
        """
        Retrieves the persistent WhatsApp settings from system_settings.
        """
        try:
            setting = db.query(SystemSetting).filter(SystemSetting.key == WhatsAppService._key(db)).first()
            if not setting or not setting.value:
                default_settings = WhatsAppSettings()
                WhatsAppService._save_settings(db, default_settings)
                return default_settings

            data = json.loads(setting.value)
            return WhatsAppSettings(**data)
        except Exception as e:
            logger.error(f"Error loading WhatsApp settings from database: {e}", exc_info=True)
            return WhatsAppSettings()

    @staticmethod
    def update_settings(db: Session, update_data: WhatsAppSettingsUpdate) -> WhatsAppSettings:
        """
        Updates and persists WhatsApp configuration in system_settings.
        """
        current = WhatsAppService.get_settings(db)
        updated_dict = current.model_dump()

        for k, v in update_data.model_dump(exclude_unset=True).items():
            if v is not None:
                updated_dict[k] = v

        new_settings = WhatsAppSettings(**updated_dict)
        WhatsAppService._save_settings(db, new_settings)
        return new_settings

    @staticmethod
    def _save_settings(db: Session, settings_obj: WhatsAppSettings) -> None:
        setting = db.query(SystemSetting).filter(SystemSetting.key == WhatsAppService._key(db)).first()
        if not setting:
            setting = SystemSetting(
                key=WhatsAppService._key(db),
                value=json.dumps(settings_obj.model_dump()),
                updated_at=datetime.now(timezone.utc),
            )
            db.add(setting)
        else:
            setting.value = json.dumps(settings_obj.model_dump())
            setting.updated_at = datetime.now(timezone.utc)
        db.commit()

    # ==========================================
    # 2. Template Rendering Architecture
    # ==========================================
    @staticmethod
    def render_fee_reminder_template(
        template_text: str,
        student_name: str,
        guardian_name: str,
        class_name: str,
        billing_month: str,
        total_fee: float,
        paid_amount: float,
        remaining_amount: float,
        school_name: str,
    ) -> str:
        """
        Substitutes variable placeholders in the fee reminder template.
        Supports standard placeholders:
        - {student_name}
        - {guardian_name}
        - {class_name}
        - {billing_month}
        - {month}
        - {total_fee}
        - {paid_amount}
        - {remaining_amount}
        - {school_name}
        """
        # Formatted numbers with thousand separators
        fmt_total = f"{D(total_fee):,.0f}" if D(total_fee) == int(D(total_fee)) else f"{D(total_fee):,.2f}"
        fmt_paid = f"{D(paid_amount):,.0f}" if D(paid_amount) == int(D(paid_amount)) else f"{D(paid_amount):,.2f}"
        fmt_remaining = f"{D(remaining_amount):,.0f}" if D(remaining_amount) == int(D(remaining_amount)) else f"{D(remaining_amount):,.2f}"

        replacements = {
            "{student_name}": student_name or "Student",
            "{guardian_name}": guardian_name or "Parent / Guardian",
            "{class_name}": class_name or "",
            "{billing_month}": billing_month or "Current Month",
            "{month}": billing_month or "Current Month",
            "{total_fee}": fmt_total,
            "{paid_amount}": fmt_paid,
            "{remaining_amount}": fmt_remaining,
            "{school_name}": school_name or "School Administration",
        }

        rendered = template_text
        for placeholder, value in replacements.items():
            rendered = rendered.replace(placeholder, str(value))

        return rendered

    # ==========================================
    # 3. Reminder Preparation Workflow
    # ==========================================
    @staticmethod
    def prepare_fee_reminder(
        db: Session,
        student_id: int,
        billing_month: Optional[str] = None,
        custom_template: Optional[str] = None,
    ) -> WhatsAppReminderResponse:
        """
        Prepares a complete WhatsApp fee reminder for a student:
        1. Validates student existence and guardian phone number.
        2. Normalizes phone number to international format.
        3. Resolves student billing dues from existing monthly fees and payments.
        4. Renders the configured message template.
        5. Encodes and constructs the wa.me destination URL.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        # Validate & Normalize Guardian Phone
        try:
            normalized_phone = normalize_phone_number(student.guardian_phone)
        except WhatsAppNumberError as e:
            raise AppException(str(e), status_code=400)
        except Exception:
            raise AppException(
                "The guardian's phone number is not valid. Please update the student's contact number.",
                status_code=400,
            )

        # Retrieve School Name for branding in template
        try:
            profile = SchoolProfileService.get_profile(db)
            school_name = profile.school_name or "School Administration"
        except Exception:
            school_name = "School Administration"

        # Resolve financial amounts from MonthlyFee records & Payments
        fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student.id)
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )
        payments = (
            db.query(Payment)
            .filter(Payment.student_id == student.id, Payment.is_reversed == False)
            .all()
        )

        total_charges = sum(f.current_amount for f in fees)
        total_paid = sum(p.amount for p in payments)
        remaining_amount = max(0.0, total_charges - total_paid)

        # Resolve Billing Month Label
        target_month_label = billing_month
        if not target_month_label:
            if fees:
                # Use the latest active fee period
                target_month_label = fees[-1].billing_period
            else:
                target_month_label = datetime.now().strftime("%B %Y")

        total_target_fee = total_charges if total_charges > 0 else student.monthly_fee

        # Get Template
        settings_obj = WhatsAppService.get_settings(db)
        template_to_use = custom_template or settings_obj.fee_reminder_template

        # Render message
        formatted_message = WhatsAppService.render_fee_reminder_template(
            template_text=template_to_use,
            student_name=student.full_name,
            guardian_name=student.father_name or "Parent",
            class_name=f"{student.class_name} - {student.section}" if student.section else student.class_name,
            billing_month=target_month_label,
            total_fee=total_target_fee,
            paid_amount=total_paid,
            remaining_amount=remaining_amount,
            school_name=school_name,
        )

        # Generate WhatsApp universal URL
        whatsapp_url = build_whatsapp_message_url(
            normalized_phone=normalized_phone,
            message_text=formatted_message,
        )

        return WhatsAppReminderResponse(
            success=True,
            student_id=student.id,
            student_name=student.full_name,
            guardian_name=student.father_name or "Parent",
            class_name=student.class_name,
            raw_phone=student.guardian_phone,
            normalized_phone=normalized_phone,
            billing_month=target_month_label,
            total_fee=total_target_fee,
            paid_amount=total_paid,
            remaining_amount=remaining_amount,
            formatted_message=formatted_message,
            whatsapp_url=whatsapp_url,
        )


whatsapp_service = WhatsAppService()
