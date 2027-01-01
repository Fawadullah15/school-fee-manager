"""Functional check: ID cards + admit cards + student-picker class order.

Regression for 2026-12-25: student dropdown showed "No students" with
60 demo students because the class list put empty default classes
(Playgroup...) first and pages auto-select the first class. Classes
that actually have students must come first.
"""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.attendance_exams import ExamSubject, ExamTerm
from backend.app.models.phase4c import StaffMember
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
CLS = f"Grade 9-{S}"


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}",
            "X-School-Id": "1"}


@pytest.fixture(scope="module")
def world():
    return {}


@pytest.fixture()
def setup_world(client, db, world):
    if world:
        return world
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(name="Cards Admin", username=f"cards_admin_{S}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=True)
    db.add(admin)
    db.commit()
    students = []
    for i, sec in enumerate(["A", "A", "B"]):
        st = Student(school_id=1, student_id=f"CD-{S}-{i}",
                     first_name=f"CardKid{i}{S}", last_name="Test",
                     father_name="Father", guardian_phone="03001234567",
                     class_name=CLS, section=sec,
                     admission_date="2025-04-01",
                     date_of_birth="2012-05-06", monthly_fee=5000,
                     discount=0, status="Active")
        db.add(st)
        students.append(st)
    staff = StaffMember(school_id=1, name=f"Card Teacher {S}",
                        designation="Teacher", phone="03007654321",
                        is_active=True)
    term = ExamTerm(school_id=1, name=f"Cards Term {S}",
                    academic_year="2026-27", is_active=True)
    db.add_all([staff, term])
    db.commit()
    for o in students + [staff, term]:
        db.refresh(o)
    db.add(ExamSubject(school_id=1, exam_term_id=term.id,
                       class_name=CLS, name="Mathematics"))
    db.commit()
    from backend.app.services.phase7b_service import update_modules as _um
    _um(db, 1, {"behaviour": True, "library": True, "hostel": True, "online_exams": True, "store": True, "inventory": True})
    world.update(admin=admin.username, students=[s.id for s in students],
                 staff=staff.id, term=term.id)
    return world


def test_classes_with_students_come_first(client, setup_world):
    r = client.get("/api/v1/students/classes/list",
                   headers=_h(setup_world["admin"]))
    assert r.status_code == 200, r.text
    classes = r.json()
    assert CLS in classes
    # First class must be one that has students (pages auto-select it),
    # not an empty default like Playgroup.
    r2 = client.get("/api/v1/students",
                    params={"class_name": classes[0], "page_size": 5},
                    headers=_h(setup_world["admin"]))
    items = r2.json().get("items") or r2.json().get("students") or []
    assert items, f"first class {classes[0]!r} has no students: {classes[:5]}"


def test_id_card_single_edit_status_delete(client, setup_world):
    h = _h(setup_world["admin"])
    sid = setup_world["students"][0]
    r = client.post("/api/v1/id-cards", headers=h, json={
        "person_type": "student", "student_id": sid,
        "photo_url": "https://example.com/p.jpg", "blood_group": "B+",
        "emergency_contact": "03009998877", "valid_until": "2027-06-30",
        "card_number": f"CARD-{S}"})
    assert r.status_code in (200, 201), r.text
    card = r.json()
    assert card["blood_group"] == "B+" and card["card_number"] == f"CARD-{S}"
    # edit via upsert (no duplicate) + PUT status revoke
    r = client.post("/api/v1/id-cards", headers=h, json={
        "person_type": "student", "student_id": sid,
        "blood_group": "O+", "emergency_contact": "03001112223"})
    assert r.status_code in (200, 201), r.text
    assert r.json()["id"] == card["id"]
    assert r.json()["blood_group"] == "O+"
    r = client.put(f"/api/v1/id-cards/{card['id']}", headers=h,
                   json={"status": "Revoked"})
    assert r.status_code == 200, r.text
    assert r.json()["status"].lower() == "revoked"
    r = client.get("/api/v1/id-cards", headers=h, params={
        "person_type": "student", "class_name": CLS, "status": "Revoked"})
    assert any(c["id"] == card["id"] for c in r.json())
    r = client.delete(f"/api/v1/id-cards/{card['id']}", headers=h)
    assert r.status_code in (200, 204), r.text
    r = client.get(f"/api/v1/id-cards/{card['id']}", headers=h)
    assert r.status_code == 404


def test_id_card_bulk_student_staff_print(client, setup_world):
    h = _h(setup_world["admin"])
    r = client.post("/api/v1/id-cards/bulk-print.pdf", headers=h, json={
        "person_type": "student", "class_name": CLS, "section": "A",
        "valid_until": "2027-06-30"})
    assert r.status_code == 200, r.text
    assert r.content[:4] == b"%PDF" and len(r.content) > 1000
    r = client.get("/api/v1/id-cards/print-sheet.html", headers=h, params={
        "person_type": "student", "class_name": CLS, "section": "A"})
    assert r.status_code == 200 and "CardKid0" in r.text
    assert "CardKid2" not in r.text  # section B excluded
    r = client.post("/api/v1/id-cards/bulk-print.pdf", headers=h, json={
        "person_type": "staff"})
    assert r.status_code == 200 and r.content[:4] == b"%PDF"
    r = client.get("/api/v1/id-cards", headers=h,
                   params={"person_type": "staff"})
    assert any(c["name"].startswith("Card Teacher") for c in r.json())
    # empty class bulk print: easy error, not 500
    r = client.post("/api/v1/id-cards/bulk-print.pdf", headers=h, json={
        "person_type": "student", "class_name": f"NoSuch-{S}"})
    assert r.status_code in (400, 404, 422), r.text


def test_admit_cards_full_flow(client, setup_world):
    h = _h(setup_world["admin"])
    payload = {"exam_term_id": setup_world["term"], "class_name": CLS,
               "section": "A", "room": "Room 5",
               "roll_prefix": "R-", "roll_start": 101}
    r = client.post("/api/v1/admit-cards/bulk", headers=h, json=payload)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["total"] == 2, body
    r = client.get("/api/v1/admit-cards", headers=h, params={
        "exam_term_id": setup_world["term"], "class_name": CLS})
    cards = r.json()
    assert len(cards) == 2
    assert sorted(c["roll_number"] for c in cards) == ["R-101", "R-102"]
    assert all(c.get("room") == "Room 5" for c in cards)
    # regenerate with new room: updates, no duplicates
    payload["room"] = "Room 9"
    r = client.post("/api/v1/admit-cards/bulk", headers=h, json=payload)
    assert r.status_code == 201 and r.json()["total"] == 2
    r = client.get("/api/v1/admit-cards", headers=h, params={
        "exam_term_id": setup_world["term"], "class_name": CLS})
    assert len(r.json()) == 2
    assert all(c.get("room") == "Room 9" for c in r.json())
    # print PDF + HTML
    r = client.get("/api/v1/admit-cards/print.pdf", headers=h, params={
        "exam_term_id": setup_world["term"], "class_name": CLS})
    assert r.status_code == 200 and r.content[:4] == b"%PDF"
    r = client.get("/api/v1/admit-cards/print-sheet.html", headers=h, params={
        "exam_term_id": setup_world["term"], "class_name": CLS})
    assert r.status_code == 200 and "R-101" in r.text
    # empty class + bad term: easy errors
    r = client.post("/api/v1/admit-cards/bulk", headers=h, json={
        "exam_term_id": setup_world["term"], "class_name": f"NoSuch-{S}"})
    assert r.status_code in (400, 404, 422), r.text
    r = client.post("/api/v1/admit-cards/bulk", headers=h, json={
        "exam_term_id": 99999999, "class_name": CLS})
    assert r.status_code in (400, 404, 422), r.text


def test_behaviour_numeric_id_and_code(client, setup_world):
    h = _h(setup_world["admin"])
    sid = setup_world["students"][1]
    # Typed numeric ID where admission code expected (Fawad: "12")
    r = client.post("/api/v1/behaviour", headers=h, json={
        "student_code": str(sid), "term": "Term 1",
        "domain": "behaviour", "rating": 4})
    assert r.status_code == 201, r.text
    assert r.json()["student_id"] == sid
    r = client.post("/api/v1/behaviour", headers=h, json={
        "student_code": "NOPE-999", "term": "Term 1",
        "domain": "behaviour", "rating": 4})
    assert r.status_code == 404


def test_restore_remaps_to_admin_school(client, db, setup_world):
    from backend.app.services.backup_restore_service import restore_json_bundle
    bundle = {"app": "School Fee Management System",
              "backup_format": "json-bundle-v1",
              "tables": {"students": [{
                  "id": 987001, "school_id": 1,
                  "student_id": f"RST-{S}", "first_name": "Restored",
                  "last_name": "Kid", "father_name": "F",
                  "guardian_phone": "03001234567",
                  "class_name": CLS, "section": "A",
                  "admission_date": "2025-04-01",
                  "monthly_fee": 1000, "discount": 0,
                  "status": "Active"}]}}
    if not db.query(School).filter(School.id == 777).first():
        db.add(School(id=777, name="Admin School", slug="admin-school-777"))
        db.commit()
    res = restore_json_bundle(db, bundle, confirm="RESTORE",
                              username="t", target_school_id=777)
    assert res["success"]
    row = db.query(Student).filter(Student.id == 987001).first()
    assert row is not None and row.school_id == 777
