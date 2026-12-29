"""Online exams + question bank refinement (2026-12-29 screenshots).

Covers: exam creation validation matrix (title/subject/class, window,
duration fitting the window, pass %, negative marking capped at 2,
attempts 1-5, weak/duplicate/auto exam codes, canonical class),
question create/update validation, blueprint structured shortage
error + paper print/answer-key totals, teacher portal (assigned
classes only, assignment UNION timetable), student portal list/open/
submit with exact negative-marking score, parent own-child results.
Demo/test data only.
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
from backend.app.main import app
from backend.app.models.parent_portal import (ParentAccount,
                                              ParentStudentLink)
from backend.app.models.phase4c import StaffMember, TimetableEntry
from backend.app.models.phase7a import (StudentAccount, TeacherAccount,
                                        TeacherClassAssignment)
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
_W = {}


def _token(sub, typ, role, school_id, pin_hash):
    return {"Authorization": "Bearer " + create_access_token({
        "sub": sub, "typ": typ, "role": role, "school_id": school_id,
        "pv": pin_version(pin_hash)})}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    admin = User(name="Refine Admin", username=f"ref_admin_{S}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1)
    db.add(admin); db.commit(); db.refresh(admin)
    _W["admin"] = {"Authorization": "Bearer " + create_access_token(
        {"sub": admin.username})}

    teachers = {}
    for key, cls in [("t5", "5th"), ("t9", "Grade 9")]:
        staff = StaffMember(name=f"Refine Teacher {key} {S}",
                            designation="Teacher", school_id=1)
        db.add(staff); db.commit(); db.refresh(staff)
        acct = TeacherAccount(school_id=1, staff_member_id=staff.id,
                              username=f"ref_{key}_{S}",
                              pin_hash=hash_pin("1234"), is_active=True)
        db.add(acct); db.commit(); db.refresh(acct)
        db.add(TeacherClassAssignment(
            school_id=1, teacher_account_id=acct.id, class_name=cls,
            section=None, subject="Maths", is_class_teacher=False))
        db.commit()
        teachers[key] = _token(f"teacher:{acct.id}", "teacher",
                               "Teacher", 1, acct.pin_hash)
    # Timetable union: t5 also teaches Grade 7 by timetable name match.
    db.add(TimetableEntry(school_id=1, class_name="Grade 7", section="A",
                          day_of_week="Monday", period_number=1,
                          subject="Maths",
                          teacher_name=f"Refine Teacher t5 {S}"))
    db.commit()
    _W["teachers"] = teachers

    students = {}
    for key, cls in [("stu", "Grade 5"), ("stu2", "Grade 5"),
                     ("stu9", "Grade 9")]:
        st = Student(student_id=f"REF-{key}-{S}", first_name=key.title(),
                     last_name="Test", father_name="Father",
                     guardian_phone="0300", class_name=cls, section="A",
                     admission_date="2026-01-01", school_id=1)
        db.add(st); db.commit(); db.refresh(st)
        acct = StudentAccount(school_id=1, student_id=st.id,
                              username=f"ref_stu_{key}_{S}",
                              pin_hash=hash_pin("1234"), is_active=True)
        db.add(acct); db.commit(); db.refresh(acct)
        students[key] = {"id": st.id, "code": st.student_id,
                         "headers": _token(f"student:{acct.id}", "student",
                                           "Student", 1, acct.pin_hash)}
    _W["students"] = students

    parent = ParentAccount(school_id=1, name=f"Refine Parent {S}",
                           phone=f"0300{S[:7]}", pin_hash=hash_pin("1234"),
                           is_active=True)
    db.add(parent); db.commit(); db.refresh(parent)
    db.add(ParentStudentLink(school_id=1, parent_account_id=parent.id,
                             student_id=students["stu"]["id"]))
    db.commit()
    _W["parent"] = _token(f"parent:{parent.id}", "parent", "Parent", 1,
                          parent.pin_hash)
    return _W


def _question(client, h, subject, class_name="Grade 5", difficulty="easy",
              chapter="Ch1", marks=2, qtype="mcq"):
    body = {"subject": subject, "class_name": class_name,
            "chapter": chapter, "difficulty": difficulty,
            "question_type": qtype,
            "question_text": f"Q {uuid.uuid4().hex[:8]}?", "marks": marks}
    if qtype == "mcq":
        body.update({"options": ["Alpha", "Beta", "Gamma"],
                     "correct_answer": "B"})
    r = client.post("/api/v1/question-bank/questions", headers=h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def _exam_payload(qids, **over):
    now = datetime.now(timezone.utc)
    body = {"title": f"Quiz {uuid.uuid4().hex[:6]}", "subject": "Maths",
            "class_name": "Grade 5", "question_ids": qids,
            "duration_minutes": 30, "pass_percentage": 50,
            "negative_marking": 0.5, "max_attempts": 1,
            "starts_at": (now - timedelta(hours=1)).isoformat(),
            "ends_at": (now + timedelta(hours=2)).isoformat()}
    body.update(over)
    return body


def _create_exam(client, h, qids, **over):
    r = client.post("/api/v1/online-exams", headers=h,
                    json=_exam_payload(qids, **over))
    assert r.status_code == 201, r.text
    return r.json()


# ---------------- exam creation validation ----------------
def test_exam_creation_validation_matrix(client, world):
    h = world["admin"]
    qid = _question(client, h, f"ValSubj-{S}")["id"]
    now = datetime.now(timezone.utc)
    cases = [
        ({"title": "  "}, "title"),
        ({"subject": ""}, "Subject"),
        ({"subject": None}, "Subject"),
        ({"class_name": " "}, "Class"),
        ({"question_ids": [], "questions": []}, "at least one MCQ"),
        ({"starts_at": None}, "start time is required"),
        ({"ends_at": None}, "end time is required"),
        ({"ends_at": (now - timedelta(hours=2)).isoformat()},
         "after the start"),
        ({"duration_minutes": None}, "duration is required"),
        ({"duration_minutes": 0}, "between 1 and 600"),
        ({"duration_minutes": 601}, "between 1 and 600"),
        ({"duration_minutes": 181}, "fit inside the exam window"),
        ({"pass_percentage": 0}, "Pass percentage"),
        ({"pass_percentage": 101}, "Pass percentage"),
        ({"negative_marking": 32}, "between 0 and 2"),
        ({"negative_marking": -0.5}, "between 0 and 2"),
        ({"max_attempts": 0}, "Maximum attempts"),
        ({"max_attempts": 6}, "Maximum attempts"),
        ({"exam_code": "AB12"}, "6 to 12"),
        ({"exam_code": "AB CD123"}, "6 to 12"),
        ({"exam_code": "K7M9Q4R8T3W6Y5"}, "6 to 12"),
    ]
    for over, needle in cases:
        r = client.post("/api/v1/online-exams", headers=h,
                        json=_exam_payload([qid], **over))
        assert r.status_code == 422, (over, r.text)
        assert needle.lower() in r.text.lower(), (over, r.text)
    for weak in ["AAAAAA", "ABABAB", "ABCABC", "121212", "123456",
                 "ABCDEF", "654321", "ABC123", "XYZ789", "EXAM123",
                 "PASSWORD", "TEST123", "QWERTY"]:
        r = client.post("/api/v1/online-exams", headers=h,
                        json=_exam_payload([qid], exam_code=weak))
        assert r.status_code == 422, (weak, r.text)
        assert "too easy to guess" in r.text, (weak, r.text)


def test_exam_code_auto_custom_duplicate_and_canonical_class(client, world):
    h = world["admin"]
    qid = _question(client, h, f"CodeSubj-{S}", class_name="5th")["id"]
    e1 = _create_exam(client, h, [qid], class_name="5th", exam_code="  ")
    assert e1["class_name"] == "Grade 5"
    assert len(e1["exam_code"]) == 8
    assert not (set(e1["exam_code"]) & set("ILO01"))
    e2 = _create_exam(client, h, [qid])
    assert len(e2["exam_code"]) == 8 and e2["exam_code"] != e1["exam_code"]
    custom = f"K7{S[0]}M9{S[1]}Q4".upper()
    e3 = _create_exam(client, h, [qid], exam_code=custom.lower())
    assert e3["exam_code"] == custom
    r = client.post("/api/v1/online-exams", headers=h,
                    json=_exam_payload([qid], exam_code=custom))
    assert r.status_code == 409, r.text


# ---------------- question validation ----------------
def test_question_create_update_validation(client, world):
    h = world["admin"]
    subject = f"QVal-{S}"
    base = {"subject": subject, "class_name": "5th", "difficulty": "easy",
            "question_type": "mcq", "question_text": "  2+2?  ",
            "options": ["3", "4"], "correct_answer": "B", "marks": 2}
    r = client.post("/api/v1/question-bank/questions", headers=h, json=base)
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["class_name"] == "Grade 5" and q["question_text"] == "2+2?"
    for over in [{"subject": " "}, {"question_text": "  "},
                 {"marks": 0.4}, {"marks": 101}, {"marks": 0}]:
        r = client.post("/api/v1/question-bank/questions", headers=h,
                        json={**base, **over})
        assert r.status_code == 422, (over, r.text)
    for over in [{"subject": ""}, {"question_text": " "}, {"marks": 200}]:
        r = client.put(f"/api/v1/question-bank/questions/{q['id']}",
                       headers=h, json=over)
        assert r.status_code == 422, (over, r.text)
    r = client.put(f"/api/v1/question-bank/questions/{q['id']}", headers=h,
                   json={"class_name": "6th", "marks": 0.5})
    assert r.status_code == 200, r.text
    assert r.json()["class_name"] == "Grade 6" and r.json()["marks"] == 0.5
    # class filter accepts legacy spellings
    listed = client.get(
        f"/api/v1/question-bank/questions?subject={subject}&class_name=Class 6",
        headers=h).json()
    assert [x["id"] for x in listed] == [q["id"]]


# ---------------- blueprint / papers ----------------
def test_blueprint_structured_shortage_and_validation(client, world):
    h = world["admin"]
    subject = f"PaperSubj-{S}"
    for _ in range(2):
        _question(client, h, subject, marks=1)
    r = client.post("/api/v1/question-bank/papers/generate", headers=h, json={
        "title": "Paper", "subject": subject, "class_name": "5th",
        "blueprint": [{"question_type": "mcq", "difficulty": "easy",
                       "chapter": "Ch1", "count": 5, "marks_each": 2}]})
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    assert detail["message"] == ("Need 5 MCQ easy questions, only 2 "
                                  "available. Add questions or reduce the count.")
    assert detail["available"] == 2 and detail["needed"] == 5
    assert detail["section"] == {"question_type": "mcq",
                                  "difficulty": "easy", "chapter": "Ch1",
                                  "count": 5, "marks_each": 2}
    for body in [
            {"title": " ", "subject": subject,
             "blueprint": [{"count": 1}]},
            {"title": "P", "subject": " ", "blueprint": [{"count": 1}]},
            {"title": "P", "subject": subject},
            {"title": "P", "subject": subject,
             "blueprint": [{"count": 0}]},
            {"title": "P", "subject": subject,
             "blueprint": [{"count": 101}]},
            {"title": "P", "subject": subject,
             "blueprint": [{"count": 1, "marks_each": 0.4}]},
            {"title": "P", "subject": subject,
             "blueprint": [{"count": 1, "marks_each": 101}]}]:
        r = client.post("/api/v1/question-bank/papers/generate",
                        headers=h, json=body)
        assert r.status_code == 422, (body, r.text)


def test_paper_generate_print_and_answer_key_totals(client, world):
    h = world["admin"]
    subject = f"PrintSubj-{S}"
    for _ in range(3):
        _question(client, h, subject, marks=1)
    r = client.post("/api/v1/question-bank/papers/generate", headers=h, json={
        "title": f"Print Paper {S}", "subject": subject,
        "class_name": "5th", "duration_minutes": 45,
        "blueprint": [{"question_type": "mcq", "difficulty": "easy",
                       "count": 2, "marks_each": 3}]})
    assert r.status_code == 201, r.text
    paper = r.json()
    assert paper["class_name"] == "Grade 5" and paper["total_marks"] == 6
    assert sum(q["marks"] for q in paper["questions"]) == 6
    fetched = client.get(f"/api/v1/question-bank/papers/{paper['id']}",
                         headers=h).json()
    assert sum(q["marks"] for q in fetched["questions"]) == \
        fetched["total_marks"] == 6
    html = client.get(f"/api/v1/question-bank/papers/{paper['id']}/print",
                      headers=h).text
    assert "Total marks: 6" in html and html.count("[3]") == 2
    assert "Answer:" not in html
    key = client.get(f"/api/v1/question-bank/papers/{paper['id']}/answer-key",
                     headers=h).text
    assert "ANSWER KEY" in key and "Total marks: 6" in key
    assert key.count("[3]") == 2 and "Answer:" in key


# ---------------- teacher portal ----------------
def test_teacher_assigned_classes_only(client, world):
    h, t5 = world["admin"], world["teachers"]["t5"]
    subject = f"TeachSubj-{S}"
    q5 = _question(client, h, subject, class_name="Grade 5")
    q9 = _question(client, h, subject, class_name="Grade 9")
    general = _question(client, h, subject, class_name=None)
    e5 = _create_exam(client, h, [q5["id"]], class_name="Grade 5")
    e9 = _create_exam(client, h, [q9["id"]], class_name="Grade 9")

    listed = client.get("/api/v1/teacher/online-exams", headers=t5)
    assert listed.status_code == 200, listed.text
    ids = [e["id"] for e in listed.json()]
    assert e5["id"] in ids and e9["id"] not in ids
    mine = [e for e in listed.json() if e["id"] == e5["id"]][0]
    assert mine["window_status"] == "open" and mine["attempt_count"] == 0

    r = client.post("/api/v1/teacher/online-exams", headers=t5,
                    json=_exam_payload([q5["id"]], class_name="5th"))
    assert r.status_code == 201, r.text
    assert r.json()["class_name"] == "Grade 5"
    # timetable union class is also assigned
    r = client.post("/api/v1/teacher/online-exams", headers=t5,
                    json=_exam_payload([q5["id"]], class_name="Grade 7"))
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/teacher/online-exams", headers=t5,
                    json=_exam_payload([q9["id"]], class_name="Grade 9"))
    assert r.status_code == 403, r.text

    assert client.get(f"/api/v1/teacher/online-exams/{e5['id']}/results",
                      headers=t5).status_code == 200
    assert client.get(f"/api/v1/teacher/online-exams/{e9['id']}/results",
                      headers=t5).status_code == 403

    listed = client.get(
        f"/api/v1/teacher/question-bank/questions?subject={subject}",
        headers=t5).json()
    listed_ids = {q["id"] for q in listed}
    assert q5["id"] in listed_ids and general["id"] in listed_ids
    assert q9["id"] not in listed_ids
    assert client.get(
        "/api/v1/teacher/question-bank/questions?class_name=Grade 9",
        headers=t5).status_code == 403
    body = {"subject": subject, "class_name": "5th", "question_type": "mcq",
            "question_text": "Teacher Q?", "options": ["A1", "B1"],
            "correct_answer": "A", "marks": 1}
    r = client.post("/api/v1/teacher/question-bank/questions",
                    headers=t5, json=body)
    assert r.status_code == 201 and r.json()["class_name"] == "Grade 5"
    r = client.post("/api/v1/teacher/question-bank/questions", headers=t5,
                    json={**body, "class_name": None})
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/teacher/question-bank/questions", headers=t5,
                    json={**body, "class_name": "Grade 9"})
    assert r.status_code == 403, r.text
    summary = client.get("/api/v1/teacher/question-bank/summary",
                         headers=t5).json()
    # q5 + general + teacher's two; q9 excluded
    assert summary["by_subject"][subject] == 4


# ---------------- student portal ----------------
def test_student_list_open_submit_and_limits(client, world):
    h = world["admin"]
    stu = world["students"]["stu"]
    sh = stu["headers"]
    subject = f"StuSubj-{S}"
    qids = [_question(client, h, subject, marks=2)["id"] for _ in range(3)]
    now = datetime.now(timezone.utc)
    open_exam = _create_exam(client, h, qids, title=f"Open {S}")
    upcoming = _create_exam(
        client, h, qids, title=f"Upcoming {S}",
        starts_at=(now + timedelta(days=1)).isoformat(),
        ends_at=(now + timedelta(days=1, hours=2)).isoformat())
    closed = _create_exam(
        client, h, qids, title=f"Closed {S}",
        starts_at=(now - timedelta(days=2)).isoformat(),
        ends_at=(now - timedelta(days=1)).isoformat(),
        duration_minutes=30)
    other_class = _create_exam(client, h, qids, class_name="Grade 9")
    unpublished = _create_exam(client, h, qids, is_published=False)

    listed = client.get("/api/v1/student/online-exams", headers=sh)
    assert listed.status_code == 200, listed.text
    by_id = {e["id"]: e for e in listed.json()}
    assert open_exam["id"] in by_id and upcoming["id"] in by_id
    assert closed["id"] in by_id
    assert other_class["id"] not in by_id
    assert unpublished["id"] not in by_id
    item = by_id[open_exam["id"]]
    assert item["window_status"] == "open" and item["window_state"] == "open"
    assert by_id[upcoming["id"]]["window_status"] == "not_started"
    assert by_id[upcoming["id"]]["window_state"] == "upcoming"
    assert by_id[closed["id"]]["window_status"] == "ended"
    assert by_id[closed["id"]]["window_state"] == "closed"
    assert item["question_count"] == 3 and item["total_marks"] == 6
    assert item["duration_minutes"] == 30 and item["duration"] == 30
    assert item["attempts_used"] == 0 and item["attempts_left"] == 1
    assert item["best_result"] is None and item["last_result"] is None

    fetched = client.get(f"/api/v1/student/online-exams/{open_exam['id']}",
                         headers=sh)
    assert fetched.status_code == 200, fetched.text
    assert all("correct_answer" not in q
               for q in fetched.json()["questions"])
    r = client.get(f"/api/v1/student/online-exams/{upcoming['id']}",
                   headers=sh)
    assert r.status_code == 403 and "not opened yet" in r.text
    r = client.get(f"/api/v1/student/online-exams/{closed['id']}",
                   headers=sh)
    assert r.status_code == 403 and "has closed" in r.text
    assert client.get(f"/api/v1/student/online-exams/{other_class['id']}",
                      headers=sh).status_code == 403
    assert client.get(f"/api/v1/student/online-exams/{unpublished['id']}",
                      headers=sh).status_code == 404

    # 2 correct x2 marks, 1 wrong -0.5 => 3.5/6 = 58.33%, pass at 50
    answers = {str(qids[0]): "B", str(qids[1]): "Beta", str(qids[2]): "A"}
    r = client.post(f"/api/v1/student/online-exams/{open_exam['id']}/attempt",
                    headers=sh, json={"answers": answers})
    assert r.status_code == 201, r.text
    att = r.json()
    assert att["score"] == 3.5 and att["percentage"] == 58.33
    assert att["passed"] is True and att["student_code"] == stu["code"]
    # attempts limit + window gates on submit
    assert client.post(
        f"/api/v1/student/online-exams/{open_exam['id']}/attempt",
        headers=sh, json={"answers": answers}).status_code == 409
    assert client.post(
        f"/api/v1/student/online-exams/{upcoming['id']}/attempt",
        headers=sh, json={"answers": {}}).status_code == 403
    assert client.post(
        f"/api/v1/student/online-exams/{closed['id']}/attempt",
        headers=sh, json={"answers": {}}).status_code == 403

    item = {e["id"]: e for e in
            client.get("/api/v1/student/online-exams", headers=sh).json()
            }[open_exam["id"]]
    assert item["attempts_used"] == 1 and item["attempts_left"] == 0
    assert item["best_result"]["score"] == 3.5
    assert item["last_result"]["passed"] is True

    # by-code route still works for another student
    stu2 = world["students"]["stu2"]
    r = client.post(
        f"/api/v1/online-exams/by-code/{open_exam['exam_code']}/attempt",
        headers=stu2["headers"],
        json={"student_code": stu2["code"], "answers": {}})
    assert r.status_code == 201 and r.json()["score"] == 0, r.text


# ---------------- parent portal ----------------
def test_parent_online_exam_results_own_child_only(client, world):
    h = world["admin"]
    stu, stu2 = world["students"]["stu"], world["students"]["stu2"]
    qid = _question(client, h, f"ParentSubj-{S}", marks=5)["id"]
    exam = _create_exam(client, h, [qid], title=f"Parent Quiz {S}",
                        negative_marking=0)
    r = client.post(f"/api/v1/student/online-exams/{exam['id']}/attempt",
                    headers=stu["headers"],
                    json={"answers": {str(qid): "B"}})
    assert r.status_code == 201, r.text

    r = client.get(
        f"/api/v1/parent/children/{stu['id']}/online-exam-results",
        headers=world["parent"])
    assert r.status_code == 200, r.text
    rows = [x for x in r.json() if x["exam_id"] == exam["id"]]
    assert len(rows) == 1
    row = rows[0]
    assert row["exam_title"] == exam["title"] and row["score"] == 5
    assert row["percentage"] == 100.0 and row["passed"] is True
    assert row["submitted_at"]
    assert "questions" not in row and "answers" not in row
    assert "detail" not in row and "correct_answer" not in str(row)
    # other child: not revealed
    assert client.get(
        f"/api/v1/parent/children/{stu2['id']}/online-exam-results",
        headers=world["parent"]).status_code == 404
