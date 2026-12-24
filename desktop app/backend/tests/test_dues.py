import sys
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
    # 1. Setup Student 1 (Class DuesA) & Student 2 (Class DuesB)
    s1_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-DUES-01",
            "first_name": "Bilal",
            "last_name": "Hassan",
            "father_name": "Hassan Raza",
            "guardian_phone": "03001112233",
            "class_name": "Class DuesA",
            "admission_date": "2026-08-01",
            "monthly_fee": 6000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    s1_id = s1_res.json()["id"]

    s2_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-DUES-02",
            "first_name": "Fatima",
            "last_name": "Noor",
            "father_name": "Noor Muhammad",
            "guardian_phone": "03004445566",
            "class_name": "Class DuesB",
            "admission_date": "2026-08-01",
            "monthly_fee": 8000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    s2_id = s2_res.json()["id"]

    # 2. Setup Fee Structures
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")

    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class DuesA",
            "name": "Class DuesA Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 6000.0}],
        },
    )
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class DuesB",
            "name": "Class DuesB Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 8000.0}],
        },
    )

    # 3. Generate Fees for August 2026
    client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 8, "class_name": "Class DuesA"})
    client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 8, "class_name": "Class DuesB"})

    # 4. Record Partial Payment for S1 (Rs. 2,000 against Rs. 6,000 -> Rs. 4,000 remaining)
    client.post(
        "/api/v1/payments",
        json={
            "student_id": s1_id,
            "amount": 2000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-16",
        },
    )

    # 5. Fetch Dues Summary
    summary_res = client.get("/api/v1/dues/summary")
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["is_reconciled"] is True
    assert summary["total_outstanding"] >= 12000.0

    # 6. Fetch Student Dues List
    students_res = client.get("/api/v1/dues/students?class_name=Class DuesA")
    assert students_res.status_code == 200
    s_list = students_res.json()
    s1_item = next(item for item in s_list["items"] if item["student_id"] == s1_id)
    assert s1_item["outstanding_balance"] == 4000.0
    assert s1_item["total_charges"] == 6000.0
    assert s1_item["total_paid"] == 2000.0

    # 7. Fetch Class Dues Summary & Verify Reconciliation
    classes_res = client.get("/api/v1/dues/classes")
    assert classes_res.status_code == 200
    c_list = classes_res.json()
    cA_item = next(item for item in c_list["items"] if item["class_name"] == "Class DuesA")
    assert cA_item["total_outstanding"] >= 4000.0

    sum_of_classes = sum(item["total_outstanding"] for item in c_list["items"])
    sum_of_aging = sum(b["amount"] for b in summary["aging_breakdown"])
    assert round(sum_of_classes, 2) == round(summary["total_outstanding"], 2)
    assert round(sum_of_aging, 2) == round(summary["total_outstanding"], 2)


def test_full_payment_removes_student_from_dues_list():
    # 1. Create Student
    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-DUES-CLEAR-01",
            "first_name": "Danyal",
            "last_name": "Khan",
            "father_name": "Kamran Khan",
            "guardian_phone": "03339998877",
            "class_name": "Class DuesC",
            "admission_date": "2026-08-01",
            "monthly_fee": 5000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    s_id = s_res.json()["id"]

    # Fee Structure & Gen
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class DuesC",
            "name": "Class DuesC Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 5000.0}],
        },
    )
    client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 8, "class_name": "Class DuesC"})

    # Check student is in dues
    d_res1 = client.get(f"/api/v1/dues/students?search=ST-DUES-CLEAR-01")
    assert any(item["student_id"] == s_id for item in d_res1.json()["items"])

    # Full Payment
    client.post(
        "/api/v1/payments",
        json={"student_id": s_id, "amount": 5000.0, "payment_method": "Cash", "payment_date": "2026-08-16"},
    )

    # Check student disappears from dues
    d_res2 = client.get(f"/api/v1/dues/students?search=ST-DUES-CLEAR-01")
    assert not any(item["student_id"] == s_id for item in d_res2.json()["items"])


def test_inactive_student_historical_dues_preserved():
    # 1. Create Student
    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-DUES-INACT-01",
            "first_name": "Zeeshan",
            "last_name": "Ali",
            "father_name": "Ali Nawaz",
            "guardian_phone": "03123456789",
            "class_name": "Class DuesD",
            "admission_date": "2026-08-01",
            "monthly_fee": 4500.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    s_id = s_res.json()["id"]

    # Structure & Generation
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class DuesD",
            "name": "Class DuesD Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 4500.0}],
        },
    )
    client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 8, "class_name": "Class DuesD"})

    # Mark Left
    client.patch(f"/api/v1/students/{s_id}/status", json={"status": "Left"})

    # Verify student still appears in dues query with status Left
    d_res = client.get(f"/api/v1/dues/students?status=Left&search=ST-DUES-INACT-01")
    assert d_res.status_code == 200
    items = d_res.json()["items"]
    assert len(items) == 1
    assert items[0]["student_id"] == s_id
    assert items[0]["status"] in ["Inactive", "Left"]
    assert items[0]["outstanding_balance"] == 4500.0


