from datetime import datetime, timezone
from backend.app.core.money import Money
from sqlalchemy import Column, Integer, String, Float, Text, DateTime, ForeignKey, Index, UniqueConstraint, desc
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin
from backend.app.models.academic import StudentEnrollment



class Student(TenantMixin, Base):
    """
    SQLAlchemy model representing a school student record.
    Acts as the foundational entity for fee allocations, monthly billing vouchers,
    payment collections, and SMS notification reminders.
    """
    __tablename__ = "students"
    __table_args__ = (
        Index("ix_students_class_status", "class_name", "status"),
        # Admission numbers are per school: two schools may both
        # have a student "ADM-001".
        UniqueConstraint("school_id", "student_id",
                         name="uq_students_school_student_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    
    # Human-friendly unique identifier / Admission number (e.g. ST-001, ADM-1042)
    student_id = Column(String(50), index=True, nullable=False)
    
    # Personal Identification
    first_name = Column(String(100), nullable=False)
    last_name = Column(String(100), nullable=True, default="")
    father_name = Column(String(150), nullable=False)
    
    # Contact Details (Stored as String to preserve leading zeros and country codes)
    guardian_phone = Column(String(30), nullable=False)
    emergency_contact = Column(String(30), nullable=True)
    
    # Academic Enrollment
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    admission_date = Column(String(20), nullable=False)  # ISO date string (YYYY-MM-DD)
    
    # Fee Allocation & Discounts
    monthly_fee = Column(Money, default=0, nullable=False)
    discount = Column(Money, default=0, nullable=False)
    
    # Sibling Concessions
    sibling_concession_type = Column(String(20), default="None", nullable=False)  # 'None', 'Fixed Amount', 'Percentage'
    sibling_concession_value = Column(Float, default=0.0, nullable=False)

    # Status: Strictly 'Active', 'Left', or 'Graduated'
    status = Column(String(20), default="Active", nullable=False, index=True)

    # Archival detail & timestamp — populated when status is 'Left' or 'Graduated'
    archive_reason = Column(String(20), nullable=True)
    archived_at = Column(DateTime, nullable=True)

    
    # Optional Demographics
    gender = Column(String(20), nullable=True)
    date_of_birth = Column(String(20), nullable=True)
    address = Column(Text, nullable=True)
    remarks = Column(Text, nullable=True)
    
    # Audit Timestamps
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
        back_populates="student",
        cascade="all, delete-orphan",
        order_by="desc(StudentEnrollment.id)",
    )



    @property
    def full_name(self) -> str:
        first = self.first_name or ""
        last = self.last_name or ""
        return f"{first} {last}".strip() or f"Student #{self.id}"

    @property
    def net_fee(self) -> float:
        m = self.monthly_fee if self.monthly_fee is not None else 0.0
        d = self.discount if self.discount is not None else 0.0
        return max(0.0, float(m) - float(d))

    def __repr__(self):
        return f"<Student id={self.id} student_id={self.student_id} name={self.full_name}>"


