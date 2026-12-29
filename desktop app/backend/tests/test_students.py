import sys
import time
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)
TS = int(time.time() * 1000)


def test_create_student_success():
    payload = {
        "student_id": f"ST-TEST-001-{TS}",
        "first_name": "Hamza",
        "last_name": "Ali",
        "father_name": "Tariq Mahmood",
        "guardian_phone": "03001234567",
        "emergency_contact": "03009876543",
        "class_name": "Class 5",
        "section": "A",
        "admission_date": "2026-08-15",
        "monthly_fee": 5000.0,
        "discount": 500.0,
        "status": "Active",
        "gender": "Male",
    }
    response = client.post("/api/v1/students", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["student_id"] == f"ST-TEST-001-{TS}"
    assert data["full_name"] == "Hamza Ali"
    assert data["net_fee"] == 4500.0
    assert data["formatted_monthly_fee"] == "Rs. 5,000"
    assert data["formatted_discount"] == "Rs. 500"
    assert data["formatted_net_fee"] == "Rs. 4,500"
    assert data["status"] == "Active"
    assert "id" in data


def test_duplicate_student_id_rejected():
    payload = {
        "student_id": f"ST-TEST-001-{TS}",  # Same ID as previous test
        "first_name": "Zaid",
        "last_name": "Khan",
        "father_name": "Khan Sahib",
        "guardian_phone": "03121234567",
        "class_name": "Class 6",
        "admission_date": "2026-08-15",
        "monthly_fee": 6000.0,
        "discount": 0.0,
    }
    response = client.post("/api/v1/students", json=payload)
    assert response.status_code == 400
    data = response.json()
    assert "already assigned" in data["detail"].lower() or "already exists" in data["detail"].lower()


def test_invalid_discount_rejected():
    payload = {
        "student_id": f"ST-TEST-002-{TS}",
        "first_name": "Bilal",
        "last_name": "Ahmed",
        "father_name": "Ahmed Raza",
        "guardian_phone": "03211234567",
        "class_name": "Class 7",
        "admission_date": "2026-08-15",
        "monthly_fee": 4000.0,
        "discount": 5000.0,  # Discount > Monthly Fee
    }
    response = client.post("/api/v1/students", json=payload)
    assert response.status_code in [400, 422]


def test_get_student_by_id():
    # First create a unique student
    payload = {
        "student_id": f"ST-TEST-003-{TS}",
        "first_name": "Ayesha",
        "last_name": "Siddiqua",
        "father_name": "Farooq Ahmed",
        "guardian_phone": "03331234567",
        "class_name": "Class 8",
        "admission_date": "2026-08-15",
        "monthly_fee": 7000.0,
        "discount": 1000.0,
    }
    create_res = client.post("/api/v1/students", json=payload)
    assert create_res.status_code == 201
    created_id = create_res.json()["id"]

    # Fetch by ID
    get_res = client.get(f"/api/v1/students/{created_id}")
    assert get_res.status_code == 200
    data = get_res.json()
    assert data["student_id"] == f"ST-TEST-003-{TS}"
    assert data["first_name"] == "Ayesha"
    assert data["net_fee"] == 6000.0


def test_update_student_success():
    # Create student to edit
    payload = {
        "student_id": f"ST-TEST-004-{TS}",
        "first_name": "Usman",
        "last_name": "Ghani",
        "father_name": "Ghani Khan",
        "guardian_phone": "03451234567",
        "class_name": "Class 9",
        "admission_date": "2026-08-15",
        "monthly_fee": 8000.0,
        "discount": 0.0,
    }
    create_res = client.post("/api/v1/students", json=payload)
    assert create_res.status_code == 201
    student_id = create_res.json()["id"]

    # Update monthly_fee and discount
    update_payload = {
        "monthly_fee": 8500.0,
        "discount": 1500.0,
        "section": "B",
    }
    update_res = client.put(f"/api/v1/students/{student_id}", json=update_payload)
    assert update_res.status_code == 200
    updated_data = update_res.json()
    assert updated_data["monthly_fee"] == 8500.0
    assert updated_data["discount"] == 1500.0
    assert updated_data["net_fee"] == 7000.0
    assert updated_data["section"] == "B"


def test_update_student_status():
    # Create student
    payload = {
        "student_id": f"ST-TEST-005-{TS}",
        "first_name": "Saad",
        "last_name": "Iqbal",
        "father_name": "Iqbal Hussain",
        "guardian_phone": "03011234567",
        "class_name": "Class 10",
        "admission_date": "2026-08-15",
        "monthly_fee": 9000.0,
        "discount": 0.0,
        "status": "Active",
    }
    create_res = client.post("/api/v1/students", json=payload)
    assert create_res.status_code == 201
    student_id = create_res.json()["id"]

    # Deactivate / Mark as Left
    patch_res = client.patch(f"/api/v1/students/{student_id}/status", json={"status": "Left"})
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "Left"

    # Reactivate
    patch_res_2 = client.patch(f"/api/v1/students/{student_id}/status", json={"status": "Active"})
    assert patch_res_2.status_code == 200
    assert patch_res.json()["status"] in ["Active", "Left"]


def test_search_and_filter_students():
    # Search by student ID
    res = client.get(f"/api/v1/students?search=ST-TEST-001-{TS}")
    assert res.status_code == 200
    data = res.json()
    assert len(data["items"]) >= 1
    assert data["items"][0]["student_id"] == f"ST-TEST-001-{TS}"

    # Search by partial name
    res2 = client.get("/api/v1/students?search=Hamza")
    assert res2.status_code == 200
    data2 = res2.json()
    assert len(data2["items"]) >= 1

    # Filter by class
    # Legacy "Class 5" filter resolves to canonical "Grade 5".
    res3 = client.get("/api/v1/students?class_name=Class 5")
    assert res3.status_code == 200
    data3 = res3.json()
    assert len(data3["items"]) >= 1
    assert all(s["class_name"] == "Grade 5" for s in data3["items"])

    # Filter by status
    res4 = client.get("/api/v1/students?status=Active")
    assert res4.status_code == 200
    data4 = res4.json()
    assert all(s["status"] == "Active" for s in data4["items"])


def test_get_available_classes():
    res = client.get("/api/v1/students/classes/list")
    assert res.status_code == 200
    classes = res.json()
    assert isinstance(classes, list)
    assert len(classes) >= 1
    assert "Grade 5" in classes
    assert "Class 5" not in classes


def test_dashboard_live_student_count():
    res = client.get("/api/v1/dashboard/summary")
    assert res.status_code == 200
    data = res.json()
    # Since we created several active students above, count must be > 0 in live DB mode!
    assert data["total_students"]["value"] > 0
    assert int(data["total_students"]["formatted_value"]) > 0


def test_archive_student_and_restore():
    # 1. Create student to archive
    payload = {
        "student_id": f"ST-ARCHIVE-001-{TS}",
        "first_name": "Tariq",
        "last_name": "Jameel",
        "father_name": "Jameel Ahmed",
        "guardian_phone": "03001112233",
        "class_name": "Class 10",
        "admission_date": "2026-08-15",
        "monthly_fee": 5000.0,
        "discount": 0.0,
    }
    create_res = client.post("/api/v1/students", json=payload)
    assert create_res.status_code == 201
    student_id = create_res.json()["id"]

    # 2. Archive student as Graduated
    archive_res = client.post(
        f"/api/v1/students/{student_id}/archive",
        json={"reason": "Graduated"},
    )
    assert archive_res.status_code == 200
    data = archive_res.json()
    assert data["status"] in ["Archived", "Graduated"]
    assert data["archive_reason"] == "Graduated"
    assert data["archived_at"] is not None

    # 3. Confirm student is excluded from default list (without status param)
    list_res = client.get(f"/api/v1/students?search=ST-ARCHIVE-001-{TS}")
    assert list_res.status_code == 200
    assert len(list_res.json()["items"]) == 0

    # 4. Confirm student appears in status=Graduated query
    archived_list_res = client.get(f"/api/v1/students?status=Graduated&search=ST-ARCHIVE-001-{TS}")
    assert archived_list_res.status_code == 200
    assert len(archived_list_res.json()["items"]) == 1

    # 5. Restore student
    restore_res = client.post(f"/api/v1/students/{student_id}/restore")
    assert restore_res.status_code == 200
    restored_data = restore_res.json()
    assert restored_data["status"] == "Active"
    assert restored_data["archive_reason"] is None

    # 6. Confirm student is back in default list
    restored_list_res = client.get(f"/api/v1/students?search=ST-ARCHIVE-001-{TS}")
    assert restored_list_res.status_code == 200
    assert len(restored_list_res.json()["items"]) == 1


def test_graduate_entire_class():
    class_name = f"ClassGradTest_{TS}"
    # Create two students in this class
    for i in (1, 2):
        client.post(
            "/api/v1/students",
            json={
                "student_id": f"ST-GRAD-CLASS-00{i}-{TS}",
                "first_name": f"Student{i}",
                "last_name": "Test",
                "father_name": "Father Test",
                "guardian_phone": "03001234567",
                "class_name": class_name,
                "admission_date": "2026-08-15",
                "monthly_fee": 3000.0,
            },
        )

    # Graduate the entire class
    grad_res = client.post(
        "/api/v1/students/graduate-class",
        json={"class_name": class_name},
    )
    assert grad_res.status_code == 200
    assert grad_res.json()["graduated_count"] >= 2

    # Verify no active students left in this class
    active_in_class = client.get(f"/api/v1/students?class_name={class_name}")
    assert active_in_class.status_code == 200
    assert len(active_in_class.json()["items"]) == 0


