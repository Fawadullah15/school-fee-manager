from typing import Optional
from fastapi import Cookie, Depends, HTTPException, status, Header, Query
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.core.security import decode_access_token, token_pin_current
from backend.app.core.config import settings
from backend.app.db.tenancy import apply_tenant_context


def get_token_from_header(
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    sfm_session: Optional[str] = Cookie(None),
) -> Optional[str]:
    """
    Extracts access token from either Authorization header ('Bearer <token>')
    or query parameter ('?token=<token>'). Query param support is essential
    for browser file downloads and direct PDF streaming windows.
    """
    if authorization:
        if authorization.startswith("Bearer "):
            return authorization.split(" ")[1]
        return authorization
    if token:
        return token
    # HttpOnly session cookie set at login (preferred over query token)
    if sfm_session:
        return sfm_session
    return None


def get_current_user(
    token: Optional[str] = Depends(get_token_from_header),
    x_school_id: Optional[str] = Header(None, alias="X-School-Id"),
    db: Session = Depends(get_db),
) -> User:
    """
    Resolves and validates the authenticated user from the Bearer token.
    Enforces token signature, expiration, account activity, and valid existence.
    """
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in with your staff account.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.username == payload["sub"]).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )

    if not token_pin_current(payload, user.pin_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your PIN was reset. Please sign in again with the new PIN.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This staff account has been disabled. Please contact the administrator.",
        )

    # Phase 3: scope every query in this request to the user's school
    # (super-admin may switch via X-School-Id header).
    apply_tenant_context(db, user, x_school_id)
    return user


def get_current_user_optional(
    token: Optional[str] = Depends(get_token_from_header),
    x_school_id: Optional[str] = Header(None, alias="X-School-Id"),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """
    Returns the authenticated user if a valid token is present,
    or None if unauthenticated/token missing. Does not raise 401.
    """
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        if not payload or "sub" not in payload:
            return None
        user = db.query(User).filter(User.username == payload["sub"]).first()
        if not user or not user.is_active:
            return None
        if not token_pin_current(payload, user.pin_hash):
            return None
        apply_tenant_context(db, user, x_school_id)
        return user
    except Exception:
        return None


def get_current_active_user(
    current_user: User = Depends(get_current_user),
) -> User:
    return current_user



def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """
    Guards full system administrative operations:
    User/Staff management, License management, Security settings, Database restore,
    Factory reset, Audit logs, and critical system configurations.
    """
    if current_user.role not in ["Administrator", "Admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to perform this action. Administrator role required.",
        )

    return current_user


def require_cashier_or_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """
    Permits Administration (Cashier) and Admin roles for operational school management:
    Payment collection, student records, fee generation, WhatsApp reminders, and receipt generation.
    Rejects Viewer role with 403 Forbidden.
    """
    if current_user.role == "Viewer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to perform this action. Operational staff or Administrator role required.",
        )
    return current_user


def require_active_license(
    db: Session = Depends(get_db),
) -> dict:
    """
    Central Desktop License Guard.
    Authoritatively checks the cryptographic signature, hardware binding,
    and expiration status of the local license token.
    Blocks any access to protected application operations if unlicensed, expired, revoked,
    suspended, or bound to a different machine.
    """
    if not settings.LICENSE_AUTH_ENABLED:
        return {"license_auth_disabled": True}
    from backend.app.services.licensing_service import LicensingService, STATE_ACTIVE

    is_valid, vault_data, message, state = LicensingService.load_and_validate_vault()
    if not is_valid or state != STATE_ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error_code": "LICENSE_REQUIRED",
                "status": state,
                "message": message or "An active and valid software license is required to perform this action.",
            },
        )
    return vault_data or {}


def require_module(module_name: str):
    """
    Dependency factory to enforce granular module entitlements.
    Validates license signature and checks if module is in enabled_modules.
    """
    def _module_dependency(
        license_data: dict = Depends(require_active_license),
    ) -> dict:
        if not settings.LICENSE_AUTH_ENABLED:
            return license_data
        from backend.app.services.licensing_service import LicensingService
        if not LicensingService.is_module_permitted(module_name):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "error_code": "MODULE_NOT_LICENSED",
                    "module": module_name,
                    "message": f"Module '{module_name}' is not enabled in your current license.",
                },
            )
        return license_data
    return _module_dependency



def require_super_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Phase 3: platform super-admin only (school management)."""
    if not getattr(current_user, "is_super_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super administrator permission required.",
        )
    return current_user
