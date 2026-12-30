"""Super Admin centre: platform payments and support tickets.

These rows belong to the platform owner (Quantum AI), not to a
school's own fee data. school_id names the school the row is about;
only the super-admin endpoints read or write them.
"""
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from backend.app.core.money import Money
from backend.app.db.session import Base

PAYMENT_METHODS = ("Cash", "Bank transfer", "JazzCash", "EasyPaisa", "Other")
TICKET_PRIORITIES = ("Low", "Normal", "High", "Urgent")
TICKET_STATUSES = ("Open", "In progress", "Waiting for school", "Resolved", "Closed")
LEAD_STATUSES = ("New", "Contacted", "Interested", "Converted", "Not interested")


def _now():
    return datetime.now(timezone.utc)


class PlatformPayment(Base):
    """Manual ledger: a school paid Quantum AI (setup / yearly plan)."""

    __tablename__ = "platform_payments"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    school_id = Column(Integer, ForeignKey("schools.id"), nullable=False, index=True)
    amount = Column(Money, nullable=False)
    method = Column(String(30), nullable=False, default="Cash")
    plan = Column(String(20), nullable=True)
    period_start = Column(DateTime, nullable=True)
    period_end = Column(DateTime, nullable=True)
    reference = Column(String(120), nullable=True)
    note = Column(Text, nullable=True)
    recorded_by = Column(String(120), nullable=False, default="super-admin")
    created_at = Column(DateTime, default=_now, nullable=False, index=True)


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    school_id = Column(Integer, ForeignKey("schools.id"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    details = Column(Text, nullable=True)
    priority = Column(String(20), nullable=False, default="Normal", index=True)
    status = Column(String(30), nullable=False, default="Open", index=True)
    resolution_note = Column(Text, nullable=True)
    created_by = Column(String(120), nullable=False, default="super-admin")
    created_at = Column(DateTime, default=_now, nullable=False, index=True)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    resolved_at = Column(DateTime, nullable=True)
