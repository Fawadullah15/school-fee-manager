"""
Test Suite for Voucher PDF Generation and Temporary Storage Management
"""

import os
import time
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from backend.app.core.config import get_temp_vouchers_dir
from backend.app.db.session import SessionLocal
from backend.app.services.voucher_pdf_service import voucher_pdf_service, VoucherPDFService
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.main import app


def test_voucher_pdf_generation():
    db = SessionLocal()
    try:
        # 1. Create a test student
        student = Student(
            student_id=f"ST-VCH-{__import__('uuid').uuid4().hex[:8]}",
            first_name="Bilal",
            last_name="Tariq",
            father_name="Tariq Mahmood",
            guardian_phone="03001234567",
            class_name="Grade 8",
            section="A",
            admission_date="2026-08-01",
            monthly_fee=4500.0,
            status="Active",
        )
        db.add(student)
        db.commit()
        db.refresh(student)

        # 2. Add Monthly Fee and partial Payment
        fee = MonthlyFee(
            student_id=student.id,
            billing_year=2026,
            billing_month=8,
            billing_period="August 2026",
            class_name="Grade 8",
            current_amount=4500.0,
            previous_arrears=0.0,
            total_due=4500.0,
            paid_amount=2000.0,
            status="Partially Paid",
        )
        db.add(fee)
        db.commit()

        payment = Payment(
            receipt_number=f"RCT-VCH-{__import__('uuid').uuid4().hex[:8]}",
            student_id=student.id,
            amount=2000.0,
            payment_date="2026-08-15",
            payment_method="Cash",
            is_reversed=False,
        )
        db.add(payment)
        db.commit()

        # 3. Generate Voucher PDF via Service
        result = voucher_pdf_service.generate_fee_voucher_pdf(
            db=db,
            student_id=student.id,
            billing_month="August 2026",
        )

        assert result["student_id"] == student.id
        assert result["student_name"] == "Bilal Tariq"
        assert result["total_fee"] == 4500.0
        assert result["paid_amount"] == 2000.0
        assert result["remaining_amount"] == 2500.0
        assert result["file_size_bytes"] > 1000

        # 4. Verify physical PDF exists on disk
        pdf_path = voucher_pdf_service.get_voucher_file_path(result["voucher_id"])
        assert pdf_path.exists()
        assert pdf_path.is_file()
        assert pdf_path.suffix == ".pdf"

        # 5. Verify PDF magic bytes header (%PDF)
        with open(pdf_path, "rb") as f:
            header = f.read(4)
            assert header == b"%PDF"
    finally:
        db.close()


def test_api_generate_and_download_voucher():
    client = TestClient(app)
    db = SessionLocal()
    try:
        # 1. Create a test student
        student = Student(
            student_id=f"ST-API-{__import__('uuid').uuid4().hex[:8]}",
            first_name="Zain",
            last_name="Ali",
            father_name="Ali Hassan",
            guardian_phone="+923009876543",
            class_name="Grade 10",
            section="Blue",
            admission_date="2026-08-01",
            monthly_fee=6000.0,
            status="Active",
        )
        db.add(student)
        db.commit()
        db.refresh(student)

        # 2. Test POST /api/v1/vouchers/generate
        response = client.post(
            "/api/v1/vouchers/generate",
            json={"student_id": student.id, "billing_month": "September 2026"},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["student_name"] == "Zain Ali"
        assert data["remaining_amount"] == 6000.0
        voucher_id = data["voucher_id"]

        # 3. Test GET /api/v1/vouchers/download/{voucher_id}
        download_res = client.get(f"/api/v1/vouchers/download/{voucher_id}")
        assert download_res.status_code == 200
        assert download_res.headers["content-type"] == "application/pdf"
        assert len(download_res.content) > 1000
        assert download_res.content.startswith(b"%PDF")
    finally:
        db.close()


def test_voucher_temporary_cleanup(tmp_path):
    vouchers_dir = get_temp_vouchers_dir()
    
    # Create an artificially expired voucher file (>2 hours old)
    old_file = vouchers_dir / "voucher_test_old_12345.pdf"
    old_file.write_bytes(b"%PDF-1.4 dummy old content")
    old_time = time.time() - 7200
    os.utime(old_file, (old_time, old_time))

    # Create a fresh voucher file (<5 seconds old)
    fresh_file = vouchers_dir / "voucher_test_fresh_67890.pdf"
    fresh_file.write_bytes(b"%PDF-1.4 dummy fresh content")

    # Run cleanup with 3600s TTL (1 hour)
    deleted = VoucherPDFService.cleanup_old_vouchers(retention_seconds=3600)

    assert deleted >= 1
    assert not old_file.exists()
    assert fresh_file.exists()

    # Clean up fresh test file
    fresh_file.unlink(missing_ok=True)
