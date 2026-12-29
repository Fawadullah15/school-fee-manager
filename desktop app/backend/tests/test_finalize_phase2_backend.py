"""Finalize Phase 2 backend regressions (2026-12-28).

Per-school settings, super-admin tenant scoping, school-scoped
restore (+ links, id remap), per-school usernames, PIN minimum +
must-change enforcement, health degraded on migration failure,
payment locking/idempotency/reconciliation, support contact,
migration 020 upgrade drill.
"""
import json
import sys
import threading
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin, pin_version
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import ParentAccount, ParentStudentLink
from backend.app.models.payment import Payment
from backend.app.models.school import School
from backend.app.models.settings import SystemSetting
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
_W = {}


def _h(token, school=None):
    headers = {"Authorization": f"Bearer {token}"}
    if school is not None:
        headers["X-School-Id"] = str(school)
    return headers


def _token(user):
    return create_access_token({
        "sub": user["username"], "typ": "staff", "role": user["role"],
        "uid": user["id"], "school_id": user["school_id"],
        "pv": pin_version(user["pin_hash"])})


def _student(school_id, code, name):
    return Student(
        school_id=school_id, student_id=code, first_name=name,
        last_name="Phase2", father_name="Father",
        guardian_phone="03009998888", class_name="Grade 5", section="A",
        admission_date="2026-01-01", monthly_fee=1000.0, status="Active")


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    db.info.pop("tenant_school_id", None)
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    school_b = School(name=f"P2 School B {S}", slug=f"p2-b-{S}")
    school_c = School(name=f"P2 School C {S}", slug=f"p2-c-{S}")
    db.add_all([school_b, school_c]); db.commit()
    db.refresh(school_b); db.refresh(school_c)
    admin = User(name="P2 Admin", username=f"p2_admin_{S}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1)
    admin_b = User(name="P2 Admin B", username=f"p2_admin_b_{S}",
                   pin_hash=hash_pin("1234"), role="Administrator",
                   is_active=True, school_id=school_b.id)
    admin_c = User(name="P2 Admin C", username=f"p2_admin_c_{S}",
                   pin_hash=hash_pin("1234"), role="Administrator",
                   is_active=True, school_id=school_c.id)
    super_admin = User(name="P2 Super", username=f"p2_super_{S}",
                       pin_hash=hash_pin("1234"), role="Administrator",
                       is_active=True, school_id=1, is_super_admin=True)
    db.add_all([admin, admin_b, admin_c, super_admin]); db.commit()
    stu_a = _student(1, f"P2A-{S}", "Alpha")
    stu_b = _student(school_b.id, f"P2B-{S}", "Beta")
    db.add_all([stu_a, stu_b]); db.commit()
    for u in (admin, admin_b, admin_c, super_admin, stu_a, stu_b):
        db.refresh(u)

    def vals(o, *f):
        return {k: getattr(o, k) for k in f}
    _W.update(
        b=school_b.id, c=school_c.id, slug_b=school_b.slug,
        slug_c=school_c.slug,
        admin=vals(admin, "id", "username", "role", "school_id", "pin_hash"),
        admin_b=vals(admin_b, "id", "username", "role", "school_id", "pin_hash"),
        admin_c=vals(admin_c, "id", "username", "role", "school_id", "pin_hash"),
        super=vals(super_admin, "id", "username", "role", "school_id", "pin_hash"),
        stu_a=vals(stu_a, "id", "student_id"),
        stu_b=vals(stu_b, "id", "student_id"))
    return _W


# ---------------------------------------------------------------- settings
def test_school_settings_isolated(client, world, db):
    hb = _h(_token(world["admin_b"]))
    hc = _h(_token(world["admin_c"]))
    # Late fee: B sets, C keeps defaults, A unchanged.
    before_a = client.get("/api/v1/fee-generation/late-fee-settings",
                          headers=_h(_token(world["admin"]))).json()
    r = client.put("/api/v1/fee-generation/late-fee-settings", headers=hb,
                   json={"is_enabled": True, "penalty_value": 999})
    assert r.status_code == 200, r.text
    assert client.get("/api/v1/fee-generation/late-fee-settings",
                      headers=hb).json()["penalty_value"] == 999
    c = client.get("/api/v1/fee-generation/late-fee-settings",
                   headers=hc).json()
    assert c["is_enabled"] is False  # default, not B's value
    assert client.get("/api/v1/fee-generation/late-fee-settings",
                      headers=_h(_token(world["admin"]))).json() == before_a
    # Security policy
    assert client.put("/api/v1/security-settings", headers=hb,
                      json={"lockout_minutes": 33}).status_code == 200
    assert client.get("/api/v1/security-settings",
                      headers=hc).json()["lockout_minutes"] != 33
    # WhatsApp
    assert client.put("/api/v1/whatsapp/settings", headers=hb, json={
        "school_whatsapp_number": "03001234567"}).status_code == 200
    assert client.get("/api/v1/whatsapp/settings",
                      headers=hc).json()["school_whatsapp_number"] in (None, "")
    # SMS
    assert client.put("/api/v1/sms/settings", headers=hb,
                      json={"com_port": "COM9"}).status_code == 200
    assert client.get("/api/v1/sms/settings",
                      headers=hc).json()["com_port"] != "COM9"
    # Stored keys are school-suffixed; no bare row was overwritten for B.
    db.info.pop("tenant_school_id", None)
    keys = {k for (k,) in db.query(SystemSetting.key).all()}
    assert f"late_fee_settings:{world['b']}" in keys
    assert f"security_settings:{world['b']}" in keys


def test_support_contact_school_global_empty(client, world):
    hb = _h(_token(world["admin_b"]))
    hc = _h(_token(world["admin_c"]))
    hs = _h(_token(world["super"]))
    # Honest empty state first (global may be unset in this DB).
    r = client.get("/api/v1/settings/support-contact", headers=hc)
    assert r.status_code == 200, r.text
    if r.json()["global_contact"] is None:
        assert r.json()["effective"] is None
        assert r.json()["source"] is None
    # School admin cannot set the platform fallback.
    assert client.put("/api/v1/settings/support-contact?scope=global",
                      headers=hb, json={"phone": "0300"}).status_code == 403
    # Super-admin sets fallback; C sees it, B's own wins over it.
    assert client.put("/api/v1/settings/support-contact?scope=global",
                      headers=hs, json={"name": "Quantum AI Support",
                                        "phone": "03001110000"}
                      ).status_code == 200
    c = client.get("/api/v1/settings/support-contact", headers=hc).json()
    assert c["source"] == "global"
    assert c["effective"]["phone"] == "03001110000"
    assert client.put("/api/v1/settings/support-contact", headers=hb,
                      json={"name": "School B Office",
                            "phone": "03002220000"}).status_code == 200
    b = client.get("/api/v1/settings/support-contact", headers=hb).json()
    assert b["source"] == "school"
    assert b["effective"]["phone"] == "03002220000"
    # Clear the fallback again so other tests see the empty state.
    client.put("/api/v1/settings/support-contact?scope=global", headers=hs,
               json={"name": "", "phone": "", "email": "",
                     "hours": "", "message": ""})
    c = client.get("/api/v1/settings/support-contact", headers=hc).json()
    assert c["effective"] is None


# ------------------------------------------------------- super-admin scope
def test_super_admin_without_header_sees_own_school_only(client, world):
    hs = _h(_token(world["super"]))
    r = client.get("/api/v1/students?limit=500", headers=hs)
    assert r.status_code == 200, r.text
    codes = {s["student_id"] for s in r.json()["items"]}
    assert world["stu_a"]["student_id"] in codes
    assert world["stu_b"]["student_id"] not in codes
    # Explicit switcher still works.
    r = client.get("/api/v1/students?limit=500",
                   headers=_h(_token(world["super"]), school=world["b"]))
    codes = {s["student_id"] for s in r.json()["items"]}
    assert world["stu_b"]["student_id"] in codes
    assert world["stu_a"]["student_id"] not in codes
    # School management stays platform-wide with real usage counts.
    schools = client.get("/api/v1/schools", headers=hs).json()
    by_id = {s["id"]: s for s in schools}
    assert world["b"] in by_id and 1 in by_id
    assert by_id[world["b"]]["usage"]["students"] >= 1
    # Creating a school (with admin reusing an existing username from
    # another school) still works from the platform view.
    r = client.post("/api/v1/schools", headers=hs, json={
        "name": f"P2 School D {S}", "slug": f"p2-d-{S}",
        "admin_name": "D Admin", "admin_username": world["admin"]["username"],
        "admin_pin": "123456"})
    assert r.status_code == 201, r.text
    # Short issued PIN refused.
    r = client.post("/api/v1/schools", headers=hs, json={
        "name": f"P2 School E {S}", "slug": f"p2-e-{S}",
        "admin_username": f"p2_e_{S}", "admin_pin": "1234"})
    assert r.status_code == 422


# ------------------------------------------------------------- usernames
def test_username_reuse_and_login_disambiguation(client, world):
    username = f"cashier_{S}"
    for admin in (world["admin"], world["admin_b"]):
        r = client.post("/api/v1/users", headers=_h(_token(admin)), json={
            "name": "Cashier", "username": username,
            "pin": "654321", "role": "Cashier"})
        assert r.status_code in (200, 201), r.text
    # Same username + same PIN in two schools: asks for school code,
    # revealing nothing about which schools matched.
    r = client.post("/api/v1/auth/login",
                    json={"username": username, "pin": "654321"})
    assert r.status_code == 409, r.text
    assert "school code" in r.json()["detail"].lower()
    # Retry with school code lands in that school.
    r = client.post("/api/v1/auth/login", json={
        "username": username, "pin": "654321",
        "school_code": world["slug_b"]})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["school_id"] == world["b"]
    # Wrong PIN stays a generic 401.
    r = client.post("/api/v1/auth/login",
                    json={"username": username, "pin": "000000"})
    assert r.status_code == 401


# ------------------------------------------------------------------- PIN
def test_pin_minimum_and_must_change_staff(client, world):
    ha = _h(_token(world["admin"]))
    # 4-digit issued PIN refused.
    r = client.post("/api/v1/users", headers=ha, json={
        "name": "Short Pin", "username": f"short_{S}",
        "pin": "1234", "role": "Viewer"})
    assert r.status_code == 422
    r = client.post("/api/v1/users", headers=ha, json={
        "name": "New Staff", "username": f"newstaff_{S}",
        "pin": "654321", "role": "Viewer"})
    assert r.status_code in (200, 201), r.text
    login = client.post("/api/v1/auth/login", json={
        "username": f"newstaff_{S}", "pin": "654321"})
    assert login.status_code == 200, login.text
    assert login.json()["must_change_pin"] is True
    assert login.json()["user"]["must_change_pin"] is True
    token = login.json()["access_token"]
    # Blocked everywhere except me/change-pin/logout.
    assert client.get("/api/v1/students",
                      headers=_h(token)).status_code == 403
    me = client.get("/api/v1/auth/me", headers=_h(token))
    assert me.status_code == 200 and me.json()["must_change_pin"] is True
    # Wrong current, same PIN, short PIN all refused.
    assert client.post("/api/v1/auth/change-pin", headers=_h(token), json={
        "current_pin": "000000", "new_pin": "112233",
        "confirm_pin": "112233"}).status_code == 401
    assert client.post("/api/v1/auth/change-pin", headers=_h(token), json={
        "current_pin": "654321", "new_pin": "654321",
        "confirm_pin": "654321"}).status_code == 400
    assert client.post("/api/v1/auth/change-pin", headers=_h(token), json={
        "current_pin": "654321", "new_pin": "1234",
        "confirm_pin": "1234"}).status_code == 422
    changed = client.post("/api/v1/auth/change-pin", headers=_h(token), json={
        "current_pin": "654321", "new_pin": "112233",
        "confirm_pin": "112233"})
    assert changed.status_code == 200, changed.text
    assert changed.json()["must_change_pin"] is False
    new_token = changed.json()["access_token"]
    assert client.get("/api/v1/students",
                      headers=_h(token)).status_code == 401  # old token dead
    assert client.get("/api/v1/students",
                      headers=_h(new_token)).status_code == 200
    # Admin reset: short PIN refused, proper reset forces change again.
    uid = changed.json()["user"]["id"]
    assert client.post(f"/api/v1/users/{uid}/reset-pin", headers=ha, json={
        "pin": "4321", "confirm_pin": "4321"}).status_code == 422
    assert client.post(f"/api/v1/users/{uid}/reset-pin", headers=ha, json={
        "pin": "998877", "confirm_pin": "998877"}).status_code == 200
    login = client.post("/api/v1/auth/login", json={
        "username": f"newstaff_{S}", "pin": "998877"})
    assert login.json()["must_change_pin"] is True
    # Existing users (flag default false) are not locked out.
    login = client.post("/api/v1/auth/login", json={
        "username": world["admin"]["username"], "pin": "1234"})
    assert login.status_code == 200
    assert login.json()["must_change_pin"] is False


def test_must_change_portal_student(client, world):
    ha = _h(_token(world["admin"]))
    r = client.post("/api/v1/phase7a/credentials/generate", headers=ha,
                    json={"kind": "student",
                          "target_id": world["stu_a"]["id"]})
    assert r.status_code == 200, r.text
    cred = r.json()
    login = client.post("/api/v1/student/login", json={
        "username": cred["username"], "pin": cred["pin"]})
    assert login.status_code == 200, login.text
    assert login.json()["must_change_pin"] is True
    token = login.json()["access_token"]
    assert client.get("/api/v1/student/home",
                      headers=_h(token)).status_code == 403
    assert client.get("/api/v1/student/me",
                      headers=_h(token)).status_code == 200
    changed = client.post("/api/v1/student/change-pin", headers=_h(token),
                          json={"current_pin": cred["pin"],
                                "new_pin": "445566",
                                "confirm_pin": "445566"})
    assert changed.status_code == 200, changed.text
    assert client.get("/api/v1/student/home", headers=_h(
        changed.json()["access_token"])).status_code == 200


# ----------------------------------------------------------------- health
def test_health_degraded_on_migration_failure(client, world, monkeypatch):
    from backend.app.db import session as db_session
    monkeypatch.setattr(db_session, "last_migration_error",
                        "RuntimeError: simulated")
    r = client.get("/api/v1/health")
    assert r.status_code == 503
    assert r.json()["status"] == "degraded"
    assert r.json()["migrations_ok"] is False
    assert client.get("/health").json()["status"] == "degraded"
    monkeypatch.setattr(db_session, "last_migration_error", None)
    r = client.get("/api/v1/health")
    assert r.status_code == 200 and r.json()["status"] == "healthy"
    assert r.json()["migrations_ok"] is True


# ---------------------------------------------------------------- restore
def _student_row(db, student_id):
    from backend.app.db.base import Base
    table = Base.metadata.tables["students"]
    row = db.execute(table.select().where(
        table.c.id == student_id)).mappings().first()
    out = {}
    for k, v in dict(row).items():
        from decimal import Decimal as _Dec
        out[k] = (v.isoformat() if hasattr(v, "isoformat")
                  else float(v) if isinstance(v, _Dec) else v)
    return out


def test_scoped_restore_never_touches_other_school(client, world, db):
    hb = _h(_token(world["admin_b"]))
    db.info.pop("tenant_school_id", None)
    # Parent in B linked to B's student.
    parent = ParentAccount(school_id=world["b"], name="P2 Parent",
                           phone=f"0300{S[:7]}", pin_hash=hash_pin("123456"),
                           is_active=True)
    db.add(parent); db.commit(); db.refresh(parent)
    db.add(ParentStudentLink(school_id=world["b"],
                             parent_account_id=parent.id,
                             student_id=world["stu_b"]["id"],
                             relationship="Father"))
    # Global sentinel + capture auth secret.
    sentinel = db.query(SystemSetting).filter(
        SystemSetting.key == "backup_settings").first()
    sentinel_value = sentinel.value if sentinel else None
    if sentinel is None:
        db.add(SystemSetting(key="backup_settings",
                             value=json.dumps({"sentinel": S})))
        db.commit()
        sentinel_value = json.dumps({"sentinel": S})
    secret_row = db.query(SystemSetting).filter(
        SystemSetting.key == "auth.hmac_secret_key").first()
    secret_value = secret_row.value if secret_row else None

    # Bundle: a student whose id collides with school A's student,
    # bare (school 1) late-fee settings, a secret overwrite attempt,
    # a schools row trying to rename/re-plan B, and a parent link.
    row = _student_row(db, world["stu_b"]["id"])
    row.update(id=world["stu_a"]["id"], school_id=1,
               student_id=f"P2RESTORED-{S}", first_name="Restored")
    bundle = {
        "app": "School Fee Management System",
        "backup_format": "json-bundle-v1",
        "tables": {
            "students": [row],
            "schools": [{"id": world["b"], "name": "Hacked Name",
                         "slug": world["slug_b"], "plan": "Enterprise",
                         "is_active": True}],
            "system_settings": [
                {"key": "late_fee_settings",
                 "value": json.dumps({"is_enabled": True,
                                      "penalty_value": 777,
                                      "penalty_type": "Fixed",
                                      "frequency": "Monthly",
                                      "apply_after_days": 0})},
                {"key": "auth.hmac_secret_key", "value": "evil"},
                {"key": "backup_settings",
                 "value": json.dumps({"sentinel": "evil"})},
            ],
            "parent_student_links": [
                {"id": 999999, "school_id": 1,
                 "parent_account_id": parent.id,
                 "student_id": world["stu_a"]["id"],
                 "relationship": "Father"}],
        },
    }
    # School admin may not ask for a full restore.
    assert client.post("/api/v1/backup/restore-json", headers=hb, json={
        "bundle": bundle, "confirm": "RESTORE",
        "full_restore": True}).status_code == 403
    r = client.post("/api/v1/backup/restore-json", headers=hb, json={
        "bundle": bundle, "confirm": "RESTORE"})
    assert r.status_code == 200, r.text

    db.info.pop("tenant_school_id", None)
    db.expire_all()
    # School A's student untouched; B's replaced with remapped id.
    a = db.query(Student).filter(Student.id == world["stu_a"]["id"]).first()
    assert a is not None and a.school_id == 1
    assert a.student_id == world["stu_a"]["student_id"]
    restored = (db.query(Student)
                .filter(Student.student_id == f"P2RESTORED-{S}").first())
    assert restored is not None and restored.school_id == world["b"]
    assert restored.id != world["stu_a"]["id"]  # remapped, not stolen
    # B's late fee came from the bundle; A's settings untouched.
    assert client.get("/api/v1/fee-generation/late-fee-settings",
                      headers=hb).json()["penalty_value"] == 777
    # Global settings + secret preserved.
    assert db.query(SystemSetting).filter(
        SystemSetting.key == "backup_settings").first().value == sentinel_value
    if secret_value is not None:
        assert db.query(SystemSetting).filter(
            SystemSetting.key == "auth.hmac_secret_key"
        ).first().value == secret_value
    # School identity/plan untouched.
    school_b = db.query(School).filter(School.id == world["b"]).first()
    assert school_b.name != "Hacked Name" and school_b.plan != "Enterprise"
    # Parent link restored onto the remapped student.
    link = (db.query(ParentStudentLink)
            .filter(ParentStudentLink.parent_account_id == parent.id)
            .first())
    assert link is not None and link.student_id == restored.id
    assert link.school_id == world["b"]

    # Partial bundle without settings must not wipe B's settings.
    row2 = _student_row(db, restored.id)
    bundle2 = {"app": "School Fee Management System",
               "backup_format": "json-bundle-v1",
               "tables": {"students": [row2]}}
    r = client.post("/api/v1/backup/restore-json", headers=hb, json={
        "bundle": bundle2, "confirm": "RESTORE"})
    assert r.status_code == 200, r.text
    assert client.get("/api/v1/fee-generation/late-fee-settings",
                      headers=hb).json()["penalty_value"] == 777


# ------------------------------------------------------------------ money
def _make_fee(db, student_id, total=1000.0):
    fee = MonthlyFee(
        school_id=1, student_id=student_id, billing_month=3,
        billing_year=2026, billing_period=f"P2 {S} {student_id}", class_name="Grade 5",
        current_amount=total, previous_arrears=0.0, late_fee=0.0,
        total_due=total, paid_amount=0.0, status="Unpaid")
    db.add(fee); db.commit(); db.refresh(fee)
    return fee.id


def test_money_reconcile_partial_overpay_idempotent(client, world, db):
    db.info.pop("tenant_school_id", None)
    stu = _student(1, f"P2MONEY-{S}", "Money")
    db.add(stu); db.commit(); db.refresh(stu)
    fee_id = _make_fee(db, stu.id, 1000.0)
    ha = _h(_token(world["admin"]))
    pay = {"student_id": stu.id, "amount": 400.005,  # paisa rounding
           "payment_method": "Cash", "payment_date": "2026-03-05"}
    r = client.post("/api/v1/payments", headers=ha, json=pay)
    assert r.status_code == 201, r.text
    assert r.json()["amount"] == 400.01  # half-up to paisa
    # Overpay attempt refused, totals unchanged.
    r = client.post("/api/v1/payments", headers=ha, json={
        **pay, "amount": 700, "payment_date": "2026-03-06"})
    assert r.status_code == 400
    # Idempotent duplicate: same key twice, one payment.
    body = {**pay, "amount": 599.99, "payment_date": "2026-03-07",
            "idempotency_key": f"p2-{S}"}
    r1 = client.post("/api/v1/payments", headers=ha, json=body)
    r2 = client.post("/api/v1/payments", headers=ha, json=body)
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["id"] == r2.json()["id"]
    db.info.pop("tenant_school_id", None)
    db.expire_all()
    fee = db.query(MonthlyFee).filter(MonthlyFee.id == fee_id).first()
    assert fee.paid_amount == 1000.0
    assert fee.status in ("Paid", "paid")
    total = sum(p.amount for p in db.query(Payment).filter(
        Payment.student_id == stu.id, Payment.is_reversed == False).all())  # noqa: E712
    assert round(total, 2) == 1000.0


def test_concurrent_payments_cannot_overpay(client, world, db):
    from backend.app.db.session import SessionLocal
    from backend.app.schemas.payment import PaymentCreate
    from backend.app.services.payment_service import PaymentService
    from backend.app.core.errors import AppException

    db.info.pop("tenant_school_id", None)
    stu = _student(1, f"P2RACE-{S}", "Race")
    db.add(stu); db.commit(); db.refresh(stu)
    fee_id = _make_fee(db, stu.id, 1000.0)
    results = []

    def pay(key):
        session = SessionLocal()
        try:
            session.info["tenant_school_id"] = 1
            PaymentService.record_payment(
                db=session,
                payment_in=PaymentCreate(
                    student_id=stu.id, amount=1000.0,
                    payment_method="Cash", payment_date="2026-03-08",
                    idempotency_key=key),
                recorded_by="race-test")
            results.append("ok")
        except AppException:
            results.append("refused")
        except Exception as exc:  # surfaced below, never swallowed
            results.append(f"error:{type(exc).__name__}:{exc}")
        finally:
            session.close()

    threads = [threading.Thread(target=pay, args=(f"race-{S}-{i}",))
               for i in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=60)
    assert sorted(results) == ["ok", "refused"], results
    db.expire_all()
    fee = db.query(MonthlyFee).filter(MonthlyFee.id == fee_id).first()
    assert fee.paid_amount == 1000.0
    payments = db.query(Payment).filter(
        Payment.student_id == stu.id, Payment.is_reversed == False).all()  # noqa: E712
    assert len(payments) == 1


# -------------------------------------------------------------- migration
def test_migration_020_upgrade_drill(tmp_path):
    """Upgrade an isolated pre-020 SQLite DB: composite username
    unique, must_change_pin columns, legacy settings row preserved
    as the default school's value."""
    import sqlalchemy as sa
    from alembic import command
    from alembic.config import Config

    db_file = tmp_path / "drill.db"
    engine = sa.create_engine(f"sqlite:///{db_file}")
    with engine.begin() as conn:
        conn.execute(sa.text(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, "
            "school_id INTEGER NOT NULL DEFAULT 1, "
            "username VARCHAR(50) NOT NULL UNIQUE, "
            "pin_hash VARCHAR(255) NOT NULL)"))
        conn.execute(sa.text(
            "CREATE TABLE parent_accounts (id INTEGER PRIMARY KEY)"))
        conn.execute(sa.text(
            "CREATE TABLE teacher_accounts (id INTEGER PRIMARY KEY)"))
        conn.execute(sa.text(
            "CREATE TABLE student_accounts (id INTEGER PRIMARY KEY)"))
        conn.execute(sa.text(
            "CREATE TABLE system_settings (key VARCHAR(100) PRIMARY KEY, "
            "value TEXT NOT NULL)"))
        conn.execute(sa.text(
            "INSERT INTO users (id, school_id, username, pin_hash) "
            "VALUES (1, 1, 'admin', 'x')"))
        conn.execute(sa.text(
            "INSERT INTO system_settings VALUES "
            "('late_fee_settings', '{\"penalty_value\": 500}')"))
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.attributes["configure_logging"] = False
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.stamp(cfg, "019_finalize_client_ready")
        command.upgrade(cfg, "head")
    insp = sa.inspect(engine)
    for table in ("users", "parent_accounts",
                  "teacher_accounts", "student_accounts"):
        assert "must_change_pin" in {
            c["name"] for c in insp.get_columns(table)}
    idx = {i["name"]: i for i in insp.get_indexes("users")}
    assert idx["uq_users_school_username"]["unique"]
    assert idx["uq_users_school_username"]["column_names"] == [
        "school_id", "username"]
    with engine.begin() as conn:
        # Same username, different school: allowed now.
        conn.execute(sa.text(
            "INSERT INTO users (id, school_id, username, pin_hash) "
            "VALUES (2, 2, 'admin', 'y')"))
        # Existing user defaults to no forced change; legacy setting
        # row is intact (it is the default school's value).
        assert conn.execute(sa.text(
            "SELECT must_change_pin FROM users WHERE id=1")).scalar() in (0, False)
        assert conn.execute(sa.text(
            "SELECT value FROM system_settings "
            "WHERE key='late_fee_settings'")).scalar() == \
            '{"penalty_value": 500}'
    with pytest.raises(sa.exc.IntegrityError):
        with engine.begin() as conn:
            conn.execute(sa.text(
                "INSERT INTO users (id, school_id, username, pin_hash) "
                "VALUES (3, 1, 'admin', 'z')"))
    engine.dispose()


def test_public_branding_and_portal_theme(client, world):
    """Chooser/login branding by slug + portal token theme read."""
    slug = world["slug_b"]
    r = client.get(f"/api/v1/public/schools/{slug}/branding")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["school"]["slug"] == slug
    assert "primary_color" in body["theme"]
    # No sensitive data in public branding.
    assert "students" not in body and "fees" not in body
    assert client.get(
        "/api/v1/public/schools/no-such-school/branding"
    ).status_code == 404
    # Teacher portal token reads only its own school theme.
    token = create_access_token({
        "sub": "teacher-x", "typ": "teacher",
        "school_id": world["b"]})
    r = client.get("/api/v1/customization/theme", headers=_h(token))
    assert r.status_code == 200, r.text
    assert "primary_color" in r.json()
    # Unauthenticated theme read still refused.
    assert client.get("/api/v1/customization/theme").status_code in (401, 403)
