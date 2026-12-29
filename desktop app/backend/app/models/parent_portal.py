"""Phase 4: parent portal + notices models.

Parent/guardian accounts are separate from staff users. A school admin
creates the account (phone + school-generated PIN, shown once) and links
it to that guardian's children. Every row carries ``school_id`` via
TenantMixin, so the session-level tenancy filter applies exactly as it
does for staff data: a parent in School A can never see School B rows,
and child-level checks in the service layer ensure a parent only ever
sees their own linked children.
"""
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class ParentAccount(TenantMixin, Base):
    __tablename__ = "parent_accounts"
    __table_args__ = (
        UniqueConstraint("school_id", "phone", name="uq_parent_school_phone"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(150), nullable=False)
    # Normalized phone (digits, local format e.g. 03xxxxxxxxx)
    phone = Column(String(30), nullable=False, index=True)
    pin_hash = Column(String(255), nullable=False)
    must_change_pin = Column(Boolean, default=False, server_default="0", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    failed_attempts = Column(Integer, default=0, nullable=False)
    locked_until = Column(DateTime, nullable=True)
    last_login_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    def __repr__(self):
        return f"<ParentAccount id={self.id} phone='{self.phone}' school={self.school_id}>"


class ParentStudentLink(TenantMixin, Base):
    __tablename__ = "parent_student_links"
    __table_args__ = (
        UniqueConstraint(
            "parent_account_id", "student_id", name="uq_parent_student_link"
        ),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    parent_account_id = Column(
        Integer,
        ForeignKey("parent_accounts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    relationship = Column(String(50), nullable=True)  # Father/Mother/Guardian
    created_at = Column(DateTime, default=_now, nullable=False)


class Notice(TenantMixin, Base):
    __tablename__ = "notices"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    # Audience: 'school' (everyone) or 'class' (one class_name)
    audience = Column(String(20), default="school", nullable=False, index=True)
    class_name = Column(String(50), nullable=True, index=True)
    # Optional section within class_name (teacher section notices);
    # None = whole class / school.
    section = Column(String(20), nullable=True, index=True)
    is_published = Column(Boolean, default=True, nullable=False, index=True)
    published_at = Column(DateTime, default=_now, nullable=False)
    expires_at = Column(DateTime, nullable=True)
    created_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    def __repr__(self):
        return f"<Notice id={self.id} audience='{self.audience}' school={self.school_id}>"
