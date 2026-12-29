"""Phase 6C: library + inventory models.

All tables are tenant-scoped (TenantMixin -> school_id). Endpoints also
filter explicitly by the active school, so isolation holds even before
this module is registered in db/base.py (integration step).
Dates are YYYY-MM-DD strings, matching Phase 4/5 convention.
"""
from datetime import datetime, timezone
from backend.app.core.money import Money

from sqlalchemy import (Boolean, Column, DateTime, Float, ForeignKey, Index,
                        Integer, String, Text)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class LibraryBook(TenantMixin, Base):
    __tablename__ = "library_books"
    __table_args__ = (Index("ix_lib_book_school_title", "school_id", "title"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    title = Column(String(300), nullable=False, index=True)
    author = Column(String(200), nullable=True)
    isbn = Column(String(32), nullable=True, index=True)
    category = Column(String(100), nullable=True, index=True)
    publisher = Column(String(200), nullable=True)
    shelf_location = Column(String(100), nullable=True)
    total_copies = Column(Integer, nullable=False, default=1)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class LibraryMember(TenantMixin, Base):
    __tablename__ = "library_members"
    __table_args__ = (Index("ix_lib_member_school_type", "school_id", "member_type"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    member_type = Column(String(20), nullable=False, index=True)  # student|staff
    name = Column(String(200), nullable=False)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"),
                        nullable=True, index=True)
    staff_ref = Column(String(100), nullable=True)  # staff code/name ref
    class_name = Column(String(50), nullable=True)
    phone = Column(String(30), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class LibraryIssue(TenantMixin, Base):
    __tablename__ = "library_issues"
    __table_args__ = (Index("ix_lib_issue_book_status", "book_id", "status"),
                      Index("ix_lib_issue_member_status", "member_id", "status"),
                      Index("ix_lib_issue_due", "due_date", "status"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    book_id = Column(Integer, ForeignKey("library_books.id", ondelete="CASCADE"),
                     nullable=False, index=True)
    member_id = Column(Integer, ForeignKey("library_members.id", ondelete="CASCADE"),
                       nullable=False, index=True)
    issue_date = Column(String(20), nullable=False)
    due_date = Column(String(20), nullable=False, index=True)
    return_date = Column(String(20), nullable=True)
    status = Column(String(20), nullable=False, default="Issued", index=True)  # Issued|Returned
    fine_per_day = Column(Money, nullable=False, default=10)
    overdue_days = Column(Integer, nullable=False, default=0)
    fine_amount = Column(Money, nullable=False, default=0)
    fine_paid = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)
    issued_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class InventoryCategory(TenantMixin, Base):
    __tablename__ = "inventory_categories"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(150), nullable=False, index=True)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class InventorySupplier(TenantMixin, Base):
    __tablename__ = "inventory_suppliers"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    phone = Column(String(30), nullable=True)
    email = Column(String(200), nullable=True)
    address = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class InventoryItem(TenantMixin, Base):
    __tablename__ = "inventory_items"
    __table_args__ = (Index("ix_inv_item_school_name", "school_id", "name"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    sku = Column(String(64), nullable=True, index=True)
    category_id = Column(Integer, ForeignKey("inventory_categories.id", ondelete="SET NULL"),
                         nullable=True, index=True)
    supplier_id = Column(Integer, ForeignKey("inventory_suppliers.id", ondelete="SET NULL"),
                         nullable=True, index=True)
    unit = Column(String(30), nullable=False, default="pcs")
    unit_price = Column(Money, nullable=False, default=0)   # cost price
    sale_price = Column(Money, nullable=False, default=0)
    stock_quantity = Column(Integer, nullable=False, default=0)
    reorder_level = Column(Integer, nullable=False, default=5)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class InventoryMovement(TenantMixin, Base):
    """Stock ledger row. quantity is always positive; direction comes from
    movement_type (receive +, issue/sell -). resulting_stock is the running
    stock after this movement; stock can never go negative (endpoint rule)."""
    __tablename__ = "inventory_movements"
    __table_args__ = (Index("ix_inv_mov_item_date", "item_id", "movement_date"),
                      Index("ix_inv_mov_type", "movement_type"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="CASCADE"),
                     nullable=False, index=True)
    movement_type = Column(String(20), nullable=False, index=True)  # receive|issue|sell
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Money, nullable=False, default=0)
    total_amount = Column(Money, nullable=False, default=0)
    resulting_stock = Column(Integer, nullable=False, default=0)
    movement_date = Column(String(20), nullable=False, index=True)
    reference = Column(String(200), nullable=True)  # invoice / issued-to / buyer
    notes = Column(Text, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
