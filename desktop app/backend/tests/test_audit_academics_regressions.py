"""Audit regressions (academics+operations): defects found by end-to-end
functional audit must stay fixed. Each test names the original failure."""
import sys, uuid
from datetime import date, timedelta
from pathlib import Path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path: sys.path.insert(0, str(root_dir))
import pytest
from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]; CLS = f"RegCls{S}"; TODAY = date.today().isoformat()

def H(u): return {"Authorization": f"Bearer {create_access_token({'sub': u})}"}

@pytest.fixture()
def w(client, db):
    from fastapi.testclient import TestClient
    from backend.app.main import app
    client = TestClient(app, raise_server_exceptions=False)
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    u = db.query(User).filter(User.username == f"reg_admin_{S}").first()
    if not u:
        u = User(name="Reg Admin", username=f"reg_admin_{S}", pin_hash=hash_pin("1234"),
                 role="Administrator", is_active=True, school_id=1)
        db.add(u); db.commit(); db.refresh(u)
    def stu(name):
        s = Student(student_id=f"REG-{uuid.uuid4().hex[:8].upper()}", first_name=name,
                    last_name="Test", father_name="Father", guardian_phone="03001234567",
                    class_name=CLS, section="A", admission_date=TODAY, monthly_fee=5000,
                    status="Active", school_id=1)
        db.add(s); db.commit(); db.refresh(s); return s
    from backend.app.services.phase7b_service import update_modules as _um
    _um(db, 1, {"library": True, "inventory": True, "store": True, "hostel": True, "behaviour": True, "online_exams": True})
    return {"c": client, "h": H(u.username), "s1": stu("Ali"), "s2": stu("Fatima")}

def _stu_payload(**kw):
    p = {"student_id": f"REG-{uuid.uuid4().hex[:8].upper()}", "first_name": "New",
         "last_name": "Kid", "father_name": "F", "guardian_phone": "03001234567",
         "class_name": CLS, "section": "A", "admission_date": TODAY, "monthly_fee": 5000}
    p.update(kw); return p

def test_student_blank_name_and_bad_dates_rejected(w):
    c, h = w["c"], w["h"]
    assert c.post("/api/v1/students", headers=h, json=_stu_payload(first_name="  ")).status_code == 422
    assert c.post("/api/v1/students", headers=h, json=_stu_payload(admission_date="not-a-date")).status_code == 422
    assert c.post("/api/v1/students", headers=h, json=_stu_payload(admission_date="2026-02-30")).status_code == 422
    assert c.post("/api/v1/students", headers=h, json=_stu_payload()).status_code == 201

def test_attendance_dup_future_and_bad_dates(w):
    c, h, s1 = w["c"], w["h"], w["s1"]
    # was: duplicate entries -> 500 IntegrityError
    r = c.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLS, "section": "A", "attendance_date": TODAY,
        "entries": [{"student_id": s1.id, "status": "Present"},
                    {"student_id": s1.id, "status": "Absent"}]})
    assert r.status_code == 422, r.text
    future = (date.today() + timedelta(days=7)).isoformat()
    assert c.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLS, "section": "A", "attendance_date": future,
        "entries": [{"student_id": s1.id, "status": "Present"}]}).status_code == 422
    assert c.get("/api/v1/attendance/monthly-summary", headers=h,
                 params={"class_name": CLS, "month": "2026-13"}).status_code == 422
    assert c.get("/api/v1/attendance/absent", headers=h,
                 params={"attendance_date": "banana"}).status_code == 422
    assert c.get("/api/v1/attendance/day", headers=h, params={
        "class_name": CLS, "attendance_date": "2026-02-30"}).status_code == 422
    assert c.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLS, "section": "A", "attendance_date": TODAY,
        "entries": [{"student_id": s1.id, "status": "Present"}]}).status_code == 200

def test_exam_dup_term_subject_and_dup_marks(w):
    c, h, s1 = w["c"], w["h"], w["s1"]
    term = c.post("/api/v1/exams/terms", headers=h,
                  json={"name": f"Reg Term {S}", "academic_year": "2026-27"})
    assert term.status_code == 201; tid = term.json()["id"]
    # was: duplicate term/subject accepted -> percentages halved (90/100 = 45%)
    assert c.post("/api/v1/exams/terms", headers=h, json={
        "name": f"Reg Term {S}", "academic_year": "2026-27"}).status_code == 409
    subj = c.post("/api/v1/exams/subjects", headers=h, json={
        "exam_term_id": tid, "class_name": CLS, "section": "A", "name": "Maths",
        "total_marks": 100, "pass_marks": 40})
    assert subj.status_code == 201; subid = subj.json()["id"]
    assert c.post("/api/v1/exams/subjects", headers=h, json={
        "exam_term_id": tid, "class_name": CLS, "section": "A", "name": "maths",
        "total_marks": 100, "pass_marks": 40}).status_code == 409
    assert c.post("/api/v1/exams/marks", headers=h, json={
        "exam_subject_id": subid, "entries": [
            {"student_id": s1.id, "marks_obtained": 90},
            {"student_id": s1.id, "marks_obtained": 80}]}).status_code == 422
    assert c.post("/api/v1/exams/marks", headers=h, json={
        "exam_subject_id": subid,
        "entries": [{"student_id": s1.id, "marks_obtained": 90}]}).status_code == 200
    rows = c.get("/api/v1/exams/results", headers=h, params={
        "exam_term_id": tid, "class_name": CLS, "section": "A"}).json()["students"]
    mine = [r for r in rows if r["id"] == s1.id][0]
    assert mine["percentage"] == 90.0

def test_timetable_times_and_generator_day(w):
    c, h = w["c"], w["h"]
    base = {"class_name": CLS, "section": "A", "day_of_week": "Monday",
            "period_number": 1, "subject": "Maths"}
    assert c.post("/api/v1/timetable", headers=h, json={
        **base, "start_time": "09:00", "end_time": "08:00"}).status_code == 422
    assert c.post("/api/v1/timetable", headers=h, json={
        **base, "period_number": 2, "start_time": "banana",
        "end_time": "25:99"}).status_code == 422
    assert c.post("/api/v1/timetable", headers=h, json={
        **base, "start_time": "08:00", "end_time": "08:40"}).status_code == 201
    assert c.post("/api/v1/timetable-generator/generate", headers=h, json={
        "name": "x", "days": ["Funday"], "periods_per_day": 3,
        "classes": [{"class_name": CLS, "section": "A", "subjects": [
            {"subject": "Maths", "teacher_name": "T", "periods_per_week": 1}]}]}
        ).status_code == 422

def test_homework_due_before_assigned(w):
    c, h = w["c"], w["h"]
    assert c.post("/api/v1/homework", headers=h, json={
        "class_name": CLS, "subject": "Maths", "description": "do",
        "homework_date": TODAY, "due_date": "2020-01-01"}).status_code == 422
    assert c.post("/api/v1/homework", headers=h, json={
        "class_name": CLS, "subject": "Maths", "description": "do",
        "homework_date": TODAY, "due_date": TODAY}).status_code == 201

def test_id_card_blood_group_and_past_expiry(w):
    c, h, s1 = w["c"], w["h"], w["s1"]
    assert c.post("/api/v1/id-cards", headers=h, json={
        "person_type": "student", "student_id": s1.id,
        "blood_group": "Z+"}).status_code == 422
    assert c.post("/api/v1/id-cards", headers=h, json={
        "person_type": "student", "student_id": s1.id,
        "valid_until": "2020-01-01"}).status_code in (400, 422)
    assert c.post("/api/v1/id-cards", headers=h, json={
        "person_type": "student", "student_id": s1.id, "blood_group": "B+",
        "valid_until": "2099-03-31"}).status_code == 200

def test_study_material_blank_title_and_library_zero_copies(w):
    c, h = w["c"], w["h"]
    assert c.post("/api/v1/study-material", headers=h, json={
        "class_name": CLS, "subject": "Maths", "title": "  ",
        "file_url": "https://example.com/x.pdf"}).status_code == 422
    assert c.post("/api/v1/library/books", headers=h, json={
        "title": "Zero", "total_copies": 0}).status_code == 422
    assert c.post("/api/v1/library/books", headers=h, json={
        "title": f"Book {S}", "total_copies": 1}).status_code == 201

def test_question_answer_must_resolve_and_online_dup_questions(w):
    c, h = w["c"], w["h"]; subj = f"RegSubj{S}"
    assert c.post("/api/v1/question-bank/questions", headers=h, json={
        "subject": subj, "class_name": CLS, "question_type": "mcq",
        "question_text": "q?", "marks": 1, "options": ["Alpha", "Beta"],
        "correct_answer": "Zebra"}).status_code == 422
    assert c.post("/api/v1/question-bank/questions", headers=h, json={
        "subject": subj, "class_name": CLS, "question_type": "mcq",
        "question_text": "q?", "marks": 1, "options": ["Same", "Same"],
        "correct_answer": "A"}).status_code == 422
    q = c.post("/api/v1/question-bank/questions", headers=h, json={
        "subject": subj, "class_name": CLS, "question_type": "mcq",
        "question_text": "2+2?", "marks": 2, "options": ["3", "4"],
        "correct_answer": "B"})
    assert q.status_code == 201; qid = q.json()["id"]
    assert c.post("/api/v1/online-exams", headers=h, json={
        "title": "Quiz", "subject": subj, "class_name": CLS,
        "exam_code": f"REG{S}".upper(), "question_ids": [qid, qid]}
        ).status_code == 422

def test_transport_capacity_and_delete_guards(w):
    c, h, s1, s2 = w["c"], w["h"], w["s1"], w["s2"]
    assert c.post("/api/v1/transport/vehicles", headers=h, json={
        "registration_number": f"REGN-{S}", "capacity": -3}).status_code == 422
    veh = c.post("/api/v1/transport/vehicles", headers=h, json={
        "registration_number": f"REG-{S}", "vehicle_type": "Van", "capacity": 1})
    assert veh.status_code == 201; vid = veh.json()["id"]
    route = c.post("/api/v1/transport/routes", headers=h, json={
        "name": f"Route {S}", "monthly_fee": 2000, "vehicle_id": vid})
    assert route.status_code == 201; rid = route.json()["id"]
    assert c.post("/api/v1/transport/assignments", headers=h, json={
        "student_id": s1.id, "route_id": rid}).status_code == 201
    # was: second student assigned beyond the vehicle's single seat
    assert c.post("/api/v1/transport/assignments", headers=h, json={
        "student_id": s2.id, "route_id": rid}).status_code == 409
    # was: deleting a route with assignments -> 500 FK error
    assert c.delete(f"/api/v1/transport/routes/{rid}", headers=h).status_code == 409
    assert c.delete(f"/api/v1/transport/vehicles/{vid}", headers=h).status_code == 409

def test_hostel_bed_uniqueness_and_delete_guards(w):
    c, h, s1, s2 = w["c"], w["h"], w["s1"], w["s2"]
    dorm = c.post("/api/v1/hostel/dorms", headers=h, json={"name": f"Dorm {S}"})
    assert dorm.status_code == 201; did = dorm.json()["id"]
    room = c.post("/api/v1/hostel/rooms", headers=h, json={
        "dorm_id": did, "room_number": "101", "capacity": 2, "monthly_fee": 8000})
    assert room.status_code == 201; rid = room.json()["id"]
    assert c.post("/api/v1/hostel/allocations", headers=h, json={
        "room_id": rid, "student_id": s1.id, "bed_number": "1"}).status_code == 201
    # was: same bed allocated to a second student
    assert c.post("/api/v1/hostel/allocations", headers=h, json={
        "room_id": rid, "student_id": s2.id, "bed_number": "1"}).status_code == 409
    # was: deleting occupied room/dorm silently deleted allocations
    assert c.delete(f"/api/v1/hostel/rooms/{rid}", headers=h).status_code == 409
    assert c.delete(f"/api/v1/hostel/dorms/{did}", headers=h).status_code == 409

def test_chat_blank_channel_name(w):
    c, h = w["c"], w["h"]
    assert c.post("/api/v1/chat/channels", headers=h,
                  json={"name": "  "}).status_code == 422
    assert c.post("/api/v1/chat/channels", headers=h,
                  json={"name": f"reg-{S}"}).status_code == 201
