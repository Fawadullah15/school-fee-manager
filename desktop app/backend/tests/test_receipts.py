import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)


def test_receipt_branding_get_and_update():
    # 1. Get initial settings
    get_res = client.get("/api/v1/settings/receipt")
    assert get_res.status_code == 200
    branding = get_res.json()
    assert "school_name" in branding
    assert "receipt_footer" in branding
    assert branding["thermal_width"] in ["80mm", "58mm"]

    # 2. Update branding
    update_res = client.put(
        "/api/v1/settings/receipt",
        json={
            "school_name": "Army Public School & College",
            "school_address": "Mall Road, Rawalpindi",
            "school_phone": "+92 51 9280123",
            "receipt_footer": "Please keep this slip for examination entry.",
            "thermal_width": "58mm",
        },
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["school_name"] == "Army Public School & College"
    assert updated["receipt_footer"] == "Please keep this slip for examination entry."
    assert updated["thermal_width"] == "58mm"


def test_get_payment_receipt_payload_and_reprint_consistency():
    # 1. Create Student
    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-RCP-01",
            "first_name": "Ayesha",
            "last_name": "Malik",
            "father_name": "Naveed Malik",
            "guardian_phone": "03215556677",
            "class_name": "Grade 6",
            "admission_date": "2026-08-01",
            "monthly_fee": 7500.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    student_id = s_res.json()["id"]

    # 2. Create Fee Structure & Generate Fee
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Grade 6",
            "name": "Grade 6 Fee Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 7500.0}],
        },
    )
    client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 8, "class_name": "Grade 6"},
    )

    # 3. Record Partial Payment: Rs. 5,000
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-16",
            "notes": "Partial payment receipt test",
        },
    )
    assert pay_res.status_code == 201
    payment_id = pay_res.json()["id"]
    receipt_num = pay_res.json()["receipt_number"]

    # 4. Fetch Receipt Payload
    rcp_res = client.get(f"/api/v1/payments/{payment_id}/receipt")
    assert rcp_res.status_code == 200
    receipt = rcp_res.json()

    assert receipt["receipt_number"] == receipt_num
    assert receipt["student_name"] == "Ayesha Malik"
    assert receipt["student_id_code"] == "ST-RCP-01"
    assert receipt["class_name"] == "Grade 6"
    assert receipt["amount_paid"] == 5000.0
    assert receipt["payment_method"] == "Cash"
    assert len(receipt["allocations"]) == 1
    assert receipt["allocations"][0]["allocated_amount"] == 5000.0
    assert receipt["allocations"][0]["voucher_remaining_balance"] == 2500.0
    assert receipt["student_total_outstanding_remaining"] == 2500.0

    # 5. Reprint Consistency: fetching 3 more times must not change data or create payments
    for _ in range(3):
        reprint = client.get(f"/api/v1/payments/{payment_id}/receipt").json()
        assert reprint["receipt_number"] == receipt_num
        assert reprint["amount_paid"] == 5000.0
        assert reprint["student_total_outstanding_remaining"] == 2500.0
