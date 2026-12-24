"""Phase 3: School (tenant) model for multi-school tenancy."""
from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text

from backend.app.db.session import Base

DEFAULT_SCHOOL_ID = 1
PLAN_TIERS = ("Trial", "Basic", "Pro")


class School(Base):
    __tablename__ = "schools"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=False)
    slug = Column(String(80), unique=True, nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)

    # Licensing/pricing control (Phase 3). Enforcement only applies when
    # LICENSE_AUTH_ENABLED=true; by default the gate is OFF and the app
    # stays open (Fawad's decision). No prices are stored or shown.
    plan = Column(String(20), default="Trial", nullable=False)
    plan_expires_at = Column(DateTime, nullable=True)

    # Per-school branding basics
    logo_url = Column(String(500), nullable=True)
    primary_color = Column(String(20), nullable=True)
    contact_phone = Column(String(30), nullable=True)
    address = Column(Text, nullable=True)

    created_at = Column(
        DateTime, default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def __repr__(self):
        return f"<School id={self.id} slug='{self.slug}' plan='{self.plan}'>"
