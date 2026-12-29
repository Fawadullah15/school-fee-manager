from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_admin, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.settings import (
    ThemeSettings,
    ThemeSettingsUpdate,
    ReceiptSettings,
    ReceiptSettingsUpdate,
    SupportContactResponse,
    SupportContactUpdate,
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



# ==========================================
# Support contact (per school + Quantum AI fallback)
# ==========================================
@router.get(
    "/support-contact",
    response_model=SupportContactResponse,
    summary="Support contact for this school (school setting, else platform fallback, else empty)",
)
def get_support_contact(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportContactResponse:
    return settings_service.get_support_contact(db=db)


@router.put(
    "/support-contact",
    response_model=SupportContactResponse,
    summary="Set support contact (scope=school: school admin; scope=global: super-admin only)",
)
def update_support_contact(
    update_data: SupportContactUpdate,
    scope: str = Query("school", pattern="^(school|global)$"),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SupportContactResponse:
    if scope == "global" and not getattr(current_user, "is_super_admin", False):
        raise HTTPException(
            status_code=403,
            detail="Only the super administrator can set the platform support contact.")
    return settings_service.update_support_contact(
        db=db, update_data=update_data, scope=scope)
