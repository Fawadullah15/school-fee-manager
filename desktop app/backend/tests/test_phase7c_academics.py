"""Phase 7C tests: timetable generator, behaviour, question bank/papers,
online MCQ exams.

Standalone mounting until coordinator integration (api.py/base.py/migration).
Covers: generator clash-free (class/teacher/room), constraints (teacher
unavailable, daily cap), unplaced reported not clashed, apply to
timetable_entries + replace, behaviour CRUD + student/class report maths,
question CRUD/filter/validation, paper blueprint counts/marks + shortage,
print paper vs separate answer key, online exam create from bank, student
fetch hides answers, auto-mark maths (correct/wrong/unanswered, negative
marking, letter/index/text answers, pass %), time window, max attempts,
wrong class/student, results report, cross-school isolation, Viewer blocked.
"""
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin, pin_version
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase7c as m7
from backend.app.models.phase4c import TimetableEntry
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.phase7c_service import auto_mark, find_clashes, generate_schedule

_paths = {getattr(r, "path", "") for r in app.routes}
if "/api/v1/timetable-generator/generate" not in _paths:
    from backend.app.api.v1.endpoints import phase7c as ep7
    app.include_router(ep7.timetable_generator_router, prefix="/api/v1/timetable-generator")
    app.include_router(ep7.behaviour_router, prefix="/api/v1/behaviour")
    app.include_router(ep7.question_bank_router, prefix="/api/v1/question-bank")
    app.include_router(ep7.online_exams_router, prefix="/api/v1/online-exams")
Base.metadata.create_all(bind=engine, tables=[
    m7.TimetableGenerationRun.__table__, m7.BehaviourRecord.__table__,
    m7.QuestionBankItem.__table__, m7.GeneratedPaper.__table__,
    m7.OnlineExam.__table__, m7.OnlineExamAttempt.__table__,
    TimetableEntry.__table__])

S = uuid.uuid4().hex[:8]
_W = {}


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


def _sh(world, key):
    stu = world["students"][key]
    token = create_access_token({
        "sub": f"student:{stu['account_id']}", "typ": "student",
        "role": "Student", "school_id": stu["school_id"],
        "pv": pin_version(stu["pin_hash"])})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    school_b = School(name=f"P7C School B {S}", slug=f"p7c-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"P7C {key}", username=f"p7c_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True, school_id=sid)
        db.add(u); db.commit(); db.refresh(u); users[key] = u.username
    students = {}
    for key, sid, cls in [("stu", 1, "Class 5"), ("stu2", 1, "Class 5"),
                          ("stu_other_class", 1, "Class 9"), ("stu_b", school_b.id, "Class 5")]:
        st = Student(student_id=f"P7C-{key}-{S}", first_name=key.title(), last_name="Test",
                     father_name="Father", guardian_phone="0300", class_name=cls,
                     section="A", admission_date="2026-01-01", school_id=sid)
        db.add(st); db.commit(); db.refresh(st)
        from backend.app.models.phase7a import StudentAccount
        acct = StudentAccount(school_id=sid, student_id=st.id,
                              username=f"p7c_stu_{key}_{S}",
                              pin_hash=hash_pin("1234"), is_active=True)
        db.add(acct); db.commit(); db.refresh(acct)
        students[key] = {"id": st.id, "code": st.student_id,
                         "account_id": acct.id, "school_id": sid,
                         "pin_hash": acct.pin_hash}
    from backend.app.services.phase7b_service import update_modules as _um
    for _sid in (1, school_b.id):
        _um(db, _sid, {"behaviour": True, "online_exams": True})
    _W.update(users); _W["school_b"] = school_b.id; _W["students"] = students
    return _W


# ---------------- generator (pure) ----------------
def _big_payload():
    classes = []
    for c in range(1, 7):
        classes.append({"class_name": f"Class {c}", "section": "A", "subjects": [
            {"subject": "Maths", "teacher_name": "T-Maths", "periods_per_week": 5},
            {"subject": "English", "teacher_name": f"T-Eng{c}", "periods_per_week": 5},
            {"subject": "Science", "teacher_name": "T-Sci", "periods_per_week": 4, "room": "Lab"},
            {"subject": "Urdu", "teacher_name": f"T-Urdu{c}", "periods_per_week": 4},
            {"subject": "Computer", "teacher_name": "T-Comp", "periods_per_week": 3, "room": "IT Lab"},
        ]})
    return {"classes": classes, "days": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            "periods_per_day": 6,
            "constraints": {"teacher_unavailable": [
                {"teacher_name": "T-Maths", "day": "Friday", "periods": [1, 2, 3, 4, 5, 6]}],
                "max_periods_per_day_per_teacher": 5}}


def test_generator_clash_free_and_constraints():
    result = generate_schedule(_big_payload())
    assert result["clash_free"] is True and find_clashes(result["entries"]) == []
    # 6 classes x 21 periods = 126; T-Maths needs 30 but Mon-Thu x cap5 = 20 max
    # (Friday unavailable) so some Maths must be unplaced, never clashed.
    assert result["placed_count"] + result["unplaced_count"] == 126
    assert result["unplaced_count"] > 0
    assert all(u["subject"] == "Maths" for u in result["unplaced"])
    for e in result["entries"]:
        assert not (e["teacher_name"] == "T-Maths" and e["day_of_week"] == "Friday")
    from collections import Counter
    per_day = Counter((e["teacher_name"], e["day_of_week"]) for e in result["entries"]
                      if e["teacher_name"])
    assert max(per_day.values()) <= 5
    # deterministic for same seed
    assert generate_schedule(_big_payload())["entries"] == result["entries"]


def test_generator_complete_when_feasible():
    payload = {"classes": [
        {"class_name": "Class 1", "section": "A", "subjects": [
            {"subject": "Maths", "teacher_name": "Ali", "periods_per_week": 5},
            {"subject": "English", "teacher_name": "Sara", "periods_per_week": 5}]},
        {"class_name": "Class 2", "section": "A", "subjects": [
            {"subject": "Maths", "teacher_name": "Ali", "periods_per_week": 5},
            {"subject": "English", "teacher_name": "Sara", "periods_per_week": 5}]}],
        "days": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        "periods_per_day": 4,
        "period_times": [{"period": 1, "start_time": "08:00", "end_time": "08:40"}]}
    result = generate_schedule(payload)
    assert result["complete"] is True and result["placed_count"] == 20
    assert result["clash_free"] is True
    p1 = [e for e in result["entries"] if e["period_number"] == 1]
    assert p1 and all(e["start_time"] == "08:00" for e in p1)


def test_auto_mark_maths_pure():
    questions = [
        {"question_id": 1, "options": ["2", "4", "6"], "correct_answer": "B", "marks": 2},
        {"question_id": 2, "options": ["x", "y"], "correct_answer": "x", "marks": 1},
        {"question_id": 3, "options": ["a", "b", "c"], "correct_answer": "2", "marks": 1},
        {"question_id": 4, "options": ["p", "q"], "correct_answer": "A", "marks": 1},
    ]
    # Q1 correct via text, Q2 wrong, Q3 correct via letter for index-2 answer, Q4 blank
    r = auto_mark(questions, {"1": "4", "2": "y", "3": "C"}, negative_marking=0.5,
                  pass_percentage=40)
    assert (r["correct_count"], r["wrong_count"], r["unanswered_count"]) == (2, 1, 1)
    assert r["score"] == 2.5 and r["total_marks"] == 5 and r["percentage"] == 50.0
    assert r["passed"] is True
    # floor at zero
    r2 = auto_mark(questions, {"1": "2", "2": "y", "3": "a", "4": "q"},
                   negative_marking=1, pass_percentage=40)
    assert r2["score"] == 0 and r2["passed"] is False


# ---------------- generator API + apply ----------------
def test_generate_and_apply_to_timetable(client, world, db):
    h = _h(world["admin"])
    cls = f"GenClass {S}"
    payload = {"name": f"Run {S}", "classes": [
        {"class_name": cls, "section": "A", "subjects": [
            {"subject": "Maths", "teacher_name": f"GT-{S}", "periods_per_week": 3},
            {"subject": "English", "teacher_name": f"GE-{S}", "periods_per_week": 3}]}],
        "days": ["Monday", "Tuesday", "Wednesday"], "periods_per_day": 3}
    r = client.post("/api/v1/timetable-generator/generate", headers=h, json=payload)
    assert r.status_code == 201, r.text
    run = r.json()
    assert run["complete"] is True and run["clash_free"] is True and run["placed_count"] == 6
    assert client.post("/api/v1/timetable-generator/generate",
                       headers=_h(world["viewer"]), json=payload).status_code in (401, 403)
    r = client.post(f"/api/v1/timetable-generator/runs/{run['id']}/apply",
                    headers=h, json={"replace_existing": True})
    assert r.status_code == 200 and r.json()["applied_count"] == 6, r.text
    rows = db.query(TimetableEntry).filter(TimetableEntry.class_name == cls).all()
    assert len(rows) == 6 and all(x.school_id == 1 for x in rows)
    # re-apply without replace -> conflicts; with replace -> same count, no dupes
    assert client.post(f"/api/v1/timetable-generator/runs/{run['id']}/apply",
                       headers=h, json={"replace_existing": False}).status_code == 409
    assert client.post(f"/api/v1/timetable-generator/runs/{run['id']}/apply",
                       headers=h, json={"replace_existing": True}).status_code == 200
    db.expire_all()
    assert db.query(TimetableEntry).filter(TimetableEntry.class_name == cls).count() == 6
    # cross-school: run invisible to school B
    hb = _h(world["admin_b"])
    assert client.get(f"/api/v1/timetable-generator/runs/{run['id']}",
                      headers=hb).status_code == 404


# ---------------- behaviour ----------------
def test_behaviour_crud_and_reports(client, world):
    h = _h(world["admin"])
    stu = world["students"]["stu"]
    for domain, rating in [("behaviour", 5), ("behaviour", 3), ("teamwork", 4),
                           ("punctuality", 2)]:
        r = client.post("/api/v1/behaviour", headers=h, json={
            "student_code": stu["code"], "term": f"T-{S}", "domain": domain,
            "rating": rating, "comment": "note"})
        assert r.status_code == 201, r.text
        assert r.json()["class_name"] == "Class 5"
    assert client.post("/api/v1/behaviour", headers=h, json={
        "student_code": stu["code"], "domain": "behaviour", "rating": 6}).status_code == 422
    assert client.post("/api/v1/behaviour", headers=h, json={
        "student_code": "NOPE", "domain": "behaviour", "rating": 3}).status_code == 404
    assert client.post("/api/v1/behaviour", headers=_h(world["viewer"]), json={
        "student_code": stu["code"], "domain": "behaviour", "rating": 3}).status_code in (401, 403)
    rep = client.get(f"/api/v1/behaviour/report/student?student_code={stu['code']}&term=T-{S}",
                     headers=h).json()
    domains = {d["domain"]: d for d in rep["domains"]}
    assert domains["behaviour"]["average"] == 4.0 and domains["behaviour"]["count"] == 2
    assert rep["overall_average"] == 3.5 and rep["overall_label"] == "Very good"
    cls = client.get(f"/api/v1/behaviour/report/class?class_name=Class 5&term=T-{S}",
                     headers=h).json()
    assert any(s["student_code"] == stu["code"] for s in cls["students"])
    assert cls["domain_averages"]["teamwork"] == 4.0
    # isolation
    assert client.get(f"/api/v1/behaviour/report/student?student_code={stu['code']}",
                      headers=_h(world["admin_b"])).status_code == 404


# ---------------- question bank + papers ----------------
def _question(client, h, subject, difficulty="easy", qtype="mcq", chapter="Ch1", marks=1):
    body = {"subject": subject, "class_name": "Class 5", "chapter": chapter,
            "difficulty": difficulty, "question_type": qtype,
            "question_text": f"Q {uuid.uuid4().hex[:8]}?", "marks": marks}
    if qtype == "mcq":
        body.update({"options": ["Alpha", "Beta", "Gamma"], "correct_answer": "B"})
    else:
        body.update({"correct_answer": "Model answer"})
    r = client.post("/api/v1/question-bank/questions", headers=h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_question_bank_and_paper_generator(client, world):
    h = _h(world["admin"])
    subject = f"Maths-{S}"
    for _ in range(4):
        _question(client, h, subject, "easy", "mcq", "Ch1", marks=1)
    for _ in range(2):
        _question(client, h, subject, "hard", "short", "Ch2", marks=5)
    # invalid MCQ (no options / no answer)
    assert client.post("/api/v1/question-bank/questions", headers=h, json={
        "subject": subject, "question_text": "bad?", "question_type": "mcq"}).status_code == 422
    listed = client.get(f"/api/v1/question-bank/questions?subject={subject}&difficulty=easy",
                        headers=h).json()
    assert len(listed) == 4
    summary = client.get("/api/v1/question-bank/summary", headers=h).json()
    assert summary["by_subject"][subject] == 6
    # blueprint: 3 easy MCQ @2 marks + 2 hard short (bank marks 5) = 6+10=16
    r = client.post("/api/v1/question-bank/papers/generate", headers=h, json={
        "title": f"Paper {S}", "subject": subject, "class_name": "Class 5",
        "duration_minutes": 60, "instructions": "Attempt all questions.",
        "blueprint": [{"question_type": "mcq", "difficulty": "easy", "count": 3, "marks_each": 2},
                      {"question_type": "short", "difficulty": "hard", "count": 2}]})
    assert r.status_code == 201, r.text
    paper = r.json()
    assert len(paper["questions"]) == 5 and paper["total_marks"] == 16
    # shortage is a clear 422, not a short paper
    r = client.post("/api/v1/question-bank/papers/generate", headers=h, json={
        "title": "Too big", "subject": subject,
        "blueprint": [{"question_type": "mcq", "count": 99}]})
    assert r.status_code == 422 and "only 4 available" in r.text
    # printable paper has no answers; answer key is separate
    html = client.get(f"/api/v1/question-bank/papers/{paper['id']}/print", headers=h).text
    assert paper["title"] in html and "Answer:" not in html and "Beta" in html
    key = client.get(f"/api/v1/question-bank/papers/{paper['id']}/answer-key", headers=h).text
    assert "ANSWER KEY" in key and "Answer:" in key
    assert client.get(f"/api/v1/question-bank/papers/{paper['id']}/answer-key",
                      headers=_h(world["viewer"])).status_code in (401, 403)
    # isolation
    assert client.get(f"/api/v1/question-bank/papers/{paper['id']}",
                      headers=_h(world["admin_b"])).status_code == 404
    assert client.get(f"/api/v1/question-bank/questions?subject={subject}",
                      headers=_h(world["admin_b"])).json() == []


# ---------------- online exams ----------------
def test_online_exam_auto_mark_window_and_results(client, world):
    h = _h(world["admin"])
    subject = f"Science-{S}"
    qids = [_question(client, h, subject, "easy", "mcq", "Ch1", marks=2)["id"]
            for _ in range(3)]  # correct = B, 2 marks each
    now = datetime.now(timezone.utc)
    code = f"K7{S[0]}M9{S[1]}Q4".upper()
    r = client.post("/api/v1/online-exams", headers=h, json={
        "title": f"Quiz {S}", "subject": subject, "class_name": "Class 5",
        "exam_code": code, "question_ids": qids, "duration_minutes": 30,
        "pass_percentage": 50, "negative_marking": 0.5, "max_attempts": 1,
        "starts_at": (now - timedelta(hours=1)).isoformat(),
        "ends_at": (now + timedelta(hours=2)).isoformat()})
    assert r.status_code == 201, r.text
    exam = r.json()
    assert exam["total_marks"] == 6 and exam["question_count"] == 3
    # duplicate code in same school blocked
    assert client.post("/api/v1/online-exams", headers=h, json={
        "title": "dup", "subject": subject, "class_name": "Class 5",
        "exam_code": code, "question_ids": qids, "duration_minutes": 30,
        "starts_at": (now - timedelta(hours=1)).isoformat(),
        "ends_at": (now + timedelta(hours=2)).isoformat()}).status_code == 409
    # exam code alone does not open the exam (sign-in required)
    assert client.get(f"/api/v1/online-exams/by-code/{code}").status_code == 401
    # student fetch: no correct answers leaked
    fetched = client.get(f"/api/v1/online-exams/by-code/{code}",
                         headers=_sh(world, "stu")).json()
    assert fetched["window_status"] == "open"
    assert all("correct_answer" not in q for q in fetched["questions"])
    stu, stu2 = world["students"]["stu"], world["students"]["stu2"]
    # 2 correct (B + option text Beta), 1 wrong -> 4 - 0.5 = 3.5/6 = 58.33% pass
    answers = {str(qids[0]): "B", str(qids[1]): "Beta", str(qids[2]): "A"}
    r = client.post(f"/api/v1/online-exams/by-code/{code}/attempt",
                    headers=_sh(world, "stu"),
                    json={"student_code": stu["code"], "answers": answers})
    assert r.status_code == 201, r.text
    att = r.json()
    assert att["score"] == 3.5 and att["percentage"] == 58.33 and att["passed"] is True
    assert (att["correct_count"], att["wrong_count"], att["unanswered_count"]) == (2, 1, 0)
    # max attempts, unknown student, wrong class
    assert client.post(f"/api/v1/online-exams/by-code/{code}/attempt",
                       headers=_sh(world, "stu"),
                       json={"student_code": stu["code"], "answers": {}}).status_code == 409
    # cannot submit in another student's name
    assert client.post(f"/api/v1/online-exams/by-code/{code}/attempt",
                       headers=_sh(world, "stu2"),
                       json={"student_code": "GHOST", "answers": {}}).status_code == 403
    assert client.post(f"/api/v1/online-exams/by-code/{code}/attempt",
                       headers=_sh(world, "stu_other_class"), json={
        "student_code": world["students"]["stu_other_class"]["code"],
        "answers": {}}).status_code == 403
    # second student all blank -> 0, fail; results report maths
    r = client.post(f"/api/v1/online-exams/by-code/{code}/attempt",
                    headers=_sh(world, "stu2"),
                    json={"student_code": stu2["code"], "answers": {}})
    assert r.json()["score"] == 0 and r.json()["unanswered_count"] == 3
    res = client.get(f"/api/v1/online-exams/{exam['id']}/results", headers=h).json()
    assert res["attempt_count"] == 2 and res["pass_count"] == 1 and res["fail_count"] == 1
    assert res["highest_score"] == 3.5 and res["average_percentage"] == 29.16  # (58.33 + 0) / 2, banker's rounding
    assert res["attempts"][0]["rank"] == 1
    # isolation
    assert client.get(f"/api/v1/online-exams/{exam['id']}/results",
                      headers=_h(world["admin_b"])).status_code == 404
    # ended exam: fetch + attempt both closed
    ended_code = f"R8{S[2]}T3{S[3]}W6".upper()
    r = client.post("/api/v1/online-exams", headers=h, json={
        "title": "Ended", "subject": subject, "class_name": "Class 5",
        "exam_code": ended_code, "question_ids": qids, "duration_minutes": 30,
        "starts_at": (now - timedelta(days=2)).isoformat(),
        "ends_at": (now - timedelta(days=1)).isoformat()})
    assert r.status_code == 201, r.text
    assert client.get(f"/api/v1/online-exams/by-code/{ended_code}",
                      headers=_sh(world, "stu2")).status_code == 403
    assert client.post(f"/api/v1/online-exams/by-code/{ended_code}/attempt",
                       headers=_sh(world, "stu2"),
                       json={"student_code": stu2["code"], "answers": {}}).status_code == 403
    # future exam not started
    future_code = f"Y5{S[4]}H2{S[5]}J8".upper()
    r = client.post("/api/v1/online-exams", headers=h, json={
        "title": "Future", "subject": subject, "class_name": "Class 5",
        "exam_code": future_code, "question_ids": qids, "duration_minutes": 30,
        "starts_at": (now + timedelta(days=1)).isoformat(),
        "ends_at": (now + timedelta(days=1, hours=2)).isoformat()})
    assert r.status_code == 201, r.text
    assert client.get(f"/api/v1/online-exams/by-code/{future_code}",
                      headers=_sh(world, "stu")).status_code == 403
