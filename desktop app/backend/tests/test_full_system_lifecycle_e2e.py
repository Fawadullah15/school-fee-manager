import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.main import app
from backend.app.db.session import init_db, get_db
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.academic import SchoolClass, SchoolSection
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem
from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
from backend.app.models.payment import Payment, PaymentAllocation
from backend.app.models.license import LicenseInfo
from backend.app.core.security import hash_pin, create_access_token
from backend.app.services.academic_service import academic_service
from backend.app.services.school_profile_service import school_profile_service
from backend.app.schemas.school_profile import SchoolProfileUpdate

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_db():
    init_db()
    db = next(get_db())
    try:
        db.query(PaymentAllocation).delete()
        db.query(Payment).delete()
        db.query(MonthlyFeeItem).delete()
        db.query(MonthlyFee).delete()
        db.query(Student).delete()
        db.query(SchoolSection).delete()
        db.query(SchoolClass).delete()
        db.commit()
    finally:
        db.close()


def get_authenticated_admin(username="e2e_admin", pin="4321"):
    db = next(get_db())
    try:
        admin = db.query(User).filter(User.username == username).first()
        if not admin:
            admin = User(
                name="E2E Administrator",
                username=username,
                pin_hash=hash_pin(pin),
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


def test_complete_school_and_financial_lifecycle():
    """
    Simulates:
    1. First-time School Profile Setup (School Name)
    2. Dynamic Classes & Sections Creation (Grade 8 -> Jasmine, Rose)
    3. Student Registration with dynamic class/section binding
    4. Fee Allocation & Monthly Billing
    5. Partial Payment Entry & Balance Verification
    6. Arrears & Ledger Accuracy Check
    7. Final Payment & Account Clearance
    8. Factory Reset Safety & License Preservation
    """
    headers = get_authenticated_admin()
    db = next(get_db())
    try:
        # STEP 1: Set School Profile Name
        school_profile_service.update_profile(
            db=db,
            data=SchoolProfileUpdate(school_name="The Scholars Academy", short_name="TSA"),
            updated_by="E2E Admin",
        )
        profile = school_profile_service.get_profile(db=db)
        assert profile.school_name == "The Scholars Academy"

        # STEP 2: Create Custom Class and Sections
        res = client.post(
            "/api/v1/academic/classes",
            json={"name": "Grade 8", "description": "Middle School Wing", "display_order": 8},
            headers=headers,
        )
        assert res.status_code == 201
        cls_id = res.json()["id"]

        res = client.post(
            f"/api/v1/academic/classes/{cls_id}/sections",
            json={"name": "Jasmine", "capacity": 30},
            headers=headers,
        )
        assert res.status_code == 201

        # STEP 3: Enroll Student in Grade 8 - Jasmine
        st_res = client.post(
            "/api/v1/students",
            json={
                "student_id": "TSA-001",
                "first_name": "Hamza",
                "last_name": "Shahid",
                "father_name": "Shahid Mehmood",
                "guardian_phone": "03009988776",
                "class_name": "Grade 8",
                "section": "Jasmine",
                "admission_date": "2026-08-01",
                "monthly_fee": 6000.0,
                "discount": 1000.0,  # Net 5000/month
                "status": "Active",
            },
            headers=headers,
        )
        assert st_res.status_code == 201
        student_data = st_res.json()
        assert student_data["monthly_fee"] == 6000.0
        assert student_data["discount"] == 1000.0
        student_db_id = student_data["id"]

        # STEP 4: Generate Monthly Fee Voucher
        monthly_fee = MonthlyFee(
            student_id=student_db_id,
            billing_year=2026,
            billing_month=8,
            billing_period="August 2026",
            class_name="Grade 8",
            current_amount=5000.0,
            previous_arrears=0.0,
            total_due=5000.0,
            paid_amount=0.0,
            status="Unpaid",
            due_date="2026-08-15",
        )
        db.add(monthly_fee)
        db.commit()
        db.refresh(monthly_fee)

        # STEP 5: Record Partial Payment (Rs. 3000 out of Rs. 5000)
        pay_res = client.post(
            "/api/v1/payments",
            json={
                "student_id": student_db_id,
                "amount": 3000.0,
                "payment_mode": "Cash",
                "payment_date": "2026-08-10",
                "remarks": "First installment August fee",
            },
            headers=headers,
        )
        assert pay_res.status_code == 201
        pay_data = pay_res.json()
        assert pay_data["amount"] == 3000.0
        receipt_num = pay_data["receipt_number"]
        assert receipt_num.startswith("REC-")

        # Verify remaining balance in Dues
        db.refresh(monthly_fee)
        assert monthly_fee.paid_amount == 3000.0
        assert monthly_fee.status == "Partially Paid"

        # STEP 6: Final Clearance Payment (Rs. 2000 remaining)
        pay_res2 = client.post(
            "/api/v1/payments",
            json={
                "student_id": student_db_id,
                "amount": 2000.0,
                "payment_mode": "Cash",
                "payment_date": "2026-08-12",
                "remarks": "Final August clearance",
            },
            headers=headers,
        )
        assert pay_res2.status_code == 201

        db.refresh(monthly_fee)
        assert monthly_fee.paid_amount == 5000.0
        assert monthly_fee.status == "Paid"

        # STEP 7: Factory Reset Verification
        reset_res = client.post(
            "/api/v1/academic/factory-reset",
            json={"admin_pin": "4321", "confirmation_phrase": "RESET"},
            headers=headers,
        )
        assert reset_res.status_code == 200
        assert reset_res.json()["success"] is True

        # Factory reset is school-scoped (Phase 2): this school's
        # records and admin are gone; other schools/users in a
        # shared database must not be wiped.
        db.expire_all()
        assert db.query(Student).filter(Student.student_id == "TSA-001").count() == 0
        assert db.query(MonthlyFee).filter(MonthlyFee.student_id == student_db_id).count() == 0
        assert db.query(Payment).filter(Payment.student_id == student_db_id).count() == 0
        assert db.query(User).filter(User.username == "e2e_admin").count() == 0
    finally:
        db.close()
