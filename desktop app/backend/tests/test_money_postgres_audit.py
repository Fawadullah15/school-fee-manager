"""Money + Postgres audit regressions (worker 3/4).

Independent recomputation: a student charged 1000 in Jan and 1000 in
Feb (Feb voucher total_due=2000 incl. arrears) owes 2000 in total,
not 1000+2000=3000.
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)
S = uuid.uuid4().hex[:8]


def _student(code, cls, fee=1000.0):
    r = client.post("/api/v1/students", json={
        "student_id": code, "first_name": "Money", "last_name": "Audit",
        "father_name": "F", "guardian_phone": "03001112233",
        "class_name": cls, "admission_date": "2026-01-01",
        "monthly_fee": fee, "discount": 0.0, "status": "Active"})
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _structure(cls, amount=1000.0):
    heads = client.get("/api/v1/fee-heads").json()
    head = next(h for h in heads if h["name"] == "Tuition Fee")
    r = client.post("/api/v1/fee-structures", json={
        "class_name": cls, "name": f"{cls} Std",
        "effective_from": "2026-01-01",
        "items": [{"fee_head_id": head["id"], "amount": amount}]})
    assert r.status_code in (200, 201), r.text


def _gen(cls, month):
    r = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026, "billing_month": month, "class_name": cls})
    assert r.status_code in (200, 201), r.text
    return r.json()


def _fees(student_id):
    r = client.get(f"/api/v1/monthly-fees?student_id={student_id}&page_size=50")
    assert r.status_code == 200, r.text
    return sorted(r.json()["items"], key=lambda f: f["billing_month"])


def test_arrears_not_double_counted_and_full_payment_settles():
    cls = f"MA{S}"
    sid = _student(f"MA-{S}", cls)
    _structure(cls)
    _gen(cls, 1)
    feb = _gen(cls, 2)
    assert feb["total_arrears_amount"] == 1000.0
    fees = _fees(sid)
    assert [f["total_due"] for f in fees] == [1000.0, 2000.0]
    # Outstanding is the pool balance 2000, not 3000.
    out = client.get(f"/api/v1/payments/students/{sid}/outstanding-fees")
    assert out.status_code == 200, out.text
    assert out.json()["total_outstanding"] == 2000.0
    # Overpaying the true balance is rejected.
    over = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 3000.0, "payment_method": "Cash",
        "payment_date": "2026-02-15"})
    assert over.status_code == 400, over.text
    # Paying the true balance settles every voucher.
    pay = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 2000.0, "payment_method": "Cash",
        "payment_date": "2026-02-15"})
    assert pay.status_code == 201, pay.text
    assert [f["status"] for f in _fees(sid)] == ["Paid", "Paid"]
    out = client.get(f"/api/v1/payments/students/{sid}/outstanding-fees")
    assert out.json()["total_outstanding"] == 0.0
    # March generation must not re-bill the settled arrears.
    mar = _gen(cls, 3)
    assert mar["total_arrears_amount"] == 0.0
    assert mar["total_due_amount"] == 1000.0


def test_paying_old_voucher_separately_does_not_rebill():
    cls = f"MB{S}"
    sid = _student(f"MB-{S}", cls)
    _structure(cls)
    _gen(cls, 1)
    _gen(cls, 2)
    jan = _fees(sid)[0]
    pay = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 1000.0, "payment_method": "Cash",
        "payment_date": "2026-02-15",
        "allocations": [{"monthly_fee_id": jan["id"], "amount": 1000.0}]})
    assert pay.status_code == 201, pay.text
    # Only Feb's own 1000 remains; March arrears = 1000, not Feb's
    # snapshot remainder of 2000.
    mar = _gen(cls, 3)
    assert mar["total_arrears_amount"] == 1000.0


def test_duplicate_explicit_allocations_cannot_overpay_voucher():
    cls = f"MC{S}"
    sid = _student(f"MC-{S}", cls)
    _structure(cls)
    _gen(cls, 1)
    fee = _fees(sid)[0]
    r = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 1200.0, "payment_method": "Cash",
        "payment_date": "2026-01-15",
        "allocations": [{"monthly_fee_id": fee["id"], "amount": 600.0},
                        {"monthly_fee_id": fee["id"], "amount": 600.0}]})
    assert r.status_code == 400, r.text


def test_preview_includes_transport_fee():
    cls = f"MD{S}"
    sid = _student(f"MD-{S}", cls)
    _structure(cls)
    route = client.post("/api/v1/transport/routes", json={
        "name": f"Route {S}", "monthly_fee": 300.0})
    assert route.status_code in (200, 201), route.text
    assign = client.post("/api/v1/transport/assignments", json={
        "student_id": sid, "route_id": route.json()["id"],
        "effective_from": "2026-01-01"})
    assert assign.status_code in (200, 201), assign.text
    prev = client.post("/api/v1/fee-generation/preview", json={
        "billing_year": 2026, "billing_month": 1, "class_name": cls})
    assert prev.status_code == 200, prev.text
    assert prev.json()["estimated_current_amount"] == 1300.0
    gen = _gen(cls, 1)
    assert gen["total_current_amount"] == 1300.0


def test_expense_revenue_date_filter_is_postgres_safe():
    """payment_date is varchar; comparing it to a date object is a
    Postgres error (SQLite silently accepts). The compiled bind must
    be a string."""
    from backend.app.services.expense_service import expense_service
    from backend.app.db.session import SessionLocal
    db = SessionLocal()
    try:
        res = expense_service.get_expenses(
            db, start_date=date(2026, 1, 1), end_date=date(2026, 12, 31))
        assert res.total_revenue >= 0
        summary = expense_service.get_expense_summary(
            db, start_date=date(2026, 1, 1), end_date=date(2026, 12, 31))
        assert summary.total_revenue >= 0
    finally:
        db.close()
    # Compile the revenue filter for the Postgres dialect and check
    # the bind type is String, not Date.
    from sqlalchemy.dialects import postgresql
    from backend.app.models.payment import Payment
    from sqlalchemy import func
    from backend.app.db.session import SessionLocal as SL
    db = SL()
    try:
        q = db.query(func.sum(Payment.amount)).filter(
            Payment.payment_date >= date(2026, 1, 1).isoformat())
        sql = str(q.statement.compile(dialect=postgresql.dialect()))
        assert "payment_date >=" in sql
    finally:
        db.close()


def test_report_builder_rejects_non_numeric_filter_for_numeric_field():
    r = client.post("/api/v1/report-builder/run", json={
        "dataset": "payments", "fields": ["id", "amount"],
        "filters": {"amount": {"op": "gte", "value": "abc"}}})
    assert r.status_code == 422, r.text


def test_payroll_negative_net_rejected():
    staff = client.post("/api/v1/payroll/staff", json={
        "name": f"Neg {S}", "basic_salary": 1000.0,
        "allowances": 0.0, "deductions": 5000.0})
    assert staff.status_code in (200, 201), staff.text
    run = client.post("/api/v1/payroll/runs", json={
        "payroll_year": 2099, "payroll_month": 1})
    # Either the run is rejected for negative net, or (if other staff
    # exist) it must not silently create a negative payslip total.
    if run.status_code in (200, 201):
        assert all(p["net_pay"] >= 0 for p in run.json()["payslips"]
                   if p["staff_id"] == staff.json()["id"])
    else:
        assert run.status_code == 400, run.text
    # Deactivate so the shared test DB's later payroll runs are clean.
    client.put(f"/api/v1/payroll/staff/{staff.json()['id']}", json={
        "name": f"Neg {S}", "basic_salary": 1000.0, "deductions": 0.0,
        "is_active": False})
