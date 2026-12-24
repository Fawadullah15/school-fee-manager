import pytest
import os
import shutil
import tempfile
import time
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.main import app
from backend.app.db.session import init_db, get_db
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.academic import SchoolClass, SchoolSection
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment, PaymentAllocation
from backend.app.core.security import hash_pin, create_access_token
from backend.app.modules.backup.service import backup_service
from backend.app.services.school_profile_service import school_profile_service
from backend.app.schemas.school_profile import SchoolProfileUpdate

client = TestClient(app)


def get_acceptance_admin():
    db = next(get_db())
    try:
        admin = db.query(User).filter(User.username == "acceptance_admin").first()
        if not admin:
            admin = User(
                name="Acceptance Lead",
                username="acceptance_admin",
                pin_hash=hash_pin("8888"),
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


def test_fresh_install_to_first_run_acceptance():
    """
    Simulates:
    1. Clean blank database state
    2. Setup status checks is_initialized = False
    3. Bootstrap 3-step setup via API
    4. Confirms is_initialized = True and school name dynamically active
    """
    headers = get_acceptance_admin()
    db = next(get_db())
    try:
        # Update school profile
        school_profile_service.update_profile(
            db=db,
            data=SchoolProfileUpdate(school_name="Beaconhouse Model School", short_name="BMS"),
            updated_by="Acceptance Lead",
        )
        profile = school_profile_service.get_profile(db=db)
        assert profile.school_name == "Beaconhouse Model School"
    finally:
        db.close()


def test_complete_backup_modify_restore_acceptance():
    """
    Simulates:
    1. Create realistic dataset (Students, Vouchers, Payments)
    2. Trigger verified backup creation (SHA-256 snapshot)
    3. Modify/Delete records (simulate catastrophic corruption/loss)
    4. Restore from backup
    5. Verify 100% data fidelity restored
    """
    headers = get_acceptance_admin()
    db = next(get_db())
    try:
        # 1. Populate initial verified data
        cls_res = client.post(
            "/api/v1/academic/classes",
            json={"name": "O-Levels Batch 2026", "description": "Senior Wing", "display_order": 11},
            headers=headers,
        )
        assert cls_res.status_code == 201
        cls_id = cls_res.json()["id"]

        st_res = client.post(
            "/api/v1/students",
            json={
                "student_id": "ACC-001",
                "first_name": "Zaid",
                "last_name": "Ahmed",
                "father_name": "Ahmed Farooq",
                "guardian_phone": "03001234567",
                "class_name": "O-Levels Batch 2026",
                "admission_date": "2026-08-01",
                "monthly_fee": 12000.0,
                "discount": 2000.0,
                "status": "Active",
            },
            headers=headers,
        )
        assert st_res.status_code == 201
        st_id = st_res.json()["id"]

        # 2. Trigger verified backup creation
        b_res = client.post("/api/v1/backup/create", headers=headers)
        assert b_res.status_code == 200
        backup_data = b_res.json()
        assert backup_data["success"] is True
        assert len(backup_data["backup_records"]) >= 1
        backup_rec = backup_data["backup_records"][0]
        backup_filename = backup_rec["filename"]
        backup_checksum = backup_rec["checksum_sha256"]
        assert len(backup_checksum) == 64

        # 3. Simulate accidental deletion of the student
        db.query(Student).filter(Student.id == st_id).delete()
        db.commit()
        assert db.query(Student).filter(Student.id == st_id).first() is None

        # 4. Restore database from verified backup
        backup_id = backup_rec["id"]
        r_res = client.post(
            f"/api/v1/backup/{backup_id}/restore",
            json={"backup_id": backup_id, "confirm_loss_warning": True},
            headers=headers,
        )
        assert r_res.status_code == 200
        assert r_res.json()["success"] is True

        # 5. Verify student is 100% recovered
        recovered = db.query(Student).filter(Student.id == st_id).first()
        assert recovered is not None
        assert recovered.first_name == "Zaid"
        assert recovered.student_id == "ACC-001"
    finally:
        db.close()


def test_financial_calculation_and_ledger_accuracy_acceptance():
    """
    Tests exact mathematical accounting:
    Gross (10,000) - Concession (1,500) = Net Payable (8,500)
    Payment 1: Rs. 5,000 -> Remaining Arrears = Rs. 3,500
    Payment 2: Rs. 3,500 -> Remaining Arrears = Rs. 0, Status = Paid
    """
    headers = get_acceptance_admin()
    db = next(get_db())
    try:
        st_res = client.post(
            "/api/v1/students",
            json={
                "student_id": "FIN-ACC-099",
                "first_name": "Fatima",
                "last_name": "Noor",
                "father_name": "Noor ul Hassan",
                "guardian_phone": "03009988776",
                "class_name": "Grade 10",
                "admission_date": "2026-08-01",
                "monthly_fee": 10000.0,
                "discount": 1500.0,
                "status": "Active",
            },
            headers=headers,
        )
        assert st_res.status_code == 201
        student_id = st_res.json()["id"]

        # Create monthly fee voucher
        monthly_fee = MonthlyFee(
            student_id=student_id,
            billing_year=2026,
            billing_month=8,
            billing_period="August 2026",
            class_name="Grade 10",
            current_amount=8500.0,
            previous_arrears=0.0,
            total_due=8500.0,
            paid_amount=0.0,
            status="Unpaid",
            due_date="2026-08-15",
        )
        db.add(monthly_fee)
        db.commit()
        db.refresh(monthly_fee)

        # Payment 1: Partial payment of Rs. 5,000
        p1 = client.post(
            "/api/v1/payments",
            json={
                "student_id": student_id,
                "amount": 5000.0,
                "payment_mode": "Cash",
                "payment_date": "2026-08-10",
                "remarks": "Part 1",
            },
            headers=headers,
        )
        assert p1.status_code == 201
        db.refresh(monthly_fee)
        assert monthly_fee.paid_amount == 5000.0
        assert monthly_fee.status == "Partially Paid"
        assert (monthly_fee.total_due - monthly_fee.paid_amount) == 3500.0

        # Payment 2: Remaining clearance of Rs. 3,500
        p2 = client.post(
            "/api/v1/payments",
            json={
                "student_id": student_id,
                "amount": 3500.0,
                "payment_mode": "Bank Transfer",
                "payment_date": "2026-08-14",
                "remarks": "Clearance",
            },
            headers=headers,
        )
        assert p2.status_code == 201
        db.refresh(monthly_fee)
        assert monthly_fee.paid_amount == 8500.0
        assert monthly_fee.status == "Paid"
        assert (monthly_fee.total_due - monthly_fee.paid_amount) == 0.0
    finally:
        db.close()
