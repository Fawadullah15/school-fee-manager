"""Phase 8A tests: homework submission/evaluation + class report,
birthday alerts + notice generation, notifications centre (staff/parent/
student/teacher audiences, fee/absence/exam generators), PWA push
subscription storage + VAPID payload preview. Tenant isolation throughout.

Until integration mounts routers in api.py / registers models in
db/base.py, this module mounts them and creates its tables itself.
"""
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase8a as m
from backend.app.models.attendance_exams import (AttendanceRecord, ExamSubject,
                                                 ExamTerm)
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import (Notice, ParentAccount,
                                              ParentStudentLink)
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase5 import HomeworkEntry
from backend.app.models.phase7a import (StudentAccount, TeacherAccount,
                                        TeacherClassAssignment)
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

_paths = {getattr(r, "path", "") for r in app.routes}
if "/api/v1/homework-submissions/parent" not in _paths:
    from backend.app.api.v1.endpoints import phase8a as ep
    app.include_router(ep.homework_submissions_router,
                       prefix="/api/v1/homework-submissions")
    app.include_router(ep.birthdays_router, prefix="/api/v1/birthdays")
    app.include_router(ep.notifications_router, prefix="/api/v1/notifications")
Base.metadata.create_all(bind=engine, tables=[
    getattr(m, n).__table__ for n in (
        "HomeworkSubmission", "StaffBirthday", "AppNotification",
        "NotificationRead", "PushSubscription")])

S = uuid.uuid4().hex[:8]
TODAY = date.today()
_W = {}


def _staff_h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


def _portal_h(kind, account_id, school_id):
    token = create_access_token(
        {"sub": f"{kind}:{account_id}", "typ": kind, "school_id": school_id})
    return {"Authorization": f"Bearer {token}"}


def _student(db, school_id, tag, class_name, dob=None):
    st = Student(student_id=f"P8A-{tag}-{S}", first_name=f"P8{tag}{S}",
                 last_name="Test", father_name="Father",
                 guardian_phone="0300-1", class_name=class_name, section="A",
                 admission_date="2026-01-01", monthly_fee=5000,
                 status="Active", school_id=school_id,
                 date_of_birth=dob.isoformat() if dob else None)
    db.add(st); db.commit(); db.refresh(st)
    return st


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    school_b = School(name=f"P8A School B {S}", slug=f"p8a-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    cls = f"P8Class{S}"
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"P8A {key}", username=f"p8a_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True,
                 school_id=sid)
        db.add(u); db.commit(); db.refresh(u); users[key] = u.username
    # student1 birthday today (10y), student2 in 5 days, student3 no dob
    dob_today = TODAY.replace(year=TODAY.year - 10)
    dob_soon = (TODAY + timedelta(days=5)).replace(year=TODAY.year - 9)
    s1 = _student(db, 1, "One", cls, dob_today)
    s2 = _student(db, 1, "Two", cls, dob_soon)
    s3 = _student(db, 1, "Three", cls)
    s_b = _student(db, school_b.id, "Bee", cls, dob_today)
    parent = ParentAccount(name="P8 Parent", phone=f"03{S}1"[:11],
                           pin_hash=hash_pin("1234"), is_active=True,
                           school_id=1)
    parent2 = ParentAccount(name="P8 Parent2", phone=f"03{S}2"[:11],
                            pin_hash=hash_pin("1234"), is_active=True,
                            school_id=1)
    db.add_all([parent, parent2]); db.commit()
    db.refresh(parent); db.refresh(parent2)
    db.add(ParentStudentLink(parent_account_id=parent.id, student_id=s1.id,
                             school_id=1))
    student_acct = StudentAccount(username=f"p8a_stu_{S}",
                                  pin_hash=hash_pin("1234"), is_active=True,
                                  student_id=s2.id, school_id=1)
    staff_member = StaffMember(name=f"P8 Teacher {S}", designation="Teacher",
                               is_active=True, school_id=1)
    db.add_all([student_acct, staff_member]); db.commit()
    db.refresh(student_acct); db.refresh(staff_member)
    teacher_acct = TeacherAccount(username=f"p8a_tch_{S}",
                                  pin_hash=hash_pin("1234"), is_active=True,
                                  staff_member_id=staff_member.id, school_id=1)
    db.add(teacher_acct); db.commit(); db.refresh(teacher_acct)
    db.add(TeacherClassAssignment(teacher_account_id=teacher_acct.id,
                                  class_name=cls, section="A",
                                  subject="Maths", school_id=1))
    hw = HomeworkEntry(class_name=cls, section="A", subject="Maths",
                       title="Fractions", description="Q1-5",
                       homework_date=TODAY.isoformat(),
                       due_date=(TODAY + timedelta(days=1)).isoformat(),
                       is_published=True, school_id=1)
    hw_late = HomeworkEntry(class_name=cls, section=None, subject="English",
                            title="Essay", description="Write",
                            homework_date=(TODAY - timedelta(days=2)).isoformat(),
                            due_date=(TODAY - timedelta(days=1)).isoformat(),
                            is_published=True, school_id=1)
    hw_other = HomeworkEntry(class_name=f"Other{S}", section="A",
                             subject="Science", description="Read",
                             homework_date=TODAY.isoformat(),
                             is_published=True, school_id=1)
    db.add_all([hw, hw_late, hw_other]); db.commit()
    for r in (hw, hw_late, hw_other):
        db.refresh(r)
    db.add_all([
        MonthlyFee(student_id=s1.id, billing_year=TODAY.year,
                   billing_month=TODAY.month, billing_period="This Month",
                   class_name=cls,
                   due_date=(TODAY + timedelta(days=1)).isoformat(),
                   current_amount=5000, total_due=5000, paid_amount=1000,
                   status="Partially Paid", school_id=1),
        AttendanceRecord(student_id=s1.id, class_name=cls, section="A",
                         attendance_date=TODAY.isoformat(), status="Absent",
                         school_id=1),
    ])
    term = ExamTerm(name=f"P8 Term {S}", academic_year="2026",
                    start_date=(TODAY + timedelta(days=3)).isoformat(),
                    end_date=(TODAY + timedelta(days=10)).isoformat(),
                    is_active=True, school_id=1)
    db.add(term); db.commit(); db.refresh(term)
    db.add(ExamSubject(exam_term_id=term.id, class_name=cls, section="A",
                       name="Maths", total_marks=100, pass_marks=40,
                       school_id=1))
    db.commit()
    _W.update(users=users, school_b=school_b.id, cls=cls, s1=s1.id, s2=s2.id,
              s3=s3.id, s_b=s_b.id, parent=parent.id, parent2=parent2.id,
              student_acct=student_acct.id, teacher_acct=teacher_acct.id,
              staff_member=staff_member.id, hw=hw.id, hw_late=hw_late.id,
              hw_other=hw_other.id)
    return _W


def test_homework_parent_submit_evaluate_and_guards(client, world):
    ph = _portal_h("parent", world["parent"], 1)
    ah = _staff_h(world["users"]["admin"])
    # unlinked child / wrong class / empty / bad link
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw"], "student_id": world["s2"],
        "submission_text": "done"})
    assert r.status_code == 403, r.text
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw_other"], "student_id": world["s1"],
        "submission_text": "done"})
    assert r.status_code == 403
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw"], "student_id": world["s1"]})
    assert r.status_code == 422
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw"], "student_id": world["s1"],
        "file_url": "javascript:alert(1)"})
    assert r.status_code == 422
    # submit, then resubmit (attempt 2, still one row)
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw"], "student_id": world["s1"],
        "submission_text": "answers v1"})
    assert r.status_code == 201, r.text
    sub = r.json()
    assert sub["status"] == "submitted" and sub["is_late"] is False
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw"], "student_id": world["s1"],
        "file_url": "https://example.com/hw.pdf", "file_name": "hw.pdf"})
    assert r.json()["attempt_count"] == 2 and r.json()["id"] == sub["id"]
    # staff notified; marks validation; evaluate
    staff_inbox = client.get("/api/v1/notifications/staff", headers=ah).json()
    assert any(n["category"] == "homework" for n in staff_inbox)
    bad = client.post(f"/api/v1/homework-submissions/{sub['id']}/evaluate",
                      headers=ah, json={"marks_obtained": 11, "total_marks": 10})
    assert bad.status_code == 422
    r = client.post(f"/api/v1/homework-submissions/{sub['id']}/evaluate",
                    headers=ah, json={"marks_obtained": 8, "total_marks": 10,
                                      "remarks": "Good work"})
    assert r.status_code == 200 and r.json()["status"] == "evaluated", r.text
    # evaluated work cannot be resubmitted until returned
    r = client.post("/api/v1/homework-submissions/parent", headers=ph, json={
        "homework_entry_id": world["hw"], "student_id": world["s1"],
        "submission_text": "again"})
    assert r.status_code == 409
    # parent sees evaluation notification + own list
    inbox = client.get("/api/v1/notifications/parent", headers=ph).json()
    assert any("8/10" in (n["body"] or "") for n in inbox)
    mine = client.get("/api/v1/homework-submissions/parent/mine",
                      headers=ph).json()
    assert [x["id"] for x in mine] == [sub["id"]]
    _W["sub1"] = sub["id"]


def test_homework_student_teacher_return_report_isolation(client, world):
    sh = _portal_h("student", world["student_acct"], 1)
    th = _portal_h("teacher", world["teacher_acct"], 1)
    ah = _staff_h(world["users"]["admin"])
    hb = _staff_h(world["users"]["admin_b"])
    # student submits late homework (due yesterday)
    r = client.post("/api/v1/homework-submissions/student", headers=sh, json={
        "homework_entry_id": world["hw_late"], "submission_text": "essay"})
    assert r.status_code == 201 and r.json()["is_late"] is True, r.text
    late_id = r.json()["id"]
    r = client.post("/api/v1/homework-submissions/student", headers=sh, json={
        "homework_entry_id": world["hw"], "submission_text": "maths done"})
    sub2 = r.json()["id"]
    # teacher sees scoped submissions, returns sub2, student resubmits
    tlist = client.get("/api/v1/homework-submissions/teacher",
                       headers=th).json()
    assert {x["id"] for x in tlist} >= {sub2, late_id}
    r = client.post(f"/api/v1/homework-submissions/teacher/{sub2}/evaluate",
                    headers=th, json={"status": "returned",
                                      "remarks": "Redo Q3"})
    assert r.json()["status"] == "returned"
    r = client.post("/api/v1/homework-submissions/student", headers=sh, json={
        "homework_entry_id": world["hw"], "submission_text": "maths v2"})
    assert r.json()["status"] == "submitted" and r.json()["attempt_count"] == 2
    client.post(f"/api/v1/homework-submissions/teacher/{sub2}/evaluate",
                headers=th, json={"marks_obtained": 6, "total_marks": 10})
    # class report for the entry: 3 students, 2 submitted/evaluated, 1 missing
    rep = client.get("/api/v1/homework-submissions/report", headers=ah,
                     params={"homework_entry_id": world["hw"]}).json()
    assert rep["total_students"] == 3 and rep["submitted"] == 2
    assert rep["missing"] == 1 and rep["evaluated"] == 2
    assert rep["average_marks"] == 7.0
    assert {s["submission_status"] for s in rep["students"]} == {
        "evaluated", "missing"}
    crep = client.get("/api/v1/homework-submissions/report", headers=ah,
                      params={"class_name": world["cls"]}).json()
    assert crep["total_students"] == 3 and len(crep["entries"]) == 2
    # tenant isolation: school B sees nothing, cannot evaluate/report
    assert client.get("/api/v1/homework-submissions", headers=hb).json() == []
    assert client.get("/api/v1/homework-submissions/report", headers=hb,
                      params={"homework_entry_id": world["hw"]}
                      ).status_code == 404
    assert client.post(f"/api/v1/homework-submissions/{sub2}/evaluate",
                       headers=hb, json={"marks_obtained": 1,
                                         "total_marks": 10}
                       ).status_code == 404
    # viewer cannot evaluate
    vh = _staff_h(world["users"]["viewer"])
    assert client.post(f"/api/v1/homework-submissions/{sub2}/evaluate",
                       headers=vh, json={"marks_obtained": 1,
                                         "total_marks": 10}
                       ).status_code == 403


def test_birthdays_and_notice_generation(client, world, db):
    ah = _staff_h(world["users"]["admin"])
    hb = _staff_h(world["users"]["admin_b"])
    # staff birthday today via PUT; future dob rejected
    staff_dob = TODAY.replace(year=TODAY.year - 30).isoformat()
    r = client.put(f"/api/v1/birthdays/staff/{world['staff_member']}",
                   headers=ah, json={"date_of_birth": staff_dob})
    assert r.status_code == 200, r.text
    assert client.put(f"/api/v1/birthdays/staff/{world['staff_member']}",
                      headers=ah, json={"date_of_birth": "2999-01-01"}
                      ).status_code == 422
    data = client.get("/api/v1/birthdays", headers=ah,
                      params={"days": 30}).json()
    today_ids = {(i["person_type"], i["person_id"]) for i in data["today"]}
    assert ("student", world["s1"]) in today_ids
    assert ("staff", world["staff_member"]) in today_ids
    assert all(i["days_until"] == 0 for i in data["today"])
    upcoming = [i for i in data["upcoming"] if i["person_id"] == world["s2"]]
    assert upcoming and upcoming[0]["days_until"] == 5
    # school B: only its own student, not school 1 birthdays
    data_b = client.get("/api/v1/birthdays", headers=hb).json()
    assert {i["person_id"] for i in data_b["today"]} == {world["s_b"]}
    # notice generation idempotent; Notice rows created once
    before = db.query(Notice).filter(Notice.school_id == 1,
                                     Notice.title.like("Happy Birthday%")
                                     ).count()
    r1 = client.post("/api/v1/birthdays/generate-notices", headers=ah,
                     json={}).json()
    r2 = client.post("/api/v1/birthdays/generate-notices", headers=ah,
                     json={}).json()
    # shared test DB may hold other birthdays today; counts are relative
    # earlier runs may already have generated some of today's notices
    assert r1["created"] + r1["already_generated"] == len(data["today"])
    assert r1["created"] >= 2  # at least this run's student + staff
    assert r2["created"] == 0
    assert r2["already_generated"] == len(data["today"])
    after = db.query(Notice).filter(Notice.school_id == 1,
                                    Notice.title.like("Happy Birthday%")
                                    ).count()
    assert after - before == r1["created"]
    inbox = client.get("/api/v1/notifications/staff", headers=ah).json()
    assert any(n["category"] == "birthday" for n in inbox)


def test_notifications_audiences_read_state(client, world):
    ah = _staff_h(world["users"]["admin"])
    vh = _staff_h(world["users"]["viewer"])
    ph = _portal_h("parent", world["parent"], 1)
    ph2 = _portal_h("parent", world["parent2"], 1)
    sh = _portal_h("student", world["student_acct"], 1)
    # direct to parent1; parent2 must not see it; viewer cannot create
    r = client.post("/api/v1/notifications", headers=ah, json={
        "audience": "parent", "recipient_id": world["parent"],
        "title": f"Direct {S}", "body": "for you"})
    assert r.status_code == 201, r.text
    nid = r.json()["id"]
    assert client.post("/api/v1/notifications", headers=vh, json={
        "audience": "all", "title": "nope"}).status_code == 403
    # recipient from another school rejected
    assert client.post("/api/v1/notifications", headers=ah, json={
        "audience": "student", "recipient_id": world["s_b"],
        "title": "cross"}).status_code == 404
    inbox = client.get("/api/v1/notifications/parent", headers=ph).json()
    assert any(n["id"] == nid and not n["is_read"] for n in inbox)
    assert not any(n["id"] == nid for n in
                   client.get("/api/v1/notifications/parent",
                              headers=ph2).json())
    # read + unread count + read-all
    before = client.get("/api/v1/notifications/parent/unread-count",
                        headers=ph).json()["unread"]
    assert client.post(f"/api/v1/notifications/parent/{nid}/read",
                       headers=ph).json()["is_read"] is True
    after = client.get("/api/v1/notifications/parent/unread-count",
                       headers=ph).json()["unread"]
    assert after == before - 1
    # another parent cannot mark it read (invisible -> 404)
    assert client.post(f"/api/v1/notifications/parent/{nid}/read",
                       headers=ph2).status_code == 404
    client.post("/api/v1/notifications/parent/read-all", headers=ph)
    assert client.get("/api/v1/notifications/parent/unread-count",
                      headers=ph).json()["unread"] == 0
    # class broadcast reaches the student in that class
    client.post("/api/v1/notifications", headers=ah, json={
        "audience": "student", "class_name": world["cls"], "section": "A",
        "title": f"Class note {S}"})
    sinbox = client.get("/api/v1/notifications/student", headers=sh).json()
    assert any(n["title"] == f"Class note {S}" for n in sinbox)


def test_alert_generators_idempotent(client, world):
    ah = _staff_h(world["users"]["admin"])
    ph = _portal_h("parent", world["parent"], 1)
    sh = _portal_h("student", world["student_acct"], 1)
    fee1 = client.post("/api/v1/notifications/generate/fee-alerts",
                       headers=ah, json={"due_within_days": 3}).json()
    fee2 = client.post("/api/v1/notifications/generate/fee-alerts",
                       headers=ah, json={"due_within_days": 3}).json()
    assert fee1["notifications_created"] >= 1
    assert fee2["notifications_created"] == 0
    abs1 = client.post("/api/v1/notifications/generate/absence-alerts",
                       headers=ah, json={}).json()
    abs2 = client.post("/api/v1/notifications/generate/absence-alerts",
                       headers=ah, json={}).json()
    assert abs1["notifications_created"] >= 1
    assert abs2["notifications_created"] == 0
    exam1 = client.post("/api/v1/notifications/generate/exam-alerts",
                        headers=ah, json={"within_days": 14}).json()
    exam2 = client.post("/api/v1/notifications/generate/exam-alerts",
                        headers=ah, json={"within_days": 14}).json()
    assert exam1["notifications_created"] == 2  # parent + student broadcast
    assert exam2["notifications_created"] == 0
    pinbox = client.get("/api/v1/notifications/parent", headers=ph).json()
    cats = {n["category"] for n in pinbox}
    assert {"fee", "absence", "exam"} <= cats
    fee_note = [n for n in pinbox if n["category"] == "fee"][0]
    assert "4,000" in fee_note["body"]  # 5000 due - 1000 paid
    sinbox = client.get("/api/v1/notifications/student", headers=sh).json()
    assert any(n["category"] == "exam" for n in sinbox)


def test_push_subscription_storage_and_payload_preview(client, world):
    ah = _staff_h(world["users"]["admin"])
    vh = _staff_h(world["users"]["viewer"])
    ph = _portal_h("parent", world["parent"], 1)
    sub = {"endpoint": f"https://push.example.com/send/{S}",
           "keys": {"p256dh": "B" + "x" * 60, "auth": "y" * 22},
           "user_agent": "pytest"}
    r = client.post("/api/v1/notifications/push/staff", headers=ah, json=sub)
    assert r.status_code == 201, r.text
    sub_id = r.json()["id"]
    # re-subscribe same endpoint: same row, no duplicate
    r = client.post("/api/v1/notifications/push/staff", headers=ah, json=sub)
    assert r.json()["id"] == sub_id
    # parent subscription for a direct notification preview
    client.post("/api/v1/notifications/push/parent", headers=ph, json={
        "endpoint": f"https://push.example.com/parent/{S}",
        "keys": {"p256dh": "C" + "x" * 60, "auth": "z" * 22}})
    # non-https endpoint rejected
    assert client.post("/api/v1/notifications/push/staff", headers=ah, json={
        "endpoint": "http://push.example.com/x",
        "keys": sub["keys"]}).status_code == 422
    # masked listing: no key material anywhere
    listing = client.get("/api/v1/notifications/push/staff",
                         headers=ah).json()
    assert len(listing) == 1 and "p256dh" not in str(listing)
    assert "auth" not in str(listing)
    # vapid + limits documented
    vapid = client.get("/api/v1/notifications/push/vapid-public-key",
                       headers=ah).json()
    assert "free_push_limits" in vapid and vapid["configured"] in (True, False)
    # payload preview for a staff broadcast: built, not sent
    note = client.post("/api/v1/notifications", headers=ah, json={
        "audience": "staff", "title": f"Push me {S}", "body": "hello",
        "category": "notice"}).json()
    prev = client.post("/api/v1/notifications/push/payload-preview",
                       headers=ah, json={"notification_id": note["id"]}).json()
    assert prev["sent"] is False and prev["subscription_count"] >= 1
    assert prev["payload"]["title"] == f"Push me {S}"
    assert prev["payload"]["data"]["url"] == "/notifications"
    assert prev["headers"]["TTL"] == "86400"
    assert "p256dh" not in str(prev)
    # viewer cannot delete admin's subscription; owner can
    assert client.delete(f"/api/v1/notifications/push/staff/{sub_id}",
                         headers=vh).status_code == 404
    assert client.delete(f"/api/v1/notifications/push/staff/{sub_id}",
                         headers=ah).json()["deleted"] is True
