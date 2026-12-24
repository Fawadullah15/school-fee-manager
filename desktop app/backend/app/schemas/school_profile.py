from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


class SchoolProfile(BaseModel):
    school_name: str = "School Name"
    short_name: str = ""
    address: str = ""
    phone: str = ""
    email: str = ""
    website: str = ""
    principal_name: Optional[str] = ""
    currency: str = "PKR"
    country: str = "Pakistan"
    timezone: str = "Asia/Karachi"
    receipt_header: str = "Official Fee Receipt"
    receipt_footer: str = "Thank you. Please retain this receipt for official records."
    logo_data: Optional[str] = None  # Base64 encoded logo image

    model_config = ConfigDict(from_attributes=True)



class SchoolProfileUpdate(BaseModel):
    school_name: Optional[str] = Field(None, min_length=2, max_length=150)
    short_name: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = Field(None, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    email: Optional[str] = Field(None, max_length=100)
    website: Optional[str] = Field(None, max_length=100)
    principal_name: Optional[str] = Field(None, max_length=100)
    currency: Optional[str] = Field(None, max_length=10)
    country: Optional[str] = Field(None, max_length=50)
    timezone: Optional[str] = Field(None, max_length=50)
    receipt_header: Optional[str] = Field(None, max_length=150)
    receipt_footer: Optional[str] = Field(None, max_length=300)
    logo_data: Optional[str] = None


class LogoUploadRequest(BaseModel):
    logo_data: str  # Base64 data URL (e.g. data:image/png;base64,...)


class SecuritySettings(BaseModel):
    inactivity_timeout_minutes: int = 15  # 5, 15, 30, 0 (Never)
    max_failed_attempts: int = 5
    lockout_minutes: int = 5

    model_config = ConfigDict(from_attributes=True)


class SecuritySettingsUpdate(BaseModel):
    inactivity_timeout_minutes: Optional[int] = Field(None, ge=0, le=120)
    max_failed_attempts: Optional[int] = Field(None, ge=3, le=10)
    lockout_minutes: Optional[int] = Field(None, ge=1, le=60)

