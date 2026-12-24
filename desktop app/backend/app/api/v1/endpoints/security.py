from typing import Optional
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db

from backend.app.schemas.school_profile import (
    SecuritySettings,
    SecuritySettingsUpdate,
)
from backend.app.services.school_profile_service import school_profile_service
from backend.app.core.auth_deps import require_admin
from backend.app.models.user import User

router = APIRouter()


@router.get(
    "",
    response_model=SecuritySettings,
    summary="Get application security and session inactivity timeout settings",
)
def get_security_settings(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SecuritySettings:
    return school_profile_service.get_security_settings(db=db)


@router.put(
    "",
    response_model=SecuritySettings,
    summary="Update security policies and inactivity timeout",
)
def update_security_settings(
    payload: SecuritySettingsUpdate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SecuritySettings:
    updater_name = current_user.username if current_user else "Administrator"
    return school_profile_service.update_security_settings(
        db=db,
        data=payload,
        updated_by=updater_name,
    )
