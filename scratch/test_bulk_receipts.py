import sys
from pathlib import Path
from datetime import date

root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir / "desktop app"))

import backend.app.db.base
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.core.security import create_access_token, hash_pin

client = TestClient(app)

print("Starting Payment Receipts & Bulk Printing Comprehensive Test Suite...")

db = SessionLocal()
try:
    # 0. Auth Setup
    admin = db.query(User).filter(User.username == "admin").first()
    if not admin:
        admin = User(
            username="admin",
            full_name="Administrator",
            hashed_password=hash_pin("1234"),
            role="Administrator",
            is_active=True,
        )
        db.add(admin)
        db.commit()

    token = create_access_token({"sub": "admin", "role": "Administrator"})
    client.headers.update({"Authorization": f"Bearer {token}"})

    import time
    ts = int(time.time())
    s_paid_1_code = f"STU-RCPT-{ts}-1"
    s_paid_2_code = f"STU-RCPT-{ts}-2"
    s_unpaid_code = f"STU-RCPT-{ts}-3"
    test_class = f"RcptClass_{ts}"

    st1 = Student(
        student_id=s_paid_1_code,
        first_name="Ali",
        last_name="Raza",
        father_name="Raza Khan",
        guardian_phone="03001234567",
        class_name=test_class,
        section="A",
        admission_date="2026-08-01",
        monthly_fee=5000.0,
        discount=0.0,
        status="Active",
    )
    db.add(st1)

    st2 = Student(
        student_id=s_paid_2_code,
        first_name="Ahmed",
        last_name="Hassan",
        father_name="Hassan Ali",
        guardian_phone="03007654321",
        class_name=test_class,
        section="A",
        admission_date="2026-08-01",
        monthly_fee=4500.0,
        discount=0.0,
        status="Active",
    )
    db.add(st2)

    st3 = Student(
        student_id=s_unpaid_code,
        first_name="Usman",
        last_name="Tariq",
        father_name="Tariq Mahmood",
        guardian_phone="03009991122",
        class_name=test_class,
        section="A",
        admission_date="2026-08-01",
        monthly_fee=5000.0,
        discount=0.0,
        status="Active",
    )
    db.add(st3)
    db.commit()
    db.refresh(st1)
    db.refresh(st2)
    db.refresh(st3)

    # 2. Generate Fee Vouchers for December 2026 for test class
    gen_res = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 12,
        "class_name": test_class,
        "due_date": "2026-12-10",
    })
    assert gen_res.status_code == 201

    # 3. Record Payments:
    # Student 1: 2 Separate Payments (Rs. 3,000 on Dec 2, Rs. 2,000 on Dec 15) -> tests multiple payments
    pay1_res = client.post("/api/v1/payments", json={
        "student_id": st1.id,
        "amount": 3000.0,
        "payment_method": "Cash",
        "payment_date": "2026-12-02",
        "reference_number": "REF-ALI-1",
        "notes": "First installment",
    })
    assert pay1_res.status_code == 201
    pay1 = pay1_res.json()

    pay2_res = client.post("/api/v1/payments", json={
        "student_id": st1.id,
        "amount": 2000.0,
        "payment_method": "Cash",
        "payment_date": "2026-12-15",
        "reference_number": "REF-ALI-2",
        "notes": "Final settlement",
    })
    assert pay2_res.status_code == 201
    pay2 = pay2_res.json()

    # Student 2: 1 Payment (Rs. 4,500 on Dec 5)
    pay3_res = client.post("/api/v1/payments", json={
        "student_id": st2.id,
        "amount": 4500.0,
        "payment_method": "Cash",
        "payment_date": "2026-12-05",
        "reference_number": "REF-AHMED-1",
    })
    assert pay3_res.status_code == 201
    pay3 = pay3_res.json()

    # Student 3: NO payment (Unpaid)

    print(f"[PASS] Setup Complete: Created Payments {pay1['receipt_number']}, {pay2['receipt_number']}, {pay3['receipt_number']}")

    # 4. TEST 1: Individual Receipt Payload
    rcpt_res1 = client.get(f"/api/v1/payments/{pay1['id']}/receipt")
    assert rcpt_res1.status_code == 200
    r1 = rcpt_res1.json()
    assert r1["receipt_number"] == pay1["receipt_number"]
    assert r1["student_name"] == "Ali Raza"
    assert r1["class_name"] == test_class
    assert r1["section"] == "A"
    assert r1["amount_paid"] == 3000.0
    assert r1["previous_balance"] >= 5000.0
    print(f"[PASS] TEST 1 (Individual Receipt): Receipt={r1['receipt_number']}, Paid={r1['formatted_amount_paid']}, PrevBal={r1['formatted_previous_balance']}, RemBal={r1['formatted_total_outstanding_remaining']}")

    # 5. TEST 2: Reprint Verification (Permanent Receipt Number & Read-Only)
    rcpt_reprint = client.get(f"/api/v1/payments/{pay1['id']}/receipt")
    assert rcpt_reprint.status_code == 200
    r_rep = rcpt_reprint.json()
    assert r_rep["receipt_number"] == pay1["receipt_number"]
    assert r_rep["payment_date"] == "2026-12-02"
    print("[PASS] TEST 2 (Reprint Verification): Original receipt data preserved identically.")

    # 6. TEST 3: Class-Wise Receipts (test_class in Dec 2026)
    # Must return exactly 3 receipts (2 for Ali, 1 for Ahmed, 0 for Usman)
    class_rcpt_res = client.post("/api/v1/payments/bulk-receipts", json={
        "class_name": test_class,
        "section": "A",
        "date_from": "2026-12-01",
        "date_to": "2026-12-31",
    })
    assert class_rcpt_res.status_code == 200
    class_data = class_rcpt_res.json()
    print(f"[PASS] TEST 3 (Class-Wise Receipts): Total={class_data['total_receipts']}, TotalAmount={class_data['formatted_total_amount']}")
    assert class_data["total_receipts"] == 3
    assert class_data["total_amount_collected"] == 9500.0
    # Verify Usman is NOT in the receipts
    assert not any(rec["student_id"] == st3.id for rec in class_data["receipts"])

    # 7. TEST 4: Selected Students with Unpaid Included (Select Ali, Ahmed, Usman)
    selected_res = client.post("/api/v1/payments/bulk-receipts", json={
        "student_ids": [st1.id, st2.id, st3.id],
        "date_from": "2026-12-01",
        "date_to": "2026-12-31",
    })
    assert selected_res.status_code == 200
    sel_data = selected_res.json()
    print(f"[PASS] TEST 4 (Selected Students): TotalReceipts={sel_data['total_receipts']}, StudentsWithPayments={sel_data['students_with_payments_count']}, StudentsWithoutPayments={sel_data['students_without_payments_count']}")
    assert sel_data["total_receipts"] == 3
    assert sel_data["selected_students_count"] == 3
    assert sel_data["students_with_payments_count"] == 2
    assert sel_data["students_without_payments_count"] == 1

    # 8. TEST 5: Whole-School Paid Receipts
    all_res = client.post("/api/v1/payments/bulk-receipts", json={
        "date_from": "2026-12-01",
        "date_to": "2026-12-31",
    })
    assert all_res.status_code == 200
    all_data = all_res.json()
    assert all_data["total_receipts"] >= 3
    print(f"[PASS] TEST 5 (Whole-School Paid Receipts): Total={all_data['total_receipts']}, Collected={all_data['formatted_total_amount']}")

    # 9. TEST 6: Bulk PDF Generation & Download
    pdf_res = client.post("/api/v1/payments/bulk-receipts/pdf", json={
        "class_name": test_class,
        "section": "A",
        "date_from": "2026-12-01",
        "date_to": "2026-12-31",
    })
    assert pdf_res.status_code == 200
    pdf_data = pdf_res.json()
    print(f"[PASS] TEST 6 (Bulk PDF Generation): FileID={pdf_data['file_id']}, TotalReceipts={pdf_data['total_receipts']}, URL={pdf_data['download_url']}")
    assert pdf_data["total_receipts"] == 3
    assert pdf_data["file_id"].startswith("receipts_")

    # Download PDF File
    dl_res = client.get(pdf_data["download_url"])
    assert dl_res.status_code == 200
    assert dl_res.headers["content-type"] == "application/pdf"
    assert len(dl_res.content) > 1000
    print(f"[PASS] TEST 7 (Bulk PDF Download): Valid PDF returned ({len(dl_res.content)} bytes).")

    print("\n==================================================")
    print("ALL PAYMENT RECEIPTS & BULK PRINTING TESTS PASSED!")
    print("==================================================")
finally:
    db.close()
