"""Phase 7A: teacher/student portals, custom roles, login log, IP filter.

Teacher and student accounts are separate from staff ``users`` and from
``parent_accounts`` (same pattern as Phase 4 parent portal): each carries
``school_id`` via TenantMixin, a PBKDF2 PIN hash (never plaintext), lockout
counters, and a link to exactly one ``staff_members`` / ``students`` row.
Tokens use typ='teacher'/'student' with sub='teacher:<id>'/'student:<id>'
so they can never resolve as a staff user (staff lookup is by username).

Custom roles are additive permission sets assigned to staff users; the
built-in Administrator/Cashier/Viewer role stays authoritative for the
existing guards. LoginAttemptLog is tenant-scoped when the school is
known; ``school_id`` is nullable here (overriding TenantMixin) so a failed
login for an unknown identifier can still be recorded without inventing a
school. IP filtering is OFF by default (no setting row = disabled).
"""
import json
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean, Column, DateTime, ForeignKey, Integer, String, Text,
    UniqueConstraint,
)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class _PortalAccountMixin:
    username = Column(String(80), nullable=False, index=True)
    pin_hash = Column(String(255), nullable=False)
    must_change_pin = Column(Boolean, default=False, server_default="0", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    failed_attempts = Column(Integer, default=0, nullable=False)
    locked_until = Column(DateTime, nullable=True)
    last_login_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class TeacherAccount(_PortalAccountMixin, TenantMixin, Base):
    __tablename__ = "teacher_accounts"
    __table_args__ = (
        UniqueConstraint("school_id", "username", name="uq_teacher_school_username"),
        UniqueConstraint("school_id", "staff_member_id", name="uq_teacher_school_staff"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    staff_member_id = Column(
        Integer, ForeignKey("staff_members.id", ondelete="CASCADE"),
        nullable=False, index=True)


class StudentAccount(_PortalAccountMixin, TenantMixin, Base):
    __tablename__ = "student_accounts"
    __table_args__ = (
        UniqueConstraint("school_id", "username", name="uq_student_school_username"),
        UniqueConstraint("school_id", "student_id", name="uq_student_school_student"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False, index=True)


class TeacherClassAssignment(TenantMixin, Base):
    """Explicit teacher scope: this teacher may view/mark this class.

    Unioned with timetable-derived classes (TimetableEntry.teacher_name
    matching the staff member's name) in the endpoint layer.
    """
    __tablename__ = "teacher_class_assignments"
    __table_args__ = (
        UniqueConstraint("teacher_account_id", "class_name", "section",
                         "subject", name="uq_teacher_class_assignment"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    teacher_account_id = Column(
        Integer, ForeignKey("teacher_accounts.id", ondelete="CASCADE"),
        nullable=False, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    subject = Column(String(100), nullable=True)
    is_class_teacher = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)


class CustomRole(TenantMixin, Base):
    __tablename__ = "custom_roles"
    __table_args__ = (
        UniqueConstraint("school_id", "name", name="uq_custom_role_school_name"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(80), nullable=False, index=True)
    description = Column(Text, nullable=True)
    # JSON list of permission keys from PERMISSION_CATALOG (endpoint layer).
    permissions_json = Column(Text, default="[]", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    @property
    def permissions(self):
        try:
            value = json.loads(self.permissions_json or "[]")
            return value if isinstance(value, list) else []
        except (TypeError, ValueError):
            return []

    @permissions.setter
    def permissions(self, value):
        self.permissions_json = json.dumps(sorted(set(value or [])))


class UserCustomRole(TenantMixin, Base):
    __tablename__ = "user_custom_roles"
    __table_args__ = (
        UniqueConstraint("user_id", "custom_role_id", name="uq_user_custom_role"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),
                     nullable=False, index=True)
    custom_role_id = Column(
        Integer, ForeignKey("custom_roles.id", ondelete="CASCADE"),
        nullable=False, index=True)
    assigned_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)


class LoginAttemptLog(TenantMixin, Base):
    __tablename__ = "login_attempt_logs"
    # Nullable override: unknown-identifier failures have no known school.
    school_id = Column(Integer, ForeignKey("schools.id"), nullable=True,
                       index=True)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    # staff | teacher | student | parent | unknown
    actor_type = Column(String(20), nullable=False, index=True)
    identifier = Column(String(120), nullable=True, index=True)
    account_id = Column(Integer, nullable=True, index=True)
    success = Column(Boolean, default=False, nullable=False, index=True)
    # ok | bad_credentials | locked | disabled | ip_blocked | ambiguous
    reason = Column(String(40), nullable=True, index=True)
    ip_address = Column(String(64), nullable=True, index=True)
    user_agent = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False, index=True)


class IpFilterSetting(TenantMixin, Base):
    """One row per school; absence of a row means the filter is OFF."""
    __tablename__ = "ip_filter_settings"
    __table_args__ = (
        UniqueConstraint("school_id", name="uq_ip_filter_setting_school"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    enabled = Column(Boolean, default=False, nullable=False)
    # allowlist: only listed IPs may sign in. blocklist: listed IPs denied.
    mode = Column(String(20), default="blocklist", nullable=False)
    updated_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class IpAccessRule(TenantMixin, Base):
    __tablename__ = "ip_access_rules"
    __table_args__ = (
        UniqueConstraint("school_id", "list_type", "cidr",
                         name="uq_ip_rule_school_type_cidr"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    list_type = Column(String(10), nullable=False, index=True)  # allow|block
    cidr = Column(String(64), nullable=False)  # single IP or CIDR network
    note = Column(String(200), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
