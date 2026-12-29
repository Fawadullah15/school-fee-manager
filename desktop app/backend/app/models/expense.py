from datetime import datetime, timezone, date
from backend.app.core.money import Money
from sqlalchemy import Column, Integer, String, Float, Date, DateTime, Boolean, Text, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship

from backend.app.db.session import Base, TenantMixin


class ExpenseCategory(TenantMixin, Base):
    __tablename__ = "expense_categories"
    __table_args__ = (UniqueConstraint(
        "school_id", "name", name="uq_expense_categories_school_name"),)

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, index=True)
    description = Column(String(255), nullable=True)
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

    expenses = relationship("Expense", back_populates="category", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<ExpenseCategory id={self.id} name='{self.name}'>"


class Expense(TenantMixin, Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False, index=True)
    category_id = Column(Integer, ForeignKey("expense_categories.id", ondelete="RESTRICT"), nullable=False, index=True)
    amount = Column(Money, nullable=False)
    expense_date = Column(Date, default=date.today, nullable=False, index=True)
    payment_method = Column(String(50), default="Cash", nullable=False)  # Cash, Bank Transfer, Cheque, Online, Other
    vendor = Column(String(255), nullable=True)
    reference_number = Column(String(100), nullable=True)
    description = Column(Text, nullable=True)
    academic_year_id = Column(Integer, ForeignKey("academic_years.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    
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

    category = relationship("ExpenseCategory", back_populates="expenses")
    academic_year = relationship("AcademicYear")
    creator = relationship("User")

    def __repr__(self):
        return f"<Expense id={self.id} title='{self.title}' amount={self.amount} date={self.expense_date}>"
