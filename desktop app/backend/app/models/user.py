from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
)
from backend.app.db.session import Base, TenantMixin


class User(TenantMixin, Base):
    """
    SQLAlchemy model representing a staff user in the local school fee management system.
    Supports 3-tier Role-Based Access Control (Administrator, Cashier, Viewer) and PIN authentication.
    """
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(100), nullable=False)
    username = Column(String(50), unique=True, nullable=False, index=True)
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

    def __repr__(self):
        return f"<User id={self.id} username='{self.username}' role='{self.role}' active={self.is_active}>"
