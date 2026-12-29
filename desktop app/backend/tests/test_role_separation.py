"""Role separation R1+R2+R4+R6: permission matrix, token separation,
ownership scopes, role API groups and end-to-end flow notifications.

Negative coverage: every staff role x module (allow + deny), portal
tokens on staff APIs and vice versa, cross-school, other-child,
other-class and other-subject access.
"""
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.permissions import (
    BUILTIN_ROLE_PERMISSIONS, PORTAL_ROLE_PERMISSIONS, required_permission)
from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.attendance_exams import (
    AttendanceRecord, ExamSubject, ExamTerm)
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import Notice, ParentAccount, ParentStudentLink
from backend.app.models.phase4c import (
    Payslip, PayrollRun, StaffMember, StudentTransportAssignment,
    TimetableEntry, TransportRoute)
from backend.app.models.phase5 import HomeworkEntry, LeaveApplication
from backend.app.models.phase6c import LibraryBook, LibraryIssue, LibraryMember
from backend.app.models.phase7a import CustomRole, UserCustomRole
from backend.app.models.phase7b import AdmissionApplication
from backend.app.models.phase7d import HostelAllocation, HostelDorm, HostelRoom
from backend.app.models.phase8a import AppNotification
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
_PHONE = "03" + str(int(S, 16) % 10**9).zfill(9)
# Admission guardian: guaranteed different from _PHONE (a fixed "039"
# prefix collided whenever _PHONE itself started 039, ~10% of runs).
_ADM_PHONE = ("034" if _PHONE[2] != "4" else "035") + _PHONE[3:]
_W = {}
YESTERDAY = (date.today() - timedelta(days=1)).isoformat()


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


def _th(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    school_b = School(name=f"RS School B {S}", slug=f"rs-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    users = {}
    for key, role, sid in [
            ("admin", "Administrator", 1), ("office", "Administration", 1),
            ("cashier", "Cashier", 1), ("viewer", "Viewer", 1),
            ("custom", f"FeeHelper{S}", 1), ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"RS {key}", username=f"rs_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True,
                 school_id=sid)
        db.add(u); db.commit(); db.refresh(u)
        users[key] = (u.id, u.username)
    # Pure custom-role user: attendance only.
    role = CustomRole(school_id=1, name=f"Attendance Only {S}",
                      permissions=["attendance.view", "attendance.mark"])
    db.add(role); db.commit(); db.refresh(role)
    db.add(UserCustomRole(school_id=1, user_id=users["custom"][0],
                          custom_role_id=role.id))
    db.commit()

    teacher = StaffMember(school_id=1, name=f"RS Teacher {S}",
                          designation="Teacher", is_active=True)
    db.add(teacher); db.commit(); db.refresh(teacher)

    def mk(code, cls, sec="A", sid=1, phone=None):
        phone = phone or _PHONE
        s = Student(school_id=sid, student_id=f"{code}-{S}", first_name=code,
                    last_name="Test", father_name="Father Test",
                    guardian_phone=phone, class_name=cls, section=sec,
                    admission_date="2026-04-01", status="Active",
                    monthly_fee=5000)
        db.add(s); db.commit(); db.refresh(s)
        return s

    cls = f"ClassRS{S}"
    other_cls = f"ClassOther{S}"
    stu = mk("Ali", cls)
    stu2 = mk("Sara", cls, phone="03007654321")
    other = mk("Omar", other_cls, phone="03001112222")
    stu_b = mk("Bee", cls, sid=school_b.id, phone="03009998888")
    db.add_all([
        TimetableEntry(school_id=1, class_name=cls, section="A",
                       day_of_week="Monday", period_number=1, subject="Math",
                       teacher_name=teacher.name, start_time="08:00",
                       end_time="08:45"),
        Notice(school_id=1, title=f"RS notice {S}", body="Hello",
               audience="school", is_published=True),
        Notice(school_id=1, title=f"RS other notice {S}", body="No",
               audience="class", class_name=other_cls, is_published=True),
    ])
    term = ExamTerm(school_id=1, name=f"RS Term {S}", academic_year="2026")
    db.add(term); db.commit(); db.refresh(term)
    subj_math = ExamSubject(school_id=1, exam_term_id=term.id, class_name=cls,
                            section="A", name="Math", total_marks=100,
                            pass_marks=40)
    subj_sci = ExamSubject(school_id=1, exam_term_id=term.id, class_name=cls,
                           section="A", name="Science", total_marks=100,
                           pass_marks=40)
    db.add_all([subj_math, subj_sci]); db.commit()
    db.refresh(subj_math); db.refresh(subj_sci)
    # Transport / library / hostel for stu
    route = TransportRoute(school_id=1, name=f"Route {S}", start_point="Home",
                           end_point="School", stops="Stop1,Stop2",
                           monthly_fee=1500, is_active=True)
    book = LibraryBook(school_id=1, title=f"Book {S}", author="Author",
                       total_copies=2, is_active=True)
    dorm = HostelDorm(school_id=1, name=f"Dorm {S}", warden_name="Warden",
                      is_active=True)
    db.add_all([route, book, dorm]); db.commit()
    for row in (route, book, dorm):
        db.refresh(row)
    room = HostelRoom(school_id=1, dorm_id=dorm.id, room_number="101",
                      capacity=4, monthly_fee=3000, is_active=True)
    member = LibraryMember(school_id=1, member_type="student",
                           name=stu.full_name, student_id=stu.id,
                           class_name=cls, is_active=True)
    db.add_all([room, member]); db.commit(); db.refresh(room); db.refresh(member)
    db.add_all([
        StudentTransportAssignment(school_id=1, student_id=stu.id,
                                   route_id=route.id, pickup_stop="Stop1",
                                   is_active=True),
        LibraryIssue(school_id=1, book_id=book.id, member_id=member.id,
                     issue_date=YESTERDAY, due_date="2099-01-01",
                     status="Issued"),
        HostelAllocation(school_id=1, room_id=room.id, student_id=stu.id,
                         student_name=stu.full_name, bed_number="B1",
                         allocation_date=YESTERDAY, monthly_fee=3000,
                         status="active"),
    ])
    run = (db.query(PayrollRun)
           .filter(PayrollRun.school_id == 1, PayrollRun.payroll_year == 2026,
                   PayrollRun.payroll_month == 12).first())
    if run is None:
        run = PayrollRun(school_id=1, payroll_year=2026, payroll_month=12,
                         status="Finalized", total_amount=50000)
        db.add(run); db.commit(); db.refresh(run)
    db.add(Payslip(school_id=1, payroll_run_id=run.id, staff_id=teacher.id,
                   basic_salary=50000, net_pay=50000, is_paid=True))
    db.commit()
    _W.update(users=users, school_b=school_b.id, teacher_id=teacher.id,
              cls=cls, other_cls=other_cls, student_id=stu.id,
              student2_id=stu2.id, other_id=other.id, student_b_id=stu_b.id,
              term_id=term.id, subj_math=subj_math.id, subj_sci=subj_sci.id)
    return _W


def _gen(client, world, kind, target_id, **kw):
    r = client.post("/api/v1/phase7a/credentials/generate",
                    headers=_h(world["users"]["admin"][1]),
                    json={"kind": kind, "target_id": target_id, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def _portal_tokens(client, world):
    if "tokens" in world:
        return world["tokens"]
    tcred = _gen(client, world, "staff", world["teacher_id"])
    scred = _gen(client, world, "student", world["student_id"])
    pcred = _gen(client, world, "parent", world["student_id"],
                 create_parent_for_student=True)
    tokens = {}
    # Issued PINs force a first-login change (Phase 2): do it for real.
    for kind, cred in (("teacher", tcred), ("student", scred)):
        r = client.post(f"/api/v1/{kind}/login",
                        json={"username": cred["username"], "pin": cred["pin"]})
        assert r.status_code == 200, r.text
        assert r.json()["must_change_pin"] is True
        r = client.post(f"/api/v1/{kind}/change-pin",
                        headers=_th(r.json()["access_token"]),
                        json={"current_pin": cred["pin"],
                              "new_pin": "112233", "confirm_pin": "112233"})
        assert r.status_code == 200, r.text
        tokens[kind] = r.json()["access_token"]
    r = client.post("/api/v1/parent/login",
                    json={"phone": pcred["username"], "pin": pcred["pin"]})
    assert r.status_code == 200, r.text
    r = client.post("/api/v1/parent/change-pin",
                    headers=_th(r.json()["access_token"]),
                    json={"current_pin": pcred["pin"],
                          "new_pin": "112233", "confirm_pin": "112233"})
    assert r.status_code == 200, r.text
    tokens["parent"] = r.json()["access_token"]
    world["tokens"] = tokens
    world["creds"] = {"teacher": tcred, "student": scred, "parent": pcred}
    return tokens


# ---------------------------------------------------------------------------
def test_matrix_mapping_unit():
    assert required_permission("GET", "/api/v1/students") == "students.view"
    assert required_permission("POST", "/api/v1/students") == "students.edit"
    assert required_permission("POST", "/api/v1/payments") == "fees.collect"
    assert required_permission("POST", "/api/v1/payments/3/reverse") == "fees.manage"
    assert required_permission("POST", "/api/v1/fee-generation/generate") == "fees.generate"
    assert required_permission("GET", "/api/v1/payroll/staff") == "payroll.view"
    assert required_permission("POST", "/api/v1/store/sales") == "store.sell"
    assert required_permission("GET", "/api/v1/auth/me") is None
    cashier = BUILTIN_ROLE_PERMISSIONS["Cashier"]
    assert "fees.collect" in cashier and "attendance.mark" not in cashier
    assert "payroll.view" not in cashier and "reports.view" not in cashier
    viewer = BUILTIN_ROLE_PERMISSIONS["Viewer"]
    assert viewer and all(p.endswith(".view") for p in viewer)
    assert "users.view" not in viewer and "payroll.view" not in viewer
    assert "fees.view" in PORTAL_ROLE_PERMISSIONS["Parent"]
    assert "fees.collect" not in PORTAL_ROLE_PERMISSIONS["Parent"]
    assert "fees.collect" not in PORTAL_ROLE_PERMISSIONS["Teacher"]


def test_staff_matrix_allow_deny(client, world):
    h = {k: _h(v[1]) for k, v in world["users"].items()}
    # Reads: cashier/viewer/office/admin can view students + fees.
    for key in ("admin", "office", "cashier", "viewer"):
        assert client.get("/api/v1/students", headers=h[key]).status_code == 200, key
        assert client.get("/api/v1/payments", headers=h[key]).status_code == 200, key
        assert client.get("/api/v1/dashboard/summary", headers=h[key]).status_code == 200, key
    # Cashier: fees only.
    assert client.get("/api/v1/attendance/day", headers=h["cashier"],
                      params={"class_name": world["cls"],
                              "attendance_date": YESTERDAY}).status_code == 403
    assert client.get("/api/v1/payroll/staff", headers=h["cashier"]).status_code == 403
    assert client.get("/api/v1/reports/financial", headers=h["cashier"]).status_code == 403
    assert client.get("/api/v1/homework", headers=h["cashier"]).status_code == 403
    assert client.post("/api/v1/fee-generation/generate", headers=h["cashier"],
                       json={"billing_year": 2026, "billing_month": 12}).status_code == 403
    assert client.put("/api/v1/settings/theme", headers=h["cashier"],
                      json={"primary_color": "#000000"}).status_code == 403
    # Viewer: read-only, sensitive modules denied.
    assert client.post("/api/v1/payments", headers=h["viewer"],
                       json={"student_id": world["student_id"], "amount": 1,
                             "payment_date": YESTERDAY,
                             "payment_method": "Cash"}).status_code == 403
    assert client.get("/api/v1/payroll/staff", headers=h["viewer"]).status_code == 403
    assert client.get("/api/v1/users", headers=h["viewer"]).status_code == 403
    assert client.get("/api/v1/audit/logs", headers=h["viewer"]).status_code == 403
    assert client.get("/api/v1/backup/status", headers=h["viewer"]).status_code == 403
    # Office (Administration): operational, not users/payroll/accounts.
    assert client.get("/api/v1/users", headers=h["office"]).status_code == 403
    assert client.get("/api/v1/payroll/staff", headers=h["office"]).status_code == 403
    assert client.get("/api/v1/accounts/chart", headers=h["office"]).status_code == 403
    assert client.get("/api/v1/attendance/day", headers=h["office"],
                      params={"class_name": world["cls"],
                              "attendance_date": YESTERDAY}).status_code == 200
    # Admin: full.
    assert client.get("/api/v1/users", headers=h["admin"]).status_code == 200
    assert client.get("/api/v1/payroll/staff", headers=h["admin"]).status_code == 200
    # Pure custom role: only its grants.
    assert client.get("/api/v1/attendance/day", headers=h["custom"],
                      params={"class_name": world["cls"],
                              "attendance_date": YESTERDAY}).status_code == 200
    assert client.get("/api/v1/students", headers=h["custom"]).status_code == 403
    assert client.get("/api/v1/payments", headers=h["custom"]).status_code == 403
    assert client.get("/api/v1/dashboard/summary", headers=h["custom"]).status_code == 403
    # Cross-school: school B admin cannot see school A student.
    r = client.get(f"/api/v1/students/{world['student_id']}", headers=h["admin_b"])
    assert r.status_code == 404


def test_token_separation(client, world):
    tokens = _portal_tokens(client, world)
    staff = _h(world["users"]["admin"][1])
    for kind, token in tokens.items():
        # Portal token on staff API -> 403 (explicit), never data.
        r = client.get("/api/v1/students", headers=_th(token))
        assert r.status_code == 403, (kind, r.text)
        assert client.get("/api/v1/payments", headers=_th(token)).status_code == 403
    # Staff token on portal APIs -> 401.
    for path in ("/api/v1/teacher/me", "/api/v1/student/me", "/api/v1/parent/me"):
        assert client.get(path, headers=staff).status_code == 401, path
    # Portal tokens are not interchangeable.
    assert client.get("/api/v1/student/me",
                      headers=_th(tokens["parent"])).status_code == 401
    assert client.get("/api/v1/parent/me",
                      headers=_th(tokens["teacher"])).status_code == 401
    assert client.get("/api/v1/teacher/me",
                      headers=_th(tokens["student"])).status_code == 401
    # Role claim mismatch (stale/forged role) -> 401.
    bad = create_access_token({"sub": world["users"]["admin"][1],
                               "typ": "staff", "role": "Viewer",
                               "school_id": 1})
    assert client.get("/api/v1/students", headers=_th(bad)).status_code == 401
    # Old endpoints still work with the same tokens.
    assert client.get("/api/v1/phase7a/teacher/me",
                      headers=_th(tokens["teacher"])).status_code == 200
    assert client.get("/api/v1/parent-portal/children",
                      headers=_th(tokens["parent"])).status_code == 200


def test_teacher_own_class_subject_only(client, world, db):
    tokens = _portal_tokens(client, world)
    th = _th(tokens["teacher"])
    home = client.get("/api/v1/teacher/home", headers=th)
    assert home.status_code == 200, home.text
    assert [c["class_name"] for c in home.json()["classes"]] == [world["cls"]]
    students = client.get("/api/v1/teacher/students", headers=th,
                          params={"class_name": world["cls"], "section": "A"})
    assert students.status_code == 200
    assert world["student_id"] in [s["student_id"] for s in students.json()]
    # Other class denied everywhere.
    assert client.get("/api/v1/teacher/students", headers=th,
                      params={"class_name": world["other_cls"]}).status_code == 403
    assert client.post("/api/v1/teacher/homework", headers=th, json={
        "class_name": world["other_cls"], "subject": "Math",
        "description": "No", "homework_date": YESTERDAY}).status_code == 403
    assert client.post("/api/v1/teacher/attendance", headers=th, json={
        "class_name": world["other_cls"], "section": "A", "date": YESTERDAY,
        "marks": []}).status_code == 403
    # Own subject marks OK, other subject denied.
    subjects = client.get("/api/v1/teacher/exams/subjects", headers=th).json()
    assert [s["subject"] for s in subjects] == ["Math"]
    r = client.post("/api/v1/teacher/exams/marks", headers=th, json={
        "exam_subject_id": world["subj_math"],
        "marks": [{"student_id": world["student_id"], "marks_obtained": 88}]})
    assert r.status_code == 200, r.text
    assert client.post("/api/v1/teacher/exams/marks", headers=th, json={
        "exam_subject_id": world["subj_sci"],
        "marks": [{"student_id": world["student_id"],
                   "marks_obtained": 50}]}).status_code == 403
    # Own payslip only.
    slips = client.get("/api/v1/teacher/payslips", headers=th).json()
    assert slips and slips[0]["net_pay"] == 50000
    # No money screens.
    assert client.get("/api/v1/teacher/fees", headers=th).status_code == 404


def test_student_and_parent_ownership_and_services(client, world):
    tokens = _portal_tokens(client, world)
    sh, ph = _th(tokens["student"]), _th(tokens["parent"])
    assert client.get("/api/v1/student/home", headers=sh).status_code == 200
    results = client.get("/api/v1/student/results", headers=sh).json()
    assert results and results[0]["subjects"][0]["marks_obtained"] == 88, (results, client.get("/api/v1/student/me", headers=sh).json(), world)
    services = client.get("/api/v1/student/services", headers=sh).json()
    assert services["transport"]["route"] == f"Route {S}"
    assert services["library"][0]["book"] == f"Book {S}"
    assert services["hostel"]["room_number"] == "101"
    # Parent: own child OK, other child / cross-school child 404.
    assert client.get(f"/api/v1/parent/children/{world['student_id']}",
                      headers=ph).status_code == 200
    for sid in (world["student2_id"], world["other_id"], world["student_b_id"]):
        assert client.get(f"/api/v1/parent/children/{sid}",
                          headers=ph).status_code == 404
        assert client.get(f"/api/v1/parent/children/{sid}/services",
                          headers=ph).status_code == 404
        assert client.get(f"/api/v1/parent/children/{sid}/results",
                          headers=ph).status_code == 404
    svc = client.get(f"/api/v1/parent/children/{world['student_id']}/services",
                     headers=ph).json()
    assert svc["transport"]["pickup_stop"] == "Stop1"
    assert svc["library"] and svc["hostel"]["bed_number"] == "B1"
    home = client.get("/api/v1/parent/home", headers=ph).json()
    assert [c["student_id"] for c in home["children"]] == [world["student_id"]]


def test_flow_homework_leave_notice_chat(client, world, db):
    tokens = _portal_tokens(client, world)
    th, sh, ph = (_th(tokens["teacher"]), _th(tokens["student"]),
                  _th(tokens["parent"]))
    admin = _h(world["users"]["admin"][1])
    # Homework: teacher assigns -> student submits -> teacher checks ->
    # parent sees status.
    r = client.post("/api/v1/teacher/homework", headers=th, json={
        "class_name": world["cls"], "section": "A", "subject": "Math",
        "title": "Ex 9", "description": "Do ex 9",
        "homework_date": YESTERDAY})
    assert r.status_code == 201, r.text
    hw_id = r.json()["id"]
    # Student cannot submit for another class entry / as another student.
    r = client.post("/api/v1/student/homework/submit", headers=sh, json={
        "homework_entry_id": hw_id, "student_id": world["student2_id"],
        "submission_text": "My work"})
    assert r.status_code == 201, r.text
    assert r.json()["student_id"] == world["student_id"]
    sub_id = r.json()["id"]
    r = client.post(f"/api/v1/teacher/homework-submissions/{sub_id}/evaluate",
                    headers=th, json={"status": "evaluated",
                                      "marks_obtained": 9, "total_marks": 10,
                                      "remarks": "Good"})
    assert r.status_code == 200, r.text
    rows = client.get(
        f"/api/v1/parent/children/{world['student_id']}/homework",
        headers=ph).json()
    mine = [x for x in rows if x["id"] == hw_id][0]
    assert mine["submission_status"] == "evaluated"
    assert mine["marks_obtained"] == 9
    # Leave: parent applies -> admin approves -> attendance Leave + notify.
    r = client.post("/api/v1/parent/leave", headers=ph, json={
        "student_id": world["student_id"], "start_date": YESTERDAY,
        "end_date": YESTERDAY, "reason": "Fever"})
    assert r.status_code == 201, r.text
    leave_id = r.json()["id"]
    assert client.post("/api/v1/parent/leave", headers=ph, json={
        "student_id": world["student2_id"], "start_date": YESTERDAY,
        "end_date": YESTERDAY, "reason": "No"}).status_code == 404
    r = client.post(f"/api/v1/leave-applications/{leave_id}/decision",
                    headers=admin, json={"decision": "Approved"})
    assert r.status_code == 200, r.text
    rec = (db.query(AttendanceRecord)
           .filter(AttendanceRecord.student_id == world["student_id"],
                   AttendanceRecord.attendance_date == YESTERDAY).first())
    assert rec is not None and rec.status == "Leave"
    notifs = client.get("/api/v1/parent/notifications", headers=ph).json()
    titles = [n["title"] for n in notifs]
    assert any("Leave approved" in t for t in titles), titles
    # Notices + read receipts.
    notices = client.get("/api/v1/parent/notices", headers=ph).json()
    titles = [n["title"] for n in notices]
    assert f"RS notice {S}" in titles
    assert f"RS other notice {S}" not in titles
    notice_id = [n for n in notices if n["title"] == f"RS notice {S}"][0]["id"]
    assert client.post(f"/api/v1/parent/notices/{notice_id}/read",
                       headers=ph).status_code == 200
    receipts = client.get(f"/api/v1/office-chat/notices/{notice_id}/read-receipts",
                          headers=admin).json()
    assert receipts["read_count"] >= 1
    assert any(r["reader_type"] == "parent" for r in receipts["readers"])
    # Chat parent <-> office with read receipts both ways.
    r = client.post("/api/v1/parent/chat/messages", headers=ph, json={
        "body": "Assalam o Alaikum, fee question",
        "student_id": world["student_id"]})
    assert r.status_code == 201, r.text
    thread_id = r.json()["thread"]["id"]
    assert client.post("/api/v1/parent/chat/messages", headers=ph, json={
        "body": "x", "student_id": world["student2_id"]}).status_code == 404
    threads = client.get("/api/v1/office-chat/threads", headers=admin).json()
    mine = [t for t in threads if t["id"] == thread_id][0]
    assert mine["unread_count"] == 1
    msgs = client.get(f"/api/v1/office-chat/threads/{thread_id}/messages",
                      headers=admin).json()
    assert msgs[0]["read_at"] is not None  # parent msg read by office
    r = client.post(f"/api/v1/office-chat/threads/{thread_id}/messages",
                    headers=admin, json={"body": "Wa alaikum assalam"})
    assert r.status_code == 201, r.text
    msgs = client.get(f"/api/v1/parent/chat/threads/{thread_id}/messages",
                      headers=ph).json()
    assert msgs[-1]["sender_type"] == "staff" and msgs[-1]["read_at"]
    # Cashier has no chat (matrix).
    assert client.get("/api/v1/office-chat/threads",
                      headers=_h(world["users"]["cashier"][1])).status_code == 403


def test_flow_fees_payment_absence_notify(client, world, db):
    tokens = _portal_tokens(client, world)
    th, ph = _th(tokens["teacher"]), _th(tokens["parent"])
    admin = _h(world["users"]["admin"][1])
    cashier = _h(world["users"]["cashier"][1])
    # Fee structure for the class, then generate -> parent notified.
    head = FeeHead(school_id=1, name=f"Tuition RS {S}", fee_type="Recurring",
                   default_amount=5000, is_active=True)
    db.add(head); db.commit(); db.refresh(head)
    structure = FeeStructure(school_id=1, class_name=world["cls"],
                             name=f"RS structure {S}",
                             effective_from="2026-01-01", is_active=True)
    db.add(structure); db.commit(); db.refresh(structure)
    db.add(FeeStructureItem(school_id=1, fee_structure_id=structure.id,
                            fee_head_id=head.id, amount=5000))
    db.commit()
    today = date.today()
    r = client.post("/api/v1/fee-generation/generate", headers=admin, json={
        "billing_year": today.year, "billing_month": today.month,
        "class_name": world["cls"]})
    assert r.status_code in (200, 201), r.text
    fee = (db.query(MonthlyFee)
           .filter(MonthlyFee.student_id == world["student_id"],
                   MonthlyFee.billing_year == today.year,
                   MonthlyFee.billing_month == today.month).first())
    assert fee is not None and fee.total_due >= 5000
    notifs = client.get("/api/v1/parent/notifications", headers=ph).json()
    assert any("Fee voucher ready" in n["title"] for n in notifs)
    # Office collection by cashier -> parent notified, balance drops.
    r = client.post("/api/v1/payments", headers=cashier, json={
        "student_id": world["student_id"], "amount": 5000,
        "payment_date": today.isoformat(), "payment_method": "Cash"})
    assert r.status_code == 201, r.text
    notifs = client.get("/api/v1/parent/notifications", headers=ph).json()
    assert any(n["title"] == "Payment received" for n in notifs)
    # Absence marked by teacher -> parent notified (dedupe on re-mark).
    absent_date = (date.today() - timedelta(days=2)).isoformat()
    for _ in range(2):
        r = client.post("/api/v1/teacher/attendance", headers=th, json={
            "class_name": world["cls"], "section": "A", "date": absent_date,
            "marks": [{"student_id": world["student_id"], "status": "Absent"}]})
        assert r.status_code == 200, r.text
    rows = (db.query(AppNotification)
            .filter(AppNotification.audience == "parent",
                    AppNotification.dedupe_key.like(
                        f"absent:{world['student_id']}:{absent_date}%")).all())
    assert len(rows) == 1


def test_admission_chain_credentials_welcome_voucher(client, world, db):
    admin = _h(world["users"]["admin"][1])
    cls = f"ClassAdm{S}"
    head = FeeHead(school_id=1, name=f"Tuition Adm {S}", fee_type="Recurring",
                   default_amount=4000, is_active=True)
    db.add(head); db.commit(); db.refresh(head)
    structure = FeeStructure(school_id=1, class_name=cls, name=f"Adm {S}",
                             effective_from="2026-01-01", is_active=True)
    db.add(structure); db.commit(); db.refresh(structure)
    db.add(FeeStructureItem(school_id=1, fee_structure_id=structure.id,
                            fee_head_id=head.id, amount=4000))
    app_row = AdmissionApplication(
        school_id=1, reference_code=f"ADM-RS-{S}", child_first_name="New",
        child_last_name="Child", class_applying_for=cls,
        guardian_name="Guardian", guardian_phone=_ADM_PHONE,
        status="Approved")
    db.add(app_row); db.commit(); db.refresh(app_row)
    r = client.post(f"/api/v1/admissions/{app_row.id}/convert", headers=admin,
                    json={"section": "A",
                          "admission_date": date.today().isoformat()})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["credentials"]["parent"]["created"] is True
    assert body["credentials"]["parent"]["pin"]
    assert body["credentials"]["student"]["created"] is True
    assert body["credentials"]["student"]["pin"]
    assert body["first_voucher"]["status"] == "created"
    assert body["first_voucher"]["total_due"] == 4000
    assert body["welcome_notice_id"]
    # Issued credentials actually sign in; parent sees only this child.
    r = client.post("/api/v1/parent/login", json={
        "phone": _ADM_PHONE, "pin": body["credentials"]["parent"]["pin"]})
    assert r.status_code == 200, r.text
    assert r.json()["must_change_pin"] is True
    r = client.post("/api/v1/parent/change-pin",
                    headers=_th(r.json()["access_token"]),
                    json={"current_pin": body["credentials"]["parent"]["pin"],
                          "new_pin": "112233", "confirm_pin": "112233"})
    assert r.status_code == 200, r.text
    ph = _th(r.json()["access_token"])
    children = client.get("/api/v1/parent/children", headers=ph).json()
    assert [c["student_id"] for c in children] == [body["student_id"]]
    assert children[0]["balance"] == 4000
    r = client.post("/api/v1/student/login", json={
        "username": body["credentials"]["student"]["username"],
        "pin": body["credentials"]["student"]["pin"]})
    assert r.status_code == 200, r.text
    # Re-convert is idempotent: no duplicate voucher/student.
    r = client.post(f"/api/v1/admissions/{app_row.id}/convert", headers=admin,
                    json={"section": "A"})
    assert r.status_code == 200 and r.json()["already_converted"] is True
    fees = (db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == body["student_id"]).all())
    assert len(fees) == 1


def test_teacher_marks_no_false_success(client, world):
    """Empty sheet / all-blank marks must never report saved
    (Fawadullah screenshot 2026-12-29: no students, 'Marks saved')."""
    tokens = _portal_tokens(client, world)
    th = _th(tokens["teacher"])
    for marks in ([], [{"student_id": world["student_id"],
                        "marks_obtained": None, "is_absent": False}]):
        r = client.post("/api/v1/teacher/exams/marks", headers=th, json={
            "exam_subject_id": world["subj_math"], "marks": marks})
        assert r.status_code == 422, r.text
    # Out-of-range marks rejected, absent accepted, reload shows both.
    assert client.post("/api/v1/teacher/exams/marks", headers=th, json={
        "exam_subject_id": world["subj_math"],
        "marks": [{"student_id": world["student_id"],
                   "marks_obtained": 101}]}).status_code == 422
    r = client.post("/api/v1/teacher/exams/marks", headers=th, json={
        "exam_subject_id": world["subj_math"],
        "marks": [{"student_id": world["student_id"],
                   "marks_obtained": None, "is_absent": True}]})
    assert r.status_code == 200 and r.json()["saved"] == 1, r.text
    sheet = client.get("/api/v1/teacher/exams/marks", headers=th,
                       params={"exam_subject_id": world["subj_math"]}).json()
    row = [s for s in sheet["students"]
           if s["student_id"] == world["student_id"]]
    assert row and row[0]["is_absent"] is True
