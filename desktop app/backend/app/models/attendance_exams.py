"""Phase 4B: daily attendance + exams/results models (tenant-scoped)."""
from datetime import datetime, timezone
from sqlalchemy import (Boolean, Column, DateTime, Float, ForeignKey, Index,
                        Integer, String, Text, UniqueConstraint)
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class AttendanceRecord(TenantMixin, Base):
    __tablename__ = "attendance_records"
    __table_args__ = (
        UniqueConstraint("student_id", "attendance_date",
                         name="uq_attendance_student_date"),
        Index("ix_attendance_class_date", "class_name", "attendance_date"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    attendance_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    status = Column(String(20), nullable=False, default="Present")  # Present|Absent|Leave
    remarks = Column(Text, nullable=True)
    marked_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    student = relationship("Student")


class ExamTerm(TenantMixin, Base):
    __tablename__ = "exam_terms"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(120), nullable=False)  # e.g. First Term 2026
    academic_year = Column(String(30), nullable=True)
    start_date = Column(String(20), nullable=True)
    end_date = Column(String(20), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    subjects = relationship("ExamSubject", back_populates="exam_term",
                            cascade="all, delete-orphan")


class ExamSubject(TenantMixin, Base):
    __tablename__ = "exam_subjects"
    __table_args__ = (Index("ix_exam_subject_term_class", "exam_term_id", "class_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True)
    exam_term_id = Column(Integer, ForeignKey("exam_terms.id", ondelete="CASCADE"),
                          nullable=False, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    name = Column(String(120), nullable=False)
    total_marks = Column(Float, nullable=False, default=100.0)
    pass_marks = Column(Float, nullable=False, default=40.0)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    exam_term = relationship("ExamTerm", back_populates="subjects")
    marks = relationship("ExamMark", back_populates="exam_subject",
                         cascade="all, delete-orphan")


class ExamMark(TenantMixin, Base):
    __tablename__ = "exam_marks"
    __table_args__ = (
        UniqueConstraint("exam_subject_id", "student_id",
                         name="uq_exam_mark_subject_student"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True)
    exam_subject_id = Column(Integer, ForeignKey("exam_subjects.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    marks_obtained = Column(Float, nullable=True)
    is_absent = Column(Boolean, default=False, nullable=False)
    remarks = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    exam_subject = relationship("ExamSubject", back_populates="marks")
    student = relationship("Student")
