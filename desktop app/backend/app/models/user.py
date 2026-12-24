from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
)
from backend.app.db.session import Base


class User(Base):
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

    def __repr__(self):
        return f"<User id={self.id} username='{self.username}' role='{self.role}' active={self.is_active}>"
