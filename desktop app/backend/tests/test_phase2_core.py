"""Phase 2 backend tests: Alembic migration drill, JSON restore, TOTP,
bulk import, reports, receipt QR/WhatsApp, admin-only audit, 8h tokens.
"""
import io
import sys
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from backend.app.core.security import create_access_token, decode_access_token, hash_pin
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services import totp_service

SUFFIX = uuid.uuid4().hex[:8]

def _current_alembic_head():
    """Head revision from the migration scripts (never hard-code it:
    later phases add revisions and the drill must land on the real head)."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    return ScriptDirectory.from_config(cfg).get_current_head()



def _phone():
    return "03" + str(uuid.uuid4().int)[:9]


def _make_student(db, class_name=None, monthly_fee=5000.0):
    student = Student(
        student_id=f"P2-{uuid.uuid4().hex[:10].upper()}",
        first_name=f"P2Student{SUFFIX}",
        last_name="Test",
        father_name=f"P2Father{SUFFIX}",
        guardian_phone=_phone(),
        class_name=class_name or f"P2Class{SUFFIX}",
        section="A",
        admission_date=date.today().isoformat(),
        monthly_fee=monthly_fee,
        discount=0.0,
        status="Active",
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


# ---------------------------------------------------------------- migration

def test_migration_drill_existing_and_fresh(tmp_path):
    import backend.app.db.base as base
    from backend.app.db.session import _run_alembic_migrations

    expected = set(base.Base.metadata.tables)

    # Existing pre-Phase-2 schema: current tables minus totp cols/indexes.
    eng = create_engine(f"sqlite:///{tmp_path}/old.db")
    base.Base.metadata.create_all(eng)
    with eng.begin() as conn:
        # Phase 3: default school row for FK (school_id defaults to 1)
        conn.execute(text(
            "INSERT INTO schools (id, name, slug, is_active, plan,"
            " created_at, updated_at) VALUES (1,'Default School','default',"
            " 1,'Trial',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
        conn.execute(text("ALTER TABLE users DROP COLUMN totp_secret"))
        conn.execute(text("ALTER TABLE users DROP COLUMN totp_enabled"))
        for ix in (
            "ix_monthly_fees_student_period_status", "ix_payments_student_date",
            "ix_students_class_status", "ix_audit_logs_created_module",
        ):
            conn.execute(text(f"DROP INDEX IF EXISTS {ix}"))
        conn.execute(text(
            "INSERT INTO users (name, username, pin_hash, role, is_active,"
            " failed_attempts, created_at, updated_at) VALUES"
            " ('Old Admin', 'old_admin_p2', 'x', 'Administrator', 1, 0,"
            " CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        ))
    existing_before = set(inspect(eng).get_table_names())
    _run_alembic_migrations(eng, existing_before, expected)

    insp = inspect(eng)
    user_cols = {c["name"] for c in insp.get_columns("users")}
    assert {"totp_secret", "totp_enabled"} <= user_cols
    for table, index_name in (
        ("monthly_fees", "ix_monthly_fees_student_period_status"),
        ("payments", "ix_payments_student_date"),
        ("students", "ix_students_class_status"),
        ("audit_logs", "ix_audit_logs_created_module"),
    ):
        assert index_name in {i["name"] for i in insp.get_indexes(table)}
    with eng.connect() as conn:
        assert conn.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalar() == _current_alembic_head()
        assert int(_current_alembic_head().split("_")[0]) >= 6
        row = conn.execute(
            text("SELECT username, totp_enabled FROM users")
        ).one()
        assert row[0] == "old_admin_p2" and not row[1]  # data intact

    # Idempotent: running again is a no-op.
    _run_alembic_migrations(eng, existing_before, expected)

    # Fresh database: create_all schema is stamped at head.
    eng2 = create_engine(f"sqlite:///{tmp_path}/fresh.db")
    base.Base.metadata.create_all(eng2)
    _run_alembic_migrations(eng2, set(), expected)
    with eng2.connect() as conn:
        assert conn.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalar() == _current_alembic_head()
        assert int(_current_alembic_head().split("_")[0]) >= 6


# ------------------------------------------------------------------- restore

def _student_row(student_id, first_name):
    now = datetime.now(timezone.utc).isoformat()
    return {
        "id": 501, "student_id": student_id, "first_name": first_name,
        "last_name": "Restored", "father_name": "Father",
        "guardian_phone": "03001234567", "class_name": "Class 1",
        "section": "A", "admission_date": "2026-01-01",
        "monthly_fee": 4000.0, "discount": 0.0,
        "sibling_concession_type": "None", "sibling_concession_value": 0.0,
        "status": "Active", "created_at": now, "updated_at": now,
    }


def test_restore_dry_run_and_real_on_disposable_db(tmp_path):
    import backend.app.db.base as base
    from backend.app.models.settings import SystemSetting
    from backend.app.services.backup_restore_service import restore_json_bundle

    eng = create_engine(f"sqlite:///{tmp_path}/restore.db")
    base.Base.metadata.create_all(eng)
    session = sessionmaker(bind=eng)()
    from backend.app.db.tenancy import ensure_default_school
    ensure_default_school(session)
    session.add(User(name="Keep Admin", username="keep_admin_p2",
                     pin_hash="original-hash", role="Administrator",
                     is_active=True))
    session.add(Student(
        student_id="OLD-1", first_name="Old", last_name="Student",
        father_name="F", guardian_phone="03001111111", class_name="Class 9",
        admission_date="2025-01-01", monthly_fee=1000.0, discount=0.0,
        status="Active",
    ))
    session.add(SystemSetting(key="auth.hmac_secret_key", value="keep-me"))
    session.add(SystemSetting(key="school_name", value="Old School"))
    session.commit()

    bundle = {
        "app": "School Fee Management System",
        "backup_format": "json-bundle-v1",
        "tables": {
            "students": [_student_row("NEW-1", "New")],
            "users": [{"id": 999, "username": "evil", "pin_hash": None}],
            "license_info": [],
            "system_settings": [
                {"key": "auth.hmac_secret_key", "value": "bundle-secret"},
                {"key": "school_name", "value": "Restored School"},
            ],
        },
    }

    dry = restore_json_bundle(session, bundle, confirm="RESTORE", dry_run=True)
    assert dry["dry_run"] is True
    assert dry["restored_counts"]["students"] == 1
    assert "users" in dry["skipped_tables"]
    assert session.query(Student).filter_by(student_id="OLD-1").count() == 1

    real = restore_json_bundle(session, bundle, confirm="RESTORE", dry_run=False)
    assert real["success"] is True
    assert session.query(Student).filter_by(student_id="OLD-1").count() == 0
    assert session.query(Student).filter_by(student_id="NEW-1").count() == 1
    # Users and secrets preserved; normal settings restored.
    user = session.query(User).filter_by(username="keep_admin_p2").one()
    assert user.pin_hash == "original-hash"
    assert session.query(User).filter_by(username="evil").count() == 0
    settings = {s.key: s.value for s in session.query(SystemSetting).all()}
    assert settings["auth.hmac_secret_key"] == "keep-me"
    assert settings["school_name"] == "Restored School"
    session.close()


def test_restore_endpoint_guards(client, admin_headers, viewer_headers):
    bundle = {"app": "School Fee Management System",
              "backup_format": "json-bundle-v1", "tables": {"students": []}}
    res = client.post("/api/v1/backup/restore-json", headers=admin_headers,
                      json={"bundle": bundle, "confirm": "RESTORE", "dry_run": True})
    assert res.status_code == 200, res.text
    assert res.json()["restored_counts"]["students"] == 0

    res = client.post("/api/v1/backup/restore-json", headers=admin_headers,
                      json={"bundle": bundle, "confirm": "yes", "dry_run": True})
    assert res.status_code == 400

    res = client.post("/api/v1/backup/restore-json", headers=viewer_headers,
                      json={"bundle": bundle, "confirm": "RESTORE", "dry_run": True})
    assert res.status_code == 403


# ---------------------------------------------------------------------- totp

def test_totp_setup_enable_login_disable(client, db):
    username = f"totp_admin_{SUFFIX}"
    user = User(name="TOTP Admin", username=username, pin_hash=hash_pin("4321"),
                role="Administrator", is_active=True)
    db.add(user)
    db.commit()

    login = client.post("/api/v1/auth/login",
                        json={"username": username, "pin": "4321"})
    assert login.status_code == 200, login.text
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    setup = client.post("/api/v1/auth/totp/setup", headers=headers)
    assert setup.status_code == 200, setup.text
    secret = setup.json()["secret"]
    assert setup.json()["otpauth_uri"].startswith("otpauth://totp/")

    status = client.get("/api/v1/auth/totp/status", headers=headers)
    assert status.json() == {"enabled": False, "pending": True}

    enable = client.post("/api/v1/auth/totp/enable", headers=headers,
                         json={"code": totp_service.current_code(secret)})
    assert enable.status_code == 200, enable.text
    assert enable.json()["enabled"] is True

    try:
        missing = client.post("/api/v1/auth/login",
                              json={"username": username, "pin": "4321"})
        assert missing.status_code == 401
        assert "Two-factor" in missing.json()["detail"]

        valid = {totp_service.current_code(secret)}
        wrong = next(c for c in ("000000", "111111", "222222") if c not in valid)
        bad = client.post("/api/v1/auth/login",
                          json={"username": username, "pin": "4321",
                                "totp_code": wrong})
        assert bad.status_code == 401

        ok = client.post("/api/v1/auth/login",
                         json={"username": username, "pin": "4321",
                               "totp_code": totp_service.current_code(secret)})
        assert ok.status_code == 200, ok.text
    finally:
        # Replay protection: the login code is burned, so disable with
        # the next window's code (accepted within the +/-1 step window).
        import time as _time
        disable = client.post(
            "/api/v1/auth/totp/disable", headers=headers,
            json={"code": totp_service.current_code(
                secret, for_time=_time.time() + 30)})
        assert disable.status_code == 200, disable.text
        assert disable.json()["enabled"] is False


def test_access_token_default_expiry_is_8_hours():
    token = create_access_token({"sub": "expiry_check"})
    payload = decode_access_token(token)
    remaining = payload["exp"] - datetime.now(timezone.utc).timestamp()
    assert 7 * 3600 < remaining <= 8 * 3600 + 60


# -------------------------------------------------------------------- import

def _csv_bytes(rows):
    header = ("name,father_name,class_name,section,phone,monthly_fee,"
              "discount,gender,date_of_birth,address")
    return ("\n".join([header] + rows) + "\n").encode()


def test_student_import_preview_and_import(client, db, admin_headers):
    name_a = f"ImportAlpha{SUFFIX} Khan"
    name_b = f"ImportBeta{SUFFIX} Khan"
    father = f"ImportFather{SUFFIX}"
    class_name = f"P2Import{SUFFIX}"
    phone_a, phone_b = _phone(), _phone()
    content = _csv_bytes([
        f"{name_a},{father},{class_name},A,{phone_a},5000,500,Male,2015-03-14,Addr 1",
        f"{name_a},{father},{class_name},A,{_phone()},5000,0,Male,2015-03-14,Addr 1",
        f"NoFather{SUFFIX},,{class_name},A,{_phone()},5000,0,Female,,Addr 2",
        f"{name_b},{father},{class_name},B,{phone_b},6000,0,Female,2016-01-01,Addr 3",
    ])
    files = {"file": ("students.csv", io.BytesIO(content), "text/csv")}

    template = client.get("/api/v1/students/import/template", headers=admin_headers)
    assert template.status_code == 200
    assert template.text.startswith("name,father_name,class_name")

    preview = client.post("/api/v1/students/import/preview",
                          headers=admin_headers, files=files)
    assert preview.status_code == 200, preview.text
    data = preview.json()
    assert data["total_rows"] == 4
    assert data["valid_rows"] == 3
    assert data["invalid_rows"] == 1
    assert data["duplicate_rows"] >= 1

    files = {"file": ("students.csv", io.BytesIO(content), "text/csv")}
    imported = client.post("/api/v1/students/import", headers=admin_headers,
                           files=files, data={"mode": "skip_duplicates"})
    assert imported.status_code == 200, imported.text
    result = imported.json()
    assert result["created"] == 2
    assert result["skipped"] == 1
    assert len(result["errors"]) == 1

    # Re-import: everything is a duplicate now.
    files = {"file": ("students.csv", io.BytesIO(content), "text/csv")}
    again = client.post("/api/v1/students/import", headers=admin_headers,
                        files=files, data={"mode": "skip_duplicates"})
    assert again.json()["created"] == 0
    assert again.json()["skipped"] == 3

    # Update mode changes the fee of the existing student.
    update_content = _csv_bytes([
        f"{name_a},{father},{class_name},A,{phone_a},7500,500,Male,2015-03-14,Addr 1",
    ])
    files = {"file": ("students.csv", io.BytesIO(update_content), "text/csv")}
    updated = client.post("/api/v1/students/import", headers=admin_headers,
                          files=files, data={"mode": "update"})
    assert updated.json()["updated"] == 1
    db.expire_all()
    student = db.query(Student).filter(
        Student.first_name == f"ImportAlpha{SUFFIX}"
    ).first()
    assert student is not None and student.monthly_fee == 7500.0


def test_student_import_xlsx_preview(client, admin_headers):
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.append(["name", "father_name", "class_name", "section", "phone",
               "monthly_fee", "discount", "gender", "date_of_birth", "address"])
    ws.append([f"XlsxKid{SUFFIX} Khan", f"XlsxFather{SUFFIX}", "Class 2",
               "A", _phone(), 4500, 0, "Female", "2017-05-01", "Addr"])
    buf = io.BytesIO()
    wb.save(buf)
    files = {"file": ("students.xlsx", io.BytesIO(buf.getvalue()),
                      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
    preview = client.post("/api/v1/students/import/preview",
                          headers=admin_headers, files=files)
    assert preview.status_code == 200, preview.text
    assert preview.json()["valid_rows"] == 1


# ------------------------------------------------------- reports / qr / audit

def _make_fee_and_payment(db):
    today = date.today()
    class_name = f"P2Report{SUFFIX}-{uuid.uuid4().hex[:4]}"
    student = _make_student(db, class_name=class_name)
    fee = MonthlyFee(
        student_id=student.id, billing_year=today.year,
        billing_month=today.month,
        billing_period=today.strftime("%B %Y"), class_name=class_name,
        current_amount=5000.0, previous_arrears=0.0, late_fee=0.0,
        total_due=5000.0, paid_amount=3000.0, status="Partially Paid",
    )
    payment = Payment(
        receipt_number=f"REC-P2-{uuid.uuid4().hex[:10].upper()}",
        student_id=student.id, payment_date=today.isoformat(),
        amount=3000.0, payment_method="Cash", is_reversed=False,
    )
    db.add_all([fee, payment])
    db.commit()
    db.refresh(payment)
    return student, fee, payment


def test_reports_endpoints(client, db, admin_headers):
    today = date.today()
    _student, _fee, _payment = _make_fee_and_payment(db)

    res = client.get("/api/v1/reports/month-comparison?months=6",
                     headers=admin_headers)
    assert res.status_code == 200, res.text
    items = res.json()["items"]
    assert len(items) == 6
    assert items[-1]["year"] == today.year and items[-1]["month"] == today.month
    assert items[-1]["expected"] >= 5000.0

    res = client.get(
        f"/api/v1/reports/class-collection?month={today.month}&year={today.year}",
        headers=admin_headers,
    )
    assert res.status_code == 200, res.text
    mine = [i for i in res.json()["items"]
            if i["class_name"].startswith(f"P2Report{SUFFIX}")]
    assert mine and mine[0]["expected"] == 5000.0
    assert mine[0]["collected"] == 3000.0
    assert mine[0]["collection_percentage"] == 60.0

    res = client.get(
        f"/api/v1/reports/daily-cash-summary?date={today.isoformat()}",
        headers=admin_headers,
    )
    assert res.status_code == 200, res.text
    cash = [i for i in res.json()["items"] if i["payment_method"] == "Cash"]
    assert cash and cash[0]["total"] >= 3000.0 and cash[0]["count"] >= 1

    res = client.get("/api/v1/reports/daily-cash-summary?date=not-a-date",
                     headers=admin_headers)
    assert res.status_code == 400


def test_receipt_qr_verify_and_whatsapp(client, db, admin_headers):
    from backend.app.api.v1.endpoints.payments import receipt_verify_token

    _student, _fee, payment = _make_fee_and_payment(db)

    qr = client.get(f"/api/v1/payments/{payment.id}/receipt-qr.svg",
                    headers=admin_headers)
    assert qr.status_code == 200, qr.text
    assert "image/svg+xml" in qr.headers["content-type"]
    assert "<svg" in qr.text

    token = receipt_verify_token(payment.receipt_number)
    ok = client.get(
        f"/api/v1/payments/verify/{payment.receipt_number}?t={token}"
    )
    assert ok.status_code == 200, ok.text
    facts = ok.json()
    assert facts["receipt_number"] == payment.receipt_number
    assert facts["amount"] == 3000.0
    assert facts["status"] == "Paid"
    assert facts["student_name"]

    bad = client.get(f"/api/v1/payments/verify/{payment.receipt_number}?t=wrong")
    assert bad.status_code == 403

    unknown = "REC-P2-UNKNOWN000"
    missing = client.get(
        f"/api/v1/payments/verify/{unknown}?t={receipt_verify_token(unknown)}"
    )
    assert missing.status_code == 404

    wa = client.get(f"/api/v1/payments/{payment.id}/whatsapp-receipt",
                    headers=admin_headers)
    assert wa.status_code == 200, wa.text
    assert wa.json()["whatsapp_url"].startswith("https://wa.me/923")
    assert payment.receipt_number in wa.json()["message"]


def test_audit_endpoints_admin_only(client, admin_headers, viewer_headers):
    assert client.get("/api/v1/audit/logs",
                      headers=viewer_headers).status_code == 403
    assert client.get("/api/v1/audit/export/csv",
                      headers=viewer_headers).status_code == 403
    assert client.get(
        "/api/v1/audit/logs",
        headers={"Authorization": "Bearer NO_AUTH"},
    ).status_code == 401
    assert client.get("/api/v1/audit/logs",
                      headers=admin_headers).status_code == 200
    assert client.get("/api/v1/audit/export/csv",
                      headers=admin_headers).status_code == 200
