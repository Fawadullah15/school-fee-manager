from typing import Optional
from pydantic import BaseModel, Field, field_validator
import re

PHONE_REGEX = re.compile(r"^\+?[0-9]{10,15}$")


class WhatsAppSettings(BaseModel):
    """
    Configuration model for WhatsApp integration.
    """
    is_enabled: bool = Field(
        default=True,
        description="Whether the WhatsApp communication shortcut feature is enabled",
    )
    school_whatsapp_number: Optional[str] = Field(
        default=None,
        description="Official school contact WhatsApp number",
    )
    fee_reminder_template: str = Field(
        default=(
            "Dear {guardian_name},\n\n"
            "This is a gentle fee reminder from {school_name} regarding {student_name} ({class_name}).\n\n"
            "Billing Month: {billing_month}\n"
            "Total Fee: Rs. {total_fee}\n"
            "Paid Amount: Rs. {paid_amount}\n"
            "Remaining Dues: Rs. {remaining_amount}\n\n"
            "Please clear the outstanding amount at your earliest convenience.\n\n"
            "Thank you."
        ),
        description="Default fee reminder template supporting variable placeholders",
    )

    @field_validator("school_whatsapp_number")
    @classmethod
    def validate_school_number(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip() != "":
            # Basic character check (digits, plus, spaces, dashes)
            cleaned = re.sub(r"[\s\-\(\)]", "", v.strip())
            if not PHONE_REGEX.match(cleaned):
                raise ValueError("School WhatsApp number must contain between 10 and 15 digits.")
        return v


class WhatsAppSettingsUpdate(BaseModel):
    """
    Update payload for WhatsApp configuration settings.
    """
    is_enabled: Optional[bool] = Field(None, description="Enable or disable WhatsApp features")
    school_whatsapp_number: Optional[str] = Field(None, description="Official school WhatsApp number")
    fee_reminder_template: Optional[str] = Field(None, min_length=10, max_length=2000, description="Custom message template")

    @field_validator("school_whatsapp_number")
    @classmethod
    def validate_school_number(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.strip() != "":
            cleaned = re.sub(r"[\s\-\(\)]", "", v.strip())
            if not PHONE_REGEX.match(cleaned):
                raise ValueError("School WhatsApp number must contain between 10 and 15 digits.")
        return v



class WhatsAppReminderPreviewRequest(BaseModel):
    """
    Request payload to generate a WhatsApp reminder for a specific student and fee month.
    """
    student_id: int = Field(..., description="Internal student database ID")
    billing_month: Optional[str] = Field(None, description="Optional target billing month/period name")
    custom_template: Optional[str] = Field(None, description="Optional one-off override template")


class WhatsAppReminderResponse(BaseModel):
    """
    Response containing the resolved guardian phone number, prepared formatted message,
    and the WhatsApp web/app universal deep-link URL (wa.me/...).
    """
    success: bool = True
    student_id: int
    student_name: str
    guardian_name: str
    class_name: str
    raw_phone: str
    normalized_phone: str
    billing_month: str
    total_fee: float
    paid_amount: float
    remaining_amount: float
    formatted_message: str
    whatsapp_url: str
