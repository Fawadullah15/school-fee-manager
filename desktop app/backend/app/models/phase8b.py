"""Phase 8B models: academic sessions/holidays, student categories/groups/
documents, chapters/topics, departments/job letters, exam date sheet,
bank challan settings, reminder schedule rules/logs.

All tenant-scoped (TenantMixin -> school_id); endpoints also filter
explicitly by active school. Dates are YYYY-MM-DD strings (Phase 4-7 style).
Money is Numeric(12,2) PKR (Decimal). No existing table is altered.
"""
from datetime import datetime, timezone
from backend.app.core.money import Money

from sqlalchemy import (Boolean, Column, DateTime, Float, ForeignKey, Index,
                        Integer, String, Text, UniqueConstraint)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class _Ts:
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


# ---------------- Academic session / holidays ----------------
class AcademicSession(TenantMixin, _Ts, Base):
    __tablename__ = "academic_sessions"
    __table_args__ = (UniqueConstraint("school_id", "name",
                                       name="uq_academic_session_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(80), nullable=False, index=True)   # e.g. 2026-27
    start_date = Column(String(20), nullable=False)
    end_date = Column(String(20), nullable=False)
    # Python weekday numbers, Mon=0 .. Sun=6, comma separated. Default Sat+Sun.
    weekend_days = Column(String(20), nullable=False, default="5,6")
    is_current = Column(Boolean, default=False, nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    description = Column(Text, nullable=True)


class Holiday(TenantMixin, _Ts, Base):
    __tablename__ = "holidays"
    __table_args__ = (Index("ix_holiday_school_dates", "school_id",
                            "start_date", "end_date"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    session_id = Column(Integer, ForeignKey("academic_sessions.id",
                                            ondelete="SET NULL"),
                        nullable=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    start_date = Column(String(20), nullable=False, index=True)
    end_date = Column(String(20), nullable=False)
    holiday_type = Column(String(30), nullable=False, default="school")
    # public|school|vacation|exam_break|other
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


# ---------------- Student categories / groups / documents ----------------
class StudentCategory(TenantMixin, _Ts, Base):
    """e.g. Orphan, Staff Child, Merit, Special Needs. Informational tag;
    it never changes a fee by itself (concessions stay in their module)."""
    __tablename__ = "student_categories"
    __table_args__ = (UniqueConstraint("school_id", "name",
                                       name="uq_student_category_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    description = Column(Text, nullable=True)
    color = Column(String(20), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class StudentCategoryMember(TenantMixin, Base):
    __tablename__ = "student_category_members"
    __table_args__ = (UniqueConstraint("category_id", "student_id",
                                       name="uq_category_student"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    category_id = Column(Integer, ForeignKey("student_categories.id",
                                             ondelete="CASCADE"),
                         nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    note = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)


class StudentGroup(TenantMixin, _Ts, Base):
    """Ad-hoc group: house, club, transport batch, remedial group..."""
    __tablename__ = "student_groups"
    __table_args__ = (UniqueConstraint("school_id", "name",
                                       name="uq_student_group_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    group_type = Column(String(40), nullable=True, index=True)
    class_name = Column(String(50), nullable=True, index=True)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class StudentGroupMember(TenantMixin, Base):
    __tablename__ = "student_group_members"
    __table_args__ = (UniqueConstraint("group_id", "student_id",
                                       name="uq_group_student"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    group_id = Column(Integer, ForeignKey("student_groups.id",
                                          ondelete="CASCADE"),
                      nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    role = Column(String(60), nullable=True)   # e.g. Captain, Member
    created_at = Column(DateTime, default=_now, nullable=False)


class StudentDocument(TenantMixin, _Ts, Base):
    """Document record for a student. file_url is a link/reference staff
    keep (drive link or file-room path); this module does not upload files."""
    __tablename__ = "student_documents"
    __table_args__ = (Index("ix_student_doc_student", "school_id", "student_id"),
                      Index("ix_student_doc_expiry", "school_id", "expiry_date"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    document_type = Column(String(60), nullable=False, index=True)
    # b_form|birth_certificate|father_cnic|mother_cnic|photo|previous_result|
    # school_leaving|medical|other
    title = Column(String(200), nullable=False)
    reference_number = Column(String(100), nullable=True, index=True)
    file_url = Column(String(1000), nullable=True)
    issued_date = Column(String(20), nullable=True)
    expiry_date = Column(String(20), nullable=True, index=True)
    status = Column(String(20), nullable=False, default="received", index=True)
    # pending|received|verified|rejected
    notes = Column(Text, nullable=True)


# ---------------- Chapters / topics per subject ----------------
class SubjectChapter(TenantMixin, _Ts, Base):
    __tablename__ = "subject_chapters"
    __table_args__ = (Index("ix_chapter_class_subject", "school_id",
                            "class_name", "subject"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    subject = Column(String(100), nullable=False, index=True)
    chapter_number = Column(Integer, nullable=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class ChapterTopic(TenantMixin, _Ts, Base):
    __tablename__ = "chapter_topics"
    __table_args__ = (Index("ix_topic_chapter_order", "chapter_id",
                            "display_order"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    chapter_id = Column(Integer, ForeignKey("subject_chapters.id",
                                            ondelete="CASCADE"),
                        nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    status = Column(String(20), nullable=False, default="planned", index=True)
    # planned|in_progress|completed|skipped
    planned_date = Column(String(20), nullable=True)
    taught_date = Column(String(20), nullable=True)


# ---------------- Departments / job letters ----------------
class Department(TenantMixin, _Ts, Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("school_id", "name",
                                       name="uq_department_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    code = Column(String(20), nullable=True, index=True)
    head_staff_id = Column(Integer, ForeignKey("staff_members.id",
                                               ondelete="SET NULL"),
                           nullable=True, index=True)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class JobLetter(TenantMixin, _Ts, Base):
    """Appointment / offer / experience letter. Employee fields are snapshots
    so the issued letter stays correct even if the staff record changes."""
    __tablename__ = "job_letters"
    __table_args__ = (Index("ix_job_letter_school_date", "school_id", "issue_date"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    staff_id = Column(Integer, ForeignKey("staff_members.id",
                                          ondelete="SET NULL"),
                      nullable=True, index=True)
    department_id = Column(Integer, ForeignKey("departments.id",
                                               ondelete="SET NULL"),
                           nullable=True, index=True)
    employee_name = Column(String(150), nullable=False)
    designation = Column(String(100), nullable=False)
    letter_type = Column(String(30), nullable=False, default="appointment")
    # appointment|offer|experience|confirmation
    joining_date = Column(String(20), nullable=True)
    salary = Column(Money, nullable=True)          # monthly PKR, optional
    probation_months = Column(Integer, nullable=True)
    issue_date = Column(String(20), nullable=False)
    reference_number = Column(String(60), nullable=True, index=True)
    body = Column(Text, nullable=True)             # override; else generated
    status = Column(String(20), nullable=False, default="draft", index=True)
    # draft|issued


# ---------------- Exam date sheet ----------------
class DateSheetEntry(TenantMixin, _Ts, Base):
    __tablename__ = "date_sheet_entries"
    __table_args__ = (Index("ix_datesheet_class_date", "school_id",
                            "class_name", "exam_date"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    exam_term_id = Column(Integer, ForeignKey("exam_terms.id",
                                              ondelete="SET NULL"),
                          nullable=True, index=True)
    exam_name = Column(String(150), nullable=False, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    subject = Column(String(120), nullable=False)
    exam_date = Column(String(20), nullable=False, index=True)
    start_time = Column(String(10), nullable=True)   # HH:MM
    end_time = Column(String(10), nullable=True)
    room = Column(String(60), nullable=True)
    max_marks = Column(Float, nullable=True)
    notes = Column(String(300), nullable=True)


# ---------------- Bank challan settings ----------------
class ChallanSetting(TenantMixin, _Ts, Base):
    """One row per school: bank details printed on fee challans."""
    __tablename__ = "challan_settings"
    __table_args__ = (UniqueConstraint("school_id", name="uq_challan_setting_school"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    bank_name = Column(String(150), nullable=True)
    branch_name = Column(String(150), nullable=True)
    account_title = Column(String(200), nullable=True)
    account_number = Column(String(60), nullable=True)
    iban = Column(String(60), nullable=True)
    instructions = Column(Text, nullable=True)
    late_fee_note = Column(String(300), nullable=True)
    show_bank_copy = Column(Boolean, default=True, nullable=False)


# ---------------- Reminder schedule ----------------
class ReminderRule(TenantMixin, _Ts, Base):
    """When fee reminders fall due. Sending stays manual via WhatsApp
    deep-links (zero cost); staff tap, send in WhatsApp, mark sent."""
    __tablename__ = "reminder_rules"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(120), nullable=False)
    trigger_type = Column(String(20), nullable=False, default="before_due")
    # before_due|on_due|after_due
    offset_days = Column(Integer, nullable=False, default=3)
    channel = Column(String(20), nullable=False, default="whatsapp")
    send_time = Column(String(10), nullable=True)    # HH:MM, advisory
    min_balance = Column(Money, nullable=False, default=1)
    message_template = Column(Text, nullable=True)   # {student_name} etc.
    is_active = Column(Boolean, default=True, nullable=False, index=True)


class ReminderLog(TenantMixin, Base):
    __tablename__ = "reminder_logs"
    __table_args__ = (Index("ix_reminder_log_fee", "school_id", "monthly_fee_id"),
                      Index("ix_reminder_log_date", "school_id", "sent_date"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    rule_id = Column(Integer, ForeignKey("reminder_rules.id",
                                         ondelete="SET NULL"),
                     nullable=True, index=True)
    monthly_fee_id = Column(Integer, ForeignKey("monthly_fees.id",
                                                ondelete="CASCADE"),
                            nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    channel = Column(String(20), nullable=False, default="whatsapp")
    sent_date = Column(String(20), nullable=False, index=True)
    sent_by_user_id = Column(Integer, ForeignKey("users.id",
                                                 ondelete="SET NULL"),
                             nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
