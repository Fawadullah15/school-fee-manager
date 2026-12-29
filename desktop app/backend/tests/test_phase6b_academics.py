"""Phase 6B tests: study material, staff attendance, QR attendance,
exam seat plan / exam attendance / tabulation / merit list.

Proves: study-material CRUD + link validation + parent visibility flag
(parents see only visible entries for a linked child's class/section);
staff daily mark (bulk upsert) + monthly summary maths; QR code
generation is idempotent, SVG renders, scan marks Present and a repeat
scan is duplicate-safe, manual code entry works, rotation kills the old
card; seat plan fills rooms/rows deterministically and refuses
over-capacity; exam attendance per term/subject/date; tabulation and
merit list computed from Phase 4B exam marks (ties share a position,
absent paper fails); and cross-school isolation on every feature
(other school's rows are invisible / 404).

The Phase 6B routers are mounted here if api.py does not mount them yet
(new-files-only workstream), and the Phase 6B tables are created with
create_all for the same reason. After integration both steps are no-ops.
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.api.v1.endpoints import phase6b
from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.base import Base
from backend.app.db.session import engine
from backend.app.main import app
from backend.app.models.attendance_exams import (
    AttendanceRecord, ExamMark, ExamSubject, ExamTerm)
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase6b import (
    ExamAttendanceRecord, ExamSeatAssignment, ExamSeatPlan,
    StaffAttendanceRecord, StudentQrCode, StudyMaterialEntry)
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

if not any(getattr(r, "path", "") == "/api/v1/study-material"
           for r in app.routes):
    app.include_router(phase6b.router, prefix="/api/v1")

SUFFIX = uuid.uuid4().hex[:8]
CLASS = f"P6B Class {SUFFIX}"
OTHER_CLASS = f"P6B Other {SUFFIX}"
PHONE_PARENT = "03" + str(uuid.uuid4().int)[:9]
QR_DATE = "2027-03-05"


def _headers(user, school_id=None):
    username = user if isinstance(user, str) else user.username
    headers = {
        "Authorization": f"Bearer {create_access_token({'sub': username})}"}
    if school_id is not None:
        headers["X-School-Id"] = str(school_id)
    return headers


def _make_student(db, school_id, first_name, phone, class_name=CLASS,
                  section="A"):
    student = Student(
        school_id=school_id,
        student_id=f"P6B-{uuid.uuid4().hex[:8].upper()}",
        first_name=first_name, last_name=f"Test{SUFFIX}",
        father_name="Father", guardian_phone=phone,
        class_name=class_name, section=section,
        admission_date=date.today().isoformat(),
        monthly_fee=5000, discount=0, status="Active",
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


_WORLD = {}


@pytest.fixture()
def world(client, db):
    if _WORLD:
        return _WORLD
    Base.metadata.create_all(bind=engine, tables=[
        StudyMaterialEntry.__table__, StaffAttendanceRecord.__table__,
        StudentQrCode.__table__, ExamSeatPlan.__table__,
        ExamSeatAssignment.__table__, ExamAttendanceRecord.__table__,
    ])
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(
        name="P6B Admin", username=f"p6b_admin_{SUFFIX}",
        pin_hash=hash_pin("1234"), role="Administrator",
        is_active=True, school_id=1, is_super_admin=True,
    )
    viewer = User(
        name="P6B Viewer", username=f"p6b_viewer_{SUFFIX}",
        pin_hash=hash_pin("1234"), role="Viewer",
        is_active=True, school_id=1,
    )
    db.add_all([admin, viewer])
    db.commit()
    db.refresh(admin)
    db.refresh(viewer)

    resp = client.post(
        "/api/v1/schools", headers=_headers(admin),
        json={
            "name": f"P6B School B {SUFFIX}", "slug": f"p6b-school-b-{SUFFIX}",
            "plan": "Basic", "admin_name": "B Admin",
            "admin_username": f"p6b_b_admin_{SUFFIX}", "admin_pin": "567890",
        },
    )
    assert resp.status_code == 201, resp.text
    school_b = resp.json()
    admin_b = db.query(User).filter(
        User.username == f"p6b_b_admin_{SUFFIX}").first()
    admin_b.must_change_pin = False  # first-login PIN change done
    db.expire_on_commit = False
    db.commit()

    # Three section-A students (Alpha/Beta tie on marks, Gamma fails)
    # plus one section-B student and one school-B student, same class name.
    alpha = _make_student(db, 1, "Alpha", PHONE_PARENT)
    beta = _make_student(db, 1, "Beta", "03000000002")
    gamma = _make_student(db, 1, "Gamma", "03000000003")
    delta_b = _make_student(db, 1, "Delta", "03000000004", section="B")
    child_b = _make_student(db, school_b["id"], "Bravo", "03000000005")

    staff_a = StaffMember(school_id=1, name=f"Teacher One {SUFFIX}",
                          designation="Teacher", is_active=True)
    staff_b = StaffMember(school_id=1, name=f"Teacher Two {SUFFIX}",
                          designation="Teacher", is_active=True)
    staff_other = StaffMember(school_id=school_b["id"],
                              name=f"B Teacher {SUFFIX}",
                              designation="Teacher", is_active=True)
    db.add_all([staff_a, staff_b, staff_other])
    db.commit()
    for row in (staff_a, staff_b, staff_other):
        db.refresh(row)

    # Exam term + subjects + marks (Phase 4B models).
    term = ExamTerm(school_id=1, name=f"P6B Term {SUFFIX}",
                    academic_year="2027", is_active=True)
    db.add(term)
    db.commit()
    db.refresh(term)
    maths = ExamSubject(school_id=1, exam_term_id=term.id, class_name=CLASS,
                        section=None, name="Mathematics",
                        total_marks=100, pass_marks=40)
    english = ExamSubject(school_id=1, exam_term_id=term.id, class_name=CLASS,
                          section=None, name="English",
                          total_marks=50, pass_marks=20)
    db.add_all([maths, english])
    db.commit()
    db.refresh(maths)
    db.refresh(english)
    marks = [
        (maths.id, alpha.id, 90, False), (english.id, alpha.id, 45, False),
        (maths.id, beta.id, 90, False), (english.id, beta.id, 45, False),
        (maths.id, gamma.id, 30, False), (english.id, gamma.id, None, True),
    ]
    db.add_all([
        ExamMark(school_id=1, exam_subject_id=sid, student_id=stid,
                 marks_obtained=got, is_absent=absent)
        for sid, stid, got, absent in marks
    ])
    db.commit()

    resp = client.post(
        "/api/v1/parent-portal/accounts", headers=_headers(admin, 1),
        json={"name": "P6B Parent", "phone": PHONE_PARENT, "pin": "111111"},
    )
    assert resp.status_code == 201, resp.text

    # Issued PINs force a first-login change; fixtures simulate it done.
    from backend.app.models.parent_portal import ParentAccount as _PA
    db.query(_PA).filter(_PA.phone.in_([PHONE_PARENT])).update(
        {_PA.must_change_pin: False}, synchronize_session=False)
    db.expire_on_commit = False
    db.commit()
    _WORLD.update({
        "admin": admin.username, "viewer": viewer.username,
        "admin_b": admin_b.username,
        "school_b": school_b,
        "alpha": alpha.id, "beta": beta.id, "gamma": gamma.id,
        "delta_b": delta_b.id, "child_b": child_b.id,
        "staff_a": staff_a.id, "staff_b": staff_b.id,
        "staff_other": staff_other.id,
        "term": term.id, "maths": maths.id, "english": english.id,
    })
    return _WORLD


def _parent_headers(client):
    resp = client.post("/api/v1/parent-portal/login",
                       json={"phone": PHONE_PARENT, "pin": "111111"})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _add_material(client, headers, **overrides):
    payload = {
        "class_name": CLASS, "subject": "Mathematics",
        "chapter": "Chapter 1", "title": f"Fractions notes {SUFFIX}",
        "description": "Syllabus and notes", "material_type": "Syllabus",
        "file_url": "https://example.com/fractions.pdf",
        "is_parent_visible": True,
    }
    payload.update(overrides)
    resp = client.post("/api/v1/study-material", headers=headers, json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()


# ---------------------------------------------------------------------------
# Study material
# ---------------------------------------------------------------------------

def test_study_material_crud_filters_and_link_validation(client, world):
    headers = _headers(world["admin"], 1)
    entry = _add_material(client, headers)
    assert entry["school_id"] == 1 and entry["is_parent_visible"] is True
    assert entry["chapter"] == "Chapter 1"

    listed = client.get("/api/v1/study-material", headers=headers,
                        params={"class_name": CLASS,
                                "subject": "Mathematics"}).json()
    assert entry["id"] in [e["id"] for e in listed]
    listed = client.get("/api/v1/study-material", headers=headers,
                        params={"class_name": OTHER_CLASS}).json()
    assert entry["id"] not in [e["id"] for e in listed]

    updated = client.put(
        f"/api/v1/study-material/{entry['id']}", headers=headers,
        json={"title": "Fractions v2", "is_parent_visible": False})
    assert updated.status_code == 200, updated.text
    assert updated.json()["title"] == "Fractions v2"
    assert updated.json()["is_parent_visible"] is False

    # Dangerous / non-web links are refused (shown to parents).
    bad = client.post("/api/v1/study-material", headers=headers, json={
        "class_name": CLASS, "subject": "Maths", "title": "Bad",
        "file_url": "javascript:alert(1)"})
    assert bad.status_code == 422

    deleted = client.delete(f"/api/v1/study-material/{entry['id']}",
                            headers=headers)
    assert deleted.status_code == 200
    assert client.delete(f"/api/v1/study-material/{entry['id']}",
                         headers=headers).status_code == 404


def test_study_material_parent_visibility_and_isolation(client, world):
    headers_a = _headers(world["admin"], 1)
    headers_b = _headers(world["admin_b"])
    visible = _add_material(client, headers_a, title=f"Visible {SUFFIX}")
    hidden = _add_material(client, headers_a, title=f"Hidden {SUFFIX}",
                           is_parent_visible=False)
    section_b = _add_material(client, headers_a, section="B",
                              title=f"Section B {SUFFIX}")
    other_class = _add_material(client, headers_a, class_name=OTHER_CLASS,
                                title=f"Other class {SUFFIX}")
    school_b_entry = _add_material(client, headers_b,
                                   title=f"School B {SUFFIX}")

    mine = client.get("/api/v1/parent-portal/my-study-material",
                      headers=_parent_headers(client)).json()
    ids = [e["id"] for e in mine]
    assert visible["id"] in ids
    assert hidden["id"] not in ids
    assert section_b["id"] not in ids  # Alpha is section A
    assert other_class["id"] not in ids
    assert school_b_entry["id"] not in ids
    assert next(e for e in mine if e["id"] == visible["id"])["for_children"]

    # Cross-school staff isolation.
    listed_b = client.get("/api/v1/study-material",
                          headers=headers_b).json()
    assert visible["id"] not in [e["id"] for e in listed_b]
    assert client.put(f"/api/v1/study-material/{visible['id']}",
                      headers=headers_b,
                      json={"title": "hijack"}).status_code == 404
    assert client.delete(f"/api/v1/study-material/{visible['id']}",
                         headers=headers_b).status_code == 404


# ---------------------------------------------------------------------------
# Staff attendance
# ---------------------------------------------------------------------------

def test_staff_attendance_mark_upsert_and_monthly_summary(client, world):
    headers = _headers(world["admin"], 1)
    day = client.get("/api/v1/staff-attendance/day", headers=headers,
                     params={"attendance_date": "2027-03-01"}).json()
    assert world["staff_a"] in [s["staff_id"] for s in day["staff"]]
    assert world["staff_other"] not in [s["staff_id"] for s in day["staff"]]

    resp = client.post("/api/v1/staff-attendance/mark", headers=headers, json={
        "attendance_date": "2027-03-01",
        "entries": [
            {"staff_id": world["staff_a"], "status": "Present",
             "check_in_time": "08:00"},
            {"staff_id": world["staff_b"], "status": "Late"},
        ]})
    assert resp.status_code == 200, resp.text
    assert resp.json()["saved"] == 2
    assert resp.json()["counts"]["Present"] >= 1

    # Upsert: re-marking the same day updates, never duplicates.
    resp = client.post("/api/v1/staff-attendance/mark", headers=headers, json={
        "attendance_date": "2027-03-01",
        "entries": [{"staff_id": world["staff_b"], "status": "Absent"}]})
    assert resp.status_code == 200
    row_b = next(s for s in resp.json()["staff"]
                 if s["staff_id"] == world["staff_b"])
    assert row_b["status"] == "Absent"

    client.post("/api/v1/staff-attendance/mark", headers=headers, json={
        "attendance_date": "2027-03-02",
        "entries": [
            {"staff_id": world["staff_a"], "status": "Half Day"},
            {"staff_id": world["staff_b"], "status": "Present"},
        ]})

    summary = client.get("/api/v1/staff-attendance/monthly-summary",
                         headers=headers, params={"month": "2027-03"}).json()
    a = next(s for s in summary["staff"] if s["staff_id"] == world["staff_a"])
    b = next(s for s in summary["staff"] if s["staff_id"] == world["staff_b"])
    assert (a["present"], a["half_day"], a["marked_days"]) == (1, 1, 2)
    assert a["attendance_percentage"] == 75.0  # (1 + 0.5) / 2
    assert (b["absent"], b["present"], b["marked_days"]) == (1, 1, 2)
    assert b["attendance_percentage"] == 50.0

    # Unknown / other-school staff cannot be marked.
    bad = client.post("/api/v1/staff-attendance/mark", headers=headers, json={
        "attendance_date": "2027-03-01",
        "entries": [{"staff_id": world["staff_other"], "status": "Present"}]})
    assert bad.status_code == 404
    # Bad status / date rejected by schema.
    assert client.post("/api/v1/staff-attendance/mark", headers=headers, json={
        "attendance_date": "2027-03-01",
        "entries": [{"staff_id": world["staff_a"],
                     "status": "Sleeping"}]}).status_code == 422


# ---------------------------------------------------------------------------
# QR attendance
# ---------------------------------------------------------------------------

def test_qr_generate_scan_duplicate_safe_and_rotate(client, world, db):
    headers = _headers(world["admin"], 1)
    headers_b = _headers(world["admin_b"])
    resp = client.post("/api/v1/qr-attendance/codes/generate",
                       headers=headers,
                       json={"class_name": CLASS, "section": "A"})
    assert resp.status_code == 200, resp.text
    students = resp.json()["students"]
    assert resp.json()["count"] == 3
    alpha = next(s for s in students if s["id"] == world["alpha"])
    assert alpha["payload"] == f"SFMQR1:{alpha['code']}"
    assert alpha["display_code"].count("-") == 2

    # Idempotent: generating again returns the same codes.
    again = client.post("/api/v1/qr-attendance/codes/generate",
                        headers=headers,
                        json={"class_name": CLASS, "section": "A"}).json()
    assert {s["id"]: s["code"] for s in again["students"]} == \
        {s["id"]: s["code"] for s in students}

    # Printable list + SVG image.
    listed = client.get("/api/v1/qr-attendance/codes", headers=headers,
                        params={"class_name": CLASS, "section": "A"}).json()
    assert listed["count"] == 3
    svg = client.get(f"/api/v1/qr-attendance/students/{world['alpha']}/qr.svg",
                     headers=headers)
    assert svg.status_code == 200
    assert svg.headers["content-type"].startswith("image/svg+xml")
    assert b"<svg" in svg.content

    # Scan the printed payload -> Present in daily attendance.
    scan = client.post("/api/v1/qr-attendance/scan", headers=headers, json={
        "code": alpha["payload"], "attendance_date": QR_DATE})
    assert scan.status_code == 200, scan.text
    assert scan.json()["already_marked"] is False
    assert scan.json()["student"]["id"] == world["alpha"]
    rec = db.query(AttendanceRecord).filter(
        AttendanceRecord.student_id == world["alpha"],
        AttendanceRecord.attendance_date == QR_DATE).first()
    assert rec is not None and rec.status == "Present"
    assert rec.remarks == "QR scan"

    # Duplicate scan: safe, reports already marked, still one row.
    scan2 = client.post("/api/v1/qr-attendance/scan", headers=headers, json={
        "code": alpha["payload"], "attendance_date": QR_DATE})
    assert scan2.status_code == 200
    assert scan2.json()["already_marked"] is True
    assert db.query(AttendanceRecord).filter(
        AttendanceRecord.student_id == world["alpha"],
        AttendanceRecord.attendance_date == QR_DATE).count() == 1

    # Manual entry: lowercase grouped code works for another student.
    beta = next(s for s in students if s["id"] == world["beta"])
    manual = client.post("/api/v1/qr-attendance/scan", headers=headers, json={
        "code": beta["display_code"].lower(), "attendance_date": QR_DATE})
    assert manual.status_code == 200, manual.text
    assert manual.json()["student"]["id"] == world["beta"]

    # Unknown code and cross-school scan are refused.
    assert client.post("/api/v1/qr-attendance/scan", headers=headers, json={
        "code": "SFMQR1:ZZZZZZZZZZZZ",
        "attendance_date": QR_DATE}).status_code == 404
    assert client.post("/api/v1/qr-attendance/scan", headers=headers_b, json={
        "code": alpha["payload"],
        "attendance_date": QR_DATE}).status_code == 404

    # Rotation: old card stops working, new code works.
    rotated = client.post(
        f"/api/v1/qr-attendance/codes/{world['alpha']}/rotate",
        headers=headers)
    assert rotated.status_code == 200, rotated.text
    assert rotated.json()["code"] != alpha["code"]
    assert client.post("/api/v1/qr-attendance/scan", headers=headers, json={
        "code": alpha["payload"],
        "attendance_date": QR_DATE}).status_code == 404
    assert client.post("/api/v1/qr-attendance/scan", headers=headers, json={
        "code": rotated.json()["payload"],
        "attendance_date": QR_DATE}).status_code == 200


# ---------------------------------------------------------------------------
# Exam seat plan + exam attendance
# ---------------------------------------------------------------------------

def test_exam_seat_plan_generation_and_isolation(client, world):
    headers = _headers(world["admin"], 1)
    headers_b = _headers(world["admin_b"])
    resp = client.post("/api/v1/exam-reports/seat-plans", headers=headers,
                       json={
                           "exam_term_id": world["term"],
                           "class_name": CLASS, "section": "A",
                           "exam_date": "2027-03-10",
                           "rooms": [
                               {"name": "Room 1", "rows": 2,
                                "seats_per_row": 1},
                               {"name": "Room 2", "rows": 1,
                                "seats_per_row": 2},
                           ]})
    assert resp.status_code == 201, resp.text
    plan = resp.json()
    assert plan["total_students"] == 3 and plan["total_capacity"] == 4
    seats = [(a["room_name"], a["row_number"], a["seat_number"])
             for a in plan["assignments"]]
    assert seats == [("Room 1", 1, 1), ("Room 1", 2, 1), ("Room 2", 1, 1)]
    # Alphabetical fill: Alpha, Beta, Gamma.
    assert [a["student_id"] for a in plan["assignments"]] == \
        [world["alpha"], world["beta"], world["gamma"]]
    assert [r["room_name"] for r in plan["rooms"]] == ["Room 1", "Room 2"]

    fetched = client.get(f"/api/v1/exam-reports/seat-plans/{plan['id']}",
                         headers=headers)
    assert fetched.status_code == 200
    assert len(fetched.json()["assignments"]) == 3

    # Over-capacity and duplicate room names are refused.
    small = client.post("/api/v1/exam-reports/seat-plans", headers=headers,
                        json={"class_name": CLASS, "section": "A",
                              "rooms": [{"name": "Tiny", "rows": 1,
                                         "seats_per_row": 2}]})
    assert small.status_code == 422
    dup = client.post("/api/v1/exam-reports/seat-plans", headers=headers,
                      json={"class_name": CLASS, "section": "A",
                            "rooms": [{"name": "R", "rows": 2,
                                       "seats_per_row": 2},
                                      {"name": "R", "rows": 2,
                                       "seats_per_row": 2}]})
    assert dup.status_code == 422

    # Isolation: school B cannot see or delete school A's plan.
    listed_b = client.get("/api/v1/exam-reports/seat-plans",
                          headers=headers_b).json()
    assert plan["id"] not in [p["id"] for p in listed_b]
    assert client.get(f"/api/v1/exam-reports/seat-plans/{plan['id']}",
                      headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/exam-reports/seat-plans/{plan['id']}",
                         headers=headers_b).status_code == 404

    assert client.delete(f"/api/v1/exam-reports/seat-plans/{plan['id']}",
                         headers=headers).status_code == 200
    assert client.get(f"/api/v1/exam-reports/seat-plans/{plan['id']}",
                      headers=headers).status_code == 404


def test_exam_attendance_mark_roster_and_isolation(client, world):
    headers = _headers(world["admin"], 1)
    headers_b = _headers(world["admin_b"])
    resp = client.post("/api/v1/exam-reports/exam-attendance/mark",
                       headers=headers, json={
                           "exam_term_id": world["term"],
                           "exam_subject_id": world["maths"],
                           "class_name": CLASS, "section": "A",
                           "exam_date": "2027-03-10",
                           "entries": [
                               {"student_id": world["alpha"],
                                "status": "Present"},
                               {"student_id": world["beta"],
                                "status": "Present"},
                               {"student_id": world["gamma"],
                                "status": "Absent"},
                           ]})
    assert resp.status_code == 200, resp.text
    assert resp.json()["subject_name"] == "Mathematics"
    assert resp.json()["counts"] == {"Present": 2, "Absent": 1, "Unmarked": 0}

    # Upsert flips Gamma to Present without duplicating.
    resp = client.post("/api/v1/exam-reports/exam-attendance/mark",
                       headers=headers, json={
                           "exam_term_id": world["term"],
                           "subject_name": "Mathematics",
                           "class_name": CLASS, "section": "A",
                           "exam_date": "2027-03-10",
                           "entries": [{"student_id": world["gamma"],
                                        "status": "Present"}]})
    assert resp.json()["counts"] == {"Present": 3, "Absent": 0, "Unmarked": 0}

    roster = client.get("/api/v1/exam-reports/exam-attendance",
                        headers=headers, params={
                            "exam_term_id": world["term"],
                            "exam_subject_id": world["maths"],
                            "exam_date": "2027-03-10",
                            "class_name": CLASS, "section": "A"})
    assert roster.status_code == 200
    assert roster.json()["counts"]["Present"] == 3

    # Student from another section / school B term access refused.
    bad = client.post("/api/v1/exam-reports/exam-attendance/mark",
                      headers=headers, json={
                          "exam_term_id": world["term"],
                          "subject_name": "Mathematics",
                          "class_name": CLASS, "section": "A",
                          "exam_date": "2027-03-10",
                          "entries": [{"student_id": world["delta_b"],
                                       "status": "Present"}]})
    assert bad.status_code == 404
    assert client.get("/api/v1/exam-reports/exam-attendance",
                      headers=headers_b, params={
                          "exam_term_id": world["term"],
                          "subject_name": "Mathematics",
                          "exam_date": "2027-03-10",
                          "class_name": CLASS}).status_code == 404


# ---------------------------------------------------------------------------
# Tabulation + merit list
# ---------------------------------------------------------------------------

def test_tabulation_and_merit_list_from_exam_marks(client, world):
    headers = _headers(world["admin"], 1)
    resp = client.get("/api/v1/exam-reports/tabulation", headers=headers,
                      params={"exam_term_id": world["term"],
                              "class_name": CLASS, "section": "A"})
    assert resp.status_code == 200, resp.text
    sheet = resp.json()
    assert [s["name"] for s in sheet["subjects"]] == \
        ["Mathematics", "English"]
    assert sheet["summary"]["total_students"] == 3
    assert sheet["summary"]["pass_count"] == 2
    assert sheet["summary"]["fail_count"] == 1
    assert sheet["summary"]["highest_percentage"] == 90.0

    by_id = {r["id"]: r for r in sheet["students"]}
    alpha = by_id[world["alpha"]]
    assert alpha["obtained_marks"] == 135 and alpha["total_marks"] == 150
    assert alpha["percentage"] == 90.0 and alpha["grade"] == "A+"
    assert alpha["result"] == "Pass" and alpha["position"] == 1
    # Tie shares position 1; next position is 3 (competition ranking).
    assert by_id[world["beta"]]["position"] == 1
    gamma = by_id[world["gamma"]]
    assert gamma["position"] == 3 and gamma["result"] == "Fail"
    assert gamma["percentage"] == 20.0
    english_row = next(s for s in gamma["subjects"]
                       if s["subject"] == "English")
    assert english_row["is_absent"] is True
    assert english_row["marks_obtained"] is None
    assert english_row["passed"] is False

    merit = client.get("/api/v1/exam-reports/merit-list", headers=headers,
                       params={"exam_term_id": world["term"],
                               "class_name": CLASS, "section": "A",
                               "limit": 2}).json()
    assert [r["position"] for r in merit["merit"]] == [1, 1]
    assert merit["total_students"] == 3

    merit_pass = client.get("/api/v1/exam-reports/merit-list",
                            headers=headers, params={
                                "exam_term_id": world["term"],
                                "class_name": CLASS, "section": "A",
                                "limit": 10, "pass_only": True}).json()
    assert len(merit_pass["merit"]) == 2
    assert all(r["result"] == "Pass" for r in merit_pass["merit"])

    # School B cannot read school A's tabulation.
    assert client.get("/api/v1/exam-reports/tabulation",
                      headers=_headers(world["admin_b"]), params={
                          "exam_term_id": world["term"],
                          "class_name": CLASS}).status_code == 404


def test_phase6b_auth_required_and_viewer_cannot_write(client, world):
    no_auth = {"Authorization": "Bearer NO_AUTH"}
    assert client.get("/api/v1/study-material",
                      headers=no_auth).status_code == 401
    assert client.get("/api/v1/staff-attendance/day", headers=no_auth,
                      params={"attendance_date": "2027-03-01"}
                      ).status_code == 401

    viewer = _headers(world["viewer"], 1)
    assert client.get("/api/v1/study-material",
                      headers=viewer).status_code == 200
    assert client.post("/api/v1/study-material", headers=viewer, json={
        "class_name": CLASS, "subject": "Maths",
        "title": "Viewer attempt"}).status_code == 403
    assert client.post("/api/v1/qr-attendance/scan", headers=viewer, json={
        "code": "SFMQR1:AAAAAAAAAAAA"}).status_code == 403
