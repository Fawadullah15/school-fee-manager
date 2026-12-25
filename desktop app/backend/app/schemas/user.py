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
    pin: str = Field(..., min_length=4, max_length=8)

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
    pin: str = Field(..., min_length=4, max_length=8)
    confirm_pin: str = Field(..., min_length=4, max_length=8)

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


class TotpCodeRequest(BaseModel):
    code: str


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class BootstrapAdminRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    username: str = Field(..., min_length=3, max_length=50)
    pin: str = Field(..., min_length=4, max_length=8)
    confirm_pin: str = Field(..., min_length=4, max_length=8)

    @field_validator("pin")
    @classmethod
    def validate_pin(cls, v: str) -> str:
        if not v.isdigit():
            raise ValueError("PIN must contain digits only.")
        return v


class SetupStatusResponse(BaseModel):
    is_initialized: bool
    total_users: int
