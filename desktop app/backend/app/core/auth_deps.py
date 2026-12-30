from typing import Optional
from fastapi import Cookie, Depends, HTTPException, Request, status, Header, Query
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


# Paths a must-change-PIN session may still use: see who they are,
# change the PIN, sign out. Everything else is refused with 403 until
# the issued PIN is replaced (Phase 2).
_MUST_CHANGE_ALLOWED_SUFFIXES = ("/me", "/change-pin", "/logout")


def _resolve_staff_user(db, payload):
    """Resolve the token's staff account.

    ``uid`` is authoritative (usernames are only unique per school
    since migration 020). Legacy tokens without ``uid`` resolve by
    username only when that username is unambiguous; otherwise the
    session must sign in again rather than guess a school.
    """
    uid = payload.get("uid")
    if uid is not None:
        return db.query(User).filter(User.id == uid).first()
    matches = (db.query(User)
               .filter(User.username == payload.get("sub")).all())
    return matches[0] if len(matches) == 1 else None


def enforce_must_change_pin(request, user):
    if not getattr(user, "must_change_pin", False):
        return
    path = request.url.path.rstrip("/") if request is not None else ""
    if path.endswith(_MUST_CHANGE_ALLOWED_SUFFIXES):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="must_change_pin: please change your PIN before "
               "continuing. Your current PIN was issued by an "
               "administrator.",
    )


def get_current_user(
    request: Request = None,
    token: Optional[str] = Depends(get_token_from_header),
    x_school_id: Optional[str] = Header(None, alias="X-School-Id"),
    db: Session = Depends(get_db),
) -> User:
    """
    Resolves and validates the authenticated user from the Bearer token.
    Enforces token signature, expiration, account activity, and valid existence.

    Role separation (R1): portal tokens (parent/teacher/student) are
    rejected here with 403, token role/school claims must match the
    account row, and the server permission matrix
    (core.permissions) is enforced for the request path+method.
    Legacy tokens without typ/role claims still resolve by username
    (existing sessions keep working) but are matrix-checked by the
    account's current role.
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
    if payload.get("typ") not in (None, "staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This sign-in is for the parent/teacher/student portal "
                   "and cannot be used for staff pages.",
        )

    user = _resolve_staff_user(db, payload)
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

    # Token claims must still match the account (role changed / school
    # moved since issue -> sign in again). Super-admins may switch
    # school via header, so their school claim is not pinned.
    if payload.get("role") is not None and payload["role"] != user.role:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your role was changed. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if (payload.get("school_id") is not None
            and not getattr(user, "is_super_admin", False)
            and payload["school_id"] != user.school_id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if payload.get("sub") != user.username:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )
    if payload.get("uid") is not None and payload["uid"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Self-service demo expiry (is_demo tenants only; real schools
    # and super-admins are never locked by this).
    if not getattr(user, "is_super_admin", False):
        from backend.app.models.school import School
        from backend.app.services.demo_registration_service import demo_expired
        _school = (db.query(School)
                   .filter(School.id == (user.school_id or 1)).first())
        if demo_expired(_school):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your 14-day demo has ended. Message Quantum AI "
                       "on WhatsApp to continue with your school account.",
            )
        # Explicit suspension by the platform Super Admin blocks the
        # school even while payment/expiry enforcement is OFF.
        if _school is not None and not _school.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This school account is suspended. Please contact "
                       "Quantum AI support.",
            )

    # Phase 3: scope every query in this request to the user's school
    # (super-admin may switch via X-School-Id header).
    apply_tenant_context(db, user, x_school_id)

    enforce_must_change_pin(request, user)

    # R1 permission matrix: enforced for every staff request.
    if request is not None:
        from backend.app.core.permissions import (
            required_permission, user_has_permission)
        needed = required_permission(request.method, request.url.path)
        if needed and not user_has_permission(db, user, needed):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You do not have the '{needed}' permission. "
                       "Administrator role required, or ask the "
                       "administrator to assign it to your role.",
            )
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
        if payload.get("typ") not in (None, "staff"):
            return None
        user = _resolve_staff_user(db, payload)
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
    request: Request = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """
    Guards full system administrative operations:
    User/Staff management, License management, Security settings, Database restore,
    Factory reset, Audit logs, and critical system configurations.
    """
    if current_user.role in ["Administrator", "Admin"] or getattr(
            current_user, "is_super_admin", False):
        return current_user
    # Custom roles: an explicit grant for this exact module action
    # (already matrix-checked in get_current_user) may pass an
    # admin-guarded endpoint; no grant -> Administrator only.
    if request is not None and current_user.role not in (
            "Administration", "Cashier"):
        from backend.app.core.permissions import (
            custom_role_permissions, required_permission)
        needed = required_permission(request.method, request.url.path)
        # Only an explicit custom-role grant passes; built-in view
        # permissions (e.g. Viewer reports.view) do not.
        # Privilege-escalation guard: user/role, backup and school
        # administration never passes on a custom grant alone. A
        # users.manage holder must not create an all-permission role,
        # assign it to themselves, or reset an admin PIN.
        if needed and not needed.startswith(
                ("users.", "backup.", "schools.", "settings.")) and \
                needed in custom_role_permissions(db, current_user):
            return current_user
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to perform this action. Administrator role required.",
    )


def require_cashier_or_admin(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """
    Operational write guard. The exact module permission for the
    request was already enforced by the R1 matrix in get_current_user
    (Cashier = fees/store-sell only, custom roles = their grants);
    this guard additionally keeps read-only Viewer accounts (without a
    custom write grant) out of every write endpoint.
    """
    if current_user.role == "Viewer":
        from backend.app.core.permissions import has_any_write_permission
        if not has_any_write_permission(db, current_user):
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
