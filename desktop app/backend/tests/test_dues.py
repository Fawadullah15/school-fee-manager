import sys
import uuid
from datetime import date, timedelta
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.services.dues_service import calculate_age_and_bracket, parse_date

client = TestClient(app)


def _setup_dues_student(code, class_label, fee_amount, first_name, last_name,
                        father_name, guardian_phone):
    """Create fully self-owned data for one dues test.

    Earlier suites in a shared test DB may wipe/replace seeded rows
    (including the default "Tuition Fee" head) or already own the plain
    class/student codes, so every call creates a unique student, class,
    fee head, fee structure and generated August 2026 fee through the API
    instead of looking seeded data up. The generated fee's exact amount
    is verified before the test uses it.
    Returns (student_id, unique_student_code, unique_class_name).
    """
    suffix = uuid.uuid4().hex[:10]
    unique_code = f"{code}-{suffix}"
    unique_class = f"{class_label} DuesIso {suffix}"

    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": unique_code,
            "first_name": first_name,
            "last_name": last_name,
            "father_name": father_name,
            "guardian_phone": guardian_phone,
            "class_name": unique_class,
            "admission_date": "2026-08-01",
            "monthly_fee": fee_amount,
            "discount": 0.0,
            "status": "Active",
        },
    )
    assert s_res.status_code in (200, 201), s_res.text
    student_id = s_res.json()["id"]

    head_res = client.post(
        "/api/v1/fee-heads",
        json={
            "name": f"Tuition Fee DuesIso {suffix}",
            "description": "Isolated tuition head for dues tests",
            "fee_type": "Recurring",
            "default_amount": fee_amount,
            "is_active": True,
        },
    )
    assert head_res.status_code in (200, 201), head_res.text

    structure_res = client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": unique_class,
            "name": f"{unique_class} Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": head_res.json()["id"], "amount": fee_amount}],
        },
    )
    assert structure_res.status_code in (200, 201), structure_res.text

    gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 8, "class_name": unique_class},
    )
    assert gen_res.status_code in (200, 201), gen_res.text

    fee_res = client.get(
        "/api/v1/monthly-fees",
        params={"student_id": student_id, "billing_year": 2026, "billing_month": 8},
    )
    assert fee_res.status_code == 200, fee_res.text
    items = fee_res.json()["items"]
    assert len(items) == 1, items
    assert items[0]["total_due"] == fee_amount
    assert items[0]["paid_amount"] == 0.0
    assert items[0]["remaining_balance"] == fee_amount
    assert items[0]["status"] == "Unpaid"

    return student_id, unique_code, unique_class


def test_aging_bracket_calculation_unit():
    ref_date = date(2026, 8, 16)

    # 1. Current (due in future or today)
    future_date = date(2026, 8, 20)
    age, label, key = calculate_age_and_bracket(future_date, ref_date)
    assert age == 0
    assert label == "Current"
    assert key == "current"

    # 2. 1-30 Days (due 10 days ago)
    past_10d = date(2026, 8, 6)
    age, label, key = calculate_age_and_bracket(past_10d, ref_date)
    assert age == 10
    assert label == "1–30 Days"
    assert key == "1_30"

    # 3. 31-60 Days (due 45 days ago)
    past_45d = ref_date - timedelta(days=45)
    age, label, key = calculate_age_and_bracket(past_45d, ref_date)
    assert age == 45
    assert label == "31–60 Days"
    assert key == "31_60"

    # 4. 61-90 Days (due 75 days ago)
    past_75d = ref_date - timedelta(days=75)
    age, label, key = calculate_age_and_bracket(past_75d, ref_date)
    assert age == 75
    assert label == "61–90 Days"
    assert key == "61_90"

    # 5. 90+ Days (due 120 days ago)
    past_120d = ref_date - timedelta(days=120)
    age, label, key = calculate_age_and_bracket(past_120d, ref_date)
    assert age == 120
    assert label == "90+ Days"
    assert key == "90_plus"


def test_dues_summary_and_full_reconciliation():
    # 1. Setup isolated Student 1 (Rs. 6,000) & Student 2 (Rs. 8,000),
    # each in its own unique class with its own fee head/structure/fee.
    s1_id, _s1_code, class_a = _setup_dues_student(
        "ST-DUES-01", "Class DuesA", 6000.0,
        "Bilal", "Hassan", "Hassan Raza", "03001112233")
    s2_id, _s2_code, class_b = _setup_dues_student(
        "ST-DUES-02", "Class DuesB", 8000.0,
        "Fatima", "Noor", "Noor Muhammad", "03004445566")

    # 2. Record Partial Payment for S1 (Rs. 2,000 against Rs. 6,000 -> Rs. 4,000 remaining)
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": s1_id,
            "amount": 2000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-16",
        },
    )
    assert pay_res.status_code == 201, pay_res.text
    assert pay_res.json()["amount"] == 2000.0

    # 3. Fetch Dues Summary
    summary_res = client.get("/api/v1/dues/summary")
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["is_reconciled"] is True
    assert summary["total_outstanding"] >= 12000.0

    # 4. Fetch Student Dues List
    students_res = client.get("/api/v1/dues/students", params={"class_name": class_a, "page_size": 200})
    assert students_res.status_code == 200
    s_list = students_res.json()
    s1_item = next(item for item in s_list["items"] if item["student_id"] == s1_id)
    assert s1_item["outstanding_balance"] == 4000.0
    assert s1_item["total_charges"] == 6000.0
    assert s1_item["total_paid"] == 2000.0

    # 5. Fetch Class Dues Summary & Verify Reconciliation
    classes_res = client.get("/api/v1/dues/classes")
    assert classes_res.status_code == 200
    c_list = classes_res.json()
    # Unique classes: each class total is exactly this test's own dues.
    cA_item = next(item for item in c_list["items"] if item["class_name"] == class_a)
    assert cA_item["total_outstanding"] == 4000.0
    cB_item = next(item for item in c_list["items"] if item["class_name"] == class_b)
    assert cB_item["total_outstanding"] == 8000.0

    sum_of_classes = sum(item["total_outstanding"] for item in c_list["items"])
    sum_of_aging = sum(b["amount"] for b in summary["aging_breakdown"])
    assert round(sum_of_classes, 2) == round(summary["total_outstanding"], 2)
    assert round(sum_of_aging, 2) == round(summary["total_outstanding"], 2)


def test_full_payment_removes_student_from_dues_list():
    # 1. Create isolated student with a Rs. 5,000 August 2026 fee
    s_id, s_code, _class = _setup_dues_student(
        "ST-DUES-CLEAR-01", "Class DuesC", 5000.0,
        "Danyal", "Khan", "Kamran Khan", "03339998877")

    # Check student is in dues with the exact outstanding amount
    d_res1 = client.get("/api/v1/dues/students", params={"search": s_code, "page_size": 200})
    assert d_res1.status_code == 200, d_res1.text
    own = [item for item in d_res1.json()["items"] if item["student_id"] == s_id]
    assert len(own) == 1
    assert own[0]["outstanding_balance"] == 5000.0

    # Full Payment
    pay_res = client.post(
        "/api/v1/payments",
        json={"student_id": s_id, "amount": 5000.0, "payment_method": "Cash", "payment_date": "2026-08-16"},
    )
    assert pay_res.status_code == 201, pay_res.text
    assert pay_res.json()["amount"] == 5000.0

    # Check student disappears from dues
    d_res2 = client.get("/api/v1/dues/students", params={"search": s_code, "page_size": 200})
    assert d_res2.status_code == 200, d_res2.text
    assert not any(item["student_id"] == s_id for item in d_res2.json()["items"])


def test_inactive_student_historical_dues_preserved():
    # 1. Create isolated student with a Rs. 4,500 August 2026 fee
    s_id, s_code, _class = _setup_dues_student(
        "ST-DUES-INACT-01", "Class DuesD", 4500.0,
        "Zeeshan", "Ali", "Ali Nawaz", "03123456789")

    # Mark Left
    status_res = client.patch(f"/api/v1/students/{s_id}/status", json={"status": "Left"})
    assert status_res.status_code == 200, status_res.text

    # Verify student still appears in dues query with status Left
    d_res = client.get(
        "/api/v1/dues/students", params={"status": "Left", "search": s_code, "page_size": 200})
    assert d_res.status_code == 200
    items = d_res.json()["items"]
    assert len(items) == 1
    assert items[0]["student_id"] == s_id
    assert items[0]["status"] in ["Inactive", "Left"]
    assert items[0]["outstanding_balance"] == 4500.0
