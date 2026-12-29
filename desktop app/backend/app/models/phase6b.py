"""Phase 6B: study material, staff attendance, QR attendance, exam reports.

Tables (all tenant-scoped via TenantMixin -> school_id, so the Phase 3
session-level tenancy filter applies; the endpoints additionally scope
every query by school_id explicitly):

* ``study_material_entries``  - syllabus / notes / links per class+subject,
  with a parent/student visibility flag.
* ``staff_attendance_records``- one row per staff member per day.
* ``student_qr_codes``        - one active printable QR code per student;
  scanning it marks daily attendance Present (see endpoints/phase6b.py).
* ``exam_seat_plans`` + ``exam_seat_assignments``
                              - generated exam seating (rooms/rows/seats).
* ``exam_attendance_records`` - per term/subject/date exam attendance.

Tabulation sheet and merit list are computed from the existing
``exam_terms`` / ``exam_subjects`` / ``exam_marks`` tables
(models/attendance_exams.py); they need no new tables.

Integration: import these models in app/db/base.py and add a migration
(see the Phase 6B report); until then the test module creates the tables
with ``Base.metadata.create_all``.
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
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class StudyMaterialEntry(TenantMixin, Base):
    """One study-material / syllabus entry for a class and subject.

    ``section`` NULL means every section of the class. Parents (and, via
    the parent portal, students) only see entries with
    ``is_parent_visible`` true for a linked child's class/section.
    ``file_url`` is an external link (http/https only, enforced by the
    endpoint); there is no file upload in this phase.
    """

    __tablename__ = "study_material_entries"
    __table_args__ = (
        Index("ix_study_material_class_subject", "class_name", "subject"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True, index=True)
    subject = Column(String(100), nullable=False, index=True)
    chapter = Column(String(150), nullable=True, index=True)
    title = Column(String(250), nullable=False)
    description = Column(Text, nullable=True)
    # Syllabus|Notes|Worksheet|Video|Link|Other (validated in endpoint)
    material_type = Column(String(30), default="Notes", nullable=False)
    file_url = Column(String(1000), nullable=True)
    is_parent_visible = Column(Boolean, default=True, nullable=False, index=True)
    sort_order = Column(Integer, default=0, nullable=False)
    created_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    def __repr__(self):
        return (
            f"<StudyMaterialEntry id={self.id} class='{self.class_name}' "
            f"subject='{self.subject}' title='{self.title}' "
            f"school={self.school_id}>"
        )


class StaffAttendanceRecord(TenantMixin, Base):
    """Daily attendance for one staff member (staff_members table)."""

    __tablename__ = "staff_attendance_records"
    __table_args__ = (
        UniqueConstraint(
            "staff_id", "attendance_date", name="uq_staff_attendance_day"
        ),
        Index("ix_staff_attendance_date", "attendance_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    staff_id = Column(
        Integer,
        ForeignKey("staff_members.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    attendance_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    # Present|Absent|Leave|Late|Half Day (validated in endpoint)
    status = Column(String(20), default="Present", nullable=False)
    check_in_time = Column(String(10), nullable=True)  # HH:MM
    check_out_time = Column(String(10), nullable=True)  # HH:MM
    remarks = Column(Text, nullable=True)
    marked_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    staff = relationship("StaffMember")

    def __repr__(self):
        return (
            f"<StaffAttendanceRecord staff={self.staff_id} "
            f"date={self.attendance_date} status={self.status} "
            f"school={self.school_id}>"
        )


class StudentQrCode(TenantMixin, Base):
    """Printable QR attendance code for one student.

    ``code`` is a random, typeable token (manual-entry fallback when no
    camera is available). The QR payload printed on the card is
    ``SFMQR1:<code>``. Rotating a code replaces ``code`` in place, which
    immediately invalidates every previously printed card for that
    student. ``is_active`` false blocks scanning without deleting history.
    """

    __tablename__ = "student_qr_codes"
    __table_args__ = (
        UniqueConstraint("student_id", name="uq_student_qr_code_student"),
        UniqueConstraint("school_id", "code",
                         name="uq_student_qr_school_code"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code = Column(String(32), nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    issued_at = Column(DateTime, default=_now, nullable=False)
    last_scanned_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    student = relationship("Student")

    @property
    def payload(self):
        return f"SFMQR1:{self.code}"

    def __repr__(self):
        return (
            f"<StudentQrCode student={self.student_id} "
            f"active={self.is_active} school={self.school_id}>"
        )


class ExamSeatPlan(TenantMixin, Base):
    """A generated exam seating plan for one class (optionally one term)."""

    __tablename__ = "exam_seat_plans"
    __table_args__ = (
        Index("ix_exam_seat_plan_class", "class_name", "exam_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    exam_term_id = Column(
        Integer,
        ForeignKey("exam_terms.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    exam_date = Column(String(20), nullable=True)  # YYYY-MM-DD
    title = Column(String(200), nullable=True)
    total_students = Column(Integer, default=0, nullable=False)
    total_capacity = Column(Integer, default=0, nullable=False)
    created_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    assignments = relationship(
        "ExamSeatAssignment",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="ExamSeatAssignment.room_name, "
                 "ExamSeatAssignment.row_number, "
                 "ExamSeatAssignment.seat_number",
    )

    def __repr__(self):
        return (
            f"<ExamSeatPlan id={self.id} class='{self.class_name}' "
            f"students={self.total_students} school={self.school_id}>"
        )


class ExamSeatAssignment(TenantMixin, Base):
    """One student's seat (room / row / seat) inside a seat plan."""

    __tablename__ = "exam_seat_assignments"
    __table_args__ = (
        UniqueConstraint(
            "seat_plan_id", "student_id", name="uq_exam_seat_plan_student"
        ),
        UniqueConstraint(
            "seat_plan_id", "room_name", "row_number", "seat_number",
            name="uq_exam_seat_plan_seat",
        ),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    seat_plan_id = Column(
        Integer,
        ForeignKey("exam_seat_plans.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    room_name = Column(String(100), nullable=False, index=True)
    row_number = Column(Integer, nullable=False)
    seat_number = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    plan = relationship("ExamSeatPlan", back_populates="assignments")
    student = relationship("Student")

    def __repr__(self):
        return (
            f"<ExamSeatAssignment plan={self.seat_plan_id} "
            f"student={self.student_id} {self.room_name} "
            f"R{self.row_number}S{self.seat_number} school={self.school_id}>"
        )


class ExamAttendanceRecord(TenantMixin, Base):
    """Exam-day attendance for one student, term, subject and date.

    ``subject_name`` is stored alongside the optional ``exam_subject_id``
    so attendance can be marked for a paper that has no ExamSubject row
    yet, and so the unique key works even when the subject row is absent.
    """

    __tablename__ = "exam_attendance_records"
    __table_args__ = (
        UniqueConstraint(
            "exam_term_id", "subject_name", "exam_date", "student_id",
            name="uq_exam_attendance_student_paper",
        ),
        Index(
            "ix_exam_attendance_term_date",
            "exam_term_id", "exam_date",
        ),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    exam_term_id = Column(
        Integer,
        ForeignKey("exam_terms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    exam_subject_id = Column(
        Integer,
        ForeignKey("exam_subjects.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    subject_name = Column(String(120), nullable=False, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    exam_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status = Column(String(20), default="Present", nullable=False)  # Present|Absent
    remarks = Column(Text, nullable=True)
    marked_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    student = relationship("Student")

    def __repr__(self):
        return (
            f"<ExamAttendanceRecord term={self.exam_term_id} "
            f"subject='{self.subject_name}' date={self.exam_date} "
            f"student={self.student_id} status={self.status} "
            f"school={self.school_id}>"
        )
