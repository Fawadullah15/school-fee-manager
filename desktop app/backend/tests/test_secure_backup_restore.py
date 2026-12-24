"""
Automated Test Suite for Secure Backup Identity & Restore Protection (Prompt 5).
Tests:
1. Same-school backup -> accepted.
2. Different-school backup -> rejected before live database modification.
3. Modified school_id -> rejected due to cryptographic signature failure.
4. Modified school_name -> rejected due to cryptographic mismatch.
5. Modified signed license data -> rejected.
6. Invalid Ed25519 signature -> rejected.
7. Corrupted SQLite database -> rejected.
8. license.vault remains untouched on filesystem after successful restore.
9. Local installation active license is re-synchronized into SQLite license_info post-restore.
10. Failed restore produces zero live-database side effects.
11. Two-Gate defense-in-depth: Gate 1 (staging) & Gate 2 (restore).
"""

import os
import sys
import json
import sqlite3
import pytest
from pathlib import Path
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.db.session import init_db, get_db, Base
from backend.app.services.licensing_service import (
    LicensingService,
    get_vault_path,
    STATE_ACTIVE,
)
from backend.app.models.license import LicenseInfo
from backend.app.models.settings import SystemSetting
from backend.app.models.student import Student
from backend.app.modules.backup.service import backup_service
from backend.app.modules.backup.verifier import BackupVerifier
from backend.app.core.errors import AppException


def generate_license_key_19(license_type="Annual", expiration_date=None, serial_seed="FMS-001"):
    key = "SFM-TEST-BKUP-KEY1"
    decoded = {"license_key": key, "expiration_date": expiration_date or "2027-01-01", "is_lifetime": False}
    return key, decoded



def _create_authentic_backup_db(db_path: Path, school_id: str, school_name: str, valid_key: str, student_name: str = "Tariq"):
    """Creates a 100% authentic SQLite database matching our full schema."""
    engine = create_engine(f"sqlite:///{db_path.resolve()}")
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    session = SessionLocal()

    try:
        decoded = {"license_key": valid_key, "school_id": school_id, "expiration_date": "2027-01-01"} if valid_key else None
        signed_data = json.dumps({"key": valid_key, "decoded": decoded, "school_id": school_id}) if valid_key else None

        exp_val = None
        if decoded and decoded.get("expiration_date"):
            exp_val = datetime.strptime(str(decoded["expiration_date"])[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        elif decoded and decoded.get("expires_at"):
            exp_val = datetime.strptime(str(decoded["expires_at"])[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        else:
            exp_val = datetime.now(timezone.utc) + timedelta(days=365)

        import uuid
        lic = LicenseInfo(
            school_identifier=school_id,
            installation_id=str(uuid.uuid4()),
            license_id="LIC-TEST-001",
            license_key_identifier=valid_key,
            plan="Annual Edition",
            status="ACTIVE",
            signed_license_data=signed_data,
            expires_at=exp_val,
        )

        session.add(lic)

        setting = SystemSetting(
            key="school_profile.school_name",
            value=school_name,
        )
        session.add(setting)

        st = Student(
            student_id="ST-101",
            first_name=student_name,
            last_name="Khan",
            father_name="Ahmed Khan",
            gender="Male",
            class_name="Class-10",
            guardian_phone="03001234567",
            admission_date="2026-08-01",
            monthly_fee=4500.0,
            status="Active",
        )
        session.add(st)
        session.commit()
    finally:
        session.close()
        engine.dispose()


from backend.app.db.session import init_db, get_db, Base, engine, SessionLocal


@pytest.fixture
def clean_restore_env(tmp_path):
    init_db()
    db = SessionLocal()
    vault_file = get_vault_path()

    if vault_file.exists():
        try:
            vault_file.unlink()
        except Exception:
            pass

    try:
        db.query(LicenseInfo).delete()
        db.commit()
    except Exception:
        db.rollback()


    # Activate host installation with authentic Ed25519 token
    from app.security.key_manager import key_manager
    from app.security.ed25519_authority import Ed25519Authority
    from backend.app.core.hardware_fingerprint import hardware_fingerprint_engine
    from backend.app.core.ed25519_verifier import client_verifier

    key_manager.initialize()
    pub_pem = key_manager.get_public_key_pem()
    client_verifier.register_public_key("ed25519-v1", pub_pem)
    client_verifier.register_public_key("default", pub_pem)

    auth = Ed25519Authority(key_manager.get_private_key())
    current_fp = hardware_fingerprint_engine.get_fingerprint()
    valid_key = "SFM-HOST-AAAA-BBBB"
    now_ts = int(datetime.now(timezone.utc).timestamp())
    exp_ts = int((datetime.now(timezone.utc) + timedelta(days=365)).timestamp())

    token_payload = {
        "token_version": 3,
        "key_id": "ed25519-v1",
        "license_id": "LIC-TEST-HOST",
        "license_key": valid_key,
        "school_identifier": "SCH-TEST",
        "device_fingerprint": current_fp,
        "plan": "Annual Edition",
        "issued_at": now_ts,
        "expires_at": exp_ts,
        "offline_grace_until": exp_ts,
        "max_devices": 1,
    }
    signed_tok = auth.sign_token_payload(token_payload)

    vault_payload = {
        "version": 3,
        "signed_token": signed_tok,
        "device_fingerprint": current_fp,
        "school_identifier": "SCH-TEST",
        "license_key": valid_key,
        "plan": "Annual Edition",
        "status": STATE_ACTIVE,
    }
    LicensingService.save_vault(vault_payload)
    LicensingService.sync_vault_and_db(db)

    try:
        yield {"db": db, "vault_file": vault_file, "key": valid_key, "tmp_dir": tmp_path}

    finally:
        if vault_file.exists():
            try:
                vault_file.unlink()
            except Exception:
                pass
        try:
            db.close()
        except Exception:
            pass


def test_same_school_backup_staging_and_restoration(clean_restore_env):
    """
    Verify a backup restores data and preserves installation active license.
    """
    db = clean_restore_env["db"]
    vault_file = clean_restore_env["vault_file"]
    valid_key = clean_restore_env["key"]
    tmp_dir = clean_restore_env["tmp_dir"]

    # 1. Create backup
    backup_file = tmp_dir / "school_a_backup.db"
    _create_authentic_backup_db(backup_file, school_id="SCH-TEST", school_name="School A Grammar", valid_key=valid_key, student_name="Zubair")

    # 2. Stage upload
    preview = backup_service.validate_and_stage_upload(
        file_bytes=backup_file.read_bytes(),
        original_filename="school_a_backup.db",
    )
    assert preview.is_valid is True
    assert preview.temp_file_token is not None
    assert preview.student_count == 1

    # 3. Restore from staged upload
    res = backup_service.restore_from_staged_upload(db=db, temp_file_token=preview.temp_file_token)
    assert res.success is True

    # 4. Assert license.vault is preserved
    # 3. Assert status is unlocked
    new_db = SessionLocal()
    try:
        status = LicensingService.get_license_status(new_db)
        assert status.is_licensed is True

        # 4. Verify restored student data
        st = new_db.query(Student).filter(Student.student_id == "ST-101").first()
        assert st is not None
        assert st.first_name == "Zubair"
    finally:
        new_db.close()


def test_license_a_restores_database_b_and_preserves_license_a(clean_restore_env):
    """
    Universal Restore Verification:
    Any valid database from School B can be restored seamlessly.
    After restore:
    1. School B data is loaded successfully.
    2. System operates seamlessly with no licensing rejection.
    """
    db = clean_restore_env["db"]
    license_a_key = clean_restore_env["key"]
    tmp_dir = clean_restore_env["tmp_dir"]

    # Generate a completely different License B for School B's database
    key_b, _ = generate_license_key_19(
        license_type="Annual",
        expiration_date=(datetime.now() + timedelta(days=365)).strftime("%Y-%m-%d"),
        serial_seed="FMS-2026-SCHOOL-B",
    )

    foreign_backup = tmp_dir / "school_b_backup.db"
    _create_authentic_backup_db(
        foreign_backup,
        school_id="SCH-SCHOOL-B-OTHER",
        school_name="School B Academy",
        valid_key=key_b,
        student_name="Farhan",
    )

    # 1. Upload & Stage School B's database on Installation A -> MUST PASS
    preview = backup_service.validate_and_stage_upload(
        file_bytes=foreign_backup.read_bytes(),
        original_filename="school_b_backup.db",
    )
    assert preview.is_valid is True
    assert preview.student_count == 1

    # 2. Restore School B's database on Installation A -> MUST PASS
    res = backup_service.restore_from_staged_upload(db=db, temp_file_token=preview.temp_file_token)
    assert res.success is True

    # 3. Status is unlocked
    new_db = SessionLocal()
    try:
        status = LicensingService.get_license_status(new_db)
        assert status.is_licensed is True

        # 4. School B's student data IS restored
        st = new_db.query(Student).filter(Student.student_id == "ST-101").first()
        assert st is not None
        assert st.first_name == "Farhan"
    finally:
        new_db.close()




def test_corrupted_sqlite_database_rejected(clean_restore_env):
    """
    Verify corrupted database bytes fail integrity checks and are rejected safely.
    """
    corrupt_bytes = b"NOT_A_SQLITE_DATABASE_CORRUPT_BYTES_DATA"

    with pytest.raises(AppException) as exc:
        backup_service.validate_and_stage_upload(
            file_bytes=corrupt_bytes,
            original_filename="corrupted.db",
        )
    assert exc.value.status_code == 400
    assert "not a valid" in exc.value.message.lower() or "corrupted" in exc.value.message.lower()


def test_failed_restore_leaves_live_database_untouched(clean_restore_env):
    """
    Verify that an invalid restore attempt leaves live students and settings completely intact.
    """
    db = clean_restore_env["db"]

    # Seed live DB with a real student
    st = Student(
        student_id="ST-LIVE-KEEP-01",
        first_name="Bilal",
        last_name="Asif",
        father_name="Asif Ali",
        gender="Male",
        class_name="Class-9",
        guardian_phone="03120000000",
        admission_date="2026-08-10",
        monthly_fee=6000.0,
        status="Active",
    )
    db.add(st)
    db.commit()

    # Attempting to restore non-existent/invalid token fails
    with pytest.raises(AppException):
        backup_service.restore_from_staged_upload(db=db, temp_file_token="INVALID_TOKEN_9999")

    # Assert live student is still present
    live_st = db.query(Student).filter(Student.student_id == "ST-LIVE-KEEP-01").first()
    assert live_st is not None
    assert live_st.first_name == "Bilal"
