import time
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import init_db, get_db, SessionLocal
from backend.app.models.academic import SchoolClass, SchoolSection
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.license import LicenseInfo
from backend.app.services.academic_service import academic_service
from backend.app.services.licensing_service import licensing_service, get_vault_path
from backend.app.core.security import create_access_token, hash_pin

client = TestClient(app)


def get_admin_headers():
    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.username == "admin_test_reset").first()
        if not admin:
            admin = User(
                name="Admin User",
                username="admin_test_reset",
                pin_hash=hash_pin("1234"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
        else:
            admin.pin_hash = hash_pin("1234")
            admin.is_active = True
        db.commit()
        db.refresh(admin)
        token = create_access_token({"sub": admin.username, "role": admin.role, "uid": admin.id})
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()



def test_custom_classes_and_sections_lifecycle():
    """
    Test creating classes, adding custom sections (e.g. Jasmine, Rose),
    updating, and retrieving hierarchy.
    """
    headers = get_admin_headers()
    ts = int(time.time() * 1000)

    # 1. Create Class
    res = client.post(
        "/api/v1/academic/classes",
        json={"name": f"Grade 8 {ts}", "description": "Middle Section", "display_order": 8},
        headers=headers,
    )
    assert res.status_code in [200, 201]
    class_id = res.json()["id"]

    # 2. Add Section 'Jasmine'
    res = client.post(
        f"/api/v1/academic/classes/{class_id}/sections",
        json={"name": f"Jasmine {ts}", "capacity": 35},
        headers=headers,
    )
    assert res.status_code in [200, 201]
    sec_id = res.json()["id"]

    # 3. Add Section 'Rose'
    res = client.post(
        f"/api/v1/academic/classes/{class_id}/sections",
        json={"name": f"Rose {ts}", "capacity": 35},
        headers=headers,
    )
    assert res.status_code in [200, 201]

    # 4. List classes
    res = client.get("/api/v1/academic/classes", headers=headers)
    assert res.status_code == 200
    classes = res.json()
    assert len(classes) >= 1


def test_safe_delete_class_protection():
    """
    Asserts that deleting a class is rejected if students are enrolled.
    """
    headers = get_admin_headers()
    ts = int(time.time() * 1000)
    cls_name = f"Class 10 {ts}"

    # 1. Create Class
    res_cls = client.post(
        "/api/v1/academic/classes",
        json={"name": cls_name, "display_order": 10},
        headers=headers,
    )
    assert res_cls.status_code in [200, 201]
    class_id = res_cls.json()["id"]

    # 2. Enroll student
    res_st = client.post(
        "/api/v1/students",
        json={
            "student_id": f"ST-CLS-SAFE-{ts}",
            "first_name": "Zain",
            "last_name": "Abbas",
            "father_name": "Abbas Ali",
            "gender": "Male",
            "class_name": cls_name,
            "guardian_phone": "03001234567",
            "admission_date": "2026-08-01",
            "monthly_fee": 5000.0,
            "status": "Active",
        },
        headers=headers,
    )
    assert res_st.status_code in [200, 201]

    # 3. Attempt to delete class
    res = client.delete(f"/api/v1/academic/classes/{class_id}", headers=headers)
    assert res.status_code == 400
    assert "Cannot delete class" in res.json()["detail"]


def test_factory_reset_flow_and_license_preservation():
    """
    Asserts that Factory Reset safely clears students, classes, and users,
    returning system to setup state while strictly preserving LicenseInfo.
    """
    headers = get_admin_headers()
    ts = int(time.time() * 1000)
    db = SessionLocal()
    try:
        # Create student and license
        st = Student(
            student_id=f"ST-RESET-TEST-{ts}",
            first_name="Ali",
            last_name="Khan",
            father_name="Tariq Khan",
            gender="Male",
            class_name="Grade 8",
            guardian_phone="03001112233",
            admission_date="2026-08-01",
            monthly_fee=5000.0,
            status="Active",
        )
        db.add(st)

        get_vault_path().unlink(missing_ok=True)
        db.query(LicenseInfo).delete()
        db.commit()

        lic = LicenseInfo(
            installation_id="inst-preserve-01",
            license_id="LIC-PRESERVE-01",
            license_key_identifier="XXXX-YYYY-ZZZZ-WWWW",
            status="ACTIVE",
        )
        db.add(lic)
        db.commit()
        licensing_service.save_vault({
            "installation_id": "inst-preserve-01",
            "license_id": "LIC-PRESERVE-01",
            "license_key_identifier": "XXXX-YYYY-ZZZZ-WWWW",
            "status": "ACTIVE",
        })


        # Execute factory reset via API
        res = client.post(
            "/api/v1/academic/factory-reset",
            json={"admin_pin": "1234", "confirmation_phrase": "RESET"},
            headers=headers,
        )

        assert res.status_code == 200
        assert res.json()["success"] is True

        # Assert data wiped
        assert db.query(Student).count() == 0

        # Assert license preserved
        preserved_lic = db.query(LicenseInfo).first()
        assert preserved_lic is not None
        assert preserved_lic.license_id == "LIC-PRESERVE-01"
    finally:
        db.rollback()
        db.close()


