"""Phase 4B tests: attendance, exams/results, tenancy isolation."""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SFX = uuid.uuid4().hex[:8]
CLASS = f"P4B Class {SFX}"
TODAY = date.today().isoformat()
MONTH = TODAY[:7]


def _headers(user):
    return {"Authorization": f"Bearer {create_access_token({'sub': user.username})}"}


def _mk_student(db, name, school_id=1, class_name=CLASS):
    s = Student(student_id=f"P4B-{uuid.uuid4().hex[:8].upper()}",
                first_name=name, last_name="Test", father_name="Father",
                guardian_phone="03001234567", class_name=class_name,
                section="A", admission_date=TODAY, monthly_fee=5000,
                status="Active", school_id=school_id)
    db.add(s); db.commit(); db.refresh(s)
    return s


_WORLD = {}


@pytest.fixture()
def world(client, db):
    if _WORLD:
        return _WORLD
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    admin = User(name="P4B Admin", username=f"p4b_admin_{SFX}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1)
    db.add(admin); db.commit(); db.refresh(admin)
    ali = _mk_student(db, "Ali")
    fatima = _mk_student(db, "Fatima")
    _WORLD.update({"admin": admin, "h": _headers(admin), "ali": ali, "fatima": fatima})
    return _WORLD


def test_attendance_mark_summary_absent(client, world):
    h = world["h"]
    r = client.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLASS, "section": "A", "attendance_date": TODAY,
        "entries": [{"student_id": world["ali"].id, "status": "Present"},
                    {"student_id": world["fatima"].id, "status": "Absent"}]})
    assert r.status_code == 200, r.text
    assert r.json()["counts"] == {"Present": 1, "Absent": 1, "Leave": 0,
                                  "Unmarked": 0}
    # re-mark upserts, no duplicate
    r = client.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLASS, "section": "A", "attendance_date": TODAY,
        "entries": [{"student_id": world["fatima"].id, "status": "Leave"}]})
    assert r.json()["counts"]["Leave"] == 1
    r = client.get("/api/v1/attendance/monthly-summary", headers=h,
                   params={"class_name": CLASS, "month": MONTH})
    rows = {x["id"]: x for x in r.json()["students"]}
    assert rows[world["ali"].id]["attendance_percentage"] == 100.0
    assert rows[world["fatima"].id]["leave"] == 1
    # absent list + WhatsApp link (mark absent again first)
    client.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLASS, "section": "A", "attendance_date": TODAY,
        "entries": [{"student_id": world["fatima"].id, "status": "Absent"}]})
    r = client.get("/api/v1/attendance/absent", headers=h,
                   params={"attendance_date": TODAY, "class_name": CLASS})
    assert r.json()["absent_count"] == 1
    assert r.json()["students"][0]["whatsapp_link"].startswith(
        "https://wa.me/923001234567?text=")


def test_exams_marks_results_position_pdf(client, world):
    h = world["h"]
    term = client.post("/api/v1/exams/terms", headers=h,
                       json={"name": f"First Term {SFX}",
                             "academic_year": "2026-27"}).json()
    subj_ids = []
    for name in ("English", "Maths"):
        s = client.post("/api/v1/exams/subjects", headers=h, json={
            "exam_term_id": term["id"], "class_name": CLASS, "section": "A",
            "name": name, "total_marks": 100, "pass_marks": 40})
        assert s.status_code == 201, s.text
        subj_ids.append(s.json()["id"])
    # invalid marks rejected
    r = client.post("/api/v1/exams/marks", headers=h, json={
        "exam_subject_id": subj_ids[0],
        "entries": [{"student_id": world["ali"].id, "marks_obtained": 150}]})
    assert r.status_code == 422
    for sid, ali_m, fat_m in [(subj_ids[0], 90, 70), (subj_ids[1], 80, 60)]:
        r = client.post("/api/v1/exams/marks", headers=h, json={
            "exam_subject_id": sid,
            "entries": [{"student_id": world["ali"].id, "marks_obtained": ali_m},
                        {"student_id": world["fatima"].id,
                         "marks_obtained": fat_m}]})
        assert r.status_code == 200, r.text
    r = client.get("/api/v1/exams/results", headers=h, params={
        "exam_term_id": term["id"], "class_name": CLASS, "section": "A"})
    rows = r.json()["students"]
    assert rows[0]["id"] == world["ali"].id
    assert rows[0]["percentage"] == 85.0 and rows[0]["grade"] == "A"
    assert rows[0]["position"] == 1 and rows[1]["position"] == 2
    assert rows[0]["result"] == "Pass"
    r = client.get(f"/api/v1/exams/result-card/{world['ali'].id}.pdf",
                   headers=h, params={"exam_term_id": term["id"]})
    assert r.status_code == 200
    assert r.content[:4] == b"%PDF"


def test_tenancy_isolation(client, db, world):
    school_b = School(name=f"P4B School B {SFX}", slug=f"p4b-b-{SFX}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    b_admin = User(name="B Admin", username=f"p4b_b_{SFX}",
                   pin_hash=hash_pin("5678"), role="Administrator",
                   is_active=True, school_id=school_b.id)
    db.add(b_admin); db.commit(); db.refresh(b_admin)
    hb = _headers(b_admin)
    # School B sees no attendance/exams of school 1
    r = client.get("/api/v1/attendance/day", headers=hb, params={
        "class_name": CLASS, "attendance_date": TODAY})
    assert r.json()["students"] == []
    r = client.get("/api/v1/exams/terms", headers=hb)
    assert all("First Term" not in t["name"] for t in r.json())
    # School B cannot mark school 1 student
    r = client.post("/api/v1/attendance/mark", headers=hb, json={
        "class_name": CLASS, "attendance_date": TODAY,
        "entries": [{"student_id": world["ali"].id, "status": "Present"}]})
    assert r.status_code == 404
    # unauthenticated rejected
    r = client.get("/api/v1/attendance/absent",
                   headers={"Authorization": "Bearer NO_AUTH"},
                   params={"attendance_date": TODAY})
    assert r.status_code == 401
