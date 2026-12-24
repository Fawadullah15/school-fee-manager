from typing import Optional
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.settings import (
    ThemeSettings,
    ThemeSettingsUpdate,
    ReceiptSettings,
    ReceiptSettingsUpdate,
)
from backend.app.services.settings_service import settings_service

router = APIRouter()


# ==========================================
# Theme Settings
# ==========================================
@router.get(
    "/theme",
    response_model=ThemeSettings,
    summary="Get Active Theme Settings",
    description="Returns the currently active theme color palette for the school application.",
)
def get_theme(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ThemeSettings:
    return settings_service.get_theme_settings(db=db)


@router.put(
    "/theme",
    response_model=ThemeSettings,
    summary="Update Theme Settings",
    description="Updates and persists custom theme color tokens in the SQLite database.",
)
def update_theme(
    update_data: ThemeSettingsUpdate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> ThemeSettings:
    return settings_service.update_theme_settings(db=db, update_data=update_data)


@router.post(
    "/theme/reset",
    response_model=ThemeSettings,
    summary="Reset Theme to Factory Defaults",
    description="Restores the standard default theme palette.",
)
def reset_theme(
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> ThemeSettings:
    return settings_service.reset_theme_settings(db=db)


# ==========================================
# School Branding & Receipt Settings
# ==========================================
@router.get(
    "/receipt",
    response_model=ReceiptSettings,
    summary="Get School Branding & Receipt Settings",
    description="Returns institutional branding, logo data, and receipt footer notes.",
)
def get_receipt_settings(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReceiptSettings:
    return settings_service.get_receipt_settings(db=db)


@router.put(
    "/receipt",
    response_model=ReceiptSettings,
    summary="Update School Branding & Receipt Settings",
    description="Updates school name, address, contact, logo, footer text, and thermal width.",
)
def update_receipt_settings(
    update_data: ReceiptSettingsUpdate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> ReceiptSettings:
    return settings_service.update_receipt_settings(db=db, update_data=update_data)

