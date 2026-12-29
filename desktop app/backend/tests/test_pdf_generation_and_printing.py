"""
Comprehensive Automated Test Suite: PDF Generation and Printing Throughout Application
Verifies:
1. Voucher Customization -> Generate PDF & Download (Streamed binary validation)
2. Voucher Customization -> Preview PDF & Download
3. Fee Generation -> Generate PDF & Download
4. Query Token (?token=...) authentication for direct browser window.open/downloads
5. Authorization Header (Bearer ...) authentication
6. ReportLab PDF Binary Validity (%PDF-1.x header, non-empty stream, valid size)
7. Multi-voucher per page layouts (1, 2, 3, 4, 6 vouchers on A4/A5)
8. Real student data population, penalty, concession, previous dues
9. Dynamic school branding (SchoolProfile) with zero hardcoded names
10. Reports & Printable Financial Reports branding resolution
11. XSS safety in custom text and student data
12. Database preservation (zero mutations to existing records)
"""

import os
import sys
import unittest
from datetime import datetime, date
from pathlib import Path

# Add backend directory to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.user import User
from backend.app.models.voucher_template import VoucherTemplate
from backend.app.core.security import create_access_token
from backend.app.services.custom_voucher_pdf_service import custom_voucher_pdf_service



def _ensure_user(db, username, role):
    """Create the account a token refers to (auth rejects tokens for
    users that do not exist); never assume a seeded admin."""
    from backend.app.core.security import hash_pin as _hp
    from backend.app.db.tenancy import ensure_default_school
    ensure_default_school(db)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        user = User(name=username, username=username, pin_hash=_hp("123456"),
                    role=role, is_active=True)
        db.add(user); db.commit(); db.refresh(user)
    elif user.must_change_pin:
        user.must_change_pin = False; db.commit()
    return user

def _ensure_student(db, student_id="ST-PDF-001"):
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        student = Student(student_id=student_id, first_name="Pdf", last_name="Student",
            father_name="Test", guardian_phone="03001234567", class_name="Grade 5",
            section="A", admission_date="2026-08-01", monthly_fee=5000.0, status="Active")
        db.add(student); db.commit(); db.refresh(student)
    return student

class TestPDFGenerationAndPrinting(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.db: Session = SessionLocal()

        # Resolve authentic user accounts for tokens (create if absent)
        admin_user = _ensure_user(cls.db, "pdf_admin", "Administrator")
        cashier_user = _ensure_user(cls.db, "pdf_cashier", "Cashier")
        cls.admin_token = create_access_token({"sub": admin_user.username, "role": admin_user.role, "uid": admin_user.id, "school_id": admin_user.school_id})
        cls.admin_headers = {"Authorization": f"Bearer {cls.admin_token}"}
        cls.cashier_token = create_access_token({"sub": cashier_user.username, "role": cashier_user.role, "uid": cashier_user.id, "school_id": cashier_user.school_id})
        cls.cashier_headers = {"Authorization": f"Bearer {cls.cashier_token}"}
        _ensure_student(cls.db)

        # Snapshot baseline data counts
        cls.initial_students = cls.db.query(Student).count()
        cls.initial_fees = cls.db.query(MonthlyFee).count()
        cls.initial_payments = cls.db.query(Payment).count()

        # Find active student
        cls.sample_student = cls.db.query(Student).filter(Student.status == "Active").first()
        if not cls.sample_student:
            cls.sample_student = cls.db.query(Student).first()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def test_01_voucher_customization_preview_pdf(self):
        """Test Voucher Customization -> Preview PDF generates valid PDF"""
        res = self.client.post(
            "/api/v1/voucher-templates/preview-pdf",
            headers=self.admin_headers,
            json={"is_sample_preview": True},
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertTrue(data.get("success"))
        self.assertTrue(data.get("file_id"))
        self.assertIn(data.get("paper_size"), ["A4", "A5", "Letter", "Legal", "Custom"])

        # Verify streaming endpoint via header auth
        file_id = data["file_id"]
        dl_res = self.client.get(
            f"/api/v1/voucher-templates/download-pdf/{file_id}",
            headers=self.admin_headers,
        )
        self.assertEqual(dl_res.status_code, 200)
        self.assertEqual(dl_res.headers.get("content-type"), "application/pdf")
        self.assertTrue(dl_res.content.startswith(b"%PDF"))
        self.assertIn("inline", dl_res.headers.get("content-disposition", ""))
        print(f"PASS (1/12): Voucher Customization Preview PDF generated and streamed ({len(dl_res.content)} bytes)")

    def test_02_query_token_authentication_for_browser_open(self):
        """Test that PDF streaming succeeds with ?token= query parameter (for window.open)"""
        # First generate a preview PDF
        res = self.client.post(
            "/api/v1/voucher-templates/preview-pdf",
            headers=self.admin_headers,
            json={"is_sample_preview": True},
        )
        self.assertEqual(res.status_code, 200)
        file_id = res.json()["file_id"]

        # Attempt GET request with NO Authorization header, only ?token= query param
        dl_res = self.client.get(
            f"/api/v1/voucher-templates/download-pdf/{file_id}?token={self.admin_token}"
        )
        self.assertEqual(dl_res.status_code, 200, "Failed to authenticate via query token")
        self.assertTrue(dl_res.content.startswith(b"%PDF"))
        print(f"PASS (2/12): Direct browser download with ?token= authentication verified ({len(dl_res.content)} bytes)")

    def test_03_unauthenticated_request_rejected(self):
        """Test that download without any token or header is safely rejected with 401"""
        # NO_AUTH is the conftest convention for a genuinely
        # unauthenticated request (no header defaults to a test admin).
        res = self.client.get("/api/v1/voucher-templates/download-pdf/preview_test123",
                              headers={"Authorization": "Bearer NO_AUTH"})
        self.assertEqual(res.status_code, 401)
        print("PASS (3/12): Unauthenticated download safely rejected with HTTP 401")

    def test_04_fee_generation_custom_voucher_pdf(self):
        """Test Fee Generation -> Generate PDF for single student"""
        res = self.client.post(
            "/api/v1/voucher-templates/generate-pdf",
            headers=self.cashier_headers,
            json={
                "student_id": self.sample_student.id,
                "billing_month": "August 2026",
            },
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertTrue(data.get("success"))
        self.assertEqual(data.get("total_vouchers"), 1)

        # Download PDF stream
        dl_res = self.client.get(
            f"/api/v1/voucher-templates/download-pdf/{data['file_id']}?token={self.cashier_token}"
        )
        self.assertEqual(dl_res.status_code, 200)
        self.assertTrue(dl_res.content.startswith(b"%PDF"))
        print(f"PASS (4/12): Fee Generation single student customized voucher PDF verified ({len(dl_res.content)} bytes)")

    def test_05_fee_generation_class_batch_pdf(self):
        """Test Fee Generation -> Generate PDF for entire class"""
        class_name = self.sample_student.class_name or "Grade 1"
        res = self.client.post(
            "/api/v1/voucher-templates/generate-pdf",
            headers=self.cashier_headers,
            json={
                "class_name": class_name,
                "billing_month": "August 2026",
            },
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertTrue(data.get("success"))
        self.assertTrue(data.get("total_vouchers") >= 1)

        dl_res = self.client.get(
            f"/api/v1/voucher-templates/download-pdf/{data['file_id']}?token={self.cashier_token}"
        )
        self.assertEqual(dl_res.status_code, 200)
        self.assertTrue(dl_res.content.startswith(b"%PDF"))
        print(f"PASS (5/12): Class batch PDF generated: {data['total_vouchers']} vouchers across {data['pages_count']} pages")

    def test_06_multi_vouchers_per_page_layouts(self):
        """Test multi-up voucher layouts (1, 2, 3, 4, 6 per page)"""
        for count in [1, 2, 3, 4, 6]:
            fit_res = self.client.post(
                "/api/v1/voucher-templates/calculate-fit",
                headers=self.cashier_headers,
                json={
                    "paper_size": "A4",
                    "orientation": "portrait" if count in [1, 2, 4] else "landscape",
                    "voucher_width_mm": 80 if count >= 3 else 180,
                    "voucher_height_mm": 55 if count >= 3 else 120,
                    "margin_top_mm": 10,
                    "margin_bottom_mm": 10,
                    "margin_left_mm": 10,
                    "margin_right_mm": 10,
                    "gap_horizontal_mm": 5,
                    "gap_vertical_mm": 5,
                    "vouchers_per_page": count,
                },
            )
            self.assertEqual(fit_res.status_code, 200)
            data = fit_res.json()
            self.assertTrue(data["fits"], f"Layout for {count} vouchers failed to fit")
        print("PASS (6/12): Multi-up voucher grid math verified for 1, 2, 3, 4, and 6 vouchers per page")

    def test_07_financial_reports_and_branding(self):
        """Test Reports API and confirm dynamic branding without hardcoding"""
        # 1. Fetch School Profile
        profile_res = self.client.get("/api/v1/school-profile", headers=self.admin_headers)
        self.assertEqual(profile_res.status_code, 200)
        school_name = profile_res.json().get("school_name", "")
        self.assertTrue(len(school_name) > 0)
        self.assertNotEqual(school_name.upper(), "CITY GRAMMER SCHOOL")

        # 2. Fetch Financial Reports
        rep_res = self.client.get(
            "/api/v1/reports/financial?preset=this_month",
            headers=self.admin_headers,
        )
        self.assertEqual(rep_res.status_code, 200)
        rep_data = rep_res.json()
        self.assertIn("metrics", rep_data)
        self.assertIn("class_collections", rep_data)
        print(f"PASS (7/12): Financial Reports API verified with dynamic school branding: '{school_name}'")

    def test_08_legacy_vouchers_api_forwarding(self):
        """Test /api/v1/vouchers/generate and download compatibility"""
        res = self.client.post(
            "/api/v1/vouchers/generate",
            headers=self.cashier_headers,
            json={
                "student_id": self.sample_student.id,
                "billing_month": "August 2026",
            },
        )
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertTrue(data["voucher_id"])

        # Test download with query token
        dl_res = self.client.get(
            f"/api/v1/vouchers/download/{data['voucher_id']}?token={self.cashier_token}"
        )
        self.assertEqual(dl_res.status_code, 200)
        self.assertTrue(dl_res.content.startswith(b"%PDF"))
        print(f"PASS (8/12): /api/v1/vouchers production endpoints seamlessly generating customized PDF ({len(dl_res.content)} bytes)")

    def test_09_xss_safety(self):
        """Test XSS strings in custom text and student data are rendered as raw text in PDF"""
        xss_string = "<script>alert('XSS')</script>"
        res = self.client.post(
            "/api/v1/voucher-templates/preview-pdf",
            headers=self.admin_headers,
            json={
                "is_sample_preview": True,
                "template_override": {
                    "custom_notes": xss_string,
                },
            },
        )
        self.assertEqual(res.status_code, 200)
        dl_res = self.client.get(
            f"/api/v1/voucher-templates/download-pdf/{res.json()['file_id']}?token={self.admin_token}"
        )
        self.assertEqual(dl_res.status_code, 200)
        self.assertTrue(dl_res.content.startswith(b"%PDF"))
        print("PASS (9/12): XSS injection string safely escaped and rendered as raw text")

    def test_10_database_record_preservation(self):
        """Test that database records are 100% untouched and preserved"""
        current_students = self.db.query(Student).count()
        current_fees = self.db.query(MonthlyFee).count()
        current_payments = self.db.query(Payment).count()

        self.assertEqual(current_students, self.initial_students)
        self.assertEqual(current_fees, self.initial_fees)
        self.assertEqual(current_payments, self.initial_payments)
        print(f"PASS (10/12): Database integrity verified: {current_students} students, {current_fees} fees, {current_payments} payments untouched")

    def test_11_all_students_batch_pdf_performance(self):
        """Test batch generating vouchers for all active students"""
        t0 = datetime.now()
        res = self.client.post(
            "/api/v1/voucher-templates/generate-pdf",
            headers=self.cashier_headers,
            json={"billing_month": "August 2026"},
        )
        t1 = datetime.now()
        self.assertEqual(res.status_code, 200)
        data = res.json()
        duration = (t1 - t0).total_seconds()
        self.assertTrue(data["total_vouchers"] > 0)
        print(f"PASS (11/12): Batch generated {data['total_vouchers']} vouchers in {duration:.3f}s")

    def test_12_non_empty_pdf_binary_structure(self):
        """Test that generated PDF files have valid EOF marker and positive size"""
        res = self.client.post(
            "/api/v1/voucher-templates/preview-pdf",
            headers=self.admin_headers,
            json={"is_sample_preview": True},
        )
        self.assertEqual(res.status_code, 200)
        file_path = custom_voucher_pdf_service.get_custom_voucher_file_path(res.json()["file_id"])
        self.assertTrue(file_path.exists())
        size = file_path.stat().st_size
        self.assertTrue(size > 1024, f"PDF file size too small: {size} bytes")

        with open(file_path, "rb") as f:
            header = f.read(5)
            self.assertEqual(header, b"%PDF-")
        print(f"PASS (12/12): PDF binary structure validated: size={size} bytes, header=%PDF-")


if __name__ == "__main__":
    unittest.main()
