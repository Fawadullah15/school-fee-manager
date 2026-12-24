import os
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.user import User
from backend.app.models.settings import SystemSetting
from backend.app.core.security import (
    hash_pin,
    create_access_token,
    get_auth_secret_key,
)
from backend.app.core.auth_deps import get_current_user

client = TestClient(app)


def get_token_headers(role: str = "Administrator") -> dict:
    db = SessionLocal()
    try:
        username = f"sec_user_{role.lower()}"
        user = db.query(User).filter(User.username == username).first()
        if not user:
            user = User(
                name=f"Security Test {role}",
                username=username,
                pin_hash=hash_pin("1234"),
                role=role,
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        token = create_access_token({"sub": user.username, "role": user.role, "uid": user.id})
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


# =========================================================================
# 1. Unauthenticated Request Tests (Should Return 401 Unauthorized)
# =========================================================================

@pytest.mark.parametrize(
    "method,endpoint",
    [
        ("GET", "/api/v1/students"),
        ("POST", "/api/v1/students"),
        ("GET", "/api/v1/payments"),
        ("POST", "/api/v1/payments"),
        ("GET", "/api/v1/dues/summary"),
        ("GET", "/api/v1/dues/students"),
        ("GET", "/api/v1/reports/financial"),
        ("GET", "/api/v1/reports/student-payments"),
        ("POST", "/api/v1/fee-generation/preview"),
        ("POST", "/api/v1/fee-generation/generate"),
        ("GET", "/api/v1/fee-structures"),
        ("POST", "/api/v1/fee-structures"),
        ("GET", "/api/v1/fee-heads"),
        ("POST", "/api/v1/fee-heads"),
        ("GET", "/api/v1/concessions"),
        ("POST", "/api/v1/concessions"),
        ("GET", "/api/v1/dashboard/summary"),
        ("POST", "/api/v1/vouchers/generate"),
        ("GET", "/api/v1/whatsapp/settings"),
        ("POST", "/api/v1/whatsapp/prepare-reminder"),
        ("GET", "/api/v1/sms/settings"),
        ("POST", "/api/v1/sms/bulk-dispatch"),
        ("GET", "/api/v1/backup/status"),
        ("POST", "/api/v1/backup/create"),
        ("GET", "/api/v1/settings/theme"),
        ("PUT", "/api/v1/settings/theme"),
        ("GET", "/api/v1/school-profile"),
        ("GET", "/api/v1/security-settings"),
    ],
)
def test_unauthenticated_requests_blocked(method: str, endpoint: str):
    """
    Verify that all sensitive endpoints reject unauthenticated requests (401 Unauthorized).
    """
    no_auth_headers = {"Authorization": "Bearer NO_AUTH"}
    if method == "GET":
        res = client.get(endpoint, headers=no_auth_headers)
    elif method == "POST":
        res = client.post(endpoint, json={}, headers=no_auth_headers)
    elif method == "PUT":
        res = client.put(endpoint, json={}, headers=no_auth_headers)
    else:
        res = client.request(method, endpoint, headers=no_auth_headers)

    assert res.status_code == 401
    data = res.json()
    assert "detail" in data
    assert "Traceback" not in str(data["detail"])


def test_production_get_current_user_strictly_requires_token():
    """
    Verify the underlying real auth dependency raises 401 when token is None.
    """
    from fastapi import HTTPException
    db = SessionLocal()
    try:
        with pytest.raises(HTTPException) as exc_info:
            get_current_user(token=None, db=db)
        assert exc_info.value.status_code == 401
        assert "Authentication required" in exc_info.value.detail
    finally:
        db.close()


# =========================================================================
# 2. Role-Based Access Control (Cashier vs Administrator)
# =========================================================================

def test_cashier_can_access_operational_endpoints():
    """
    Verify Cashier has access to day-to-day operations:
    student search, dues inquiry, payments listing, dashboard summary.
    """
    headers = get_token_headers(role="Cashier")

    # 1. Students list
    res = client.get("/api/v1/students", headers=headers)
    assert res.status_code == 200

    # 2. Dues summary
    res = client.get("/api/v1/dues/summary", headers=headers)
    assert res.status_code == 200

    # 3. Payments list
    res = client.get("/api/v1/payments", headers=headers)
    assert res.status_code == 200

    # 4. Dashboard summary
    res = client.get("/api/v1/dashboard/summary", headers=headers)
    assert res.status_code == 200

    # 5. Fee structures (read-only)
    res = client.get("/api/v1/fee-structures", headers=headers)
    assert res.status_code == 200


def test_cashier_blocked_from_admin_only_operations():
    """
    Verify Cashier is strictly blocked (403 Forbidden) from administrative actions.
    """
    headers = get_token_headers(role="Cashier")

    # 1. Financial accounting reports (Admin only)
    res = client.get("/api/v1/reports/financial", headers=headers)
    assert res.status_code == 403
    assert "Administrator role required" in res.json()["detail"]

    # 2. Fee generation execution (Admin only)
    res = client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 1}, headers=headers)
    assert res.status_code == 403

    # 3. Fee structure creation (Admin only)
    res = client.post("/api/v1/fee-structures", json={}, headers=headers)
    assert res.status_code == 403

    # 4. Payment reversal (Admin only)
    res = client.post("/api/v1/payments/1/reverse", json={"reason": "Testing"}, headers=headers)
    assert res.status_code == 403

    # 5. SMS hardware/settings modification (Admin only)
    res = client.get("/api/v1/sms/settings", headers=headers)
    assert res.status_code == 403

    # 6. Database backup creation (Admin only)
    res = client.post("/api/v1/backup/create", json={}, headers=headers)
    assert res.status_code == 403

    # 7. Student archiving (Admin only)
    res = client.post("/api/v1/students/1/archive", json={"reason": "Graduated"}, headers=headers)
    assert res.status_code == 403


def test_admin_has_unrestricted_access():
    """
    Verify Administrator can access both operational and administrative endpoints.
    """
    headers = get_token_headers(role="Administrator")

    # 1. Financial reports
    res = client.get("/api/v1/reports/financial", headers=headers)
    assert res.status_code == 200

    # 2. Dues summary
    res = client.get("/api/v1/dues/summary", headers=headers)
    assert res.status_code == 200

    # 3. Backup status
    res = client.get("/api/v1/backup/status", headers=headers)
    assert res.status_code == 200


# =========================================================================
# 3. Static File Path Traversal Defense Tests
# =========================================================================

def test_static_path_traversal_attempts_blocked():
    """
    Verify that directory traversal attempts cannot read files outside frontend/out.
    """
    # 1. Encoded parent traversal
    res = client.get("/%2e%2e/package.json")
    assert res.status_code == 404

    # 2. Encoded slash traversal
    res = client.get("/..%2fpackage.json")
    assert res.status_code == 404

    # 3. Nonexistent static asset with extension
    res = client.get("/secret_database.db")
    assert res.status_code == 404


def test_normal_frontend_and_static_serving_remains_functional():
    """
    Verify that legitimate frontend assets and SPA routes are properly served.
    """
    # Root index.html or SPA catch-all
    res = client.get("/")
    assert res.status_code == 200
    assert "html" in res.headers.get("content-type", "")


# =========================================================================
# 4. Cryptographic HMAC Auth Secret Persistence Tests
# =========================================================================

def test_hmac_secret_persistence_and_stability():
    """
    Verify that the authentication secret is cryptographically random,
    stored in system_settings, and does not change across invocations.
    """
    secret1 = get_auth_secret_key()
    assert secret1 is not None
    assert len(secret1) >= 32
    assert secret1 != "school_fee_manager_desktop_auth_secret_key_v1"

    secret2 = get_auth_secret_key()
    assert secret1 == secret2

    # Verify presence in database
    db = SessionLocal()
    try:
        db_setting = db.query(SystemSetting).filter(SystemSetting.key == "auth.hmac_secret_key").first()
        assert db_setting is not None
        assert db_setting.value == secret1
    finally:
        db.close()
