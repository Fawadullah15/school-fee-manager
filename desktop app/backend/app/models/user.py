from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
    UniqueConstraint,
)
from backend.app.db.session import Base, TenantMixin


class User(TenantMixin, Base):
    """
    SQLAlchemy model representing a staff user in the local school fee management system.
    Supports 3-tier Role-Based Access Control (Administrator, Cashier, Viewer) and PIN authentication.
    """
    __tablename__ = "users"
    __table_args__ = (
        # Usernames are unique per school, not platform-wide: a second
        # school may reuse "admin"/"cashier" (migration 020). Login
        # disambiguates by PIN match + optional school code.
        UniqueConstraint("school_id", "username",
                         name="uq_users_school_username"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(100), nullable=False)
    # 120: self-service demo admins sign in with their email address.
    username = Column(String(120), nullable=False, index=True)
    pin_hash = Column(String(255), nullable=False)
    
    # Role: 'Administrator', 'Cashier', 'Viewer'
    role = Column(String(30), default="Cashier", nullable=False, index=True)
    
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    failed_attempts = Column(Integer, default=0, nullable=False)
    locked_until = Column(DateTime, nullable=True)
    
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    last_login_at = Column(DateTime, nullable=True)

    # TOTP two-factor (Phase 2): secret stored only while pending/enabled;
    # never exported in backups (redacted) and never logged.
    totp_secret = Column(String(64), nullable=True)
    totp_enabled = Column(Boolean, default=False, nullable=False)
    # Phase 3: platform super-admin (manages schools). Default False;
    # first claim via POST /schools/bootstrap-super-admin.
    is_super_admin = Column(Boolean, default=False, server_default='0', nullable=False)
    # Phase 2: set when an admin issues/resets this PIN; the user must
    # choose their own PIN at first sign-in. Existing users default
    # False and are never locked out by the upgrade.
    must_change_pin = Column(Boolean, default=False, server_default='0', nullable=False)

    def __repr__(self):
        return f"<User id={self.id} username='{self.username}' role='{self.role}' active={self.is_active}>"


class RevokedToken(Base):
    """Logout denylist: one row per signed-out session token (by jti hash).

    Tokens are stateless HMAC; without this, logout only cleared the
    browser copy and a copied bearer token stayed valid until expiry.
    Rows are pruned once the token would have expired anyway.
    """
    __tablename__ = "revoked_tokens"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    jti_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=True)
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
