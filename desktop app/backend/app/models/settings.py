from datetime import datetime, timezone
from sqlalchemy import Column, String, Text, DateTime
from backend.app.db.session import Base


class SystemSetting(Base):
    """
    Key-Value persistent storage model for system configuration,
    school profile metadata, and theme customization.
    """
    __tablename__ = "system_settings"

    key = Column(String(100), primary_key=True, index=True)
    value = Column(Text, nullable=False)
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def __repr__(self):
        return f"<SystemSetting key={self.key}>"

