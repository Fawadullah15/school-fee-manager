import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.db.session import get_db

client = TestClient(app)


def setup_student_and_fee(student_id_code: str, class_name: str, fee_amount: float = 5000.0):
    # 1. Create Student
    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": student_id_code,
            "first_name": "Test",
            "last_name": "Student",
            "father_name": "Parent Name",
            "guardian_phone": "03001112233",
            "class_name": class_name,
            "admission_date": "2026-08-01",
            "monthly_fee": fee_amount,
            "discount": 0.0,
            "status": "Active",
        },
    )
    student_id = s_res.json()["id"]

    # 2. Create Fee Structure if not exists
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": class_name,
            "name": f"{class_name} Standard",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": fee_amount}],
        },
    )

    # 3. Generate August 2026 Fee
    client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 8, "class_name": class_name},
    )

    # 4. Get generated fee ID
    fee_res = client.get(f"/api/v1/monthly-fees?student_id={student_id}&billing_month=8")
    fee_id = fee_res.json()["items"][0]["id"]

    return student_id, fee_id


def test_full_payment_success():
    student_id, fee_id = setup_student_and_fee("ST-PAY-001", "Class 1", 5000.0)

    # Record full payment
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
            "notes": "Paid full monthly fee",
        },
    )
    assert pay_res.status_code == 201
    pay_data = pay_res.json()
    assert pay_data["amount"] == 5000.0
    assert pay_data["receipt_number"].startswith("REC-2026-")
    assert len(pay_data["allocations"]) == 1
    assert pay_data["allocations"][0]["allocated_amount"] == 5000.0

    # Verify voucher is now Paid
    voucher = client.get(f"/api/v1/monthly-fees/{fee_id}").json()
    assert voucher["status"] == "Paid"
    assert voucher["paid_amount"] == 5000.0
    assert voucher["remaining_balance"] == 0.0
    assert voucher["total_due"] == 5000.0  # Original total due unchanged!


def test_partial_payment_and_subsequent_completion():
    student_id, fee_id = setup_student_and_fee("ST-PAY-002", "Class 2", 6000.0)

    # 1. First Partial Payment: Rs. 2,000
    pay1_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 2000.0,
            "payment_method": "Cash",
            "reference_number": "REC-101",
            "payment_date": "2026-08-10",
        },
    )
    assert pay1_res.status_code == 201

    # Check voucher is Partially Paid
    v1 = client.get(f"/api/v1/monthly-fees/{fee_id}").json()
    assert v1["status"] == "Partially Paid"
    assert v1["paid_amount"] == 2000.0
    assert v1["remaining_balance"] == 4000.0
    assert v1["total_due"] == 6000.0

    # 2. Second Payment: Rs. 4,000 to complete
    pay2_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 4000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
        },
    )
    assert pay2_res.status_code == 201

    # Check voucher is now fully Paid
    v2 = client.get(f"/api/v1/monthly-fees/{fee_id}").json()
    assert v2["status"] == "Paid"
    assert v2["paid_amount"] == 6000.0
    assert v2["remaining_balance"] == 0.0


def test_overpayment_rejected():
    student_id, fee_id = setup_student_and_fee("ST-PAY-003", "Class 3", 4000.0)

    # Try to pay Rs. 5,000 on a Rs. 4,000 voucher
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
        },
    )
    assert pay_res.status_code == 400
    assert "exceeds" in pay_res.json()["detail"].lower()


def test_zero_and_negative_payment_rejected():
    student_id, _ = setup_student_and_fee("ST-PAY-004", "Class 4", 5000.0)

    # Zero amount
    res0 = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 0.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
        },
    )
    assert res0.status_code in [400, 422]

    # Negative amount
    res_neg = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": -500.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
        },
    )
    assert res_neg.status_code in [400, 422]


def test_payment_reversal_restores_voucher_balance():
    student_id, fee_id = setup_student_and_fee("ST-PAY-005", "Class 9", 5000.0)

    # 1. Pay Rs. 5,000
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
        },
    )
    payment_id = pay_res.json()["id"]

    # Verify Paid
    assert client.get(f"/api/v1/monthly-fees/{fee_id}").json()["status"] == "Paid"

    # 2. Reverse payment
    from backend.app.models.user import User
    from backend.app.core.security import hash_pin, create_access_token
    db = next(get_db())
    try:
        admin = db.query(User).filter(User.username == "admin_pay_rev").first()
        if not admin:
            admin = User(
                name="Pay Admin",
                username="admin_pay_rev",
                pin_hash=hash_pin("1234"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
        token = create_access_token(payload={"sub": admin.username, "role": admin.role})
        admin_headers = {"Authorization": f"Bearer {token}"}
    finally:
        db.close()

    rev_res = client.post(
        f"/api/v1/payments/{payment_id}/reverse",
        json={"reason": "Payment entered by mistake on wrong student ID"},
        headers=admin_headers,
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["is_reversed"] is True

    # 3. Verify voucher is restored to Unpaid with full balance
    restored_v = client.get(f"/api/v1/monthly-fees/{fee_id}").json()
    assert restored_v["status"] == "Unpaid"
    assert restored_v["paid_amount"] == 0.0
    assert restored_v["remaining_balance"] == 5000.0


def test_student_ledger_running_balance():
    student_id, _ = setup_student_and_fee("ST-PAY-006", "Class 10", 7000.0)

    # Record partial payment Rs. 3,000
    client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 3000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-15",
        },
    )

    # Fetch ledger
    ledger_res = client.get(f"/api/v1/payments/students/{student_id}/ledger")
    assert ledger_res.status_code == 200
    ledger = ledger_res.json()
    assert ledger["total_billed"] == 7000.0
    assert ledger["total_paid"] == 3000.0
    assert ledger["current_balance"] == 4000.0
    assert len(ledger["entries"]) >= 2


def test_payment_history_three_tabs_and_date_filtering():
    """
    Test the 3 Payment History viewing modes:
    1. Overall History with Date filtering and Total Collected summation.
    2. Class-Wise filtering isolating payments only from the target class.
    3. Individual Student filtering isolating payments for a single student.
    4. Verify Payment Date filtering distinguishes Payment Date from Fee Month.
    """
    s1_id, _ = setup_student_and_fee("ST-HIST-01", "Grade 7", 5000.0)
    s2_id, _ = setup_student_and_fee("ST-HIST-02", "Grade 8", 4000.0)

    # Student 1 payment on 2026-08-05
    p1 = client.post(
        "/api/v1/payments",
        json={
            "student_id": s1_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-05",
        },
    ).json()

    # Student 2 payment on 2026-08-20 (omits payment_method, automatically defaults to Cash)
    p2 = client.post(
        "/api/v1/payments",
        json={
            "student_id": s2_id,
            "amount": 4000.0,
            "payment_date": "2026-08-20",
        },
    ).json()
    assert p2["payment_method"] == "Cash"

    # Non-cash payment methods must be strictly rejected
    invalid_method_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": s2_id,
            "amount": 1000.0,
            "payment_method": "Bank Transfer",
            "payment_date": "2026-08-21",
        },
    )
    assert invalid_method_res.status_code in (400, 422)

    # 1. Overall History with Date Range (covers both payments)
    all_res = client.get("/api/v1/payments?date_from=2026-08-01&date_to=2026-08-31").json()
    assert all_res["total"] >= 2
    assert all_res["total_collected"] >= 9000.0
    receipts = [item["receipt_number"] for item in all_res["items"]]
    assert p1["receipt_number"] in receipts
    assert p2["receipt_number"] in receipts

    # Overall History with Narrow Date Range (only covers Student 1 on 2026-08-05)
    narrow_res = client.get("/api/v1/payments?date_from=2026-08-01&date_to=2026-08-10").json()
    narrow_receipts = [item["receipt_number"] for item in narrow_res["items"]]
    assert p1["receipt_number"] in narrow_receipts
    assert p2["receipt_number"] not in narrow_receipts

    # 2. Class-Wise History: Filter Grade 7
    g7_res = client.get("/api/v1/payments?class_name=Grade%207").json()
    assert any(item["receipt_number"] == p1["receipt_number"] for item in g7_res["items"])
    assert not any(item["receipt_number"] == p2["receipt_number"] for item in g7_res["items"])

    # 3. Individual Student History: Filter Student 2
    st2_res = client.get(f"/api/v1/payments?student_id={s2_id}").json()
    assert st2_res["total"] == 1
    assert st2_res["total_collected"] == 4000.0
    assert st2_res["items"][0]["receipt_number"] == p2["receipt_number"]

