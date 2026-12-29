from typing import Optional
from pydantic import BaseModel, Field, field_validator
import re


HEX_COLOR_REGEX = re.compile(r"^#(?:[0-9a-fA-F]{3}){1,2}$")


class ThemeSettings(BaseModel):
    primary_color: str = Field(default="#2563EB", description="Primary brand color (Hex format)")
    primary_hover_color: str = Field(default="#1D4ED8", description="Primary hover color (Hex format)")
    secondary_color: str = Field(default="#EFF6FF", description="Secondary/tint color (Hex format)")
    accent_color: str = Field(default="#06B6D4", description="Accent color (Hex format)")
    is_custom: bool = Field(default=False, description="Flag indicating if custom colors are active")

    @field_validator("primary_color", "primary_hover_color", "secondary_color", "accent_color")
    @classmethod
    def validate_hex_color(cls, v: str) -> str:
        if not HEX_COLOR_REGEX.match(v):
            raise ValueError("Color must be a valid hex color code (e.g. #2563EB or #FFF).")
        return v


class ThemeSettingsUpdate(BaseModel):
    primary_color: Optional[str] = Field(None, description="Primary brand color (Hex format)")
    primary_hover_color: Optional[str] = Field(None, description="Primary hover color (Hex format)")
    secondary_color: Optional[str] = Field(None, description="Secondary/tint color (Hex format)")
    accent_color: Optional[str] = Field(None, description="Accent color (Hex format)")

    @field_validator("primary_color", "primary_hover_color", "secondary_color", "accent_color")
    @classmethod
    def validate_hex_color(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not HEX_COLOR_REGEX.match(v):
            raise ValueError("Color must be a valid hex color code (e.g. #2563EB or #FFF).")
        return v


class ReceiptSettings(BaseModel):
    school_name: str = Field(default="School Management System", description="Institutional school name")
    school_address: str = Field(default="Main Campus Road, Lahore, Pakistan", description="Campus street address")
    school_phone: str = Field(default="+92 300 1234567", description="Contact phone numbers")
    school_email: Optional[str] = Field(default="info@school.edu.pk", description="Institutional email")
    school_website: Optional[str] = Field(default="www.school.edu.pk", description="Official website")
    logo_data_url: Optional[str] = Field(default=None, description="Base64 encoded school logo image")
    receipt_footer: str = Field(
        default="Thank you for your payment. Please retain this receipt for your records.",
        description="Customized receipt footer note",
    )
    thermal_width: str = Field(default="80mm", description="Default thermal paper size: 80mm or 58mm")

    @field_validator("thermal_width")
    @classmethod
    def validate_thermal_width(cls, v: str) -> str:
        if v not in ["80mm", "58mm"]:
            raise ValueError("Thermal paper width must be either '80mm' or '58mm'.")
        return v


class ReceiptSettingsUpdate(BaseModel):
    school_name: Optional[str] = Field(None, min_length=2, max_length=150)
    school_address: Optional[str] = Field(None, max_length=250)
    school_phone: Optional[str] = Field(None, max_length=50)
    school_email: Optional[str] = Field(None, max_length=100)
    school_website: Optional[str] = Field(None, max_length=100)
    logo_data_url: Optional[str] = Field(None, description="Base64 encoded logo")
    receipt_footer: Optional[str] = Field(None, max_length=300)
    thermal_width: Optional[str] = Field(None)

    @field_validator("thermal_width")
    @classmethod
    def validate_thermal_width(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in ["80mm", "58mm"]:
            raise ValueError("Thermal paper width must be either '80mm' or '58mm'.")
        return v


class SupportContact(BaseModel):
    """Who users contact for help. Every field is optional and empty
    by default: no contact detail is ever invented by the software."""
    name: str = Field(default="", max_length=150)
    phone: str = Field(default="", max_length=50)
    email: str = Field(default="", max_length=150)
    hours: str = Field(default="", max_length=150)
    message: str = Field(default="", max_length=500)

    def is_empty(self) -> bool:
        return not any((self.name, self.phone, self.email,
                        self.hours, self.message))


class SupportContactUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=150)
    phone: Optional[str] = Field(None, max_length=50)
    email: Optional[str] = Field(None, max_length=150)
    hours: Optional[str] = Field(None, max_length=150)
    message: Optional[str] = Field(None, max_length=500)


class SupportContactResponse(BaseModel):
    # The school's own contact (None when not configured), the Quantum
    # AI platform fallback (None when not configured), and the one the
    # UI should show. All None = honest empty state, show no contact.
    school: Optional[SupportContact] = None
    global_contact: Optional[SupportContact] = None
    effective: Optional[SupportContact] = None
    source: Optional[str] = None  # "school" | "global" | None
