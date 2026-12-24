from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    DateTime,
    ForeignKey,
    UniqueConstraint,
)
from backend.app.db.session import Base, TenantMixin


class StudentSibling(TenantMixin, Base):
    """
    Direct student-to-student two-way sibling relationship table.
    Stores normalized pairs (student_id_1 < student_id_2) to ensure
    reflexive two-way relationships without manual family groups.
    """
    __tablename__ = "student_siblings"
    __table_args__ = (
        UniqueConstraint("student_id_1", "student_id_2", name="uq_student_siblings_pair"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id_1 = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_id_2 = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def __repr__(self):
        return f"<StudentSibling id={self.id} student1={self.student_id_1} student2={self.student_id_2}>"
