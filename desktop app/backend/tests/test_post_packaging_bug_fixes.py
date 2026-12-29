"""
Targeted Regression Test Suite for Post-Packaging Bug Fixes:
1. Initial School Setup Admin Creation & Bootstrap Lockdown
2. GSM/SMS Dues and Student List Page-Size Limits & RBAC
3. Student Search and Filtering Integrity
"""

import sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.db.session import get_db
import backend.app.db.base  # noqa: F401
from backend.app.db.base import Base as AppBase

test_engine = create_engine(
    "sqlite:///file:memdb_pkg_fixes?mode=memory&cache=shared&uri=true",
    connect_args={"check_same_thread": False},
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True, scope="module")
def setup_test_db():
    AppBase.metadata.create_all(bind=test_engine)
    app.dependency_overrides[get_db] = override_get_db
    yield
    app.dependency_overrides.pop(get_db, None)
    AppBase.metadata.drop_all(bind=test_engine)


client = TestClient(app)


def test_issue1_initial_school_setup_bootstrap_and_lockdown():
    """
    Test Issue 1:
    1. Uninitialized system reports is_initialized=False.
    2. Admin bootstrap succeeds without prior auth token.
    3. The returned JWT token allows updating school profile and creating classes.
    4. Once initialized, bootstrap is permanently locked down (returns 400).
    5. Newly created admin can log in normally via PIN.
    """
    # 1. Setup status on clean DB
    res = client.get("/api/v1/auth/setup-status")
    assert res.status_code == 200
    assert res.json()["is_initialized"] is False

    # 2. Bootstrap first admin
    bootstrap_payload = {
        "name": "Principal Administrator",
        "username": "admin",
        "pin": "123456",
        "confirm_pin": "123456",
    }
    b_res = client.post("/api/v1/auth/bootstrap-admin", json=bootstrap_payload)
    assert b_res.status_code == 200
    b_data = b_res.json()
    assert "access_token" in b_data
    assert b_data["user"]["username"] == "admin"
    assert b_data["user"]["role"] == "Administrator"

    admin_token = b_data["access_token"]
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 3. Update School Profile using the bootstrap session token
    prof_payload = {
        "school_name": "The City Grammar School",
        "short_name": "TCGS",
        "currency_symbol": "Rs.",
    }
    p_res = client.put("/api/v1/school-profile", json=prof_payload, headers=headers)
    assert p_res.status_code == 200
    assert p_res.json()["school_name"] == "The City Grammar School"

    # 4. Create class using the bootstrap session token
    cls_res = client.post("/api/v1/academic/classes", json={"name": "Grade 5", "display_order": 1}, headers=headers)
    assert cls_res.status_code == 201
    class_id = cls_res.json()["id"]

    # 5. Create section in class
    sec_res = client.post(f"/api/v1/academic/classes/{class_id}/sections", json={"name": "A", "display_order": 1}, headers=headers)
    assert sec_res.status_code == 201

    # 6. Verify bootstrap endpoint is now LOCKED DOWN (anti-abuse check)
    abuse_res = client.post("/api/v1/auth/bootstrap-admin", json={
        "name": "Attacker",
        "username": "hacker",
        "pin": "999999",
        "confirm_pin": "999999",
    })
    assert abuse_res.status_code == 400
    err_text = str(abuse_res.json())
    assert "already initialized" in err_text.lower()

    # 7. Normal login with the bootstrapped credentials works
    login_res = client.post("/api/v1/auth/login", json={"username": "admin", "pin": "123456"})
    assert login_res.status_code == 200
    assert login_res.json()["user"]["username"] == "admin"


def test_issue2_sms_dues_page_size_and_student_query():
    """
    Test Issue 2:
    1. /api/v1/dues/students accepts page_size=200 (hardening cap).
    2. /api/v1/students accepts page_size=200; page_size>200 is 422.
    3. Works for both Administrator and Cashier roles.
    """
    # Login as admin
    login_res = client.post("/api/v1/auth/login", json={"username": "admin", "pin": "123456"})
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Query dues at the hardening cap (page_size max 200)
    dues_res = client.get("/api/v1/dues/students?page_size=200", headers=headers)
    assert dues_res.status_code == 200
    assert "items" in dues_res.json()
    assert dues_res.json()["page_size"] == 200
    assert client.get("/api/v1/dues/students?page_size=1000",
                      headers=headers).status_code == 422

    # Query students at the cap; above it is rejected
    stud_res = client.get("/api/v1/students?page_size=200", headers=headers)
    assert stud_res.status_code == 200
    assert "items" in stud_res.json()
    assert stud_res.json()["page_size"] == 200
    assert client.get("/api/v1/students?page_size=1000",
                      headers=headers).status_code == 422

    # Create a cashier user to test RBAC on dues & students
    cashier_create = client.post("/api/v1/users", json={
        "name": "Front Desk Cashier",
        "username": "cashier1",
        "pin": "567890",
        "confirm_pin": "567890",
        "role": "Cashier",
    }, headers=headers)
    assert cashier_create.status_code == 201

    # Login as cashier
    cashier_login = client.post("/api/v1/auth/login", json={"username": "cashier1", "pin": "567890"})
    assert cashier_login.json()["user"]["must_change_pin"] is True
    changed = client.post("/api/v1/auth/change-pin",
        json={"current_pin": "567890", "new_pin": "567891", "confirm_pin": "567891"},
        headers={"Authorization": f"Bearer {cashier_login.json()['access_token']}"})
    assert changed.status_code == 200, changed.text
    cashier_headers = {"Authorization": f"Bearer {changed.json()['access_token']}"}

    # Verify cashier can also query student dues at the cap
    cashier_dues = client.get("/api/v1/dues/students?page_size=200", headers=cashier_headers)
    assert cashier_dues.status_code == 200


def test_issue3_student_search_and_filtering():
    """
    Test Issue 3:
    1. Create multiple students.
    2. Search by student ID, first name, last name, father name.
    3. Verify correct filtering and search results.
    """
    login_res = client.post("/api/v1/auth/login", json={"username": "admin", "pin": "123456"})
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    # Create test students
    students_to_create = [
        {
            "student_id": "STD-001",
            "first_name": "Ali",
            "last_name": "Ahmed",
            "father_name": "Ahmed Khan",
            "guardian_phone": "03001234567",
            "admission_date": "2026-01-15",
            "class_name": "Grade 5",
            "monthly_tuition_fee": 3500,
        },
        {
            "student_id": "STD-002",
            "first_name": "Alina",
            "last_name": "Raza",
            "father_name": "Raza Ali",
            "guardian_phone": "03007654321",
            "admission_date": "2026-01-16",
            "class_name": "Grade 5",
            "monthly_tuition_fee": 3500,
        },
        {
            "student_id": "STD-003",
            "first_name": "Bilal",
            "last_name": "Tariq",
            "father_name": "Tariq Mahmood",
            "guardian_phone": "03009998877",
            "admission_date": "2026-01-17",
            "class_name": "Grade 5",
            "monthly_tuition_fee": 4000,
        },
    ]

    for s in students_to_create:
        c_res = client.post("/api/v1/students", json=s, headers=headers)
        assert c_res.status_code == 201

    # Search for "Ali" -> should match Ali Ahmed and Alina Raza
    s_ali = client.get("/api/v1/students?search=Ali", headers=headers)
    assert s_ali.status_code == 200
    ali_names = [st["first_name"] for st in s_ali.json()["items"]]
    assert "Ali" in ali_names
    assert "Alina" in ali_names
    assert "Bilal" not in ali_names

    # Search for ID "STD-003" -> should match only Bilal Tariq
    s_id = client.get("/api/v1/students?search=STD-003", headers=headers)
    assert s_id.status_code == 200
    assert len(s_id.json()["items"]) == 1
    assert s_id.json()["items"][0]["first_name"] == "Bilal"

    # Search for father name "Tariq"
    s_father = client.get("/api/v1/students?search=Tariq", headers=headers)
    assert s_father.status_code == 200
    assert len(s_father.json()["items"]) == 1
    assert s_father.json()["items"][0]["father_name"] == "Tariq Mahmood"
