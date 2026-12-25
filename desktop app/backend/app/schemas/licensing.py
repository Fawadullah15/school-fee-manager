from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class LicenseStatusResponse(BaseModel):
    """
    Authoritative licensing status returned to desktop application.
    """
    is_licensed: bool
    status: str
    status_label: str
    license_id: Optional[str] = None
    license_key_masked: Optional[str] = None
    plan: Optional[str] = None
    license_type: Optional[str] = None
    product_identifier: Optional[str] = None
    is_demo: bool = False
    is_lifetime: bool = False
    duration_seconds: Optional[int] = None
    used_seconds: Optional[float] = None
    remaining_seconds: Optional[float] = None
    formatted_remaining_time: Optional[str] = None
    expires_at: Optional[datetime] = None
    activated_at: Optional[datetime] = None
    grace_period_until: Optional[datetime] = None
    days_remaining: Optional[int] = None
    last_validated_at: Optional[datetime] = None
    warning_message: Optional[str] = None


class ActivationRequest(BaseModel):
    """
    Payload sent to activate an installation license.
    """
    license_key: str = Field(..., min_length=8, max_length=64, description="License key string (e.g. XXXX-XXXX-XXXX-XXXX)")


class ActivationResponse(BaseModel):
    """
    Response returned following an activation attempt.
    """
    success: bool
    status: str
    message: str
    license_id: Optional[str] = None
    plan: Optional[str] = None
    expires_at: Optional[datetime] = None


class ActivationInfoResponse(BaseModel):
    """
    Detailed installation and license activation information for settings/diagnostics.
    """
    installation_id: str
    status: str
    license_id: Optional[str] = None
    license_key_masked: Optional[str] = None
    product_identifier: Optional[str] = "SCHOOL-FEE-MANAGER-DESKTOP"
    plan: Optional[str] = None
    issued_at: Optional[datetime] = None
    activated_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    grace_period_until: Optional[datetime] = None
    max_devices: int = 1
    last_validated_at: Optional[datetime] = None
    is_valid_signature: bool = True
    offline_grace_active: bool = False


class ValidationDiagnosticResponse(BaseModel):
    """
    Diagnostic result for local license verification and integrity.
    """
    status: str
    is_valid: bool
    signature_verified: bool
    is_expired: bool
    in_grace_period: bool
    diagnostic_message: str


class HardwareDiagnosticResponse(BaseModel):
    """
    Diagnostic data for machine hardware fingerprinting and binding.
    """
    machine_id: str
    detected_count: int = 0
    detected_components: list = []
    missing_components: list = []
    platform: str = ""
    architecture: str = ""
    is_stable: bool = True
    status_summary: str = ""
