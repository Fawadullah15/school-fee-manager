"""Hosted backup page regressions (Fawadullah screenshots 2026-12-30).

- A downloaded JSON backup is recorded and health turns Healthy.
- Downloads are counted per school.
- A Google Drive web link is rejected with a clear message.
"""
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.db.session import SessionLocal, init_db
from backend.app.models.audit import AuditLog
from backend.app.modules.backup.schemas import BackupSettingsUpdate
from backend.app.modules.backup.service import backup_service
from backend.app.core.errors import AppException


@pytest.fixture()
def db():
    init_db()
    session = SessionLocal()
    session.query(AuditLog).filter(
        AuditLog.action == "BACKUP_EXPORTED",
        AuditLog.username.like("hosted-test-%"),
    ).delete(synchronize_session=False)
    session.commit()
    yield session
    session.query(AuditLog).filter(
        AuditLog.action == "BACKUP_EXPORTED",
        AuditLog.username.like("hosted-test-%"),
    ).delete(synchronize_session=False)
    session.commit()
    session.close()


def _record(db, school_id, username):
    db.add(AuditLog(
        school_id=school_id, username=username, action="BACKUP_EXPORTED",
        module="BACKUP", details="Downloaded full JSON backup bundle.",
        status="SUCCESS", created_at=datetime.now(timezone.utc),
    ))
    db.commit()


def test_health_counts_downloads_per_school(db):
    _record(db, 1, "hosted-test-admin")
    health = backup_service.get_health_status(db=db, school_id=1)
    assert health.total_downloads >= 1
    assert health.last_download_at is not None
    other = backup_service.get_health_status(db=db, school_id=999999)
    assert other.total_downloads == 0
    assert other.last_download_at is None


def test_drive_web_link_rejected(db):
    with pytest.raises(AppException) as exc:
        backup_service.update_settings(
            db=db,
            update_data=BackupSettingsUpdate(
                google_drive_folder_path="https://drive.google.com/drive/folders/abc?usp=drive_link"
            ),
        )
    assert "web link" in exc.value.message
    assert "Download Full Backup" in exc.value.message
