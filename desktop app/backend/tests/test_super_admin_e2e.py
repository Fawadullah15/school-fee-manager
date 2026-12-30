"""Super Admin centre end-to-end: login, isolation, suspend login."""
import sys, uuid
from pathlib import Path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path: sys.path.insert(0, str(root_dir))
from backend.app.core.security import hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User
S = uuid.uuid4().hex[:8]

def _login(client, username, pin):
    return client.post("/api/v1/auth/login", json={"username": username, "pin": pin})

def test_super_admin_e2e_login_isolation_suspend(client, db):
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    owner = User(name="Owner", username=f"e2e_owner_{S}", pin_hash=hash_pin("123456"),
                 role="Administrator", is_active=True, school_id=1, is_super_admin=True)
    db.add(owner); db.commit()
    login = _login(client, owner.username, "123456")
    assert login.status_code == 200, login.text
    token = login.json().get("access_token") or login.json().get("token")
    assert token
    h = {"Authorization": f"Bearer {token}"}
    before = client.get("/api/v1/super-admin/overview", headers=h).json()
    created = client.post("/api/v1/super-admin/schools", headers=h, json={
        "name": f"E2E School {S}", "plan": "Basic", "admin_name": "E2E Admin",
        "admin_username": f"e2e_admin_{S}", "admin_pin": "654321"})
    assert created.status_code == 201, created.text
    sid = created.json()["id"]
    after = client.get("/api/v1/super-admin/overview", headers=h).json()
    assert after["total_schools"] == before["total_schools"] + 1
    assert after["licensing_enforced"] is False
    # Created admin can sign in (forced PIN change flow may apply) and is isolated:
    alogin = _login(client, f"e2e_admin_{S}", "654321")
    assert alogin.status_code == 200, alogin.text
    atoken = alogin.json().get("access_token") or alogin.json().get("token")
    ah = {"Authorization": f"Bearer {atoken}"}
    assert client.get("/api/v1/super-admin/overview", headers=ah).status_code == 403
    changed = client.post("/api/v1/auth/change-pin", headers=ah, json={
        "current_pin": "654321", "new_pin": "112233", "confirm_pin": "112233"})
    assert changed.status_code == 200, changed.text
    atoken = changed.json().get("access_token") or changed.json().get("token") or atoken
    ah = {"Authorization": f"Bearer {atoken}"}
    cur = client.get("/api/v1/schools/current", headers=ah)
    assert cur.status_code == 200, cur.text
    assert cur.json().get("id", sid) == sid or cur.json().get("name") == f"E2E School {S}"
    # Suspend blocks fresh login and existing session; reactivate restores.
    assert client.post(f"/api/v1/super-admin/schools/{sid}/suspend", headers=h,
                       json={"reason": "E2E"}).status_code == 200
    assert _login(client, f"e2e_admin_{S}", "112233").status_code in (401, 403)
    assert client.get("/api/v1/schools/current", headers=ah).status_code == 403
    assert client.post(f"/api/v1/super-admin/schools/{sid}/reactivate", headers=h).status_code == 200
    assert _login(client, f"e2e_admin_{S}", "112233").status_code == 200
    # Signed out
    assert client.get("/api/v1/super-admin/overview").status_code in (401, 403)
