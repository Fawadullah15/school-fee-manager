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
    Index,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin


class Payment(TenantMixin, Base):
    """
    SQLAlchemy model representing a payment transaction collected from a student/guardian.
    """
    __tablename__ = "payments"
    __table_args__ = (
        Index("ix_payments_student_date", "student_id", "payment_date"),
        UniqueConstraint("school_id", "receipt_number",
                         name="uq_payments_school_receipt"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    receipt_number = Column(String(50), index=True, nullable=False)  # e.g. "PAY-2026-00001"
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    payment_date = Column(String(20), nullable=False, index=True)  # ISO Date YYYY-MM-DD
    amount = Column(Money, nullable=False)                         # Total amount collected in PKR (> 0)
    
    # Method: 'Cash', 'Bank Transfer', 'Online Transfer', 'Cheque', 'Other'
    payment_method = Column(String(30), default="Cash", nullable=False, index=True)
    reference_number = Column(String(100), nullable=True)          # e.g. Bank slip #, transaction ref, cheque #
    notes = Column(Text, nullable=True)                            # Optional administrative notes
    
    # Controlled Reversal Support
    is_reversed = Column(Boolean, default=False, nullable=False, index=True)
    reversed_at = Column(DateTime, nullable=True)
    reversal_reason = Column(Text, nullable=True)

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
    allocations = relationship(
        "PaymentAllocation",
        back_populates="payment",
        cascade="all, delete-orphan",
        lazy="joined",
    )

    def __repr__(self):
        return f"<Payment id={self.id} receipt='{self.receipt_number}' student_id={self.student_id} amount={self.amount}>"


class PaymentAllocation(TenantMixin, Base):
    """
    SQLAlchemy model representing the allocation of a Payment amount
    against a specific MonthlyFee voucher record.
    """
    __tablename__ = "payment_allocations"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    payment_id = Column(
        Integer,
        ForeignKey("payments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    monthly_fee_id = Column(
        Integer,
        ForeignKey("monthly_fees.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    allocated_amount = Column(Money, nullable=False)  # Amount allocated to this voucher (> 0)

    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    # Relationships
    payment = relationship("Payment", back_populates="allocations")
    monthly_fee = relationship("MonthlyFee", lazy="joined")

class ReceiptSequence(Base):
    """
    Dedicated monotonic sequence counter table for payment receipts.
    Ensures that once a receipt number is generated, the sequence only moves forward
    and is never rolled back or reused, even if payments are deleted, reversed, or database is restored.
    """
    __tablename__ = "receipt_sequences"

    series = Column(String(50), primary_key=True, index=True)  # e.g. "REC-2026-A1B2C3D4" or "default"
    last_sequence = Column(Integer, default=0, nullable=False)
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def __repr__(self):
        return f"<ReceiptSequence series='{self.series}' last_sequence={self.last_sequence}>"

