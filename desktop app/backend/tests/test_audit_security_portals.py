"""Audit worker 4/4 regression tests: portals + security + settings.

Covers defects fixed in this audit: bootstrap takeover via disabled
admin, PIN-reset session revocation, cross-school portal lockout DoS,
unauthenticated bulk-receipt download, backup secret redaction +
credential-table restore skip, module-toggle enforcement, private
chat channels, CSV formula injection, CSP header, TOTP replay,
per-school settings isolation, super-admin PIN-reset guard, rate-limit
coverage / IP spoofing, SVG logo rejection, public API docs paths.
"""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.main import app
from backend.app.models.parent_portal import ParentAccount
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase7a import TeacherAccount
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
_W = {}


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    school_b = School(name=f"AuditSec B {S}", slug=f"auditsec-b-{S}")
    db.add(school_b)
    db.commit()
    db.refresh(school_b)
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("cashier", "Cashier", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"AS {key}", username=f"as_{key}_{S}",
                 pin_hash=hash_pin("246810"), role=role, is_active=True,
                 school_id=sid)
        db.add(u)
        db.commit()
        db.refresh(u)
        users[key] = u.username
    _W.update(school_b=school_b.id, slug_b=school_b.slug, users=users)
    return _W


def test_bootstrap_refused_when_accounts_exist(client, world, db):
    disabled = User(name="AS Disabled", username=f"as_disabled_{S}",
                    pin_hash=hash_pin("135790"), role="Administrator",
                    is_active=False, school_id=1)
    db.add(disabled)
    db.commit()
    r = client.post("/api/v1/auth/bootstrap-admin", json={
        "name": "Attacker", "username": f"as_attacker_{S}",
        "pin": "999999", "confirm_pin": "999999"})
    assert r.status_code == 400
    assert db.query(User).filter(
        User.username == f"as_attacker_{S}").first() is None


def test_staff_pin_reset_revokes_old_token(client, world, db):
    username = f"as_revoke_{S}"
    u = User(name="AS Revoke", username=username, pin_hash=hash_pin("112233"),
             role="Cashier", is_active=True, school_id=1)
    db.add(u)
    db.commit()
    db.refresh(u)
    r = client.post("/api/v1/auth/login",
                    json={"username": username, "pin": "112233"})
    assert r.status_code == 200, r.text
    old_token = r.json()["access_token"]
    from backend.app.services.user_service import user_service
    user_service.reset_pin(db, u.id, "445566", "445566", reset_by="test")
    # Exercise the real auth dependency (conftest overrides it).
    from backend.app.core.auth_deps import get_current_user
    override = app.dependency_overrides.pop(get_current_user, None)
    try:
        r = client.get("/api/v1/auth/me",
                       headers={"Authorization": f"Bearer {old_token}"})
        assert r.status_code == 401
    finally:
        if override is not None:
            app.dependency_overrides[get_current_user] = override
    r = client.post("/api/v1/auth/login",
                    json={"username": username, "pin": "445566"})
    assert r.status_code == 200


def test_portal_cross_school_lockout_and_revocation(client, world, db):
    # Same teacher username in two schools.
    accounts = []
    for sid in (1, world["school_b"]):
        staff = StaffMember(school_id=sid, name=f"AS Teacher {sid} {S}",
                            designation="Teacher", is_active=True)
        db.add(staff)
        db.commit()
        db.refresh(staff)
        acct = TeacherAccount(school_id=sid, staff_member_id=staff.id,
                              username=f"as_teacher_{S}",
                              pin_hash=hash_pin("654321"), is_active=True)
        db.add(acct)
        db.commit()
        db.refresh(acct)
        accounts.append(acct)
    for _ in range(6):  # bad PIN, no school code: must lock nobody
        r = client.post("/api/v1/phase7a/teacher/login", json={
            "username": f"as_teacher_{S}", "pin": "000000"})
        assert r.status_code == 401
    db.expire_all()
    for acct in accounts:
        fresh = db.query(TeacherAccount).filter(
            TeacherAccount.id == acct.id).first()
        assert fresh.locked_until is None
    # Correct PIN + school code still works.
    r = client.post("/api/v1/phase7a/teacher/login", json={
        "username": f"as_teacher_{S}", "pin": "654321",
        "school_slug": world["slug_b"]})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    # Admin of school B resets the PIN: old token must die.
    r = client.post("/api/v1/phase7a/credentials/generate",
                    headers=_h(world["users"]["admin_b"]),
                    json={"kind": "staff", "target_id": accounts[1].staff_member_id})
    assert r.status_code == 200, r.text
    r = client.get("/api/v1/phase7a/teacher/me",
                   headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


def test_parent_cross_school_lockout(client, world, db):
    phone = f"03{int(S, 16) % 100000000:08d}"
    for sid in (1, world["school_b"]):
        db.add(ParentAccount(school_id=sid, name=f"AS Parent {sid}",
                             phone=phone, pin_hash=hash_pin("123123"),
                             is_active=True))
    db.commit()
    for _ in range(6):
        r = client.post("/api/v1/parent-portal/login",
                        json={"phone": phone, "pin": "000000"})
        assert r.status_code == 401
    db.expire_all()
    rows = db.query(ParentAccount).filter(ParentAccount.phone == phone).all()
    assert all(r.locked_until is None for r in rows)
    r = client.post("/api/v1/parent-portal/login", json={
        "phone": phone, "pin": "123123", "school_slug": world["slug_b"]})
    assert r.status_code == 200, r.text


def test_bulk_receipt_download_requires_auth(client, world):
    from backend.app.core.auth_deps import get_current_user
    override = app.dependency_overrides.pop(get_current_user, None)
    try:
        r = client.get("/api/v1/payments/bulk-receipts/download-pdf/receipts_abc123")
        assert r.status_code == 401
    finally:
        if override is not None:
            app.dependency_overrides[get_current_user] = override


def test_backup_restore_skips_credential_tables(client, world, db):
    from backend.app.services.backup_restore_service import restore_json_bundle
    bundle = {
        "app": "School Fee Management System",
        "backup_format": "json-bundle-v1",
        "tables": {
            "teacher_accounts": [{"id": 999001, "school_id": 1,
                                  "staff_member_id": 1,
                                  "username": "x", "pin_hash": None}],
            "api_keys": [{"id": 999002, "school_id": 1, "name": "k",
                          "key_prefix": "sfm_live_x", "key_hash": None}],
            "push_subscriptions": [{"id": 999003, "school_id": 1}],
        },
    }
    result = restore_json_bundle(db, bundle, confirm="RESTORE", dry_run=True)
    assert result["success"] is True
    for table in ("teacher_accounts", "api_keys", "push_subscriptions"):
        assert table in result["skipped_tables"]


def test_backup_export_redacts_push_secrets(client, world, db):
    import hashlib
    import json as _json
    from backend.app.models.phase8a import PushSubscription
    endpoint = f"https://push.example.com/send/{S}"
    db.add(PushSubscription(
        school_id=1, owner_type="staff", owner_id=1, endpoint=endpoint,
        endpoint_hash=hashlib.sha256(endpoint.encode()).hexdigest(),
        p256dh="p256dh-secret-value", auth="auth-secret-value",
        is_active=True))
    db.commit()
    from backend.app.modules.backup.router import export_backup_bundle
    super_user = User(name="AS Super", username=f"as_super_{S}",
                      pin_hash=hash_pin("998877"), role="Administrator",
                      is_active=True, school_id=1, is_super_admin=True)
    db.add(super_user)
    db.commit()
    db.refresh(super_user)
    response = export_backup_bundle(current_user=super_user, db=db)
    bundle = _json.loads(response.body)
    rows = [r for r in bundle["tables"]["push_subscriptions"]
            if r.get("endpoint_hash") is None]
    assert rows, "push subscription missing from export"
    assert all(r["endpoint"] is None and r["auth"] is None
               and r["p256dh"] is None for r in rows)
    assert b"auth-secret-value" not in response.body
    assert b"p256dh-secret-value" not in response.body
    # Unique endpoint (shared test DB may hold other suites' rows/logs
    # mentioning the same example domain; this row's must be gone).
    assert endpoint.encode() not in response.body


def test_module_toggle_enforced(client, world):
    h = _h(world["users"]["admin"])
    r = client.put("/api/v1/customization/modules", headers=h,
                   json={"modules": {"library": False}})
    assert r.status_code == 200, r.text
    try:
        r = client.get("/api/v1/library/books", headers=h)
        assert r.status_code == 403
    finally:
        client.put("/api/v1/customization/modules", headers=h,
                   json={"modules": {"library": True}})
    r = client.get("/api/v1/library/books", headers=h)
    assert r.status_code == 200


def test_private_chat_channel_hidden(client, world):
    cashier = _h(world["users"]["cashier"])
    viewer = _h(world["users"]["viewer"])
    admin = _h(world["users"]["admin"])
    # Cashier has no chat in the role matrix (fees only).
    assert client.post("/api/v1/chat/channels", headers=cashier, json={
        "name": f"AS Cashier {S}"}).status_code == 403
    r = client.post("/api/v1/chat/channels", headers=admin, json={
        "name": f"AS Private {S}", "is_private": True})
    assert r.status_code == 201, r.text
    channel_id = r.json()["id"]
    names = [c["name"] for c in client.get(
        "/api/v1/chat/channels", headers=viewer).json()]
    assert f"AS Private {S}" not in names
    r = client.get(f"/api/v1/chat/channels/{channel_id}/messages",
                   headers=viewer)
    assert r.status_code == 404
    r = client.post(f"/api/v1/chat/channels/{channel_id}/messages",
                    headers=admin, json={"file_url": "//evil.example/x"})
    assert r.status_code == 422


def test_csv_formula_injection_neutralised():
    from backend.app.api.v1.endpoints.phase7d import _csv_safe
    assert _csv_safe("=2+5") == "'=2+5"
    assert _csv_safe("@SUM(A1)") == "'@SUM(A1)"
    assert _csv_safe("Normal Name") == "Normal Name"
    assert _csv_safe(42) == 42


def test_security_headers_present(client, world):
    r = client.get("/health")
    assert r.status_code == 200
    csp = r.headers.get("content-security-policy", "")
    assert "frame-ancestors 'none'" in csp
    assert "object-src 'none'" in csp
    assert r.headers.get("x-content-type-options") == "nosniff"


def test_totp_code_cannot_be_replayed(client, world, db):
    from backend.app.services import totp_service
    username = f"as_totp_{S}"
    secret = totp_service.generate_secret()
    u = User(name="AS Totp", username=username, pin_hash=hash_pin("121212"),
             role="Administrator", is_active=True, school_id=1,
             totp_secret=secret, totp_enabled=True)
    db.add(u)
    db.commit()
    code = totp_service.current_code(secret)
    r = client.post("/api/v1/auth/login", json={
        "username": username, "pin": "121212", "totp_code": code})
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/auth/login", json={
        "username": username, "pin": "121212", "totp_code": code})
    assert r.status_code == 401


def test_settings_isolated_per_school(client, world):
    admin = _h(world["users"]["admin"])
    admin_b = _h(world["users"]["admin_b"])
    before = client.get("/api/v1/settings/theme", headers=admin).json()
    r = client.put("/api/v1/settings/theme", headers=admin_b,
                   json={"primary_color": "#ABCDEF"})
    assert r.status_code == 200, r.text
    after = client.get("/api/v1/settings/theme", headers=admin).json()
    assert after["primary_color"] == before["primary_color"]
    b_theme = client.get("/api/v1/settings/theme", headers=admin_b).json()
    assert b_theme["primary_color"] == "#ABCDEF"


def test_school_admin_cannot_reset_super_admin(client, world, db):
    super_user = db.query(User).filter(
        User.username == f"as_super_{S}").first()
    if super_user is None:
        super_user = User(name="AS Super", username=f"as_super_{S}",
                          pin_hash=hash_pin("998877"), role="Administrator",
                          is_active=True, school_id=1, is_super_admin=True)
        db.add(super_user)
        db.commit()
        db.refresh(super_user)
    r = client.post("/api/v1/phase7a/credentials/generate",
                    headers=_h(world["users"]["admin"]),
                    json={"kind": "staff_user", "target_id": super_user.id})
    assert r.status_code == 403


def test_rate_limit_rules_and_ip_spoofing():
    from backend.app.core.middleware import _RULES, client_ip
    prefixes = [p for p, _, _ in _RULES]
    assert "/api/v1/phase7a/teacher/login" in prefixes
    assert "/api/v1/phase7a/student/login" in prefixes
    assert "/api/v1/public-api/" in prefixes

    class FakeClient:
        host = "203.0.113.9"

    class FakeRequest:
        headers = {"x-forwarded-for": "198.51.100.1"}
        client = FakeClient()

    import os
    if not os.getenv("VERCEL") and os.getenv("SFM_TRUST_PROXY") != "1":
        assert client_ip(FakeRequest()) == "203.0.113.9"


def test_svg_logo_rejected(client, world):
    admin = _h(world["users"]["admin"])
    svg = "data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+"
    r = client.put("/api/v1/school-profile", headers=admin,
                   json={"logo_data": svg})
    assert r.status_code == 400


def test_public_api_docs_paths(client, world):
    r = client.get("/api/v1/public-api/docs")
    assert r.status_code == 200
    paths = [e["path"] for e in r.json()["endpoints"]]
    assert all(p.startswith("/api/v1/public-api/") for p in paths)


def test_viewer_cannot_read_payroll(client, world):
    r = client.get("/api/v1/payroll/staff",
                   headers=_h(world["users"]["viewer"]))
    assert r.status_code == 403
