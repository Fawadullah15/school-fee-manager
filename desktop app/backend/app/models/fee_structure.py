from datetime import datetime, timezone
from backend.app.core.money import Money
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Text,
    DateTime,
    Boolean,
    ForeignKey,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin


class FeeHead(TenantMixin, Base):
    """
    SQLAlchemy model representing a configurable fee category (e.g. Tuition Fee,
    Admission Fee, Exam Fee, Transport, Computer Fee, Lab Charges).
    """
    __tablename__ = "fee_heads"
    __table_args__ = (UniqueConstraint(
        "school_id", "name", name="uq_fee_heads_school_name"),)

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(100), index=True, nullable=False)
    description = Column(Text, nullable=True)
    
    # Fee Type: 'Recurring' (monthly), 'One-Time' (admission/reg), 'Optional' (transport/activity)
    fee_type = Column(String(30), default="Recurring", nullable=False, index=True)
    
    default_amount = Column(Money, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    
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

    # Relationships
    structure_items = relationship("FeeStructureItem", back_populates="fee_head")
    concessions = relationship("StudentConcession", back_populates="fee_head")

    def __repr__(self):
        return f"<FeeHead id={self.id} name={self.name} type={self.fee_type} default_amount={self.default_amount}>"


class FeeStructure(TenantMixin, Base):
    """
    SQLAlchemy model representing a class-wise fee schedule template
    for a specific academic period (e.g. Class 5 Standard Fee 2026-2027).
    """
    __tablename__ = "fee_structures"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    class_name = Column(String(50), index=True, nullable=False)
    name = Column(String(150), nullable=False)
    effective_from = Column(String(20), nullable=False)  # ISO Date YYYY-MM-DD
    effective_to = Column(String(20), nullable=True)     # ISO Date YYYY-MM-DD
    is_active = Column(Boolean, default=True, nullable=False, index=True)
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

    # Relational Items
    items = relationship(
        "FeeStructureItem",
        back_populates="fee_structure",
        cascade="all, delete-orphan",
        lazy="joined",
    )

    @property
    def total_recurring_amount(self) -> float:
        """Sum of recurring fee heads in this structure"""
        return sum(
            item.amount
            for item in self.items
            if item.fee_head and item.fee_head.fee_type == "Recurring"
        )

    @property
    def total_structure_amount(self) -> float:
        """Sum of all configured fee heads in this structure"""
        return sum(item.amount for item in self.items)

    def __repr__(self):
        return f"<FeeStructure id={self.id} class_name={self.class_name} name={self.name}>"


class FeeStructureItem(TenantMixin, Base):
    """
    SQLAlchemy model representing an individual fee head amount configured
    within a Class Fee Structure (e.g. Class 5 -> Tuition Fee = Rs. 5,000).
    """
    __tablename__ = "fee_structure_items"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    fee_structure_id = Column(
        Integer,
        ForeignKey("fee_structures.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    fee_head_id = Column(
        Integer,
        ForeignKey("fee_heads.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    amount = Column(Money, default=0, nullable=False)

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

    # Relationships
    fee_structure = relationship("FeeStructure", back_populates="items")
    fee_head = relationship("FeeHead", back_populates="structure_items", lazy="joined")

    def __repr__(self):
        return f"<FeeStructureItem id={self.id} head_id={self.fee_head_id} amount={self.amount}>"


class StudentConcession(TenantMixin, Base):
    """
    SQLAlchemy model representing an individual student concession/scholarship rule
    applied to a specific fee head (e.g. Ali Khan -> 20% concession on Tuition Fee).
    """
    __tablename__ = "student_concessions"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    fee_head_id = Column(
        Integer,
        ForeignKey("fee_heads.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    
    # Concession Type: 'Fixed Amount' (e.g. Rs. 500) or 'Percentage' (e.g. 20%)
    concession_type = Column(String(20), default="Percentage", nullable=False)
    value = Column(Float, nullable=False)  # Numeric amount or percentage
    
    effective_from = Column(String(20), nullable=False)  # ISO Date YYYY-MM-DD
    effective_to = Column(String(20), nullable=True)     # ISO Date YYYY-MM-DD
    reason = Column(Text, nullable=True)                 # e.g. Sibling discount, Teacher child
    is_active = Column(Boolean, default=True, nullable=False, index=True)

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

    # Relationships
    student = relationship("Student", lazy="joined")
    fee_head = relationship("FeeHead", back_populates="concessions", lazy="joined")

    def __repr__(self):
        return f"<StudentConcession id={self.id} student_id={self.student_id} type={self.concession_type} value={self.value}>"
