from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, DateTime, Text
from backend.app.db.session import Base


class LicenseInfo(Base):
    """
    Persistent model for local licensing metadata, installation identity,
    and cryptographic verification payload.
    There is strictly one record per software installation.
    """
    __tablename__ = "license_info"

    id = Column(Integer, primary_key=True, index=True)
    license_id = Column(String(50), nullable=True)  # e.g. FMS-2026-XXXXXX
    license_key_identifier = Column(String(100), nullable=True)  # Key identifier (e.g. XXXX-XXXX-XXXX-XXXX)
    school_identifier = Column(String(50), nullable=True, default=None)  # Deprecated legacy column
    product_identifier = Column(String(50), default="SCHOOL-FEE-MANAGER-DESKTOP", nullable=True)
    plan = Column(String(50), default="Standard", nullable=True)
    
    # State lifecycle:
    # UNACTIVATED, ACTIVE, GRACE_PERIOD, EXPIRED, REVOKED, VALIDATION_REQUIRED, VALIDATION_FAILED
    status = Column(String(50), default="UNACTIVATED", nullable=False)
    
    issued_at = Column(DateTime, nullable=True)
    activated_at = Column(DateTime, nullable=True)
    expires_at = Column(DateTime, nullable=True)
    grace_period_until = Column(DateTime, nullable=True)
    max_devices = Column(Integer, default=1, nullable=False)
    
    # Installation identity
    installation_id = Column(String(100), nullable=False, unique=True)  # Cryptographic UUID generated once per install
    device_fingerprint = Column(String(255), nullable=True)  # Deprecated legacy field
    last_validated_at = Column(DateTime, nullable=True)
    signed_license_data = Column(Text, nullable=True)  # Cryptographically signed payload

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
        return f"<LicenseInfo status={self.status} lic={self.license_id}>"

