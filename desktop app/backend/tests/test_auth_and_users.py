import os
import sys
from pathlib import Path
from fastapi.testclient import TestClient

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.db.session import SessionLocal, init_db
from backend.app.models.user import User

client = TestClient(app)

def login_and_change_pin(username, issued_pin, new_pin):
    """Phase 2: admin-issued PINs are 6-12 digits and must be changed
    at first sign-in before any other API use."""
    login = client.post("/api/v1/auth/login", json={"username": username, "pin": issued_pin})
    assert login.status_code == 200, login.text
    assert login.json()["user"]["must_change_pin"] is True
    changed = client.post(
        "/api/v1/auth/change-pin",
        json={"current_pin": issued_pin, "new_pin": new_pin, "confirm_pin": new_pin},
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["user"]["must_change_pin"] is False
    return {"Authorization": f"Bearer {changed.json()['access_token']}"}


def setup_module(module):
    init_db()


def ensure_admin():
    db = SessionLocal()
    try:
        from backend.app.core.security import hash_pin
        admin = db.query(User).filter(User.username == "superadmin").first()
        if not admin:
            admin = User(
                name="System Administrator",
                username="superadmin",
                pin_hash=hash_pin("123456"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
            db.commit()
    finally:
        db.close()


def test_fresh_database_setup_status_is_false():
    """
    On a fresh database with zero administrator accounts:
    /api/v1/auth/setup-status must return is_initialized=False.
    """
    db = SessionLocal()
    try:
        db.query(User).delete()
        db.commit()

        res = client.get("/api/v1/auth/setup-status")
        assert res.status_code == 200
        data = res.json()
        assert data["is_initialized"] is False
        assert data["total_users"] == 0

        # Login attempts before creating admin must fail
        login_res = client.post("/api/v1/auth/login", json={"username": "superadmin", "pin": "123456"})
        assert login_res.status_code == 401
    finally:
        db.close()


def test_bootstrap_first_admin_success_and_subsequent_blocked():
    """
    1. First administrator account creation via /bootstrap-admin succeeds.
    2. Setup status immediately turns is_initialized=True.
    3. Subsequent bootstrap attempt is strictly blocked (HTTP 400).
    """
    # 1. Bootstrap First Admin
    b_res = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "name": "Initial School Principal",
            "username": "superadmin",
            "pin": "123456",
            "confirm_pin": "123456",
        },
    )
    assert b_res.status_code == 200
    b_data = b_res.json()
    assert b_data["access_token"] is not None
    assert b_data["user"]["role"] == "Administrator"
    assert b_data["user"]["username"] == "superadmin"

    # 2. Check setup status is now True
    status_res = client.get("/api/v1/auth/setup-status")
    assert status_res.status_code == 200
    assert status_res.json()["is_initialized"] is True

    # 3. Duplicate bootstrap must be blocked
    dup_b_res = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "name": "Second Admin",
            "username": "admin2",
            "pin": "123456",
            "confirm_pin": "123456",
        },
    )
    assert dup_b_res.status_code == 400
    assert "already initialized" in dup_b_res.json()["detail"].lower()


def test_pin_authentication_valid_and_invalid():
    ensure_admin()
    login_res = client.post(
        "/api/v1/auth/login",
        json={"username": "superadmin", "pin": "123456"},
    )
    assert login_res.status_code == 200
    auth_data = login_res.json()
    assert auth_data["access_token"] is not None
    assert auth_data["user"]["username"] == "superadmin"

    # Test invalid PIN
    bad_pin_res = client.post("/api/v1/auth/login", json={"username": "superadmin", "pin": "9999"})
    assert bad_pin_res.status_code == 401
    assert "Incorrect username or PIN" in bad_pin_res.json()["detail"]

    # Test non-existent username
    bad_user_res = client.post("/api/v1/auth/login", json={"username": "ghost_user", "pin": "123456"})
    assert bad_user_res.status_code == 401
    assert "Incorrect username or PIN" in bad_user_res.json()["detail"]



def test_staff_crud_and_duplicate_username():
    # 1. Login as Admin
    admin_login = client.post("/api/v1/auth/login", json={"username": "superadmin", "pin": "123456"}).json()
    admin_token = admin_login["access_token"]
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 2. Create Cashier
    c_res = client.post(
        "/api/v1/users",
        json={"name": "Rashid Khan", "username": "cashier_test", "pin": "555555", "role": "Cashier"},
        headers=headers,
    )
    assert c_res.status_code in [200, 201]
    cashier = c_res.json()
    assert cashier["username"] == "cashier_test"
    assert cashier["role"] == "Cashier"

    # 3. Duplicate username rejection
    dup_res = client.post(
        "/api/v1/users",
        json={"name": "Duplicate User", "username": "cashier_test", "pin": "555555", "role": "Cashier"},
        headers=headers,
    )
    assert dup_res.status_code == 400
    assert "already in use" in dup_res.json()["detail"]

    # 4. Update Cashier role to Viewer
    u_res = client.put(
        f"/api/v1/users/{cashier['id']}",
        json={"name": "Rashid Khan Updated", "role": "Viewer"},
        headers=headers,
    )
    assert u_res.status_code == 200
    assert u_res.json()["name"] == "Rashid Khan Updated"
    assert u_res.json()["role"] == "Viewer"

    # 5. Reset PIN
    r_res = client.post(
        f"/api/v1/users/{cashier['id']}/reset-pin",
        json={"pin": "777777", "confirm_pin": "777777"},
        headers=headers,
    )
    assert r_res.status_code == 200

    # 6. Test login with new PIN
    new_login = client.post("/api/v1/auth/login", json={"username": "cashier_test", "pin": "777777"})
    assert new_login.status_code == 200
    assert new_login.json()["user"]["role"] == "Viewer"


def test_role_based_permissions():
    ensure_admin()
    # Create Cashier user
    admin_login = client.post("/api/v1/auth/login", json={"username": "superadmin", "pin": "123456"}).json()
    admin_headers = {"Authorization": f"Bearer {admin_login['access_token']}"}

    client.post(
        "/api/v1/users",
        json={"name": "Cashier Operator", "username": "cashier_op", "pin": "444444", "role": "Cashier"},
        headers=admin_headers,
    )

    cashier_headers = login_and_change_pin("cashier_op", "444444", "444445")

    # 1. Cashier attempting to list/create staff users -> 403 Forbidden
    staff_res = client.get("/api/v1/users", headers=cashier_headers)
    assert staff_res.status_code == 403
    assert "Administrator role required" in staff_res.json()["detail"]

    # 2. Viewer attempting to update school profile -> 403 Forbidden
    client.post(
        "/api/v1/users",
        json={"name": "Auditor Viewer", "username": "viewer_op", "pin": "666666", "role": "Viewer"},
        headers=admin_headers,
    )
    viewer_headers = login_and_change_pin("viewer_op", "666666", "666667")
    prof_res = client.put("/api/v1/school-profile", json={"school_name": "Hacked School"}, headers=viewer_headers)
    assert prof_res.status_code == 403

    # 3. Cashier CAN read students and update school profile
    stud_res = client.get("/api/v1/students", headers=cashier_headers)
    assert stud_res.status_code == 200



def test_school_profile_and_branding():
    admin_login = client.post("/api/v1/auth/login", json={"username": "superadmin", "pin": "123456"}).json()
    admin_headers = {"Authorization": f"Bearer {admin_login['access_token']}"}

    # 1. Read profile
    get_res = client.get("/api/v1/school-profile")
    assert get_res.status_code == 200
    assert get_res.json()["school_name"] is not None

    # 2. Update profile
    up_res = client.put(
        "/api/v1/school-profile",
        json={"school_name": "Antigravity Model Academy", "currency": "PKR", "country": "Pakistan"},
        headers=admin_headers,
    )
    assert up_res.status_code == 200
    assert up_res.json()["school_name"] == "Antigravity Model Academy"

    # 3. Upload and remove logo
    logo_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    l_res = client.post("/api/v1/school-profile/logo", json={"logo_data": logo_b64}, headers=admin_headers)
    assert l_res.status_code == 200
    assert l_res.json()["logo_data"] is not None

    d_res = client.delete("/api/v1/school-profile/logo", headers=admin_headers)
    assert d_res.status_code == 200
    assert d_res.json()["logo_data"] is None


def test_audit_logs_listing():
    admin_login = client.post("/api/v1/auth/login", json={"username": "superadmin", "pin": "123456"}).json()
    admin_headers = {"Authorization": f"Bearer {admin_login['access_token']}"}

    res = client.get("/api/v1/audit/logs?page=1&page_size=20", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["total"] > 0
    assert len(data["items"]) > 0
    first_log = data["items"][0]
    assert first_log["action"] is not None
    assert first_log["module"] in ["AUTH", "STAFF", "FINANCIAL", "SYSTEM", "BACKUP"]
