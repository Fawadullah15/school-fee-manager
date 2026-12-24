"""Phase 5: parent engagement models (homework diary + leave applications).

Both tables are tenant-scoped (TenantMixin -> school_id), so the Phase 3
session-level tenancy filter applies: staff and parents only ever see
their own school's rows, and the service layer adds child-level checks
for parents (only their linked children's class homework / leave).
"""
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class HomeworkEntry(TenantMixin, Base):
    """One homework diary entry for a class (optionally one section).

    ``section`` NULL means the homework is for every section of the class.
    Parents see an entry only when a linked child is in that class (and
    section, when set) and the entry is published.
    """

    __tablename__ = "homework_entries"
    __table_args__ = (
        Index("ix_homework_class_date", "class_name", "homework_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True, index=True)
    subject = Column(String(100), nullable=False, index=True)
    title = Column(String(200), nullable=True)
    description = Column(Text, nullable=False)
    homework_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    due_date = Column(String(20), nullable=True)  # YYYY-MM-DD
    is_published = Column(Boolean, default=True, nullable=False, index=True)
    created_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    def __repr__(self):
        return (
            f"<HomeworkEntry id={self.id} class='{self.class_name}' "
            f"subject='{self.subject}' date={self.homework_date} "
            f"school={self.school_id}>"
        )


class LeaveApplication(TenantMixin, Base):
    """A parent's leave request for one linked child.

    Status flow: Pending -> Approved / Rejected (admin decision with an
    optional note), or Pending -> Cancelled (by the parent). Approving
    marks Leave in attendance for every date in the range (see
    phase5_service.decide_leave for the exact behaviour).
    """

    __tablename__ = "leave_applications"
    __table_args__ = (
        Index("ix_leave_student_status", "student_id", "status"),
        Index("ix_leave_parent_status", "parent_account_id", "status"),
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
    start_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    end_date = Column(String(20), nullable=False)  # YYYY-MM-DD
    reason = Column(Text, nullable=False)
    status = Column(
        String(20), default="Pending", nullable=False, index=True
    )  # Pending|Approved|Rejected|Cancelled
    admin_note = Column(Text, nullable=True)
    reviewed_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    def __repr__(self):
        return (
            f"<LeaveApplication id={self.id} student={self.student_id} "
            f"{self.start_date}..{self.end_date} status={self.status} "
            f"school={self.school_id}>"
        )
