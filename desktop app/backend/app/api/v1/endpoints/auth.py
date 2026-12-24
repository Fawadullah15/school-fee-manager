from typing import Optional
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db

from backend.app.schemas.user import (
    LoginRequest,
    BootstrapAdminRequest,
    AuthTokenResponse,
    SetupStatusResponse,
    UserResponse,
)
from backend.app.services.auth_service import auth_service
from backend.app.services.audit_service import audit_service
from backend.app.core.auth_deps import get_current_active_user
from backend.app.models.user import User

router = APIRouter()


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
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    if payload.pin != payload.confirm_pin:
        from backend.app.core.errors import AppException
        raise AppException("PIN and Confirmation PIN do not match.", status_code=400)

    client_ip = request.client.host if request.client else None
    return auth_service.bootstrap_first_admin(
        db=db,
        name=payload.name,
        username=payload.username,
        pin=payload.pin,
        ip_address=client_ip,
    )


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    summary="Authenticate staff member using Username and numeric PIN",
)
def staff_login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    client_ip = request.client.host if request.client else None
    return auth_service.authenticate(
        db=db,
        username=payload.username,
        pin=payload.pin,
        ip_address=client_ip,
    )


@router.post(
    "/logout",
    summary="Record staff sign-out event",
)
def staff_logout(
    current_user: User = Depends(get_current_active_user),
    request: Request = None,
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request and request.client else None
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
