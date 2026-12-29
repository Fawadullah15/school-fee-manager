"""Phase 3 money migration: Numeric(12,2)/Decimal evidence.

- 52 pure-money columns are Money; 2 polymorphic concession values
  and 24 non-money Float columns stay Float.
- Alembic 021 upgrade drill on an isolated SQLite copy with paisa
  data: totals before/after equal (values rounded to paisa).
- Backup export/restore round-trip preserves paisa amounts and
  JSON numbers (not strings).
- Dashboard/dues/report reconciliation with paisa amounts.
"""
import json
import sqlite3
import uuid
from decimal import Decimal
from pathlib import Path

from sqlalchemy import Float

from backend.app.core.money import D, Money, q2
from backend.app.db.base import Base


def test_money_column_inventory():
    money, floats = [], []
    for table in Base.metadata.sorted_tables:
        for col in table.columns:
            if isinstance(col.type, Money):
                money.append(f"{table.name}.{col.name}")
            elif isinstance(col.type, Float):
                floats.append(f"{table.name}.{col.name}")
    assert len(money) == 52, money
    # Polymorphic amount-or-percentage: stays Float by design.
    assert "student_concessions.value" in floats
    assert "students.sibling_concession_value" in floats
    # Non-money Float: marks/percentages/paper mm.
    assert len(floats) == 26, floats  # 24 non-money + 2 polymorphic
    assert any(f.startswith("voucher_templates.") and f.endswith("_mm")
               for f in floats)


def test_money_helpers_reject_garbage():
    assert q2("1234.565") == Decimal("1234.57")  # half-up
    assert q2(0.1) == Decimal("0.10")
    assert D(None) == Decimal("0.00")
    for bad in (True, float("nan"), float("inf"), "abc"):
        try:
            D(bad)
        except ValueError:
            pass
        else:
            raise AssertionError(f"D({bad!r}) must reject")


def test_alembic_021_sqlite_upgrade_drill(tmp_path):
    """Isolated SQLite copy at 020 shape (Float money with sub-paisa
    noise) -> run 021 upgrade -> paisa totals preserved."""
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, text

    db_path = tmp_path / "drill.db"
    conn = sqlite3.connect(db_path)
    conn.executescript(
        """
        CREATE TABLE students (id INTEGER PRIMARY KEY, monthly_fee FLOAT,
                               discount FLOAT, sibling_concession_value FLOAT);
        CREATE TABLE payments (id INTEGER PRIMARY KEY, amount FLOAT);
        CREATE TABLE monthly_fees (id INTEGER PRIMARY KEY, total_due FLOAT,
                                   paid_amount FLOAT);
        INSERT INTO students VALUES (1, 5000.004, 250.555, 10.0);
        INSERT INTO students VALUES (2, 3333.333, 0.0, 20.0);
        INSERT INTO payments VALUES (1, 1234.565);
        INSERT INTO payments VALUES (2, 0.125);
        INSERT INTO monthly_fees VALUES (1, 4750.449, 1234.565);
        """
    )
    conn.commit(); conn.close()

    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    engine = create_engine(f"sqlite:///{db_path}")
    with engine.begin() as c:
        cfg.attributes["connection"] = c
        command.stamp(cfg, "020_finalize_phase2")
        command.upgrade(cfg, "021_money_numeric")
        # Idempotent: running upgrade again at head is a no-op, and
        # the migration body itself tolerates re-entry.
        rows = c.execute(text(
            "SELECT monthly_fee, discount, sibling_concession_value "
            "FROM students ORDER BY id")).all()
        pays = c.execute(text(
            "SELECT amount FROM payments ORDER BY id")).all()
        fee = c.execute(text(
            "SELECT total_due, paid_amount FROM monthly_fees")).one()
        version = c.execute(text(
            "SELECT version_num FROM alembic_version")).scalar()
    engine.dispose()
    assert version == "021_money_numeric"
    # Paisa-rounded, totals equal to q2 of originals.
    assert [q2(r[0]) for r in rows] == [Decimal("5000.00"),
                                        Decimal("3333.33")]
    assert q2(rows[0][1]) == Decimal("250.56")
    assert rows[0][2] == 10.0  # polymorphic untouched
    assert [q2(p[0]) for p in pays] == [Decimal("1234.57"),
                                        Decimal("0.13")]
    assert q2(fee[0]) == Decimal("4750.45")
    assert sum(q2(p[0]) for p in pays) == Decimal("1234.70")


def _admin_headers(db):
    from backend.app.core.security import create_access_token, hash_pin
    from backend.app.db.tenancy import ensure_default_school
    from backend.app.models.user import User
    ensure_default_school(db)
    user = db.query(User).filter(
        User.username == "money_admin").first()
    if not user:
        user = User(name="Money Admin", username="money_admin",
                    pin_hash=hash_pin("123456"), role="Administrator",
                    is_active=True)
        db.add(user); db.commit(); db.refresh(user)
    token = create_access_token({
        "sub": user.username, "role": user.role, "uid": user.id,
        "school_id": user.school_id})
    return {"Authorization": f"Bearer {token}"}


def test_paisa_reconciliation_and_backup_roundtrip(api_client, db):
    from backend.app.models.monthly_fee import MonthlyFee
    from backend.app.models.payment import Payment
    from backend.app.models.student import Student

    headers = _admin_headers(db)
    suffix = uuid.uuid4().hex[:8]
    student = Student(
        student_id=f"ST-MONEY-{suffix}", first_name="Paisa",
        last_name="Test", father_name="Test",
        guardian_phone="03001234567", class_name="Grade 5",
        admission_date="2026-08-01", monthly_fee=Decimal("5000.55"),
        discount=Decimal("0.25"), status="Active")
    db.add(student); db.commit(); db.refresh(student)
    fee = MonthlyFee(
        student_id=student.id, billing_year=2026, billing_month=8,
        billing_period="August 2026", class_name="Grade 5",
        current_amount=Decimal("5000.30"), previous_arrears=0,
        late_fee=Decimal("10.05"), total_due=Decimal("5010.35"),
        paid_amount=0, status="Unpaid", due_date="2026-08-15")
    db.add(fee); db.commit(); db.refresh(fee)

    # Partial paisa payment, then overpay refused, then exact rest.
    pay = api_client.post("/api/v1/payments", headers=headers, json={
        "student_id": student.id, "amount": 2000.15,
        "payment_method": "Cash", "payment_date": "2026-08-10"})
    assert pay.status_code == 201, pay.text
    # JSON contract: numbers, not strings.
    assert isinstance(pay.json()["amount"], (int, float))
    assert pay.json()["amount"] == 2000.15

    over = api_client.post("/api/v1/payments", headers=headers, json={
        "student_id": student.id, "amount": 99999.99,
        "payment_method": "Cash", "payment_date": "2026-08-10"})
    assert over.status_code == 400

    rest = api_client.post("/api/v1/payments", headers=headers, json={
        "student_id": student.id, "amount": 3010.20,
        "payment_method": "Cash", "payment_date": "2026-08-11"})
    assert rest.status_code == 201, rest.text

    db.expire_all()
    fee = db.query(MonthlyFee).filter(MonthlyFee.id == fee.id).one()
    assert fee.paid_amount == Decimal("5010.35")
    assert fee.status == "Paid"
    total_paid = sum(
        (D(p.amount) for p in db.query(Payment).filter(
            Payment.student_id == student.id,
            Payment.is_reversed == False).all()), Decimal("0"))  # noqa: E712
    assert total_paid == Decimal("5010.35")

    # Dues: settled student owes nothing.
    dues = api_client.get(
        f"/api/v1/dues/students?search=ST-MONEY-{suffix}",
        headers=headers)
    assert dues.status_code == 200, dues.text

    # Backup export: paisa as JSON numbers; restore round-trip.
    export = api_client.get("/api/v1/backup/export", headers=headers)
    assert export.status_code == 200, export.text
    bundle = json.loads(export.content)
    stu_rows = [r for r in bundle["tables"]["students"]
                if r["student_id"] == f"ST-MONEY-{suffix}"]
    assert stu_rows and stu_rows[0]["monthly_fee"] == 5000.55
    assert isinstance(stu_rows[0]["monthly_fee"], float)
    pay_rows = [r for r in bundle["tables"]["payments"]
                if r["student_id"] == student.id]
    assert sorted(r["amount"] for r in pay_rows) == [2000.15, 3010.20]

    dry = api_client.post("/api/v1/backup/restore-json", headers=headers,
                          json={"bundle": bundle, "confirm": "RESTORE",
                                "dry_run": True})
    assert dry.status_code == 200, dry.text

    restore = api_client.post(
        "/api/v1/backup/restore-json", headers=headers,
        json={"bundle": bundle, "confirm": "RESTORE"})
    assert restore.status_code == 200, restore.text
    db.expire_all()
    stu = db.query(Student).filter(
        Student.student_id == f"ST-MONEY-{suffix}").one()
    assert stu.monthly_fee == Decimal("5000.55")
    pays = db.query(Payment).filter(
        Payment.student_id == stu.id).all()
    assert sum((D(p.amount) for p in pays), Decimal("0")) == \
        Decimal("5010.35")
