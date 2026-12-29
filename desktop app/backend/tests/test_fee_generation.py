import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)


def test_fee_generation_preview_and_execute():
    # 1. Setup Student in Class 6
    student_payload = {
        "student_id": "ST-GEN-001",
        "first_name": "Tariq",
        "last_name": "Jameel",
        "father_name": "Jameel Khan",
        "guardian_phone": "03001234444",
        "class_name": "Class 6",
        "admission_date": "2026-08-01",
        "monthly_fee": 5000.0,
        "discount": 0.0,
        "status": "Active",
    }
    s_res = client.post("/api/v1/students", json=student_payload)
    assert s_res.status_code == 201
    student_id = s_res.json()["id"]

    # 2. Get Tuition Fee Head & Create Class 6 Fee Structure
    heads_res = client.get("/api/v1/fee-heads")
    heads = heads_res.json()
    tuition_head = next(h for h in heads if h["name"] == "Tuition Fee")
    exam_head = next(h for h in heads if h["name"] == "Exam Fee")

    struct_payload = {
        "class_name": "Class 6",
        "name": "Class 6 Standard 2026",
        "effective_from": "2026-08-01",
        "is_active": True,
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 6000.0},
            {"fee_head_id": exam_head["id"], "amount": 500.0},
        ],
    }
    struct_res = client.post("/api/v1/fee-structures", json=struct_payload)
    assert struct_res.status_code == 201

    # 3. Preview Generation for August 2026 (Month 8)
    preview_req = {
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Class 6",
    }
    prev_res = client.post("/api/v1/fee-generation/preview", json=preview_req)
    assert prev_res.status_code == 200
    prev_data = prev_res.json()
    assert prev_data["students_eligible"] == 1
    assert prev_data["to_generate"] == 1
    assert prev_data["estimated_current_amount"] == 6500.0
    assert prev_data["estimated_total_due"] == 6500.0
    assert len(prev_data["exceptions"]) == 0

    # 4. Execute Generation for August 2026
    gen_req = {
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Class 6",
        "due_date": "2026-08-10",
        "remarks": "August 2026 Fee Run",
    }
    gen_res = client.post("/api/v1/fee-generation/generate", json=gen_req)
    assert gen_res.status_code == 201
    gen_data = gen_res.json()
    assert gen_data["fees_generated"] == 1
    assert gen_data["already_existed"] == 0
    assert gen_data["total_current_amount"] == 6500.0
    assert gen_data["total_due_amount"] == 6500.0

    # 5. Fetch Generated Monthly Fee Record
    fee_list_res = client.get(f"/api/v1/monthly-fees?student_id={student_id}&billing_year=2026&billing_month=8")
    assert fee_list_res.status_code == 200
    fee_items = fee_list_res.json()["items"]
    assert len(fee_items) == 1
    fee = fee_items[0]
    assert fee["billing_period"] == "August 2026"
    assert fee["current_amount"] == 6500.0
    assert fee["previous_arrears"] == 0.0
    assert fee["total_due"] == 6500.0
    assert fee["status"] == "Unpaid"
    assert len(fee["items"]) == 2


def test_duplicate_generation_idempotency():
    # Attempt to re-generate for August 2026 for Class 6
    gen_req = {
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Class 6",
    }
    gen_res = client.post("/api/v1/fee-generation/generate", json=gen_req)
    assert gen_res.status_code == 201
    data = gen_res.json()
    assert data["fees_generated"] == 0
    assert data["already_existed"] >= 1  # Existing record recognized


def test_concession_application_in_monthly_fee():
    # 1. Create Student in Class 7
    student_payload = {
        "student_id": f"ST-CONC-{__import__('uuid').uuid4().hex[:8]}",
        "first_name": "Zahid",
        "last_name": "Hussain",
        "father_name": "Hussain Shah",
        "guardian_phone": "03001235555",
        "class_name": "Grade 7-ConcessionTest",
        "admission_date": "2026-08-01",
        "monthly_fee": 5000.0,
        "discount": 0.0,
        "status": "Active",
    }
    s_res = client.post("/api/v1/students", json=student_payload)
    assert s_res.status_code == 201
    student_id = s_res.json()["id"]

    # 2. Structure for Class 7 (Tuition = Rs. 5000)
    heads_res = client.get("/api/v1/fee-heads")
    tuition_head = next(h for h in heads_res.json() if h["name"] == "Tuition Fee")

    struct_res = client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Grade 7-ConcessionTest",
            "name": "Concession Test Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": tuition_head["id"], "amount": 5000.0}],
        },
    )
    assert struct_res.status_code == 201

    # 3. Grant 20% Concession on Tuition Fee
    conc_res = client.post(
        "/api/v1/concessions",
        json={
            "student_id": student_id,
            "fee_head_id": tuition_head["id"],
            "concession_type": "Percentage",
            "value": 20.0,
            "effective_from": "2026-08-01",
            "reason": "Scholarship",
        },
    )
    assert conc_res.status_code == 201

    # 4. Generate September 2026 Fee for Class 7
    gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 9, "class_name": "Grade 7-ConcessionTest"},
    )
    assert gen_res.status_code == 201
    data = gen_res.json()
    assert data["fees_generated"] == 1
    # 5000 - 20% (1000) = 4000
    assert data["total_current_amount"] == 4000.0

    # 5. Check itemized breakdown in voucher
    voucher_res = client.get(f"/api/v1/monthly-fees?student_id={student_id}&billing_month=9")
    fee = voucher_res.json()["items"][0]
    assert fee["current_amount"] == 4000.0
    item = fee["items"][0]
    assert item["amount"] == 5000.0
    assert item["concession_amount"] == 1000.0
    assert item["final_amount"] == 4000.0


def test_arrears_carry_forward_chain():
    # Student in Class 6 had August 2026 fee generated of Rs. 6,500 with unpaid status
    # Now generate September 2026 fee for Class 6 (Base 6500 + Arrears 6500 = Total Due 13,000)
    gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 9, "class_name": "Class 6"},
    )
    assert gen_res.status_code == 201
    data = gen_res.json()
    assert data["fees_generated"] == 1
    assert data["total_current_amount"] == 6500.0
    assert data["total_arrears_amount"] == 6500.0
    assert data["total_due_amount"] == 13000.0


def test_historical_immutability():
    # Modify Class 6 structure to Tuition Rs. 8,000
    structs = client.get("/api/v1/fee-structures?class_name=Class 6").json()
    struct_id = structs[0]["id"]
    heads_res = client.get("/api/v1/fee-heads").json()
    tuition_head = next(h for h in heads_res if h["name"] == "Tuition Fee")

    client.put(
        f"/api/v1/fee-structures/{struct_id}",
        json={
            "items": [{"fee_head_id": tuition_head["id"], "amount": 8000.0}],
        },
    )

    # Verify previously generated August fee is IMMUTABLE and still shows Rs. 6,500
    aug_fees = client.get("/api/v1/monthly-fees?class_name=Class 6&billing_month=8").json()
    assert aug_fees["items"][0]["current_amount"] == 6500.0
