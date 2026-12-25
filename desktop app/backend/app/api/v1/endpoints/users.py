from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db

from backend.app.schemas.user import (
    UserCreate,
    UserUpdate,
    ResetPinRequest,
    UserResponse,
)
from backend.app.services.user_service import user_service
from backend.app.core.auth_deps import require_admin
from backend.app.models.user import User

router = APIRouter()


@router.get(
    "",
    response_model=List[UserResponse],
    summary="List staff user accounts with role and status filtering",
)
def list_staff_users(
    search: Optional[str] = Query(None, description="Search by name or username"),
    role: Optional[str] = Query(None, description="Filter by role: Administrator, Cashier, Viewer"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> List[UserResponse]:
    return user_service.list_users(
        db=db,
        search=search,
        role=role,
        is_active=is_active,
    )


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new staff user account",
)
def create_staff_user(
    payload: UserCreate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    creator_name = current_user.username if current_user else "Administrator"
    return user_service.create_user(
        db=db,
        data=payload,
        created_by=creator_name,
    )


@router.get(
    "/{user_id}",
    response_model=UserResponse,
    summary="Get single staff user details",
)
def get_staff_user(
    user_id: int = Path(..., ge=1, le=2147483647, description="User database ID"),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    user = user_service.get_user_by_id(db, user_id)
    return UserResponse.model_validate(user)


@router.put(
    "/{user_id}",
    response_model=UserResponse,
    summary="Update staff user profile, role, or active status",
)
def update_staff_user(
    user_id: int = Path(..., ge=1, le=2147483647, description="User database ID"),
    payload: UserUpdate = ...,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    updater_name = current_user.username if current_user else "Administrator"
    return user_service.update_user(
        db=db,
        user_id=user_id,
        data=payload,
        updated_by=updater_name,
        actor=current_user,
    )


@router.post(
    "/{user_id}/reset-pin",
    response_model=UserResponse,
    summary="Reset staff user PIN and clear account lockout",
)
def reset_staff_pin(
    user_id: int = Path(..., ge=1, le=2147483647, description="User database ID"),
    payload: ResetPinRequest = ...,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    updater_name = current_user.username if current_user else "Administrator"
    return user_service.reset_pin(
        db=db,
        user_id=user_id,
        new_pin=payload.pin,
        confirm_pin=payload.confirm_pin,
        reset_by=updater_name,
        actor=current_user,
    )
