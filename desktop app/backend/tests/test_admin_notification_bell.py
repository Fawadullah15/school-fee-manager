"""Admin notification bell: parent chat and office events reach staff.

Parent sends "Chat with office" -> staff notification with exact
thread link -> unread count -> mark read. Also payment, absence,
homework submission, enquiry and online admission notify staff.
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.parent_portal import ParentAccount, ParentStudentLink
from backend.app.models.phase5 import HomeworkEntry
from backend.app.models.phase8a import AppNotification, HomeworkSubmission
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services import role_flow_service as flow

S = uuid.uuid4().hex[:8]
PHONE = "03" + str(int(S, 16) % 10**9).zfill(9)


def _world(client, db):
    u = uuid.uuid4().hex[:8]
    phone = "03" + str(int(u, 16) % 10**9).zfill(9)
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(name=f"NB Admin {S}", username=f"nb_admin_{u}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1)
    stu = Student(school_id=1, student_id=f"NB-{u}", first_name=f"Bell{S}",
                  last_name="Test", father_name="Father", guardian_phone=phone,
                  class_name=f"GradeNB{S}", section="A",
                  admission_date="2026-04-01", status="Active",
                  monthly_fee=5000)
    parent = ParentAccount(school_id=1, name=f"NB Parent {S}", phone=phone,
                           pin_hash=hash_pin("123456"), is_active=True)
    db.add_all([admin, stu, parent]); db.commit()
    for r in (admin, stu, parent):
        db.refresh(r)
    db.add(ParentStudentLink(school_id=1, parent_account_id=parent.id,
                             student_id=stu.id))
    db.commit()
    ah = {"Authorization": f"Bearer {create_access_token({'sub': admin.username})}"}
    r = client.post("/api/v1/parent/login",
                    json={"phone": phone, "pin": "123456"})
    assert r.status_code == 200, r.text
    ph = {"Authorization": f"Bearer {r.json()['access_token']}"}
    return admin, stu, parent, ah, ph


def test_parent_chat_notifies_admin_with_exact_thread(client, db):
    admin, stu, parent, ah, ph = _world(client, db)
    before = client.get("/api/v1/notifications/staff/unread-count",
                        headers=ah).json()["unread"]
    r = client.post("/api/v1/parent/chat/messages", headers=ph, json={
        "student_id": stu.id, "subject": "Fee question",
        "body": f"Assalam o Alaikum, fee kab jama karani hai? {S}"})
    assert r.status_code == 201, r.text
    thread_id = r.json()["thread"]["id"]

    inbox = client.get("/api/v1/notifications/staff", headers=ah)
    assert inbox.status_code == 200, inbox.text
    mine = [n for n in inbox.json()
            if n["category"] == "chat" and S in (n["body"] or "")]
    assert len(mine) == 1, inbox.json()
    note = mine[0]
    assert note["title"] == f"Parent message: NB Parent {S}"
    assert note["link_url"] == f"/chat?thread={thread_id}#office-chat"
    assert note["related_type"] == "office_chat_thread"
    assert note["related_id"] == thread_id
    assert note["is_read"] is False and note["created_at"]

    after = client.get("/api/v1/notifications/staff/unread-count",
                       headers=ah).json()["unread"]
    assert after == before + 1

    r = client.post(f"/api/v1/notifications/staff/{note['id']}/read",
                    headers=ah)
    assert r.status_code == 200, r.text
    again = client.get("/api/v1/notifications/staff/unread-count",
                       headers=ah).json()["unread"]
    assert again == before

    # Exact thread is reachable by office and shows the message.
    msgs = client.get(f"/api/v1/office-chat/threads/{thread_id}/messages",
                      headers=ah)
    assert msgs.status_code == 200, msgs.text
    assert any(S in m["body"] for m in msgs.json())

    # Parent token cannot read the staff inbox.
    denied = client.get("/api/v1/notifications/staff", headers=ph)
    assert denied.status_code in (401, 403)


def test_office_events_notify_staff(client, db):
    admin, stu, parent, ah, ph = _world(client, db)
    # Absence summary
    flow.on_attendance_marked(db, 1, date.today().isoformat(),
                              [(stu.id, "Absent")])
    # Homework submission
    entry = HomeworkEntry(school_id=1, class_name=stu.class_name,
                          section="A", subject="Math", title=f"HW {S}", description="Do it",
                          homework_date=date.today().isoformat())
    db.add(entry); db.commit(); db.refresh(entry)
    sub = HomeworkSubmission(school_id=1, homework_entry_id=entry.id,
                             student_id=stu.id, status="submitted",
                             attempt_count=1000 + int(uuid.uuid4().hex[:6], 16), submitted_by_type="student")
    db.add(sub); db.commit(); db.refresh(sub)
    flow.on_homework_submitted(db, 1, sub)
    # Enquiry + online admission helpers
    class Obj: pass
    enq = Obj(); enq.id = 990000 + int(S[:4], 16); enq.parent_name = f"Enq {S}"
    flow.on_enquiry_created(db, 1, enq)
    adm = Obj(); adm.id = 980000 + int(S[:4], 16); adm.child_first_name = f"Kid {S}"
    flow.on_public_admission(db, 1, adm)

    inbox = client.get("/api/v1/notifications/staff?limit=200",
                       headers=ah).json()
    cats = {(n["category"], n["link_url"]) for n in inbox
            if S in (n["title"] or "") or S in (n["body"] or "")
            or "absent" in (n["title"] or "")
            or "Homework submitted" in (n["title"] or "")}
    assert ("absence", "/attendance") in cats
    assert ("homework", "/homework") in cats
    assert ("enquiry", "/enquiries") in cats
    assert ("admission", "/admissions") in cats

    # Mark-all clears the bell.
    r = client.post("/api/v1/notifications/staff/read-all", headers=ah)
    assert r.status_code == 200, r.text
    count = client.get("/api/v1/notifications/staff/unread-count",
                       headers=ah).json()["unread"]
    assert count == 0


def test_teacher_assignment_end_to_end(client, db):
    """Admin assigns class -> teacher portal sees class + students."""
    from backend.app.models.phase4c import StaffMember
    from backend.app.models.phase7a import TeacherAccount
    u = uuid.uuid4().hex[:8]
    admin, stu, parent, ah, ph = _world(client, db)
    staff = StaffMember(school_id=1, name=f"Demo Teacher {u}",
                        designation="Teacher", is_active=True)
    db.add(staff); db.commit(); db.refresh(staff)
    acct = TeacherAccount(school_id=1, staff_member_id=staff.id,
                          username=f"teacher_{u}", pin_hash=hash_pin("123456"),
                          is_active=True)
    db.add(acct); db.commit(); db.refresh(acct)
    r = client.post("/api/v1/teacher/login",
                    json={"username": acct.username, "pin": "123456"})
    assert r.status_code == 200, r.text
    th = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/v1/teacher/classes", headers=th).json() == []
    r = client.post("/api/v1/phase7a/teacher-assignments", headers=ah, json={
        "teacher_account_id": acct.id, "class_name": stu.class_name,
        "section": "A", "subject": "Maths", "is_class_teacher": True})
    assert r.status_code == 201, r.text
    classes = client.get("/api/v1/teacher/classes", headers=th)
    assert classes.status_code == 200, classes.text
    mine = [c for c in classes.json() if c["class_name"] == stu.class_name]
    assert mine and mine[0]["student_count"] >= 1
    assert "Maths" in mine[0]["subjects"] and mine[0]["is_class_teacher"]
