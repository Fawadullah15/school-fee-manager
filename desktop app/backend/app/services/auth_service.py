import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, Tuple
from sqlalchemy.orm import Session

from backend.app.models.user import User
from backend.app.schemas.user import (
    UserResponse,
    AuthTokenResponse,
    SetupStatusResponse,
)
from backend.app.core.security import (
    verify_pin,
    verify_pin_dummy,
    hash_pin,
    pin_needs_rehash,
    pin_version,
    create_access_token,
)
from backend.app.services.audit_service import audit_service
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)


class AuthService:
    """
    PIN authentication, first-run bootstrap, and failed login throttling service.
    """

    @staticmethod
    def get_setup_status(db: Session) -> SetupStatusResponse:
        admin_count = (
            db.query(User)
            .filter(User.role.in_(["Administrator", "Admin"]))
            .count()
        )
        total = db.query(User).count()
        return SetupStatusResponse(
            is_initialized=admin_count > 0,
            total_users=total,
        )

    @staticmethod
    def bootstrap_first_admin(
        db: Session,
        name: str,
        username: str,
        pin: str,
        ip_address: Optional[str] = None,
    ) -> AuthTokenResponse:
        """
        Creates the very first Administrator account on initial system launch.
        """
        # Bootstrap is first-run only: if ANY account exists (including a
        # disabled administrator) an unauthenticated caller must never be
        # able to mint a fresh admin. Recovery is via an existing admin
        # or direct database access by the owner.
        if db.query(User).count() > 0:
            raise AppException("System is already initialized with an administrator account.", status_code=400)


        clean_username = username.strip().lower()
        admin_user = User(
            name=name.strip(),
            username=clean_username,
            pin_hash=hash_pin(pin),
            role="Administrator",
            is_active=True,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
            last_login_at=datetime.now(timezone.utc),
        )
        db.add(admin_user)
        db.commit()
        db.refresh(admin_user)

        audit_service.log_event(
            db=db,
            action="BOOTSTRAP_ADMIN_CREATED",
            module="AUTH",
            username=clean_username,
            details=f"Initial administrator account '{clean_username}' bootstrapped.",
            status="SUCCESS",
            user_id=admin_user.id,
            ip_address=ip_address,
        )

        token = create_access_token({"sub": admin_user.username, "typ": "staff", "role": admin_user.role, "uid": admin_user.id, "school_id": admin_user.school_id, "pv": pin_version(admin_user.pin_hash)})
        return AuthTokenResponse(
            access_token=token,
            token_type="bearer",
            user=UserResponse.model_validate(admin_user),
        )

    @staticmethod
    def authenticate(
        db: Session,
        username: str,
        pin: str,
        ip_address: Optional[str] = None,
        totp_code: Optional[str] = None,
    ) -> AuthTokenResponse:
        """
        Validates username & PIN, checks lockouts, and issues session tokens.
        Never reveals whether the username or PIN was the failing component.
        """
        clean_username = username.strip().lower()
        user = db.query(User).filter(User.username == clean_username).first()

        now = datetime.now(timezone.utc)

        # Generic error message to prevent username enumeration
        auth_failed_msg = "Incorrect username or PIN."

        if not user:
            verify_pin_dummy(pin)  # timing: don't reveal username exists
            audit_service.log_event(
                db=db,
                action="LOGIN_FAILED",
                module="AUTH",
                username=clean_username,
                details="Login attempt with non-existent username.",
                status="FAILED",
                ip_address=ip_address,
            )
            raise AppException(auth_failed_msg, status_code=401)

        # Check account disabled
        if not user.is_active:
            audit_service.log_event(
                db=db,
                action="LOGIN_FAILED",
                module="AUTH",
                username=clean_username,
                details="Login attempt on disabled staff account.",
                status="FAILED",
                user_id=user.id,
                ip_address=ip_address,
            )
            raise AppException("This staff account has been disabled. Please contact the administrator.", status_code=403)

        # Check account temporary lockout
        if user.locked_until and user.locked_until.replace(tzinfo=timezone.utc) > now:
            remaining_mins = int((user.locked_until.replace(tzinfo=timezone.utc) - now).total_seconds() // 60) + 1
            audit_service.log_event(
                db=db,
                action="LOGIN_LOCKED_ATTEMPT",
                module="AUTH",
                username=clean_username,
                details=f"Login attempt while account is locked for {remaining_mins} more minutes.",
                status="FAILED",
                user_id=user.id,
                ip_address=ip_address,
            )
            raise AppException(
                f"Account temporarily locked due to multiple failed attempts. Please try again in {remaining_mins} minutes.",
                status_code=403,
            )

        # Verify PIN
        if not verify_pin(pin, user.pin_hash):
            user.failed_attempts += 1
            if user.failed_attempts >= 5:
                user.locked_until = now + timedelta(minutes=5)
                details = "Account temporarily locked for 5 minutes after 5 consecutive failed PIN attempts."
            else:
                details = f"Invalid PIN entered (Attempt {user.failed_attempts} of 5)."

            db.commit()

            audit_service.log_event(
                db=db,
                action="LOGIN_FAILED",
                module="AUTH",
                username=clean_username,
                details=details,
                status="FAILED",
                user_id=user.id,
                ip_address=ip_address,
            )
            raise AppException(auth_failed_msg, status_code=401)

        # TOTP two-factor (Phase 2): required only when enabled for this user.
        if getattr(user, "totp_enabled", False):
            from backend.app.services import totp_service
            if not totp_service.verify_and_consume(db, user, totp_code):
                user.failed_attempts += 1
                if user.failed_attempts >= 5:
                    user.locked_until = now + timedelta(minutes=5)
                db.commit()
                audit_service.log_event(
                    db=db,
                    action="LOGIN_FAILED",
                    module="AUTH",
                    username=clean_username,
                    details="Two-factor code missing or incorrect.",
                    status="FAILED",
                    user_id=user.id,
                    ip_address=ip_address,
                )
                raise AppException(
                    "Two-factor code required or incorrect. Enter the 6-digit "
                    "code from your authenticator app.",
                    status_code=401,
                )

        # Transparent upgrade: legacy PBKDF2 -> Argon2id on successful login
        if pin_needs_rehash(user.pin_hash):
            user.pin_hash = hash_pin(pin)
        # Reset failed attempts on successful login
        user.failed_attempts = 0
        user.locked_until = None
        user.last_login_at = now
        db.commit()
        db.refresh(user)

        audit_service.log_event(
            db=db,
            action="LOGIN_SUCCESS",
            module="AUTH",
            username=clean_username,
            details=f"Staff user '{user.name}' ({user.role}) signed in successfully.",
            status="SUCCESS",
            user_id=user.id,
            ip_address=ip_address,
        )

        token = create_access_token({"sub": user.username, "typ": "staff", "role": user.role, "uid": user.id, "school_id": user.school_id, "pv": pin_version(user.pin_hash)})
        return AuthTokenResponse(
            access_token=token,
            token_type="bearer",
            user=UserResponse.model_validate(user),
        )


auth_service = AuthService()
