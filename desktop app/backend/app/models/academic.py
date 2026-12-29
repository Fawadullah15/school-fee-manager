from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, Date, DateTime, ForeignKey, UniqueConstraint, Text
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin


class SchoolClass(TenantMixin, Base):
    """
    Model representing a school class/grade (e.g. Nursery, Grade-1, Class 8, O-Levels).
    """
    __tablename__ = "school_classes"
    # Per-school unique: a second school may also have "Grade 1".
    __table_args__ = (UniqueConstraint(
        "school_id", "name", name="uq_school_classes_school_name"),)

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(100), index=True, nullable=False)
    description = Column(String(255), nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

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

    sections = relationship(
        "SchoolSection",
        back_populates="school_class",
        cascade="all, delete-orphan",
        order_by="SchoolSection.display_order",
    )

    def __repr__(self):
        return f"<SchoolClass id={self.id} name='{self.name}'>"


class SchoolSection(TenantMixin, Base):
    """
    Model representing a section under a class (e.g. Jasmine, Rose, Section-A, Blue).
    """
    __tablename__ = "school_sections"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    class_id = Column(Integer, ForeignKey("school_classes.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    capacity = Column(Integer, default=40, nullable=False)
    display_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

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

    school_class = relationship("SchoolClass", back_populates="sections")

    def __repr__(self):
        return f"<SchoolSection id={self.id} class_id={self.class_id} name='{self.name}'>"


class AcademicYear(TenantMixin, Base):
    """
    Model representing an Academic Year session (e.g. 2024-25, 2025-26, 2026-27).
    Only one academic year should be flagged as is_current=True at a given time.
    """
    __tablename__ = "academic_years"
    __table_args__ = (UniqueConstraint(
        "school_id", "name", name="uq_academic_years_school_name"),)

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(50), index=True, nullable=False)
    start_date = Column(Date, nullable=True)
    end_date = Column(Date, nullable=True)
    is_current = Column(Boolean, default=False, nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    description = Column(String(255), nullable=True)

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

    enrollments = relationship(
        "StudentEnrollment",
        back_populates="academic_year",
        cascade="all, delete-orphan",
    )

    def __repr__(self):
        return f"<AcademicYear id={self.id} name='{self.name}' is_current={self.is_current}>"


class StudentEnrollment(TenantMixin, Base):
    """
    Model representing a student's enrollment record for a specific academic year and class/section.
    Ensures full historical tracking across grades without modifying the permanent Student record.
    """
    __tablename__ = "student_enrollments"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    academic_year_id = Column(Integer, ForeignKey("academic_years.id", ondelete="RESTRICT"), nullable=False, index=True)
    
    class_name = Column(String(100), nullable=False, index=True)
    section = Column(String(50), nullable=True)
    roll_number = Column(String(50), nullable=True)
    
    # Status: 'Active', 'Promoted', 'Repeated', 'Left', 'Graduated', 'Withdrawn'
    status = Column(String(50), default="Active", nullable=False, index=True)
    
    # Lineage tracking
    promoted_from_enrollment_id = Column(Integer, ForeignKey("student_enrollments.id", ondelete="SET NULL"), nullable=True)
    promoted_to_enrollment_id = Column(Integer, ForeignKey("student_enrollments.id", ondelete="SET NULL"), nullable=True)
    promotion_date = Column(Date, nullable=True)
    remarks = Column(Text, nullable=True)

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

    student = relationship("Student", back_populates="enrollments")
    academic_year = relationship("AcademicYear", back_populates="enrollments")

    __table_args__ = (
        UniqueConstraint("student_id", "academic_year_id", name="uq_student_academic_year"),
    )

    def __repr__(self):
        return f"<StudentEnrollment id={self.id} student_id={self.student_id} year_id={self.academic_year_id} class='{self.class_name}' status='{self.status}'>"
