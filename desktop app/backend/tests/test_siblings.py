import sys
import time
from pathlib import Path
from fastapi.testclient import TestClient

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.core.auth_deps import get_current_user
from backend.app.models.user import User
from backend.app.db.session import SessionLocal

def override_get_current_user():
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == "test_admin").first()
        if not user:
            user = User(
                name="Test Administrator",
                username="test_admin",
                pin_hash="test",
                role="Administrator",
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        return user
    finally:
        db.close()

app.dependency_overrides[get_current_user] = override_get_current_user
client = TestClient(app)
TS = int(time.time() * 1000)


def test_student_first_two_way_siblings():
    # 1. Create two existing students: Muhammad Ahmed (Class 8) & Ali Ahmed (Class 5)
    s1_payload = {
        "student_id": f"STU-MA-{TS}",
        "first_name": "Muhammad",
        "last_name": "Ahmed",
        "father_name": "Ahmed Khan",
        "guardian_phone": "03001234567",
        "class_name": "Class 8-A",
        "admission_date": "2026-08-01",
        "monthly_fee": 5000.0,
        "discount": 0.0,
    }
    s2_payload = {
        "student_id": f"STU-AA-{TS}",
        "first_name": "Ali",
        "last_name": "Ahmed",
        "father_name": "Ahmed Khan",
        "guardian_phone": "03001234567",
        "class_name": "Class 5-B",
        "admission_date": "2026-08-01",
        "monthly_fee": 5000.0,
        "discount": 0.0,
    }

    r1 = client.post("/api/v1/students", json=s1_payload)
    assert r1.status_code == 201
    st1_id = r1.json()["id"]

    r2 = client.post("/api/v1/students", json=s2_payload)
    assert r2.status_code == 201
    st2_id = r2.json()["id"]

    # 2. Search for student by name/id
    search_res = client.get(f"/api/v1/siblings/search?search={TS}")
    assert search_res.status_code == 200
    search_items = search_res.json()
    assert len(search_items) >= 2

    # 3. Add Ali Ahmed as sibling to Muhammad Ahmed
    link_res = client.post(
        "/api/v1/siblings/link",
        json={"student_id_1": st1_id, "student_id_2": st2_id},
    )
    assert link_res.status_code == 200
    data = link_res.json()
    assert data["student"]["id"] == st1_id
    assert len(data["siblings"]) == 1
    assert data["siblings"][0]["id"] == st2_id

    # 4. Verify TWO-WAY relationship: Ali Ahmed automatically has Muhammad Ahmed as sibling!
    ali_res = client.get(f"/api/v1/siblings/student/{st2_id}")
    assert ali_res.status_code == 200
    ali_data = ali_res.json()
    assert ali_data["student"]["id"] == st2_id
    assert len(ali_data["siblings"]) == 1
    assert ali_data["siblings"][0]["id"] == st1_id

    # 5. Enroll New Sibling: Sara Ahmed (Class 3-A) directly linked to Muhammad Ahmed
    s3_payload = {
        "student_id": f"STU-SA-{TS}",
        "first_name": "Sara",
        "last_name": "Ahmed",
        "father_name": "Ahmed Khan",
        "guardian_phone": "03001234567",
        "class_name": "Class 3-A",
        "admission_date": "2026-08-01",
        "monthly_fee": 5000.0,
        "discount": 0.0,
    }
    enroll_res = client.post(
        "/api/v1/siblings/enroll-sibling",
        json={"anchor_student_id": st1_id, "student_data": s3_payload},
    )
    assert enroll_res.status_code == 201
    muhammad_data = enroll_res.json()
    assert len(muhammad_data["siblings"]) == 2
    sara_item = next(s for s in muhammad_data["siblings"] if s["student_id"] == f"STU-SA-{TS}")
    st3_id = sara_item["id"]

    # Verify Sara has Muhammad as sibling
    sara_res = client.get(f"/api/v1/siblings/student/{st3_id}")
    assert sara_res.status_code == 200
    assert any(s["id"] == st1_id for s in sara_res.json()["siblings"])

    # 6. Apply Sibling Fee Concessions
    # Sara gets 20% discount (20% of 5000 = 1000 PKR discount -> Net 4000)
    conc_res = client.post(
        "/api/v1/siblings/concession",
        json={
            "student_id": st3_id,
            "concession_type": "Percentage",
            "concession_value": 20.0,
        },
    )
    assert conc_res.status_code == 200
    conc_data = conc_res.json()
    assert conc_data["sibling_concession_type"] == "Percentage"
    assert conc_data["sibling_concession_value"] == 20.0
    assert conc_data["discount"] == 1000.0
    assert conc_data["net_fee"] == 4000.0

    # Ali gets Fixed Rs. 500 discount -> Net 4500
    conc_ali = client.post(
        "/api/v1/siblings/concession",
        json={
            "student_id": st2_id,
            "concession_type": "Fixed Amount",
            "concession_value": 500.0,
        },
    )
    assert conc_ali.status_code == 200
    assert conc_ali.json()["discount"] == 500.0
    assert conc_ali.json()["net_fee"] == 4500.0

    # 7. Unlink sibling relationship: Unlink Ali Ahmed from Muhammad Ahmed
    unlink_res = client.post(
        "/api/v1/siblings/unlink",
        json={"student_id_1": st1_id, "student_id_2": st2_id},
    )
    assert unlink_res.status_code == 200
    after_unlink = unlink_res.json()
    assert len(after_unlink["siblings"]) == 1
    assert after_unlink["siblings"][0]["id"] == st3_id

    # Verify Ali Ahmed no longer has Muhammad Ahmed as sibling
    ali_after = client.get(f"/api/v1/siblings/student/{st2_id}")
    assert ali_after.status_code == 200
    assert not any(s["id"] == st1_id for s in ali_after.json()["siblings"])

    # Both students still exist!
    st1_check = client.get(f"/api/v1/students/{st1_id}")
    assert st1_check.status_code == 200
    st2_check = client.get(f"/api/v1/students/{st2_id}")
    assert st2_check.status_code == 200
