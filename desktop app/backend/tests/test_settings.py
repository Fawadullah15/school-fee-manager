import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)


def test_get_default_theme():
    # First reset to make sure it's clean
    client.post("/api/v1/settings/theme/reset")
    
    response = client.get("/api/v1/settings/theme")
    assert response.status_code == 200
    data = response.json()
    assert data["primary_color"] == "#2563EB"
    assert data["primary_hover_color"] == "#1D4ED8"
    assert data["secondary_color"] == "#EFF6FF"
    assert data["accent_color"] == "#06B6D4"
    assert data["is_custom"] is False


def test_update_valid_theme():
    update_payload = {
        "primary_color": "#0284C7",
        "primary_hover_color": "#0369A1",
        "secondary_color": "#F0F9FF",
        "accent_color": "#10B981",
    }
    response = client.put("/api/v1/settings/theme", json=update_payload)
    assert response.status_code == 200
    data = response.json()
    assert data["primary_color"] == "#0284C7"
    assert data["primary_hover_color"] == "#0369A1"
    assert data["secondary_color"] == "#F0F9FF"
    assert data["accent_color"] == "#10B981"
    assert data["is_custom"] is True

    # Verify persistence with a subsequent GET
    get_res = client.get("/api/v1/settings/theme")
    assert get_res.status_code == 200
    persisted = get_res.json()
    assert persisted["primary_color"] == "#0284C7"
    assert persisted["is_custom"] is True


def test_reject_invalid_theme_color():
    invalid_payload = {
        "primary_color": "not-a-color-12345",
    }
    response = client.put("/api/v1/settings/theme", json=invalid_payload)
    assert response.status_code == 422
    data = response.json()
    assert "detail" in data
    # Error message should be user-friendly
    assert "hex" in data["detail"].lower() or "invalid" in data["detail"].lower()


def test_reset_theme_to_default():
    # Set a custom theme
    client.put("/api/v1/settings/theme", json={"primary_color": "#7C3AED"})
    
    # Call reset
    response = client.post("/api/v1/settings/theme/reset")
    assert response.status_code == 200
    data = response.json()
    assert data["primary_color"] == "#2563EB"
    assert data["is_custom"] is False

    # Confirm it persisted default in GET
    get_res = client.get("/api/v1/settings/theme")
    assert get_res.json()["primary_color"] == "#2563EB"


def test_school_logo_lifecycle_and_validation():
    from backend.app.models.user import User
    from backend.app.core.security import hash_pin, create_access_token
    from backend.app.db.session import SessionLocal

    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.username == "settings_admin").first()
        if not admin:
            admin = User(
                name="Settings Admin",
                username="settings_admin",
                pin_hash=hash_pin("1234"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
        token = create_access_token(payload={"sub": admin.username, "role": admin.role, "uid": admin.id})
        headers = {"Authorization": f"Bearer {token}"}
    finally:
        db.close()

    # 1. Remove any existing logo to test clean fallback
    client.delete("/api/v1/school-profile/logo", headers=headers)
    initial_res = client.get("/api/v1/school-profile")
    assert initial_res.status_code == 200
    assert initial_res.json()["logo_data"] is None

    # 2. Upload valid PNG base64 logo
    sample_png_logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    upload_res = client.post(
        "/api/v1/school-profile/logo",
        json={"logo_data": sample_png_logo},
        headers=headers,
    )
    assert upload_res.status_code == 200
    # Hardening: PNG logo is stored as WebP when Pillow is available,
    # otherwise the original data URI is kept (graceful fallback).
    stored_logo = upload_res.json()["logo_data"]
    assert stored_logo == sample_png_logo or stored_logo.startswith(
        "data:image/webp;base64,")

    # 3. Verify persistent retrieval via GET
    get_res = client.get("/api/v1/school-profile")
    assert get_res.status_code == 200
    assert get_res.json()["logo_data"] == stored_logo

    # 4. Replace logo with new image
    sample_jpeg_logo = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
    replace_res = client.post(
        "/api/v1/school-profile/logo",
        json={"logo_data": sample_jpeg_logo},
        headers=headers,
    )
    assert replace_res.status_code == 200
    assert replace_res.json()["logo_data"] == sample_jpeg_logo or \
        replace_res.json()["logo_data"].startswith("data:image/webp;base64,")

    # 5. Reject invalid data format
    invalid_res = client.post(
        "/api/v1/school-profile/logo",
        json={"logo_data": "not-a-valid-data-uri"},
        headers=headers,
    )
    assert invalid_res.status_code in [400, 422]

    # 6. Reject oversized image string (> 3MB base64)
    oversized_data = "data:image/png;base64," + ("A" * (4 * 1024 * 1024))
    oversize_res = client.post(
        "/api/v1/school-profile/logo",
        json={"logo_data": oversized_data},
        headers=headers,
    )
    assert oversize_res.status_code == 400

    # 7. Remove logo
    delete_res = client.delete("/api/v1/school-profile/logo", headers=headers)
    assert delete_res.status_code == 200
    assert delete_res.json()["logo_data"] is None

    # 8. Confirm persistent fallback on subsequent GET
    final_res = client.get("/api/v1/school-profile")
    assert final_res.status_code == 200
    assert final_res.json()["logo_data"] is None

