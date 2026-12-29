import logging
from typing import List, Optional
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from backend.app.models.user import User
from backend.app.schemas.user import UserCreate, UserUpdate, UserResponse
from backend.app.core.security import hash_pin
from backend.app.services.audit_service import audit_service
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)


class UserService:
    @staticmethod
    def _guard_super_admin(target, actor):
        """A school admin must not reset/demote/disable the platform
        super-admin (that would be a full platform takeover)."""
        if getattr(target, "is_super_admin", False) and not (
                actor is not None and getattr(actor, "is_super_admin", False)):
            raise AppException(
                "Only the super administrator can change that account.",
                status_code=403)

    """
    Staff management service handling user creation, username uniqueness, role assignments,
    account status toggling, and administrative PIN resets.
    """

    @staticmethod
    def list_users(
        db: Session,
        search: Optional[str] = None,
        role: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> List[UserResponse]:
        query = db.query(User).order_by(User.id.asc())

        if search:
            q = f"%{search.strip().lower()}%"
            query = query.filter((User.name.ilike(q)) | (User.username.ilike(q)))
        if role and role != "All":
            query = query.filter(User.role == role)
        if is_active is not None:
            query = query.filter(User.is_active == is_active)

        users = query.all()
        return [UserResponse.model_validate(u) for u in users]

    @staticmethod
    def get_user_by_id(db: Session, user_id: int) -> User:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise AppException("Staff account not found.", status_code=404)
        return user

    @staticmethod
    def create_user(
        db: Session,
        data: UserCreate,
        created_by: str = "Administrator",
    ) -> UserResponse:
        clean_username = data.username.strip().lower()

        # Uniqueness check, per school (migration 020): the tenant
        # filter scopes this to the active school; be explicit anyway.
        from backend.app.db.tenancy import active_tenant
        tenant = active_tenant(db)
        q = db.query(User).filter(User.username == clean_username)
        if tenant is not None:
            q = q.filter(User.school_id == tenant)
        existing = q.first()
        if existing:
            raise AppException("That username is already in use.", status_code=400)

        user = User(
            name=data.name.strip(),
            username=clean_username,
            pin_hash=hash_pin(data.pin),
            must_change_pin=True,
            role=data.role,
            is_active=True,
            created_at=datetime.now(timezone.utc),
            updated_at=datetime.now(timezone.utc),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        audit_service.log_event(
            db=db,
            action="USER_CREATED",
            module="STAFF",
            username=created_by,
            details=f"Created staff account '{user.username}' with role '{user.role}'.",
            status="SUCCESS",
            user_id=user.id,
        )

        return UserResponse.model_validate(user)

    @staticmethod
    def update_user(
        db: Session,
        user_id: int,
        data: UserUpdate,
        updated_by: str = "Administrator",
        actor=None,
    ) -> UserResponse:
        user = UserService.get_user_by_id(db, user_id)
        UserService._guard_super_admin(user, actor)

        changes = []
        if data.name is not None and data.name.strip() != user.name:
            changes.append(f"Name changed to '{data.name.strip()}'")
            user.name = data.name.strip()

        if data.role is not None and data.role != user.role:
            # Prevent demoting the last active administrator
            if user.role == "Administrator" and data.role != "Administrator":
                admin_count = db.query(User).filter(User.role == "Administrator", User.is_active == True).count()
                if admin_count <= 1:
                    raise AppException("Cannot change role: System requires at least one active Administrator.", status_code=400)

            changes.append(f"Role changed from '{user.role}' to '{data.role}'")
            user.role = data.role

        if data.is_active is not None and data.is_active != user.is_active:
            # Prevent disabling the last active administrator
            if not data.is_active and user.role == "Administrator":
                admin_count = db.query(User).filter(User.role == "Administrator", User.is_active == True).count()
                if admin_count <= 1:
                    raise AppException("Cannot disable the last active Administrator account.", status_code=400)

            status_str = "Enabled" if data.is_active else "Disabled"
            changes.append(f"Account {status_str}")
            user.is_active = data.is_active

        user.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(user)

        if changes:
            audit_service.log_event(
                db=db,
                action="USER_UPDATED",
                module="STAFF",
                username=updated_by,
                details=f"Updated staff '{user.username}': {'; '.join(changes)}",
                status="SUCCESS",
                user_id=user.id,
            )

        return UserResponse.model_validate(user)

    @staticmethod
    def reset_pin(
        db: Session,
        user_id: int,
        new_pin: str,
        confirm_pin: str,
        reset_by: str = "Administrator",
        actor=None,
    ) -> UserResponse:
        if new_pin != confirm_pin:
            raise AppException("PIN and Confirmation PIN do not match.", status_code=400)

        user = UserService.get_user_by_id(db, user_id)
        UserService._guard_super_admin(user, actor)
        user.pin_hash = hash_pin(new_pin)
        user.must_change_pin = True
        user.failed_attempts = 0
        user.locked_until = None
        user.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(user)

        audit_service.log_event(
            db=db,
            action="PIN_RESET",
            module="STAFF",
            username=reset_by,
            details=f"Reset PIN and unlocked account for staff '{user.username}'.",
            status="SUCCESS",
            user_id=user.id,
        )

        return UserResponse.model_validate(user)


user_service = UserService()
