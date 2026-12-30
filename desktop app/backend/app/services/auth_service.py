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


        # Fresh DBs created without init_db seeding have no default
        # school row; the admin's school_id FK would fail (500).
        from backend.app.db.tenancy import ensure_default_school
        ensure_default_school(db)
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
        school_code: Optional[str] = None,
    ) -> AuthTokenResponse:
        """
        Validates username & PIN, checks lockouts, and issues session tokens.
        Never reveals whether the username or PIN was the failing component.

        Usernames are unique per school (migration 020), so the same
        username may exist in several schools. Candidates are matched
        by PIN (the parent/teacher/student portal pattern); only when
        username + PIN match more than one school does login ask for
        the school code (slug) with HTTP 409, revealing nothing about
        which schools matched. Failed attempts count only against an
        unambiguous account, so one attacker cannot lock the same
        username in every school.
        """
        clean_username = username.strip().lower()
        candidates = (db.query(User)
                      .filter(User.username == clean_username).all())
        code = (school_code or "").strip().lower()
        if code:
            from backend.app.models.school import School
            school = (db.query(School)
                      .filter(School.slug == code).first())
            candidates = [c for c in candidates
                          if school is not None
                          and c.school_id == school.id]

        now = datetime.now(timezone.utc)
        auth_failed_msg = "Incorrect username or PIN."

        def _locked(u):
            return bool(u.locked_until
                        and u.locked_until.replace(tzinfo=timezone.utc) > now)

        matched = [c for c in candidates
                   if not _locked(c) and verify_pin(pin, c.pin_hash)]

        if len(matched) > 1:
            audit_service.log_event(
                db=db, action="LOGIN_FAILED", module="AUTH",
                username=clean_username,
                details="Login matched multiple schools; school code "
                        "requested.",
                status="FAILED", ip_address=ip_address)
            raise AppException(
                "This username and PIN match more than one school. "
                "Please enter your school code to sign in.",
                status_code=409)

        if not matched:
            if not candidates:
                verify_pin_dummy(pin)  # timing: don't reveal existence
            if len(candidates) == 1:
                user = candidates[0]
                if _locked(user):
                    remaining_mins = int(
                        (user.locked_until.replace(tzinfo=timezone.utc)
                         - now).total_seconds() // 60) + 1
                    audit_service.log_event(
                        db=db, action="LOGIN_LOCKED_ATTEMPT", module="AUTH",
                        username=clean_username,
                        details=f"Login attempt while account is locked "
                                f"for {remaining_mins} more minutes.",
                        status="FAILED", user_id=user.id,
                        ip_address=ip_address)
                    raise AppException(
                        f"Account temporarily locked due to multiple "
                        f"failed attempts. Please try again in "
                        f"{remaining_mins} minutes.",
                        status_code=403)
                if not user.is_active and verify_pin(pin, user.pin_hash):
                    audit_service.log_event(
                        db=db, action="LOGIN_FAILED", module="AUTH",
                        username=clean_username,
                        details="Login attempt on disabled staff account.",
                        status="FAILED", user_id=user.id,
                        ip_address=ip_address)
                    raise AppException(
                        "This staff account has been disabled. Please "
                        "contact the administrator.", status_code=403)
                user.failed_attempts = (user.failed_attempts or 0) + 1
                if user.failed_attempts >= 5:
                    user.locked_until = now + timedelta(minutes=5)
                    details = ("Account temporarily locked for 5 minutes "
                               "after 5 consecutive failed PIN attempts.")
                else:
                    details = (f"Invalid PIN entered (Attempt "
                               f"{user.failed_attempts} of 5).")
                db.commit()
                audit_service.log_event(
                    db=db, action="LOGIN_FAILED", module="AUTH",
                    username=clean_username, details=details,
                    status="FAILED", user_id=user.id,
                    ip_address=ip_address)
            else:
                audit_service.log_event(
                    db=db, action="LOGIN_FAILED", module="AUTH",
                    username=clean_username,
                    details="Login attempt with incorrect credentials.",
                    status="FAILED", ip_address=ip_address)
            raise AppException(auth_failed_msg, status_code=401)

        user = matched[0]
        if not user.is_active:
            audit_service.log_event(
                db=db, action="LOGIN_FAILED", module="AUTH",
                username=clean_username,
                details="Login attempt on disabled staff account.",
                status="FAILED", user_id=user.id, ip_address=ip_address)
            raise AppException(
                "This staff account has been disabled. Please contact "
                "the administrator.", status_code=403)

        # Self-service demo expiry: only is_demo tenants, never real
        # schools, never super-admins.
        if not getattr(user, "is_super_admin", False):
            from backend.app.models.school import School
            from backend.app.services.demo_registration_service import demo_expired
            _school = (db.query(School)
                       .filter(School.id == (user.school_id or 1)).first())
            if demo_expired(_school):
                raise AppException(
                    "Your 14-day demo has ended. Message Quantum AI on "
                    "WhatsApp to continue with your school account.",
                    status_code=403)
            if _school is not None and not _school.is_active:
                raise AppException(
                    "This school account is suspended. Please contact "
                    "Quantum AI support.", status_code=403)

        # TOTP two-factor (Phase 2): required only when enabled.
        if getattr(user, "totp_enabled", False):
            from backend.app.services import totp_service
            if not totp_service.verify_and_consume(db, user, totp_code):
                user.failed_attempts = (user.failed_attempts or 0) + 1
                if user.failed_attempts >= 5:
                    user.locked_until = now + timedelta(minutes=5)
                db.commit()
                audit_service.log_event(
                    db=db, action="LOGIN_FAILED", module="AUTH",
                    username=clean_username,
                    details="Two-factor code missing or incorrect.",
                    status="FAILED", user_id=user.id,
                    ip_address=ip_address)
                raise AppException(
                    "Two-factor code required or incorrect. Enter the "
                    "6-digit code from your authenticator app.",
                    status_code=401)

        # Transparent upgrade: legacy PBKDF2 -> Argon2id on login.
        if pin_needs_rehash(user.pin_hash):
            user.pin_hash = hash_pin(pin)
        user.failed_attempts = 0
        user.locked_until = None
        user.last_login_at = now
        db.commit()
        db.refresh(user)

        audit_service.log_event(
            db=db, action="LOGIN_SUCCESS", module="AUTH",
            username=clean_username,
            details=f"Staff user '{user.name}' ({user.role}) signed in "
                    f"successfully.",
            status="SUCCESS", user_id=user.id, ip_address=ip_address)

        token = create_access_token({"sub": user.username, "typ": "staff", "role": user.role, "uid": user.id, "school_id": user.school_id, "pv": pin_version(user.pin_hash)})
        return AuthTokenResponse(
            access_token=token,
            token_type="bearer",
            user=UserResponse.model_validate(user),
            must_change_pin=bool(getattr(user, "must_change_pin", False)),
        )

    @staticmethod
    def change_pin(db: Session, user: User, current_pin: str,
                   new_pin: str, confirm_pin: str,
                   ip_address: Optional[str] = None) -> AuthTokenResponse:
        """Self-service PIN change (forced first-login change + voluntary).

        Verifies the current PIN, requires a new 6-12 digit PIN
        different from the current one, clears ``must_change_pin`` and
        returns a fresh token (the PIN-version claim changes, so every
        earlier token stops working).
        """
        if new_pin != confirm_pin:
            raise AppException("PIN and Confirmation PIN do not match.",
                               status_code=400)
        if not new_pin.isdigit() or not (6 <= len(new_pin) <= 12):
            raise AppException(
                "New PIN must be 6 to 12 digits.", status_code=400)
        if not verify_pin(current_pin, user.pin_hash):
            raise AppException("Current PIN is incorrect.",
                               status_code=401)
        if new_pin == current_pin:
            raise AppException(
                "Choose a different PIN from the one issued to you.",
                status_code=400)
        user.pin_hash = hash_pin(new_pin)
        user.must_change_pin = False
        user.failed_attempts = 0
        user.locked_until = None
        db.commit()
        db.refresh(user)
        audit_service.log_event(
            db=db, action="PIN_CHANGED", module="AUTH",
            username=user.username,
            details="Staff user changed their own PIN.",
            status="SUCCESS", user_id=user.id, ip_address=ip_address)
        token = create_access_token({"sub": user.username, "typ": "staff", "role": user.role, "uid": user.id, "school_id": user.school_id, "pv": pin_version(user.pin_hash)})
        return AuthTokenResponse(
            access_token=token, token_type="bearer",
            user=UserResponse.model_validate(user),
            must_change_pin=False)


auth_service = AuthService()
