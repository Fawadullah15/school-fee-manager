from datetime import datetime, timezone
from backend.app.core.money import Money
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    Float,
    Index,
)

from backend.app.db.session import Base, TenantMixin


class AuditLog(TenantMixin, Base):
    """
    Append-only audit trail model recording security, user, financial, and system events.
    Never stores plaintext credentials, PINs, or sensitive tokens.
    Preserves historical activity data independently from source records.
    """
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_logs_created_module", "created_at", "module"),)

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    user_id = Column(Integer, nullable=True, index=True)
    username = Column(String(120), nullable=False, default="System", index=True)
    
    # Action: 'STUDENT_CREATED', 'PAYMENT_RECORDED', 'FEE_GENERATED', 'EXPENSE_ADDED', etc.
    action = Column(String(100), nullable=False, index=True)
    
    # Module: 'STUDENTS', 'FEES', 'PAYMENTS', 'EXPENSES', 'PROMOTION', 'VOUCHERS', 'RECEIPTS', 'REPORTS', 'SETTINGS', 'BACKUP', 'DATA', 'AUTH', 'SYSTEM'
    module = Column(String(50), nullable=False, default="SYSTEM", index=True)
    
    details = Column(Text, nullable=True)
    
    # Structured Entity references & Student history
    entity_type = Column(String(50), nullable=True, index=True)
    entity_id = Column(String(50), nullable=True, index=True)
    student_id = Column(Integer, nullable=True, index=True)
    student_name = Column(String(150), nullable=True, index=True)
    class_name = Column(String(50), nullable=True, index=True)
    
    # Financial amount (PKR)
    amount = Column(Money, nullable=True)
    
    # Old & New values for audit diffs
    previous_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    metadata_json = Column(Text, nullable=True)
    
    # Status: 'SUCCESS', 'FAILED', 'WARNING'
    status = Column(String(30), default="SUCCESS", nullable=False, index=True)
    
    ip_address = Column(String(50), nullable=True)
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )

    def __repr__(self):
        return f"<AuditLog id={self.id} user='{self.username}' action='{self.action}' module='{self.module}' status='{self.status}'>"

