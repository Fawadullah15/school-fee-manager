from typing import Optional
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db

from backend.app.schemas.school_profile import (
    SchoolProfile,
    SchoolProfileUpdate,
    LogoUploadRequest,
)
from backend.app.services.school_profile_service import school_profile_service
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User

router = APIRouter()


@router.get(
    "",
    response_model=SchoolProfile,
    summary="Get centralized school profile, institutional metadata, and branding",
)
def get_school_profile(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchoolProfile:
    return school_profile_service.get_profile(db=db)


@router.put(
    "",
    response_model=SchoolProfile,
    summary="Update school profile and receipt header/footer settings",
)
def update_school_profile(
    payload: SchoolProfileUpdate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> SchoolProfile:
    updater_name = current_user.username if current_user else "Staff"
    return school_profile_service.update_profile(
        db=db,
        data=payload,
        updated_by=updater_name,
    )


@router.post(
    "/logo",
    response_model=SchoolProfile,
    summary="Upload official school logo image (PNG/JPG/WebP, max 2MB)",
)
def upload_school_logo(
    payload: LogoUploadRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> SchoolProfile:
    updater_name = current_user.username if current_user else "Staff"
    return school_profile_service.upload_logo(
        db=db,
        logo_data=payload.logo_data,
        updated_by=updater_name,
    )


@router.delete(
    "/logo",
    response_model=SchoolProfile,
    summary="Remove official school logo image",
)
def remove_school_logo(
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> SchoolProfile:
    updater_name = current_user.username if current_user else "Staff"
    return school_profile_service.remove_logo(
        db=db,
        updated_by=updater_name,
    )

