import os
import sys
import tempfile
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.modules.backup.verifier import BackupVerifier
from backend.app.modules.backup.service import backup_service
from backend.app.db.session import SessionLocal, init_db
from backend.app.models.user import User
from backend.app.core.security import hash_pin, create_access_token

import pytest
from backend.app.services.licensing_service import get_vault_path

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_backup_test_env():
    vault_file = get_vault_path()
    if vault_file.exists():
        try:
            vault_file.unlink()
        except Exception:
            pass
    db = SessionLocal()
    try:
        from backend.app.models.license import LicenseInfo
        db.query(LicenseInfo).delete()
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()
    yield
    if vault_file.exists():
        try:
            vault_file.unlink()
        except Exception:
            pass
    db = SessionLocal()
    try:
        from backend.app.models.license import LicenseInfo
        db.query(LicenseInfo).delete()
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()



def get_admin_headers():
    init_db()
    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.username == "backup_admin").first()
        if not admin:
            admin = User(
                name="Backup Admin",
                username="backup_admin",
                pin_hash=hash_pin("1234"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
        token = create_access_token(payload={"sub": admin.username, "role": admin.role})
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


def test_backup_creation_and_verification():
    headers = get_admin_headers()
    # 1. Trigger manual backup
    res = client.post("/api/v1/backup/create", json={"destination": "Local"}, headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert len(data["backup_records"]) >= 1

    rec = data["backup_records"][0]
    assert rec["destination"] == "Local"
    assert rec["status"] == "Successful"
    assert rec["verification_status"] == "Verified"
    assert rec["checksum_sha256"] is not None
    assert rec["file_size_bytes"] > 0
    assert Path(rec["file_path"]).exists()


def test_corrupted_backup_detection():
    # Create a corrupted temporary file
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        f.write(b"CORRUPTED INVALID SQLITE FILE CONTENT")
        corrupted_path = f.name

    try:
        is_valid, checksum, err = BackupVerifier.verify_backup(corrupted_path)
        assert is_valid is False
        assert checksum is not None
        assert "SQLite format error" in err or "corruption detected" in err or "Incompatible schema" in err or "invalid header" in err

    finally:
        if os.path.exists(corrupted_path):
            os.remove(corrupted_path)


def test_backup_health_and_settings():
    # 1. Health check
    h_res = client.get("/api/v1/backup/status", headers=get_admin_headers())
    assert h_res.status_code == 200
    h_data = h_res.json()
    assert h_data["overall_status"] in ["Healthy", "Attention Required"]
    assert h_data["total_local_backups"] >= 1

    # 2. Update Settings
    s_res = client.put(
        "/api/v1/backup/settings",
        json={"retention_count": 30, "auto_backup_enabled": True, "backup_frequency": "Daily"},
        headers=get_admin_headers(),
    )
    assert s_res.status_code == 200
    assert s_res.json()["retention_count"] == 30


def test_google_drive_connect_and_disconnect(tmp_path):
    # Honest backup (Phase 1): no fake OAuth connect. The product
    # syncs backups into a local Google Drive for Desktop folder.
    folder = tmp_path / "gdrive"
    folder.mkdir()
    c_res = client.post(
        f"/api/v1/backup/google-drive/set-folder?folder_path={folder}",
        headers=get_admin_headers())
    assert c_res.status_code == 200, c_res.text
    assert c_res.json()["is_configured"] is True
    assert c_res.json()["folder_exists"] is True
    assert c_res.json()["folder_path"] == str(folder)

    s_res = client.get("/api/v1/backup/google-drive/status", headers=get_admin_headers())
    assert s_res.status_code == 200
    assert s_res.json()["is_configured"] is True

    # Clear folder disconnects
    d_res = client.post("/api/v1/backup/google-drive/clear-folder", headers=get_admin_headers())
    assert d_res.status_code == 200
    assert d_res.json()["is_configured"] is False


def test_test_backup_endpoint():
    t_res = client.post("/api/v1/backup/test", headers=get_admin_headers())
    assert t_res.status_code == 200
    t_data = t_res.json()
    assert t_data["success"] is True
    assert t_data["local_verified"] is True


def test_retention_pruning():
    db = SessionLocal()
    try:
        # Create a few backups with retention set to 5
        backup_service.update_settings(db, update_data=backup_service.get_settings(db))
        settings = backup_service.get_settings(db)
        settings.retention_count = 5
        backup_service._save_settings(db, settings.model_dump())

        for _ in range(7):
            backup_service.create_backup(db, destination="Local")

        history = backup_service.get_history(db, destination="Local", page_size=100)
        # Non-safety verified local backups should not exceed retention_count (5)
        non_safety_backups = [b for b in history.items if not b.is_safety_backup and b.status == "Successful"]
        assert len(non_safety_backups) <= 5

        # Reset retention to 30
        settings.retention_count = 30
        backup_service._save_settings(db, settings.model_dump())
    finally:
        db.close()


def test_pre_restore_safety_backup_and_restore():
    headers = get_admin_headers()
    # 1. Create a fresh verified backup specifically for restore test
    b_res = client.post("/api/v1/backup/create", json={"destination": "Local"}, headers=headers)
    assert b_res.status_code == 200
    backup_to_restore = b_res.json()["backup_records"][0]
    assert backup_to_restore["status"] == "Successful"

    # 2. Execute restore
    r_res = client.post(
        f"/api/v1/backup/{backup_to_restore['id']}/restore",
        json={"backup_id": backup_to_restore["id"], "confirm_loss_warning": True},
        headers=headers,
    )
    assert r_res.status_code == 200
    r_data = r_res.json()
    assert r_data["success"] is True
    assert r_data["safety_backup"] is not None
    assert r_data["restored_backup"]["filename"] == backup_to_restore["filename"]
    assert Path(r_data["safety_backup"]["file_path"]).exists()
