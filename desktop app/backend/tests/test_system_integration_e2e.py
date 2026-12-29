import os
import sys
import time
from pathlib import Path
from fastapi.testclient import TestClient

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.db.session import init_db, get_db

client = TestClient(app)


def get_e2e_admin_headers():
    db = next(get_db())
    try:
        from backend.app.models.user import User
        from backend.app.core.security import hash_pin, create_access_token
        admin = db.query(User).filter(User.username == "superadmin").first()
        if not admin:
            admin = User(
                name="Super Admin",
                username="superadmin",
                pin_hash=hash_pin("1234"),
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


def test_complete_student_lifecycle_multi_month_and_clearance():
    """
    Phase 14 Primary Scenario:
    Admission -> Fee Structure -> Multi-Month Fee Generation (Aug, Sep, Oct)
    -> Partial Payments -> Receipts -> Arrears Carry-Forward -> Final Clearance
    """
    admin_headers = get_e2e_admin_headers()

    # 1. Student Admission
    ts = int(time.time())
    student_payload = {
        "student_id": f"STD-LIFECYCLE-{ts}",
        "first_name": "Ali",
        "last_name": "Khan",
        "father_name": "Tariq Khan",
        "guardian_phone": "03001234567",
        "class_name": "10th",
        "section": "A",
        "admission_date": "2026-08-01",
        "monthly_fee": 5000.0,
        "discount": 0.0,
        "gender": "Male",
    }
    s_res = client.post("/api/v1/students", json=student_payload, headers=admin_headers)
    assert s_res.status_code == 201, f"Student creation failed: {s_res.text}"
    student = s_res.json()
    student_db_id = student["id"]
    assert student["first_name"] == "Ali"
    assert student["class_name"] == "10th"

    # 2. Configure Class 10th Fee Structure (Tuition: 5000, Exam: 1000, Lab: 500 = 6500)
    h_res = client.get("/api/v1/fee-heads", headers=admin_headers)
    heads = h_res.json()
    tuition_head = next((h for h in heads if "tuition" in h["name"].lower()), None)
    exam_head = next((h for h in heads if "exam" in h["name"].lower()), None)
    lab_head = next((h for h in heads if "lab" in h["name"].lower() or "computer" in h["name"].lower()), None)

    if not tuition_head:
        tuition_head = client.post("/api/v1/fee-heads", json={"name": "Tuition Fee", "head_type": "Recurring", "default_amount": 5000.0}, headers=admin_headers).json()
    if not exam_head:
        exam_head = client.post("/api/v1/fee-heads", json={"name": "Exam Fee", "head_type": "Recurring", "default_amount": 1000.0}, headers=admin_headers).json()
    if not lab_head:
        lab_head = client.post("/api/v1/fee-heads", json={"name": "Science Lab Fee", "head_type": "Recurring", "default_amount": 500.0}, headers=admin_headers).json()

    structure_payload = {
        "class_name": "10th",
        "name": f"Class 10th Standard Structure {ts}",
        "effective_from": "2026-08-01",
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 5000.0},
            {"fee_head_id": exam_head["id"], "amount": 1000.0},
            {"fee_head_id": lab_head["id"], "amount": 500.0},
        ],
    }
    client.post("/api/v1/fee-structures", json=structure_payload, headers=admin_headers)

    # 3. Month 1 (August 2026): Generate Fee Voucher
    gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={
            "billing_month": 8,
            "billing_year": 2026,
            "class_name": "10th",
            "due_date": "2026-08-15",
            "notes": "August 2026 Tuition Voucher",
        },
        headers=admin_headers,
    )
    assert gen_res.status_code == 201, f"August fee generation failed: {gen_res.text}"

    # Verify duplicate generation idempotency (MUST NOT create duplicate)
    dup_gen = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_month": 8, "billing_year": 2026, "class_name": "10th", "due_date": "2026-08-15"},
        headers=admin_headers,
    )
    assert dup_gen.status_code == 201
    assert dup_gen.json()["fees_generated"] == 0
    assert dup_gen.json()["already_existed"] >= 1

    # Retrieve August Voucher
    v_res = client.get(f"/api/v1/monthly-fees?student_id={student_db_id}&billing_year=2026&billing_month=8", headers=admin_headers)
    aug_vouchers = v_res.json()["items"]
    assert len(aug_vouchers) == 1
    aug_voucher = aug_vouchers[0]
    assert aug_voucher["total_due"] >= 5000.0
    aug_total = aug_voucher["total_due"]

    # 4. Partial Payment (Pay 3000 against August Voucher)
    p1_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_db_id,
            "amount": 3000.0,
            "payment_date": "2026-08-10",
            "payment_method": "Cash",
            "notes": "August Partial Payment",
            "allocations": [{"monthly_fee_id": aug_voucher["id"], "amount": 3000.0}],
        },
        headers=admin_headers,
    )
    assert p1_res.status_code == 201, f"Payment failed: {p1_res.text}"
    p1_data = p1_res.json()
    assert p1_data["receipt_number"].startswith("REC-2026-")

    # Verify Receipt Details
    receipt_res = client.get(f"/api/v1/payments/{p1_data['id']}/receipt", headers=admin_headers)
    assert receipt_res.status_code == 200, f"Receipt fetch failed: {receipt_res.text}"
    receipt = receipt_res.json()
    assert receipt["student_name"] == "Ali Khan"
    assert receipt["amount_paid"] == 3000.0
    assert len(receipt["allocations"]) == 1

    # Verify August Voucher updated status
    v_res2 = client.get(f"/api/v1/monthly-fees/{aug_voucher['id']}", headers=admin_headers)
    aug_updated = v_res2.json()
    assert aug_updated["paid_amount"] == 3000.0
    assert aug_updated["remaining_balance"] == aug_total - 3000.0
    assert aug_updated["status"] == "Partially Paid"
    aug_remaining = aug_updated["remaining_balance"]

    # 5. Month 2 (September 2026): Generate Fee Voucher (Arrears Carry-Forward)
    g2_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_month": 9, "billing_year": 2026, "class_name": "10th", "due_date": "2026-09-15"},
        headers=admin_headers,
    )
    assert g2_res.status_code == 201

    sep_res = client.get(f"/api/v1/monthly-fees?student_id={student_db_id}&billing_year=2026&billing_month=9", headers=admin_headers)
    sep_vouchers = sep_res.json()["items"]
    assert len(sep_vouchers) == 1
    sep_voucher = sep_vouchers[0]
    # Arrears must include August remaining
    assert sep_voucher["previous_arrears"] == aug_remaining
    assert sep_voucher["total_due"] == sep_voucher["current_amount"] + aug_remaining
    sep_total = sep_voucher["total_due"]

    # 6. Month 3 (October 2026): Generate Fee Voucher (Cumulative Arrears Chain)
    g3_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_month": 10, "billing_year": 2026, "class_name": "10th", "due_date": "2026-10-15"},
        headers=admin_headers,
    )
    assert g3_res.status_code == 201

    oct_res = client.get(f"/api/v1/monthly-fees?student_id={student_db_id}&billing_year=2026&billing_month=10", headers=admin_headers)
    oct_voucher = oct_res.json()["items"][0]
    assert oct_voucher["previous_arrears"] == sep_total
    assert oct_voucher["total_due"] == oct_voucher["current_amount"] + sep_total
    oct_total = oct_voucher["total_due"]

    # 7. Payment Allocation against October Voucher (Pay 10,000)
    p2_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_db_id,
            "amount": 10000.0,
            "payment_date": "2026-10-05",
            "payment_method": "Cash",
            "allocations": [{"monthly_fee_id": oct_voucher["id"], "amount": 10000.0}],
        },
        headers=admin_headers,
    )
    assert p2_res.status_code == 201

    # 8. Final Clearance Payment
    oct_updated = client.get(f"/api/v1/monthly-fees/{oct_voucher['id']}", headers=admin_headers).json()
    remaining_to_clear = oct_updated["remaining_balance"]
    assert remaining_to_clear == oct_total - 10000.0

    p_final = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_db_id,
            "amount": remaining_to_clear,
            "payment_date": "2026-10-10",
            "payment_method": "Cash",
            "allocations": [{"monthly_fee_id": oct_voucher["id"], "amount": remaining_to_clear}],
        },
        headers=admin_headers,
    )
    assert p_final.status_code == 201

    # Verify Final Status is Paid and Remaining Balance is 0.00
    oct_cleared = client.get(f"/api/v1/monthly-fees/{oct_voucher['id']}", headers=admin_headers).json()
    assert oct_cleared["remaining_balance"] == 0.0
    assert oct_cleared["status"] == "Paid"

    # Verify Student Ledger is fully balanced
    ledger_res = client.get(f"/api/v1/payments/students/{student_db_id}/ledger", headers=admin_headers)
    assert ledger_res.status_code == 200
    ledger = ledger_res.json()
    assert len(ledger["entries"]) >= 3


def test_financial_safeguards_and_reversals():
    """
    Tests Overpayment Rejection, Zero/Negative Payment Rejection,
    and Controlled Reversal.
    """
    admin_headers = get_e2e_admin_headers()

    # Create student
    ts = int(time.time())
    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": f"STD-SAFEGUARD-{ts}",
            "first_name": "Hamza",
            "last_name": "Tariq",
            "father_name": "Tariq Mahmood",
            "guardian_phone": "03009988776",
            "class_name": "9th",
            "admission_date": "2026-08-01",
            "monthly_fee": 4000.0,
            "discount": 0.0,
            "gender": "Male",
        },
        headers=admin_headers,
    )
    assert s_res.status_code == 201
    student = s_res.json()

    # Create fee structure for 9th
    heads = client.get("/api/v1/fee-heads", headers=admin_headers).json()
    t_head = next((h for h in heads if "tuition" in h["name"].lower()), None)
    if not t_head:
        t_head = client.post("/api/v1/fee-heads", json={"name": "Tuition 9th", "head_type": "Recurring", "default_amount": 4000.0}, headers=admin_headers).json()

    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "9th",
            "name": f"Class 9th Structure {ts}",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 4000.0}],
        },
        headers=admin_headers,
    )

    # Generate fee for 9th class
    gen_9th = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_month": 8, "billing_year": 2026, "class_name": "9th", "due_date": "2026-08-15"},
        headers=admin_headers,
    )
    assert gen_9th.status_code == 201

    voucher = client.get(f"/api/v1/monthly-fees?student_id={student['id']}&billing_year=2026&billing_month=8", headers=admin_headers).json()["items"][0]

    # 1. Zero payment rejection
    res_zero = client.post(
        "/api/v1/payments",
        json={"student_id": student["id"], "amount": 0.0, "payment_date": "2026-08-10", "payment_method": "Cash"},
        headers=admin_headers,
    )
    assert res_zero.status_code in [400, 422]

    # 2. Negative payment rejection
    res_neg = client.post(
        "/api/v1/payments",
        json={"student_id": student["id"], "amount": -500.0, "payment_date": "2026-08-10", "payment_method": "Cash"},
        headers=admin_headers,
    )
    assert res_neg.status_code in [400, 422]

    # 3. Overpayment rejection
    res_over = client.post(
        "/api/v1/payments",
        json={
            "student_id": student["id"],
            "amount": voucher["total_due"] + 5000.0,
            "payment_date": "2026-08-10",
            "payment_method": "Cash",
            "allocations": [{"monthly_fee_id": voucher["id"], "amount": voucher["total_due"] + 5000.0}],
        },
        headers=admin_headers,
    )
    assert res_over.status_code in [400, 422]
    assert "exceeds" in res_over.json()["detail"].lower()

    # 4. Valid payment followed by Controlled Reversal
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student["id"],
            "amount": 2000.0,
            "payment_date": "2026-08-10",
            "payment_method": "Cash",
            "allocations": [{"monthly_fee_id": voucher["id"], "amount": 2000.0}],
        },
        headers=admin_headers,
    )
    assert pay_res.status_code == 201
    payment_id = pay_res.json()["id"]

    # Reverse payment
    rev_res = client.post(
        f"/api/v1/payments/{payment_id}/reverse",
        json={"reason": "Check bounced / Administrative correction"},
        headers=admin_headers,
    )
    assert rev_res.status_code == 200
    rev_data = rev_res.json()
    assert rev_data["is_reversed"] is True

    # Check voucher balance restored
    v_restored = client.get(f"/api/v1/monthly-fees/{voucher['id']}", headers=admin_headers).json()
    assert v_restored["paid_amount"] == 0.0
    assert v_restored["remaining_balance"] == voucher["total_due"]


def test_cross_module_financial_reconciliation():
    """
    Verifies mathematical reconciliation across Reports, Dashboard, and Dues modules.
    """
    admin_headers = get_e2e_admin_headers()

    # 1. Reports API
    rep_res = client.get("/api/v1/reports/financial?date_preset=All Time", headers=admin_headers)
    assert rep_res.status_code == 200
    rep = rep_res.json()

    total_collected = rep["metrics"]["total_collected"]
    daily_sum = sum(d["total_collected"] for d in rep["daily_collections"])
    class_sum = sum(c["total_collected"] for c in rep["class_collections"])
    method_sum = sum(m["total_amount"] for m in rep["payment_methods"])

    # Sum of breakdown dimensions must match total collected exactly
    assert abs(total_collected - daily_sum) < 0.01
    assert abs(total_collected - class_sum) < 0.01
    assert abs(total_collected - method_sum) < 0.01

    # 2. Dues API
    dues_res = client.get("/api/v1/dues/summary", headers=admin_headers)
    assert dues_res.status_code == 200
    dues_data = dues_res.json()
    assert dues_data["total_outstanding"] >= 0.0
    assert dues_data["students_with_dues_count"] >= 0


def test_staff_rbac_and_audit_log():
    """
    Tests Cashier vs Administrator authorization enforcement and audit trail integrity.
    """
    admin_headers = get_e2e_admin_headers()

    # Create Cashier
    ts = int(time.time())
    cashier_username = f"cashier_e2e_{ts}"
    c_res = client.post(
        "/api/v1/users",
        json={
            "name": "Integration Cashier",
            "username": cashier_username,
            "pin": "556677",
            "confirm_pin": "556677",
            "role": "Cashier",
        },
        headers=admin_headers,
    )
    assert c_res.status_code == 201

    # Login as Cashier
    cashier_login = client.post("/api/v1/auth/login", json={"username": cashier_username, "pin": "556677"}).json()
    assert cashier_login["user"]["must_change_pin"] is True
    changed = client.post("/api/v1/auth/change-pin",
        json={"current_pin": "556677", "new_pin": "556678", "confirm_pin": "556678"},
        headers={"Authorization": f"Bearer {cashier_login['access_token']}"})
    assert changed.status_code == 200, changed.text
    cashier_headers = {"Authorization": f"Bearer {changed.json()['access_token']}"}

    # Cashier cannot access /users (Admin only) -> 403
    assert client.get("/api/v1/users", headers=cashier_headers).status_code == 403

    # Cashier cannot access /backup/create (Admin only) -> 403
    assert client.post("/api/v1/backup/create", headers=cashier_headers).status_code == 403

    # Cashier CAN view students -> 200
    assert client.get("/api/v1/students", headers=cashier_headers).status_code == 200

    # Verify Audit Trail recorded actions
    audit_res = client.get("/api/v1/audit/logs?page_size=20", headers=admin_headers)
    assert audit_res.status_code == 200
    audit_data = audit_res.json()
    assert audit_data["total"] >= 1
    actions = [log["action"] for log in audit_data["items"]]
    assert "USER_CREATED" in actions or "LOGIN_SUCCESS" in actions


def test_backup_and_sms_isolation_regression():
    """
    Verifies Phase 12 Atomic Backup and Phase 11 SMS independence.
    """
    admin_headers = get_e2e_admin_headers()

    # 1. Phase 12 Backup creation
    b_res = client.post("/api/v1/backup/create", headers=admin_headers)
    assert b_res.status_code == 200, f"Backup creation failed: {b_res.text}"
    backup = b_res.json()
    # BackupCreateResponse has: success, message, backup_records[]
    assert backup["success"] is True, f"Backup not successful: {backup.get('message')}"
    assert len(backup["backup_records"]) >= 1
    # Verify the first backup record was verified
    first_record = backup["backup_records"][0]
    assert first_record["status"] == "Successful"
    assert first_record["verification_status"] == "Verified"
    assert first_record["checksum_sha256"] is not None
    assert len(first_record["checksum_sha256"]) == 64

    # 2. Phase 11 SMS isolation: /sms/status endpoint must respond independently
    # (SMS module is optional — fee system must not depend on it)
    sms_res = client.get("/api/v1/sms/status", headers=admin_headers)
    assert sms_res.status_code == 200, f"SMS status endpoint failed: {sms_res.text}"
    sms_status = sms_res.json()
    # Verify SMSHardwareStatus schema fields are present (module is isolated, not fee-dependent)
    assert "is_connected" in sms_status
    assert "network_status" in sms_status
    assert "signal_strength_bars" in sms_status
