import io
import os
import sys
import sqlite3
import pytest
from pathlib import Path

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.db.session import SessionLocal, init_db
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.license import LicenseInfo
from backend.app.models.settings import SystemSetting
from backend.app.modules.backup.service import backup_service
from backend.app.modules.backup.verifier import BackupVerifier
from backend.app.core.errors import AppException
from backend.app.services.licensing_service import get_vault_path






def test_upload_invalid_non_sqlite_file():
    """
    Test 3: Select a non-database file (text/binary junk) and verify safe rejection without tracebacks.
    """
    fake_bytes = b"This is a random text file, definitely not a SQLite database."
    with pytest.raises(AppException) as exc:
        backup_service.validate_and_stage_upload(file_bytes=fake_bytes, original_filename="corrupted.txt")
    assert "not a valid School Fee Management database" in str(exc.value.message)


def test_upload_incompatible_schema_sqlite_file():
    """
    Test 4: Select a valid SQLite file that is missing core school fee management tables.
    Verify safe rejection.
    """
    import tempfile
    with tempfile.TemporaryDirectory() as tmp_dir:
        incompatible_db = Path(tmp_dir) / "other_app.db"
        conn = sqlite3.connect(str(incompatible_db))
        conn.execute("CREATE TABLE random_table (id INTEGER PRIMARY KEY, name TEXT);")
        conn.execute("INSERT INTO random_table VALUES (1, 'Test');")
        conn.commit()
        conn.close()

        with pytest.raises(AppException) as exc:
            backup_service.validate_and_stage_upload(file_bytes=incompatible_db.read_bytes(), original_filename="other_app.db")
        assert "not a valid School Fee Management database" in str(exc.value.message)



def test_valid_backup_preview_and_restore_workflow():
    """
    Test 1, 2, 5, 7:
    1. Seed realistic school data (students, vouchers, payments, settings).
    2. Create a verified backup file.
    3. Wipe the live database to simulate a fresh empty installation.
    4. Upload the backup file to upload-preview and verify preview stats.
    5. Execute restore from staged upload.
    6. Verify pre-restore safety snapshot was created.
    7. Verify live database contains all original students, vouchers, payments, and settings.
    """
    db = SessionLocal()
    try:
        # Step A: Seed realistic data
        db.query(Payment).delete()
        db.query(MonthlyFee).delete()
        db.query(Student).delete()
        db.query(LicenseInfo).delete()
        db.commit()

        # Set school name
        school_setting = db.query(SystemSetting).filter(SystemSetting.key == "school_profile.school_name").first()
        if not school_setting:
            school_setting = SystemSetting(key="school_profile.school_name", value="Falcon Grammar School")
            db.add(school_setting)
        else:
            school_setting.value = "Falcon Grammar School"
        db.commit()

        s1 = Student(
            student_id="ST-1001",
            first_name="Zayd",
            last_name="Ali",
            father_name="Tariq Ali",
            guardian_phone="03001234567",
            class_name="Grade 5",
            monthly_fee=4500.0,
            admission_date="2026-01-15",
            status="Active",
        )
        s2 = Student(
            student_id="ST-1002",
            first_name="Amina",
            last_name="Khan",
            father_name="Bilal Khan",
            guardian_phone="03009876543",
            class_name="Grade 7",
            monthly_fee=5000.0,
            admission_date="2026-02-01",
            status="Active",
        )
        db.add_all([s1, s2])
        db.commit()
        db.refresh(s1)
        db.refresh(s2)

        fee1 = MonthlyFee(
            student_id=s1.id,
            billing_year=2026,
            billing_month=3,
            billing_period="March 2026",
            class_name="Grade 5",
            current_amount=4500.0,
            total_due=4500.0,
            paid_amount=4500.0,
            status="Paid",
        )
        db.add(fee1)
        db.commit()

        pay1 = Payment(
            receipt_number="PAY-2026-9901",
            student_id=s1.id,
            payment_date="2026-03-10",
            amount=4500.0,
            payment_method="Cash",
            is_reversed=False,
        )
        db.add(pay1)
        db.commit()

        # Step B: Create a valid backup snapshot file
        backup_records = backup_service.create_backup(db=db, destination="Local")
        assert len(backup_records) > 0
        exported_backup_path = backup_records[0].file_path
        assert os.path.exists(exported_backup_path)

        # Read the exported backup bytes into memory
        with open(exported_backup_path, "rb") as f:
            valid_backup_bytes = f.read()

        # Step C: Wipe the live database to simulate a fresh empty computer installation
        db.query(Payment).delete()
        db.query(MonthlyFee).delete()
        db.query(Student).delete()
        school_setting.value = "Fresh Empty School"
        db.commit()
        assert db.query(Student).count() == 0

        # Step D: Upload and preview backup
        preview = backup_service.validate_and_stage_upload(file_bytes=valid_backup_bytes, original_filename="falcon_school_backup.db")
        assert preview.is_valid is True
        assert preview.student_count == 2
        assert preview.payment_count == 1
        assert preview.monthly_fee_count == 1
        assert preview.school_name == "Falcon Grammar School"
        assert preview.temp_file_token is not None

        temp_token = preview.temp_file_token

        # Step E: Execute Restore
        restore_data = backup_service.restore_from_staged_upload(db=db, temp_file_token=temp_token)
        assert restore_data.success is True
        assert restore_data.safety_backup is not None
        assert restore_data.safety_backup.is_safety_backup is True

        # Step F: Verify Live Database contents after restore
        new_db = SessionLocal()
        try:
            students = new_db.query(Student).all()
            assert len(students) == 2
            student_names = {s.first_name for s in students}
            assert "Zayd" in student_names
            assert "Amina" in student_names

            payments = new_db.query(Payment).all()
            assert len(payments) == 1
            # Legacy PAY- numbers are renumbered to the REC- series on
            # schema init; amount/data must survive exactly.
            assert payments[0].receipt_number.startswith("REC-2026-")
            assert payments[0].amount == 4500.0

            fees = new_db.query(MonthlyFee).all()
            assert len(fees) == 1
            assert fees[0].billing_period == "March 2026"

            setting = new_db.query(SystemSetting).filter(SystemSetting.key == "school_profile.school_name").first()
            assert setting is not None
            assert setting.value == "Falcon Grammar School"
        finally:
            new_db.close()
    finally:
        db.close()



def test_restore_fails_on_expired_token():
    """
    Test that invalid/expired token safely raises 404.
    """
    db = SessionLocal()
    try:
        with pytest.raises(AppException) as exc:
            backup_service.restore_from_staged_upload(db=db, temp_file_token="non_existent_token_12345")
        assert exc.value.status_code == 404
        assert "expired" in str(exc.value.message).lower() or "not found" in str(exc.value.message).lower()
    finally:
        db.close()

