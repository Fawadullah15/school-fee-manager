"""Worker C recheck regressions: security / backup / theme.

Covers defects found in the isolated recheck that existing suites did
not: claim-less (legacy) tokens surviving PIN reset, theme tokens
silently dropped, theme reset returning the wrong default palette,
receipt->profile branding desync, fake-image logo storage, module
toggles not enforced on sub-paths / parent portal, spreadsheet
formula injection in xlsx exports, backup export leaking
api_key/credential settings, corrupt-type bundles passing dry-run,
multi-school round-trip restore failing, audit rows stamped to
school 1, and portal login rate limits missing on the new routes.
"""
import base64
import hashlib
import hmac
import io
import json
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import (
    create_access_token, get_auth_secret_key, hash_pin, pin_version,
    token_pin_current)
from backend.app.models.school import School
from backend.app.models.settings import SystemSetting
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
PIN_HASH = hash_pin("1234")


def _user(db, key, role="Administrator", school_id=1, super_admin=False):
    u = User(name=f"C {key}", username=f"rc_{key}_{S}", pin_hash=PIN_HASH,
             role=role, is_active=True, school_id=school_id,
             is_super_admin=super_admin)
    db.add(u); db.commit(); db.refresh(u)
    return u


def _h(user):
    return {"Authorization": "Bearer " + create_access_token(
        {"sub": user.username, "typ": "staff", "role": user.role,
         "uid": user.id, "school_id": user.school_id,
         "pv": pin_version(user.pin_hash)})}


_ADMIN_ID = {}


@pytest.fixture()
def admin(client, db):
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default", slug="default")); db.commit()
    if "id" in _ADMIN_ID:
        return db.query(User).filter(User.id == _ADMIN_ID["id"]).first()
    user = _user(db, "admin")
    _ADMIN_ID["id"] = user.id
    return user


def _signed_without_pv(username):
    payload = {"sub": username, "typ": "staff", "exp": 4102444800}
    body = base64.urlsafe_b64encode(
        json.dumps(payload).encode()).decode().rstrip("=")
    sig = hmac.new(get_auth_secret_key().encode(), body.encode(),
                   hashlib.sha256).digest()
    return body + "." + base64.urlsafe_b64encode(sig).decode().rstrip("=")


def test_legacy_token_without_pv_rejected(client, db, admin):
    assert token_pin_current({}, admin.pin_hash) is False
    legacy = _signed_without_pv(admin.username)
    r = client.get("/api/v1/students",
                   headers={"Authorization": f"Bearer {legacy}"})
    assert r.status_code == 401
    # Minting via create_access_token stamps pv, so a token minted
    # before a PIN reset is revoked by the reset.
    victim = _user(db, "victim", role="Viewer")
    minted = create_access_token({"sub": victim.username})
    assert client.get("/api/v1/students", headers={
        "Authorization": f"Bearer {minted}"}).status_code == 200
    r = client.post(f"/api/v1/users/{victim.id}/reset-pin",
                    headers=_h(admin),
                    json={"pin": "654321", "confirm_pin": "654321"})  # Phase 2: issued PINs are 6+ digits
    assert r.status_code == 200, r.text
    assert client.get("/api/v1/students", headers={
        "Authorization": f"Bearer {minted}"}).status_code == 401


def test_theme_tokens_persist_and_validate(client, db, admin):
    r = client.put("/api/v1/customization/theme", headers=_h(admin), json={
        "primary_color": "#112233",
        "tokens": {"sidebar": "#445566", "radius": "12px"}})
    assert r.status_code == 200, r.text
    assert r.json()["tokens"] == {"sidebar": "#445566", "radius": "12px"}
    got = client.get("/api/v1/customization/theme", headers=_h(admin))
    assert got.json()["tokens"]["sidebar"] == "#445566"
    bad = client.put("/api/v1/customization/theme", headers=_h(admin),
                     json={"tokens": {"x": "red;}body{display:none}"}})
    assert bad.status_code == 422


def test_theme_reset_returns_mono_pastel_default(client, db, admin):
    client.put("/api/v1/settings/theme", headers=_h(admin),
               json={"primary_color": "#7C3AED"})
    r = client.post("/api/v1/settings/theme/reset", headers=_h(admin))
    assert r.status_code == 200
    assert r.json()["primary_color"] == "#101114"
    assert r.json()["accent_color"] == "#93C5FD"


def test_receipt_branding_syncs_back_to_profile(client, db, admin):
    name = f"Receipt Sync {S}"
    r = client.put("/api/v1/settings/receipt", headers=_h(admin),
                   json={"school_name": name})
    assert r.status_code == 200, r.text
    profile = client.get("/api/v1/school-profile", headers=_h(admin))
    assert profile.json()["school_name"] == name


def test_fake_image_logo_rejected(client, db, admin):
    fake = "data:image/png;base64," + base64.b64encode(
        b"<script>alert(1)</script>").decode()
    r = client.put("/api/v1/settings/receipt", headers=_h(admin),
                   json={"logo_data_url": fake})
    assert r.status_code == 400
    svg = "data:image/svg+xml;base64," + base64.b64encode(
        b"<svg onload=alert(1)>").decode()
    assert client.put("/api/v1/school-profile", headers=_h(admin),
                      json={"logo_data": svg}).status_code == 400


def test_module_toggle_enforced_on_subpaths(client, db, admin):
    off = {"homework": False, "exams": False, "timetable": False,
           "parent_portal": False}
    r = client.put("/api/v1/customization/modules", headers=_h(admin),
                   json={"modules": off})
    assert r.status_code == 200, r.text
    try:
        for path in ("/api/v1/homework-submissions", "/api/v1/online-exams",
                     "/api/v1/timetable-generator/runs"):
            assert client.get(path, headers=_h(admin)).status_code == 403, path
        from backend.app.models.parent_portal import ParentAccount
        phone = "03" + str(int(S, 16) % 10**9).zfill(9)
        if not db.query(ParentAccount).filter(
                ParentAccount.phone == phone).first():
            db.add(ParentAccount(school_id=1, name="RC Parent",
                                 phone=phone, pin_hash=PIN_HASH,
                                 is_active=True))
            db.commit()
        assert client.post("/api/v1/parent/login", json={
            "phone": phone, "pin": "1234"}).status_code == 403
    finally:
        client.put("/api/v1/customization/modules", headers=_h(admin),
                   json={"modules": {k: True for k in off}})


def test_xlsx_export_neutralises_formula_names(client, db, admin):
    stu = Student(school_id=1, student_id=f"RC-F-{S}",
                  first_name="=2+5+cmd|' /C calc'!A0", last_name="T",
                  father_name="F", guardian_phone="03001234567",
                  class_name="5", section="A", admission_date="2026-04-01",
                  status="Active", monthly_fee=100)
    db.add(stu); db.commit()
    r = client.get("/api/v1/exports/students.xlsx", headers=_h(admin))
    assert r.status_code == 200
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(r.content))
    formulas = [c.value for row in wb.active.iter_rows() for c in row
                if c.data_type == "f"]
    assert formulas == []


def test_backup_export_redacts_api_key_settings(client, db, admin):
    for key, value in ((f"sms.api_key_{S}", "SMSSECRET"),
                       (f"whatsapp.credential_{S}", "WACRED")):
        if not db.query(SystemSetting).filter(
                SystemSetting.key == key).first():
            db.add(SystemSetting(key=key, value=value))
    db.commit()
    # Export is blocked for non-super admins when >1 school exists;
    # promote this test admin so the check runs either way.
    admin.is_super_admin = True; db.commit()
    r = client.get("/api/v1/backup/export", headers=_h(admin))
    assert r.status_code == 200, r.text
    assert "SMSSECRET" not in r.text and "WACRED" not in r.text
    assert "$argon2" not in r.text


def test_corrupt_bundle_types_rejected_in_dry_run(client, db, admin):
    admin.is_super_admin = True; db.commit()
    bundle = client.get("/api/v1/backup/export",
                        headers=_h(admin)).json()
    bundle["tables"]["students"] = [{
        "id": "notint", "student_id": "X", "first_name": "A",
        "father_name": "F", "guardian_phone": "0", "class_name": "5",
        "admission_date": "2026-01-01", "monthly_fee": "lots"}]
    r = client.post("/api/v1/backup/restore-json", headers=_h(admin),
                    json={"bundle": bundle, "confirm": "RESTORE",
                          "dry_run": True})
    assert r.status_code == 400


def test_audit_rows_stamped_with_actor_school(client, db, admin):
    school_b = School(name=f"RC B {S}", slug=f"rc-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    admin_b = _user(db, "adminb", school_id=school_b.id)
    # Failed login for the school-B admin (no tenant context).
    client.post("/api/v1/auth/login",
                json={"username": admin_b.username, "pin": "9999"})
    logs_b = client.get("/api/v1/audit/logs?page_size=100&username=" + admin_b.username,
                        headers=_h(admin_b)).json()["items"]
    assert any(x["username"] == admin_b.username for x in logs_b)
    # Fresh non-super school-A admin (the shared fixture may have been
    # promoted to super-admin by the backup tests above).
    admin_a = _user(db, "admina")
    logs_a = client.get("/api/v1/audit/logs?page_size=100&username=" + admin_b.username,
                        headers=_h(admin_a)).json()["items"]
    assert all(x["username"] != admin_b.username for x in logs_a)


def test_portal_login_rate_limited(client, monkeypatch):
    monkeypatch.setenv("SFM_RATE_LIMIT_TEST", "1")
    codes = [client.post("/api/v1/teacher/login", json={
        "username": f"nobody_{S}", "pin": "1234"}).status_code
        for _ in range(31)]
    assert codes[-1] == 429
    assert 429 not in codes[:30]


def test_argon2_hash_format():
    assert PIN_HASH.startswith("$argon2id$")
