from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Text,
    DateTime,
    Boolean,
    UniqueConstraint,
)
from backend.app.db.session import Base, TenantMixin


class SMSMessage(TenantMixin, Base):
    """
    SQLAlchemy model representing an SMS message in the local queue / history.
    Completely isolated from core financial tables.
    """
    __tablename__ = "sms_messages"
    __table_args__ = (UniqueConstraint(
        "school_id", "idempotency_key",
        name="uq_sms_messages_school_idempotency"),)

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    recipient = Column(String(30), nullable=False, index=True)      # e.g. "+923001234567"
    message = Column(Text, nullable=False)                         # SMS body content
    
    # Status: 'Pending', 'Sending', 'Sent', 'Failed', 'Cancelled'
    status = Column(String(30), default="Pending", nullable=False, index=True)
    
    # Message Type: 'Test', 'Payment Acknowledgment', 'Fee Reminder', 'Overdue Alert', 'Custom'
    message_type = Column(String(50), default="Custom", nullable=False, index=True)
    
    # Generic entity tracking without direct foreign key constraints (prevents coupling)
    related_entity_type = Column(String(50), nullable=True)        # e.g. 'payment', 'monthly_fee', 'student'
    related_entity_id = Column(Integer, nullable=True)             # e.g. payment_id, fee_id, student_id
    idempotency_key = Column(String(100), nullable=True, index=True) # Prevents duplicate automatic SMS
    
    attempt_count = Column(Integer, default=0, nullable=False)
    max_retries = Column(Integer, default=3, nullable=False)
    last_error = Column(Text, nullable=True)
    
    sent_at = Column(DateTime, nullable=True)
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

    def __repr__(self):
        return f"<SMSMessage id={self.id} recipient='{self.recipient}' type='{self.message_type}' status='{self.status}'>"


class SMSTemplate(TenantMixin, Base):
    """
    SQLAlchemy model representing a configurable SMS text template with safe placeholders.
    """
    __tablename__ = "sms_templates"
    __table_args__ = (
        UniqueConstraint("school_id", "name",
                         name="uq_sms_templates_school_name"),
        UniqueConstraint("school_id", "template_type",
                         name="uq_sms_templates_school_type"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(100), nullable=False)        # e.g. "Payment Acknowledgment"
    template_type = Column(String(50), nullable=False, index=True) # "payment_ack", "fee_reminder", "overdue_alert", "custom"
    body_template = Column(Text, nullable=False)
    description = Column(Text, nullable=True)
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

    def __repr__(self):
        return f"<SMSTemplate id={self.id} type='{self.template_type}' name='{self.name}'>"
