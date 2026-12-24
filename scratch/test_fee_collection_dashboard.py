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
from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
from backend.app.models.payment import Payment
from backend.app.models.expense import Expense, ExpenseCategory
from backend.app.core.security import create_access_token, hash_pin

client = TestClient(app)

print("Starting Fee Collection Dashboard Comprehensive Test Suite...")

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

    # 1. Setup Test Expense for October 2026
    cat = db.query(ExpenseCategory).first()
    if not cat:
        cat = ExpenseCategory(name="Utilities", description="Utility expenses")
        db.add(cat)
        db.commit()
        db.refresh(cat)

    test_exp = db.query(Expense).filter(Expense.title == "October Electric Bill Test").first()
    if not test_exp:
        test_exp = Expense(
            title="October Electric Bill Test",
            category_id=cat.id,
            amount=15000.0,
            expense_date=date(2026, 10, 5),
            payment_method="Bank Transfer",
            description="October 2026 Electricity",
        )
        db.add(test_exp)
        db.commit()

    # 2. Setup Test Student with Fee in October 2026
    s_code = "STU-COLLECT-999"
    st = db.query(Student).filter(Student.student_id == s_code).first()
    if not st:
        st = Student(
            student_id=s_code,
            first_name="Zain",
            last_name="Ul Abideen",
            father_name="Abideen Shah",
            guardian_phone="03007776655",
            class_name="Grade 10 Test",
            section="A",
            admission_date="2026-08-01",
            monthly_fee=4000.0,
            discount=0.0,
            status="Active",
        )
        db.add(st)
        db.commit()
        db.refresh(st)

    # Clean prior fees for this student in October 2026
    db.query(MonthlyFee).filter(
        MonthlyFee.student_id == st.id,
        MonthlyFee.billing_year == 2026,
        MonthlyFee.billing_month == 10,
    ).delete()
    db.commit()

    # Generate fee for October 2026
    gen_res = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 10,
        "class_name": "Grade 10 Test",
        "due_date": "2026-10-10",
    })
    assert gen_res.status_code == 201
    print("[PASS] Generated test voucher for Zain (Grade 10 Test, Oct 2026)")

    # 3. Test Dashboard Initial State for October 2026
    dash_res = client.get("/api/v1/dashboard/fee-collection?year=2026&month=10&class_name=Grade 10 Test")
    assert dash_res.status_code == 200, f"Dashboard error: {dash_res.text}"
    metrics1 = dash_res.json()
    print(f"[PASS] Dashboard Initial State: Expected={metrics1['expected_fees']}, Collected={metrics1['collected']}, Remaining={metrics1['remaining']}, Expenses={metrics1['expenses']}, NetRevenue={metrics1['net_revenue']}")
    assert metrics1["expected_fees"] >= 4000.0
    assert metrics1["unpaid_students"] >= 1
    assert metrics1["paid_students"] == 0
    assert metrics1["expenses"] >= 15000.0

    # 4. Partial Payment Test: Pay Rs. 1,500
    pay_res1 = client.post("/api/v1/payments", json={
        "student_id": st.id,
        "amount": 1500.0,
        "payment_method": "Cash",
        "payment_date": "2026-10-12",
        "reference_number": "REF-PARTIAL-001",
        "notes": "Partial fee submission test",
    })
    assert pay_res1.status_code == 201
    pay_data1 = pay_res1.json()
    print(f"[PASS] Recorded Partial Payment: Receipt={pay_data1['receipt_number']}, Amount={pay_data1['amount']}")

    # Check dashboard updated to Partially Paid
    dash_res2 = client.get("/api/v1/dashboard/fee-collection?year=2026&month=10&class_name=Grade 10 Test")
    assert dash_res2.status_code == 200
    metrics2 = dash_res2.json()
    print(f"[PASS] Dashboard after Partial: Collected={metrics2['collected']}, Remaining={metrics2['remaining']}, PartialCount={metrics2['partially_paid_students']}")
    assert metrics2["collected"] == 1500.0
    assert metrics2["remaining"] == 2500.0
    assert metrics2["partially_paid_students"] == 1
    assert metrics2["unpaid_students"] == 0

    # 5. Full Payment Test: Pay remaining Rs. 2,500
    pay_res2 = client.post("/api/v1/payments", json={
        "student_id": st.id,
        "amount": 2500.0,
        "payment_method": "Cash",
        "payment_date": "2026-10-15",
        "reference_number": "REF-FINAL-002",
        "notes": "Final fee submission test",
    })
    assert pay_res2.status_code == 201
    print("[PASS] Recorded Remaining Payment of Rs. 2,500")

    # Check dashboard updated to Fully Paid
    dash_res3 = client.get("/api/v1/dashboard/fee-collection?year=2026&month=10&class_name=Grade 10 Test")
    assert dash_res3.status_code == 200
    metrics3 = dash_res3.json()
    print(f"[PASS] Dashboard after Full: Collected={metrics3['collected']}, Remaining={metrics3['remaining']}, PaidCount={metrics3['paid_students']}, PartialCount={metrics3['partially_paid_students']}")
    assert metrics3["collected"] == 4000.0
    assert metrics3["remaining"] == 0.0
    assert metrics3["paid_students"] == 1
    assert metrics3["partially_paid_students"] == 0

    # 6. Test Drilldown API for Paid, Collected, and Expenses
    # Drilldown: Paid
    dd_paid = client.get("/api/v1/dashboard/fee-collection/drilldown?drilldown_type=paid&year=2026&month=10&class_name=Grade 10 Test")
    assert dd_paid.status_code == 200
    data_paid = dd_paid.json()
    assert data_paid["total_count"] >= 1
    assert any(it["student_id"] == st.id for it in data_paid["items"])
    print(f"[PASS] Drilldown 'paid': {data_paid['total_count']} student(s) found.")

    # Drilldown: Collected Receipts
    dd_col = client.get("/api/v1/dashboard/fee-collection/drilldown?drilldown_type=collected&year=2026&month=10&class_name=Grade 10 Test")
    assert dd_col.status_code == 200
    data_col = dd_col.json()
    assert data_col["total_count"] == 2
    assert data_col["total_amount"] == 4000.0
    print(f"[PASS] Drilldown 'collected': {data_col['total_count']} receipts found, Total={data_col['formatted_total_amount']}.")

    # Drilldown: Expenses
    dd_exp = client.get("/api/v1/dashboard/fee-collection/drilldown?drilldown_type=expenses&year=2026&month=10")
    assert dd_exp.status_code == 200
    data_exp = dd_exp.json()
    assert data_exp["total_count"] >= 1
    print(f"[PASS] Drilldown 'expenses': {data_exp['total_count']} expense record(s) found.")

    # Search in drilldown
    dd_search = client.get(f"/api/v1/dashboard/fee-collection/drilldown?drilldown_type=paid&year=2026&month=10&search={s_code}")
    assert dd_search.status_code == 200
    data_search = dd_search.json()
    assert data_search["total_count"] == 1
    assert data_search["items"][0]["student_id_code"] == s_code
    print(f"[PASS] Drilldown Search: Found student by code '{s_code}'.")

    print("\n==================================================")
    print("ALL FEE COLLECTION DASHBOARD TESTS PASSED (100%)!")
    print("==================================================")
finally:
    db.close()
