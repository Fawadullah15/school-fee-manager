from typing import Optional
from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db

from backend.app.schemas.user import (
    LoginRequest,
    BootstrapAdminRequest,
    AuthTokenResponse,
    SetupStatusResponse,
    UserResponse,
    TotpCodeRequest,
)
from backend.app.services.auth_service import auth_service
from backend.app.services.audit_service import audit_service
from backend.app.core.auth_deps import get_current_active_user, require_admin
from backend.app.models.user import User

router = APIRouter()

SESSION_COOKIE = "sfm_session"


def _set_session_cookie(response: Response, token: str) -> None:
    """HttpOnly session cookie alongside the bearer token (defence in depth:
    cookie is not readable from JS; bearer kept for desktop/API clients)."""
    from backend.app.core.config import settings
    response.set_cookie(
        SESSION_COOKIE, token, max_age=8 * 3600, path="/",
        httponly=True, samesite="lax",
        secure=settings.ENVIRONMENT == "production",
    )


@router.get(
    "/setup-status",
    response_model=SetupStatusResponse,
    summary="Check whether initial administrator account has been set up",
)
def get_setup_status(db: Session = Depends(get_db)) -> SetupStatusResponse:
    return auth_service.get_setup_status(db=db)


@router.post(
    "/bootstrap-admin",
    response_model=AuthTokenResponse,
    summary="Create initial administrator account on first system launch",
)
def bootstrap_admin(
    payload: BootstrapAdminRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    if payload.pin != payload.confirm_pin:
        from backend.app.core.errors import AppException
        raise AppException("PIN and Confirmation PIN do not match.", status_code=400)

    from backend.app.core.middleware import client_ip as _cip
    client_ip = _cip(request)
    result = auth_service.bootstrap_first_admin(
        db=db,
        name=payload.name,
        username=payload.username,
        pin=payload.pin,
        ip_address=client_ip,
    )
    _set_session_cookie(response, result.access_token)
    return result


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    summary="Authenticate staff member using Username and numeric PIN",
)
def staff_login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    from backend.app.core.middleware import client_ip as _cip
    client_ip = _cip(request)
    result = auth_service.authenticate(
        db=db,
        username=payload.username,
        pin=payload.pin,
        ip_address=client_ip,
        totp_code=payload.totp_code,
    )
    _set_session_cookie(response, result.access_token)
    return result


@router.post(
    "/logout",
    summary="Record staff sign-out event",
)
def staff_logout(
    response: Response,
    current_user: User = Depends(get_current_active_user),
    request: Request = None,
    db: Session = Depends(get_db),
):
    from backend.app.core.middleware import client_ip as _cip
    client_ip = _cip(request) if request else None
    audit_service.log_event(
        db=db,
        action="LOGOUT",
        module="AUTH",
        username=current_user.username,
        details=f"Staff user '{current_user.name}' logged out.",
        status="SUCCESS",
        user_id=current_user.id,
        ip_address=client_ip,
    )
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"success": True, "message": "Logged out successfully."}


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get currently authenticated staff profile and permissions",
)
def get_authenticated_user(
    current_user: User = Depends(get_current_active_user),
) -> UserResponse:
    return UserResponse.model_validate(current_user)


# ---------------------------------------------------------------------------
# TOTP two-factor authentication (Phase 2, Administrator accounts)
# ---------------------------------------------------------------------------

@router.post("/totp/setup", summary="Start TOTP setup (returns secret + otpauth URI)")
def totp_setup(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    from backend.app.core.errors import AppException
    from backend.app.services import totp_service

    if current_user.totp_enabled:
        raise AppException(
            "Two-factor authentication is already enabled. Disable it first to set up again.",
            status_code=400,
        )
    secret = totp_service.generate_secret()
    current_user.totp_secret = secret
    current_user.totp_enabled = False  # pending until a code is verified
    db.commit()
    audit_service.log_event(
        db=db, action="TOTP_SETUP_STARTED", module="AUTH",
        username=current_user.username,
        details="Administrator started two-factor (TOTP) setup.",
        status="SUCCESS", user_id=current_user.id,
    )
    return {
        "secret": secret,
        "otpauth_uri": totp_service.provisioning_uri(secret, current_user.username),
        "issuer": totp_service.ISSUER,
        "account": current_user.username,
        "message": "Add this secret to your authenticator app, then confirm with a code to enable.",
    }


@router.post("/totp/enable", summary="Enable TOTP after verifying a code")
def totp_enable(
    payload: TotpCodeRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    from backend.app.core.errors import AppException
    from backend.app.services import totp_service

    if current_user.totp_enabled:
        return {"enabled": True, "message": "Two-factor authentication is already enabled."}
    if not current_user.totp_secret:
        raise AppException("Start two-factor setup first.", status_code=400)
    if not totp_service.verify_and_consume(db, current_user, payload.code, burn=False):
        raise AppException("That code is not correct. Please try the current code.", status_code=401)
    current_user.totp_enabled = True
    db.commit()
    audit_service.log_event(
        db=db, action="TOTP_ENABLED", module="AUTH",
        username=current_user.username,
        details="Administrator enabled two-factor (TOTP) authentication.",
        status="SUCCESS", user_id=current_user.id,
    )
    return {"enabled": True, "message": "Two-factor authentication enabled."}


@router.post("/totp/disable", summary="Disable TOTP (current code required)")
def totp_disable(
    payload: TotpCodeRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    from backend.app.core.errors import AppException
    from backend.app.services import totp_service

    if not current_user.totp_enabled:
        return {"enabled": False, "message": "Two-factor authentication is not enabled."}
    if not totp_service.verify_and_consume(db, current_user, payload.code):
        raise AppException("That code is not correct. Please try the current code.", status_code=401)
    current_user.totp_enabled = False
    current_user.totp_secret = None
    db.commit()
    audit_service.log_event(
        db=db, action="TOTP_DISABLED", module="AUTH",
        username=current_user.username,
        details="Administrator disabled two-factor (TOTP) authentication.",
        status="SUCCESS", user_id=current_user.id,
    )
    return {"enabled": False, "message": "Two-factor authentication disabled."}


@router.get("/totp/status", summary="TOTP status for the signed-in user")
def totp_status(current_user: User = Depends(get_current_active_user)):
    return {
        "enabled": bool(current_user.totp_enabled),
        "pending": bool(current_user.totp_secret) and not current_user.totp_enabled,
    }
