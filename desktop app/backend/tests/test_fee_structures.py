import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)


def test_fee_heads_listing_and_seeding():
    res = client.get("/api/v1/fee-heads")
    assert res.status_code == 200
    heads = res.json()
    assert len(heads) >= 8
    names = [h["name"] for h in heads]
    assert "Tuition Fee" in names
    assert "Admission Fee" in names
    assert "Transport Fee" in names


def test_create_custom_fee_head():
    payload = {
        "name": "Sports Fund",
        "description": "Annual sports equipment and ground charges",
        "fee_type": "One-Time",
        "default_amount": 1500.0,
        "is_active": True,
    }
    res = client.post("/api/v1/fee-heads", json=payload)
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Sports Fund"
    assert data["default_amount"] == 1500.0
    assert data["formatted_default_amount"] == "Rs. 1,500"


def test_duplicate_fee_head_name_rejected():
    payload = {
        "name": "Tuition Fee",  # Already exists
        "fee_type": "Recurring",
        "default_amount": 5000.0,
    }
    res = client.post("/api/v1/fee-heads", json=payload)
    assert res.status_code == 400
    assert "already exists" in res.json()["detail"].lower()


def test_create_class_fee_structure_transaction():
    # Fetch fee head IDs
    heads_res = client.get("/api/v1/fee-heads")
    heads = heads_res.json()
    tuition_head = next(h for h in heads if h["name"] == "Tuition Fee")
    exam_head = next(h for h in heads if h["name"] == "Exam Fee")
    computer_head = next(h for h in heads if h["name"] == "Computer Fee")

    payload = {
        "class_name": "Class 5",
        "name": "Class 5 Standard Fee 2026-2027",
        "effective_from": "2026-08-01",
        "effective_to": "2027-07-31",
        "is_active": True,
        "remarks": "Approved by board",
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 5000.0},
            {"fee_head_id": exam_head["id"], "amount": 700.0},
            {"fee_head_id": computer_head["id"], "amount": 400.0},
        ],
    }
    res = client.post("/api/v1/fee-structures", json=payload)
    assert res.status_code == 201
    data = res.json()
    assert data["class_name"] == "Grade 5"  # canonicalised from legacy "Class 5"
    assert len(data["items"]) == 3
    assert data["total_recurring_amount"] == 6100.0
    assert data["formatted_total_recurring"] == "Rs. 6,100"


def test_structure_atomic_rollback_on_invalid_head():
    import uuid as _uuid
    cls_name = f"Grade 8-Rollback-{_uuid.uuid4().hex[:8]}"
    payload = {
        "class_name": cls_name,
        "name": "Invalid Structure",
        "effective_from": "2026-08-01",
        "items": [
            {"fee_head_id": 999999, "amount": 5000.0},  # Non-existent ID
        ],
    }
    res = client.post("/api/v1/fee-structures", json=payload)
    assert res.status_code == 400

    # Ensure nothing was saved for the unique class
    check_res = client.get(f"/api/v1/fee-structures?class_name={cls_name}")
    assert check_res.status_code == 200
    assert len(check_res.json()) == 0


def test_student_concession_creation_and_validation():
    # 1. Create a student first
    student_payload = {
        "student_id": "ST-CONC-001",
        "first_name": "Kashif",
        "last_name": "Nawaz",
        "father_name": "Nawaz Sharif",
        "guardian_phone": "03001239999",
        "class_name": "Class 5",
        "admission_date": "2026-08-16",
        "monthly_fee": 5000.0,
        "discount": 0.0,
    }
    student_res = client.post("/api/v1/students", json=student_payload)
    assert student_res.status_code == 201
    student_id = student_res.json()["id"]

    # 2. Get Tuition Fee Head
    heads_res = client.get("/api/v1/fee-heads")
    tuition_head = next(h for h in heads_res.json() if h["name"] == "Tuition Fee")

    # 3. Valid Percentage Concession (20%)
    conc_payload = {
        "student_id": student_id,
        "fee_head_id": tuition_head["id"],
        "concession_type": "Percentage",
        "value": 20.0,
        "effective_from": "2026-08-01",
        "effective_to": "2026-12-31",
        "reason": "Sibling concession",
        "is_active": True,
    }
    conc_res = client.post("/api/v1/concessions", json=conc_payload)
    assert conc_res.status_code == 201
    conc_data = conc_res.json()
    assert conc_data["formatted_value"] == "20%"
    assert conc_data["student_name"] == "Kashif Nawaz"

    # 4. Invalid Percentage Concession (> 100%)
    invalid_payload = {
        "student_id": student_id,
        "fee_head_id": tuition_head["id"],
        "concession_type": "Percentage",
        "value": 150.0,
        "effective_from": "2026-08-01",
    }
    invalid_res = client.post("/api/v1/concessions", json=invalid_payload)
    assert invalid_res.status_code in [400, 422]


def test_duplicate_class_fee_structure_rejected():
    # 1. Get tuition head
    heads_res = client.get("/api/v1/fee-heads")
    tuition_head = next(h for h in heads_res.json() if h["name"] == "Tuition Fee")

    # 2. Create initial configuration for a unique class (shared DB)
    import uuid as _uuid
    cls_name = f"Grade 1-Dup-{_uuid.uuid4().hex[:8]}"
    create_payload = {
        "class_name": cls_name,
        "name": "Standard Fee",
        "effective_from": "2026-08-01",
        "is_active": True,
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 5000.0},
        ],
    }
    res1 = client.post("/api/v1/fee-structures", json=create_payload)
    assert res1.status_code == 201
    struct1_id = res1.json()["id"]

    # 3. Attempt to create duplicate active configuration for Grade 1 via API
    duplicate_payload = {
        "class_name": cls_name,
        "name": "Grade 1 Duplicate Fee",
        "effective_from": "2026-08-01",
        "is_active": True,
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 6000.0},
        ],
    }
    res2 = client.post("/api/v1/fee-structures", json=duplicate_payload)
    assert res2.status_code == 400
    assert "already exists for Grade 1" in res2.json()["detail"]

    # 4. Update the existing configuration for Grade 1
    update_payload = {
        "name": "Grade 1 Updated Fee",
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 6000.0},
        ],
    }
    res3 = client.put(f"/api/v1/fee-structures/{struct1_id}", json=update_payload)
    assert res3.status_code == 200
    assert res3.json()["total_recurring_amount"] == 6000.0

    # 5. Create Grade 2 configuration (different class) works normally
    grade2_payload = {
        "class_name": f"Grade 2-{_uuid.uuid4().hex[:8]}",
        "name": "Grade 2 Standard Fee",
        "effective_from": "2026-08-01",
        "is_active": True,
        "items": [
            {"fee_head_id": tuition_head["id"], "amount": 5500.0},
        ],
    }
    res4 = client.post("/api/v1/fee-structures", json=grade2_payload)
    assert res4.status_code == 201
