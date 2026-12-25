"""Phase 8A models: homework submissions/evaluation, staff birthdays,
in-app notifications centre, PWA push subscriptions.

All tables tenant-scoped (TenantMixin -> school_id); endpoints also filter
explicitly by active school. Dates are YYYY-MM-DD strings (Phase 4-7 style).

Notes on existing data reused (no shared-file edits):
* Homework itself is Phase 5 ``homework_entries``; a submission is one row
  per (homework entry, student) -- resubmission updates that row and bumps
  ``attempt_count`` instead of creating duplicates.
* Students already carry ``date_of_birth``; staff (``staff_members``) do
  not, so ``StaffBirthday`` stores it in a new tenant-scoped side table
  rather than altering the Phase 4C table.
* Notifications are the in-app centre (source of truth). Push is only a
  wake-up copy: ``PushSubscription`` stores the browser subscription so a
  future sender can deliver it; nothing here sends or charges anything.
"""
from datetime import datetime, timezone

from sqlalchemy import (Boolean, Column, DateTime, Float, ForeignKey, Index,
                        Integer, String, Text, UniqueConstraint)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class _Ts:
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


# ---------------- Homework submission / evaluation ----------------
class HomeworkSubmission(TenantMixin, _Ts, Base):
    """One student's submission for one homework diary entry.

    Status flow: submitted -> evaluated (marks/remarks set by staff or a
    scoped teacher) or submitted -> returned (sent back; the student or
    parent may resubmit, which returns it to ``submitted``). ``is_late``
    is computed against the entry's due_date at (re)submission time.
    """

    __tablename__ = "homework_submissions"
    __table_args__ = (
        UniqueConstraint("homework_entry_id", "student_id",
                         name="uq_hw_submission_entry_student"),
        Index("ix_hw_sub_school_status", "school_id", "status"),
        Index("ix_hw_sub_student", "student_id", "status"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    homework_entry_id = Column(
        Integer, ForeignKey("homework_entries.id", ondelete="CASCADE"),
        nullable=False, index=True)
    student_id = Column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False, index=True)
    # Who handed it in: parent | student | staff (recorded on behalf)
    submitted_by_type = Column(String(20), nullable=False, default="parent")
    parent_account_id = Column(
        Integer, ForeignKey("parent_accounts.id", ondelete="SET NULL"),
        nullable=True, index=True)
    student_account_id = Column(
        Integer, ForeignKey("student_accounts.id", ondelete="SET NULL"),
        nullable=True, index=True)
    submission_text = Column(Text, nullable=True)
    file_url = Column(String(1000), nullable=True)   # http/https or /path link
    file_name = Column(String(300), nullable=True)
    status = Column(String(20), nullable=False, default="submitted", index=True)
    # submitted | evaluated | returned
    is_late = Column(Boolean, default=False, nullable=False)
    attempt_count = Column(Integer, nullable=False, default=1)
    submitted_at = Column(DateTime, default=_now, nullable=False)
    # Evaluation (staff user, or teacher portal account -- exactly one set)
    marks_obtained = Column(Float, nullable=True)
    total_marks = Column(Float, nullable=True)
    remarks = Column(Text, nullable=True)
    evaluated_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    evaluated_by_teacher_id = Column(
        Integer, ForeignKey("teacher_accounts.id", ondelete="SET NULL"),
        nullable=True)
    evaluated_at = Column(DateTime, nullable=True)


# ---------------- Staff birthdays ----------------
class StaffBirthday(TenantMixin, _Ts, Base):
    """Date of birth for a staff member (students already have one)."""

    __tablename__ = "staff_birthdays"
    __table_args__ = (
        UniqueConstraint("school_id", "staff_member_id",
                         name="uq_staff_birthday_school_staff"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    staff_member_id = Column(
        Integer, ForeignKey("staff_members.id", ondelete="CASCADE"),
        nullable=False, index=True)
    date_of_birth = Column(String(20), nullable=False)  # YYYY-MM-DD
    # When False the year/age is never shown, only day + month.
    show_year = Column(Boolean, default=True, nullable=False)


# ---------------- In-app notifications centre ----------------
class AppNotification(TenantMixin, _Ts, Base):
    """One in-app notification.

    ``audience``: staff | parent | student | teacher | all.
    Targeting, narrowest wins in the visibility check:
    * ``recipient_id`` set  -> only that account (users.id for staff,
      parent_accounts.id, students.id for student, teacher_accounts.id).
    * else ``class_name`` set -> that class (and section when set), for
      parent/student/teacher audiences; staff see staff/all rows school-wide.
    * else -> whole audience in the school.
    ``dedupe_key`` makes generators idempotent per school (e.g.
    ``fee:123:2026-12-25``); NULL rows (manual creates) never dedupe.
    """

    __tablename__ = "app_notifications"
    __table_args__ = (
        UniqueConstraint("school_id", "dedupe_key",
                         name="uq_app_notif_school_dedupe"),
        Index("ix_app_notif_school_audience", "school_id", "audience", "id"),
        Index("ix_app_notif_recipient", "audience", "recipient_id"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    audience = Column(String(20), nullable=False, index=True)
    recipient_id = Column(Integer, nullable=True, index=True)
    class_name = Column(String(50), nullable=True, index=True)
    section = Column(String(20), nullable=True)
    category = Column(String(30), nullable=False, default="general", index=True)
    # general | fee | absence | exam | homework | birthday | notice
    title = Column(String(300), nullable=False)
    body = Column(Text, nullable=True)
    link_url = Column(String(1000), nullable=True)  # in-app path or http(s)
    related_type = Column(String(50), nullable=True)  # monthly_fee|attendance|...
    related_id = Column(Integer, nullable=True)
    dedupe_key = Column(String(200), nullable=True)
    expires_on = Column(String(20), nullable=True)  # YYYY-MM-DD, hidden after
    created_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class NotificationRead(TenantMixin, Base):
    """Per-reader read state, so one broadcast row can be read by each
    recipient independently. reader_id uses the same id space as
    AppNotification.recipient_id for that reader_type."""

    __tablename__ = "notification_reads"
    __table_args__ = (
        UniqueConstraint("notification_id", "reader_type", "reader_id",
                         name="uq_notif_read_once"),
        Index("ix_notif_read_reader", "reader_type", "reader_id"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    notification_id = Column(
        Integer, ForeignKey("app_notifications.id", ondelete="CASCADE"),
        nullable=False, index=True)
    reader_type = Column(String(20), nullable=False)  # staff|parent|student|teacher
    reader_id = Column(Integer, nullable=False)
    read_at = Column(DateTime, default=_now, nullable=False)


# ---------------- PWA push subscriptions (storage only) ----------------
class PushSubscription(TenantMixin, _Ts, Base):
    """A browser Web Push subscription, stored for a future free sender.

    ``endpoint`` is the push-service URL issued by the browser;
    ``endpoint_hash`` (SHA-256) is the unique key because endpoints are
    long. ``p256dh``/``auth`` are the subscription's public key material
    needed to encrypt a payload (RFC 8291) -- they are not passwords, but
    they are still never returned by the API (masked listing only).
    """

    __tablename__ = "push_subscriptions"
    __table_args__ = (
        UniqueConstraint("school_id", "endpoint_hash",
                         name="uq_push_sub_school_endpoint"),
        Index("ix_push_sub_owner", "owner_type", "owner_id", "is_active"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    owner_type = Column(String(20), nullable=False, index=True)
    # staff (users.id) | parent (parent_accounts.id) |
    # student (students.id) | teacher (teacher_accounts.id)
    owner_id = Column(Integer, nullable=False, index=True)
    endpoint = Column(Text, nullable=False)
    endpoint_hash = Column(String(64), nullable=False, index=True)
    p256dh = Column(String(500), nullable=False)
    auth = Column(String(200), nullable=False)
    user_agent = Column(String(300), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    last_seen_at = Column(DateTime, default=_now, nullable=False)
