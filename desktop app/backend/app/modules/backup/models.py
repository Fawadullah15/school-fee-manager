from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    BigInteger,
    Text,
    DateTime,
    Boolean,
)
from backend.app.db.session import Base


class BackupRecord(Base):
    """
    SQLAlchemy model representing a recorded database backup in local storage or cloud.
    Completely isolated from core financial tables.
    """
    __tablename__ = "backup_records"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    filename = Column(String(255), nullable=False, index=True)
    file_path = Column(String(500), nullable=False)
    file_size_bytes = Column(BigInteger, default=0, nullable=False)
    checksum_sha256 = Column(String(64), nullable=True, index=True)
    
    # Destination: 'Local', 'Google Drive'
    destination = Column(String(50), default="Local", nullable=False, index=True)
    
    # Status: 'Successful', 'Failed', 'Pending'
    status = Column(String(30), default="Pending", nullable=False, index=True)
    
    # Verification Status: 'Verified', 'Unverified', 'Failed'
    verification_status = Column(String(30), default="Unverified", nullable=False, index=True)
    
    is_safety_backup = Column(Boolean, default=False, nullable=False)  # Pre-restore safety backups
    error_message = Column(Text, nullable=True)
    
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )
    verified_at = Column(DateTime, nullable=True)

    def __repr__(self):
        return f"<BackupRecord id={self.id} filename='{self.filename}' dest='{self.destination}' status='{self.status}'>"
