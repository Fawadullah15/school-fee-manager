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
    Index,
)
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin


class FeeGenerationBatch(TenantMixin, Base):
    """
    SQLAlchemy model representing an execution batch of monthly fee generation
    for audit tracking, reporting, and rollback reference.
    """
    __tablename__ = "fee_generation_batches"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    billing_year = Column(Integer, nullable=False, index=True)
    billing_month = Column(Integer, nullable=False, index=True)
    billing_period = Column(String(50), nullable=False)  # e.g. "September 2026"
    target_class = Column(String(50), nullable=False, default="All")  # "All" or specific class
    
    students_eligible = Column(Integer, default=0, nullable=False)
    fees_generated = Column(Integer, default=0, nullable=False)
    already_existed = Column(Integer, default=0, nullable=False)
    exceptions_count = Column(Integer, default=0, nullable=False)
    
    total_current_amount = Column(Money, default=0, nullable=False)
    total_arrears_amount = Column(Money, default=0, nullable=False)
    total_due_amount = Column(Money, default=0, nullable=False)
    
    status = Column(String(30), default="Completed", nullable=False)
    remarks = Column(Text, nullable=True)

    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships
    monthly_fees = relationship("MonthlyFee", back_populates="batch")

    def __repr__(self):
        return f"<FeeGenerationBatch id={self.id} period='{self.billing_period}' generated={self.fees_generated}>"


class MonthlyFee(TenantMixin, Base):
    """
    SQLAlchemy model representing an actual generated monthly fee record/voucher
    for a specific student and billing period.
    Contains snapshot values of current charges, previous arrears, and total payable.
    """
    __tablename__ = "monthly_fees"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    billing_year = Column(Integer, nullable=False, index=True)
    billing_month = Column(Integer, nullable=False, index=True)
    billing_period = Column(String(50), nullable=False, index=True)  # e.g. "September 2026"
    
    class_name = Column(String(50), nullable=False)  # Snapshot of student's class at generation
    due_date = Column(String(20), nullable=True)      # ISO Date YYYY-MM-DD
    
    # Financial Snapshots
    current_amount = Column(Money, default=0, nullable=False)    # Sum of itemized fee heads for current month
    previous_arrears = Column(Money, default=0, nullable=False)  # Unpaid balance from prior months
    late_fee = Column(Money, default=0, nullable=False)          # Accrued late fee / penalty
    total_due = Column(Money, default=0, nullable=False)         # current_amount + previous_arrears + late_fee
    paid_amount = Column(Money, default=0, nullable=False)       # Recorded payments
    
    # Penalty Waiver
    is_penalty_waived = Column(Boolean, default=False, nullable=False) # Penalty waived by authorized staff
    waived_late_fee = Column(Money, default=0, nullable=False)      # Amount of penalty waived
    penalty_waived_reason = Column(String(255), nullable=True)        # Waiver explanation
    penalty_waived_by = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    penalty_waived_at = Column(DateTime, nullable=True)

    # Status: 'Unpaid', 'Partially Paid', 'Paid', 'Cancelled'
    status = Column(String(30), default="Unpaid", nullable=False, index=True)
    
    batch_id = Column(
        Integer,
        ForeignKey("fee_generation_batches.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    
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

    # Database-level constraint: exactly one monthly fee record per student per billing cycle
    __table_args__ = (
        UniqueConstraint("student_id", "billing_year", "billing_month", name="uq_student_billing_month"),
        Index("ix_monthly_fees_student_period_status", "student_id", "billing_year", "billing_month", "status"),
    )

    # Relationships
    student = relationship("Student", lazy="joined")
    batch = relationship("FeeGenerationBatch", back_populates="monthly_fees")
    items = relationship(
        "MonthlyFeeItem",
        back_populates="monthly_fee",
        cascade="all, delete-orphan",
        lazy="joined",
    )

    @property
    def remaining_balance(self) -> float:
        """Outstanding unpaid amount on this fee voucher"""
        return max(0.0, self.total_due - self.paid_amount)

    def __repr__(self):
        return f"<MonthlyFee id={self.id} student_id={self.student_id} period='{self.billing_period}' total={self.total_due}>"


class MonthlyFeeItem(TenantMixin, Base):
    """
    SQLAlchemy model representing an itemized snapshot row inside a MonthlyFee voucher
    (e.g. Tuition Fee: Base Rs. 5000, Concession Rs. 1000, Final Rs. 4000).
    """
    __tablename__ = "monthly_fee_items"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    monthly_fee_id = Column(
        Integer,
        ForeignKey("monthly_fees.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    fee_head_id = Column(
        Integer,
        ForeignKey("fee_heads.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    
    head_name = Column(String(100), nullable=False)   # Snapshot of Fee Head name at generation
    fee_type = Column(String(30), nullable=False)     # Snapshot: Recurring, One-Time, Optional
    
    amount = Column(Money, default=0, nullable=False)            # Base class structure amount
    concession_amount = Column(Money, default=0, nullable=False) # Discount amount applied
    final_amount = Column(Money, default=0, nullable=False)      # Payable: amount - concession_amount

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
    monthly_fee = relationship("MonthlyFee", back_populates="items")
    fee_head = relationship("FeeHead", lazy="joined")

    def __repr__(self):
        return f"<MonthlyFeeItem id={self.id} head='{self.head_name}' final={self.final_amount}>"
