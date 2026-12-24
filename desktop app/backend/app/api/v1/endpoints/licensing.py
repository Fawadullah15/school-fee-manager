from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_admin
from backend.app.models.user import User
from backend.app.schemas.licensing import (
    LicenseStatusResponse,
    ActivationRequest,
    ActivationResponse,
    ActivationInfoResponse,
    ValidationDiagnosticResponse,
    HardwareDiagnosticResponse,
)
from backend.app.services.licensing_service import licensing_service

router = APIRouter()


@router.get(
    "/status",
    response_model=LicenseStatusResponse,
    summary="Get System Licensing Status",
    description="Returns high-level licensing status and guidance warnings for UI components.",
)
def get_license_status(
    db: Session = Depends(get_db),
) -> LicenseStatusResponse:
    return licensing_service.get_license_status(db=db)


@router.get(
    "/activation-info",
    response_model=ActivationInfoResponse,
    summary="Get Installation Identity & Activation Info",
    description="Returns school ID, installation ID, device fingerprint, and license details (Administrator only).",
)
def get_activation_info(
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
) -> ActivationInfoResponse:
    return licensing_service.get_activation_info(db=db)


@router.post(
    "/activate",
    response_model=ActivationResponse,
    summary="Activate Installation License",
    description="Activates software license using the 16-character Activation Key.",
)
def activate_license(
    payload: ActivationRequest,
    db: Session = Depends(get_db),
) -> ActivationResponse:
    try:
        return licensing_service.activate(
            db=db,
            license_key=payload.license_key,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="License activation could not be completed. Please verify your license key and try again.",
        )



@router.post(
    "/deactivate",
    summary="Deactivate Local License",
    description="Clears local activation payload and resets status to UNACTIVATED (Administrator only).",
)
def deactivate_license(
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    success, message = licensing_service.deactivate(db=db)
    return {"success": success, "message": message}


@router.post(
    "/validate-diagnostics",
    response_model=ValidationDiagnosticResponse,
    summary="Run License Diagnostics",
    description="Executes verification checks on cryptographic signature, device binding, and expiry (Administrator only).",
)
def validate_diagnostics(
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
) -> ValidationDiagnosticResponse:
    return licensing_service.validate_diagnostics(db=db)


@router.get(
    "/hardware-diagnostics",
    response_model=HardwareDiagnosticResponse,
    summary="Get Hardware Identification Diagnostics",
    description="Returns sanitized diagnostic telemetry on hardware detection component availability.",
)
def get_hardware_diagnostics() -> HardwareDiagnosticResponse:
    diag = licensing_service.get_hardware_diagnostics()
    return HardwareDiagnosticResponse(**diag)


