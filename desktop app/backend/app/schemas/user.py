from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field, field_validator, ConfigDict


class UserBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    username: str = Field(..., min_length=3, max_length=50)
    role: str = Field("Administration", pattern="^(Admin|Administrator|Administration|Cashier|Viewer)$")

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        clean = v.strip().lower()
        import re
        if not re.fullmatch(r"[a-z0-9][a-z0-9_.\-]*", clean):
            raise ValueError("Username can only contain letters, numbers, dots, dashes, and underscores.")
        return clean


class UserCreate(UserBase):
    # Newly issued PINs: minimum 6 digits (Phase 2). Existing shorter
    # PINs keep working at sign-in until changed/reset.
    pin: str = Field(..., min_length=6, max_length=12)

    @field_validator("pin")
    @classmethod
    def validate_pin(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("PIN must contain digits only.")
        return v


class UserUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    role: Optional[str] = Field(None, pattern="^(Admin|Administrator|Administration|Cashier|Viewer)$")
    is_active: Optional[bool] = None



class ResetPinRequest(BaseModel):
    pin: str = Field(..., min_length=6, max_length=12)
    confirm_pin: str = Field(..., min_length=6, max_length=12)

    @field_validator("pin")
    @classmethod
    def validate_pin(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("PIN must contain digits only.")
        return v


class UserResponse(BaseModel):
    id: int
    name: str
    username: str
    role: str
    is_active: bool
    school_id: Optional[int] = None
    is_super_admin: bool = False
    # True when this PIN was issued/reset by an admin and the user must
    # choose their own PIN before using the app (see /auth/change-pin).
    must_change_pin: bool = False
    created_at: datetime
    updated_at: datetime
    last_login_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class UserListResponse(BaseModel):
    items: List[UserResponse]
    total: int


class LoginRequest(BaseModel):
    username: str
    pin: str
    # Optional: only required when the account has TOTP two-factor enabled.
    totp_code: Optional[str] = None
    # Optional school code (the school slug). Only needed when the same
    # username + PIN exist in more than one school; the login reply
    # then asks for the school code (HTTP 409) and the client retries
    # with it. Both field names are accepted.
    school_code: Optional[str] = None
    school_slug: Optional[str] = None


class ChangePinRequest(BaseModel):
    current_pin: str
    new_pin: str = Field(..., min_length=6, max_length=12)
    confirm_pin: str = Field(..., min_length=6, max_length=12)

    @field_validator("new_pin")
    @classmethod
    def validate_new_pin(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("PIN must contain digits only.")
        return v


class TotpCodeRequest(BaseModel):
    code: str


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
    must_change_pin: bool = False


class BootstrapAdminRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    username: str = Field(..., min_length=3, max_length=50)
    pin: str = Field(..., min_length=6, max_length=12)
    confirm_pin: str = Field(..., min_length=6, max_length=12)

    @field_validator("pin")
    @classmethod
    def validate_pin(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("PIN must contain digits only.")
        return v


class DemoRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=5, max_length=120)
    school_name: str = Field(..., min_length=2, max_length=200)
    phone: Optional[str] = Field(None, max_length=30)
    pin: str = Field(..., min_length=6, max_length=12)
    confirm_pin: str = Field(..., min_length=6, max_length=12)
    # Honeypot: real users never fill this hidden field.
    website: Optional[str] = Field(None, max_length=200)

    @field_validator("pin")
    @classmethod
    def validate_pin(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("PIN must contain digits only.")
        return v


class DemoRegisterResponse(AuthTokenResponse):
    is_demo: bool = True
    demo_expires_at: Optional[str] = None
    demo_days: int = 14
    school_name: Optional[str] = None
    school_slug: Optional[str] = None


class SetupStatusResponse(BaseModel):
    is_initialized: bool
    total_users: int
