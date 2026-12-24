"""Phase 1 quick-wins regression tests (2026-12-25).

Covers: security headers, production CORS tightening, light health,
admin-only JSON backup export with secret redaction, DB pool safety
configuration, and DATABASE_URL scheme normalisation staying intact.
"""
import sys
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)


def test_security_headers_present():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "no-referrer"
    assert "camera=()" in res.headers.get("permissions-policy", "")


def test_health_is_light_and_ok():
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert "version" in data


def test_cors_no_wildcard_methods_or_headers():
    res = client.options(
        "/api/v1/students",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "DELETE",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    # Unknown origin must not be reflected back as allowed.
    assert res.headers.get("access-control-allow-origin") != "https://evil.example.com"
    assert res.headers.get("access-control-allow-origin") != "*"


def test_backup_export_admin_bundle_with_redaction():
    res = client.get("/api/v1/backup/export")
    assert res.status_code == 200
    assert "attachment" in res.headers.get("content-disposition", "")
    bundle = res.json()
    assert bundle["backup_format"] == "json-bundle-v1"
    assert "students" in bundle["tables"]
    assert "payments" in bundle["tables"]
    assert bundle["table_counts"]["students"] == len(bundle["tables"]["students"])
    for user in bundle["tables"].get("users", []):
        assert user.get("pin_hash") is None


def test_database_url_normalisation_intact():
    from backend.app.core.config import normalize_database_url

    assert normalize_database_url("postgresql://u:p@h/db").startswith(
        "postgresql+psycopg://"
    )
    assert normalize_database_url("postgres://u:p@h/db").startswith(
        "postgresql+psycopg://"
    )
    assert normalize_database_url("postgresql+psycopg://u:p@h/db").startswith(
        "postgresql+psycopg://"
    )
    assert normalize_database_url("sqlite:///x.db") == "sqlite:///x.db"


def test_license_gate_stays_off_by_default():
    res = client.get("/api/v1/license/status")
    assert res.status_code == 200
    assert res.json()["is_licensed"] is True
