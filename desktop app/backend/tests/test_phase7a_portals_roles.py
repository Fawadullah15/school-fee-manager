"""Phase 7A tests: teacher/student portals, custom roles, auto credentials,
login log/report, IP allow/block.

Until integration mounts the router in api.py / registers models in
db/base.py, this module mounts it and creates its tables itself
(idempotent), proving the workstream standalone. Covers: credential
generation shown-once + regenerate invalidates old PIN, teacher scope
(assignment + timetable) for classes/homework/attendance, student own
fees/results/homework/notices/study-material, token-type separation,
cross-school isolation, role CRUD/assignment/permission check, login
lockout + log/report, IP filter default-off/block/allowlist.
"""
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase7a as m7
from backend.app.models.attendance_exams import (
    AttendanceRecord, ExamMark, ExamSubject, ExamTerm)
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import Notice, ParentAccount, ParentStudentLink
from backend.app.models.phase4c import StaffMember, TimetableEntry
from backend.app.models.phase5 import HomeworkEntry
from backend.app.models.phase6b import StudyMaterialEntry
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

_paths = {getattr(r, "path", "") for r in app.routes}
if "/api/v1/phase7a/teacher/login" not in _paths:
    from backend.app.api.v1.endpoints import phase7a as ep7
    app.include_router(ep7.router, prefix="/api/v1/phase7a")
Base.metadata.create_all(bind=engine, tables=[
    m7.TeacherAccount.__table__, m7.StudentAccount.__table__,
    m7.TeacherClassAssignment.__table__, m7.CustomRole.__table__,
    m7.UserCustomRole.__table__, m7.LoginAttemptLog.__table__,
    m7.IpFilterSetting.__table__, m7.IpAccessRule.__table__])

S = uuid.uuid4().hex[:8]
_W = {}
P = "/api/v1/phase7a"


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


def _th(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    school_b = School(name=f"P7A School B {S}", slug=f"p7a-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("cashier", "Cashier", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"P7A {key}", username=f"p7a_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True, school_id=sid)
        db.add(u); db.commit(); db.refresh(u); users[key] = (u.id, u.username)
    teacher = StaffMember(school_id=1, name=f"Ayesha Teacher {S}",
                          designation="Teacher", is_active=True)
    staff_b = StaffMember(school_id=school_b.id, name=f"B Teacher {S}",
                          designation="Teacher", is_active=True)
    db.add_all([teacher, staff_b]); db.commit(); db.refresh(teacher); db.refresh(staff_b)

    def mk_student(code, cls, sec, sid=1, phone="03001234567"):
        s = Student(school_id=sid, student_id=f"{code}-{S}", first_name=code,
                    last_name="Test", father_name="Father Test",
                    guardian_phone=phone, class_name=cls, section=sec,
                    admission_date="2026-04-01", status="Active")
        db.add(s); db.commit(); db.refresh(s); return s

    stu = mk_student("Ali", "Class 5", "A")
    stu2 = mk_student("Sara", "Class 5", "A", phone="03007654321")
    other = mk_student("Omar", "Class 6", "A", phone="03001112222")
    stu_b = mk_student("Bee", "Class 5", "A", sid=school_b.id, phone="03009998888")
    db.add_all([
        TimetableEntry(school_id=1, class_name="Class 5", section="A",
                       day_of_week="Monday", period_number=1, subject="Math",
                       teacher_name=teacher.name, start_time="08:00", end_time="08:45"),
        HomeworkEntry(school_id=1, class_name="Class 5", section="A", subject="Math",
                      title="Ex 1", description="Do ex 1", homework_date="2026-12-20",
                      is_published=True),
        HomeworkEntry(school_id=1, class_name="Class 6", section="A", subject="Math",
                      title="Other", description="Other class", homework_date="2026-12-20",
                      is_published=True),
        Notice(school_id=1, title=f"School notice {S}", body="Hello",
               audience="school", is_published=True),
        Notice(school_id=1, title=f"Class6 notice {S}", body="No",
               audience="class", class_name="Class 6", is_published=True),
        StudyMaterialEntry(school_id=1, class_name="Class 5", section="A",
                           subject="Math", title=f"Notes {S}", material_type="Notes",
                           is_parent_visible=True),
        StudyMaterialEntry(school_id=1, class_name="Class 5", section="A",
                           subject="Math", title=f"Hidden {S}", material_type="Notes",
                           is_parent_visible=False),
        MonthlyFee(school_id=1, student_id=stu.id, billing_year=2026, billing_month=12,
                   billing_period="December 2026", class_name="Class 5",
                   total_due=5000, paid_amount=2000, status="Partially Paid"),
    ])
    term = ExamTerm(school_id=1, name=f"First Term {S}", academic_year="2026")
    db.add(term); db.commit(); db.refresh(term)
    subj = ExamSubject(school_id=1, exam_term_id=term.id, class_name="Class 5",
                       section="A", name="Math", total_marks=100, pass_marks=40)
    db.add(subj); db.commit(); db.refresh(subj)
    db.add(ExamMark(school_id=1, exam_subject_id=subj.id, student_id=stu.id,
                    marks_obtained=85))
    db.commit()
    _W.update(users=users, school_b=school_b.id, teacher_id=teacher.id,
              staff_b_id=staff_b.id, student_id=stu.id, student2_id=stu2.id,
              other_id=other.id, student_b_id=stu_b.id)
    return _W


def _gen(client, world, kind, target_id, admin="admin", **kw):
    r = client.post(f"{P}/credentials/generate",
                    headers=_h(world["users"][admin][1]),
                    json={"kind": kind, "target_id": target_id, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def _login(client, kind, username, pin):
    return client.post(f"{P}/{kind}/login", json={"username": username, "pin": pin})


def _login_changed(client, kind, username, pin):
    """Issued PINs force a first-login change (Phase 2): do it for real
    and return the fresh token."""
    r = _login(client, kind, username, pin)
    assert r.status_code == 200, r.text
    assert r.json()["must_change_pin"] is True
    r = client.post(f"{P}/{kind}/change-pin",
                    headers=_th(r.json()["access_token"]),
                    json={"current_pin": pin, "new_pin": "112233",
                          "confirm_pin": "112233"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def test_teacher_credential_scope_homework_attendance(client, world, db):
    cred = _gen(client, world, "staff", world["teacher_id"])
    assert cred["pin"] and cred["login_path"] == "/teacher"
    # PIN shown once: account list never carries it.
    rows = client.get(f"{P}/teacher-accounts",
                      headers=_h(world["users"]["admin"][1])).json()
    mine = [r for r in rows if r["id"] == cred["account_id"]][0]
    assert "pin" not in mine and "pin_hash" not in mine
    # Viewer cannot generate credentials.
    r = client.post(f"{P}/credentials/generate",
                    headers=_h(world["users"]["viewer"][1]),
                    json={"kind": "staff", "target_id": world["teacher_id"]})
    assert r.status_code == 403

    world["teacher_token"] = _login_changed(
        client, "teacher", cred["username"], cred["pin"])
    th = _th(world["teacher_token"])
    classes = client.get(f"{P}/teacher/classes", headers=th).json()
    assert [(c["class_name"], c["section"]) for c in classes] == [("Class 5", "A")]
    assert classes[0]["student_count"] >= 2 and "timetable" in classes[0]["sources"]
    tt = client.get(f"{P}/teacher/timetable", headers=th).json()
    assert len(tt) == 1 and tt[0]["subject"] == "Math"
    hw = client.get(f"{P}/teacher/homework", headers=th).json()
    assert hw and all(h["class_name"] == "Class 5" for h in hw)

    # Explicit assignment widens scope; duplicate blocked.
    ah = _h(world["users"]["admin"][1])
    r = client.post(f"{P}/teacher-assignments", headers=ah, json={
        "teacher_account_id": cred["account_id"], "class_name": "Class 6",
        "section": "A", "subject": "Science", "is_class_teacher": True})
    assert r.status_code == 201, r.text
    r2 = client.post(f"{P}/teacher-assignments", headers=ah, json={
        "teacher_account_id": cred["account_id"], "class_name": "Class 6",
        "section": "A", "subject": "Science"})
    assert r2.status_code == 409
    classes = client.get(f"{P}/teacher/classes", headers=th).json()
    assert {c["class_name"] for c in classes} == {"Class 5", "Class 6"}

    # Attendance: own class roster + mark; unassigned class forbidden.
    roster = client.get(f"{P}/teacher/attendance", headers=th, params={
        "class_name": "Class 5", "section": "A", "date": "2026-12-21"})
    assert roster.status_code == 200, roster.text
    ids = [s["student_id"] for s in roster.json()["students"]]
    assert world["student_id"] in ids
    r = client.post(f"{P}/teacher/attendance", headers=th, json={
        "class_name": "Class 5", "section": "A", "date": "2026-12-21",
        "marks": [{"student_id": world["student_id"], "status": "Present"},
                  {"student_id": world["student2_id"], "status": "Absent"}]})
    assert r.status_code == 200 and r.json()["saved"] == 2
    rec = (db.query(AttendanceRecord)
           .filter(AttendanceRecord.student_id == world["student_id"],
                   AttendanceRecord.attendance_date == "2026-12-21").first())
    assert rec.status == "Present" and rec.marked_by
    r = client.get(f"{P}/teacher/attendance", headers=th, params={
        "class_name": "Class 9", "section": "A", "date": "2026-12-21"})
    assert r.status_code == 403
    # Whole-class (no section) marking by a section teacher is refused.
    r = client.post(f"{P}/teacher/attendance", headers=th, json={
        "class_name": "Class 5", "date": "2026-12-21",
        "marks": [{"student_id": world["student_id"], "status": "Present"}]})
    assert r.status_code == 403
    # Homework create own vs other class.
    r = client.post(f"{P}/teacher/homework", headers=th, json={
        "class_name": "Class 5", "section": "A", "subject": "Math",
        "description": "Revise ch 2", "homework_date": "2026-12-21"})
    assert r.status_code == 201, r.text
    r = client.post(f"{P}/teacher/homework", headers=th, json={
        "class_name": "Class 9", "section": "A", "subject": "Math",
        "description": "Nope", "homework_date": "2026-12-21"})
    assert r.status_code == 403
    world["teacher_cred"] = {**cred, "pin": "112233"}  # changed at first login


def test_student_portal_own_data_only(client, world):
    cred = _gen(client, world, "student", world["student_id"])
    world["student_token"] = _login_changed(
        client, "student", cred["username"], cred["pin"])
    sh = _th(world["student_token"])
    me = client.get(f"{P}/student/me", headers=sh).json()
    assert me["student_id"] == world["student_id"] and me["fee_balance"] == 3000
    fees = client.get(f"{P}/student/fees", headers=sh).json()
    assert fees["balance"] == 3000 and fees["fees"][0]["status"] == "Partially Paid"
    results = client.get(f"{P}/student/results", headers=sh).json()
    assert results[0]["subjects"][0]["marks_obtained"] == 85
    hw = client.get(f"{P}/student/homework", headers=sh).json()
    assert hw and all(h["class_name"] == "Class 5" for h in hw)
    notices = client.get(f"{P}/student/notices", headers=sh).json()
    titles = [n["title"] for n in notices]
    assert f"School notice {S}" in titles and f"Class6 notice {S}" not in titles
    material = client.get(f"{P}/student/study-material", headers=sh).json()
    mtitles = [m["title"] for m in material]
    assert f"Notes {S}" in mtitles and f"Hidden {S}" not in mtitles
    world["student_cred"] = cred


def test_token_type_separation_and_tenant_isolation(client, world):
    th, sh = _th(world["teacher_token"]), _th(world["student_token"])
    staff_h = _h(world["users"]["admin"][1])
    # Portal tokens cannot enter each other or staff endpoints.
    assert client.get(f"{P}/student/me", headers=th).status_code == 401
    assert client.get(f"{P}/teacher/me", headers=sh).status_code == 401
    assert client.get(f"{P}/permissions/me", headers=th).status_code == 403
    # Staff token cannot enter portals.
    assert client.get(f"{P}/teacher/me", headers=staff_h).status_code == 401
    assert client.get(f"{P}/student/me", headers=staff_h).status_code == 401
    # Parent-typed token cannot enter either.
    parent_tok = create_access_token({"sub": "parent:1", "typ": "parent", "school_id": 1})
    assert client.get(f"{P}/teacher/me", headers=_th(parent_tok)).status_code == 401
    # School B admin sees none of school A's accounts and cannot touch them.
    bh = _h(world["users"]["admin_b"][1])
    assert client.get(f"{P}/teacher-accounts", headers=bh).json() == []
    assert client.get(f"{P}/student-accounts", headers=bh).json() == []
    tid = world["teacher_cred"]["account_id"]
    assert client.patch(f"{P}/teacher-accounts/{tid}", headers=bh,
                        json={"is_active": False}).status_code == 404
    # B admin cannot generate credentials for A's staff/student.
    for kind, target in [("staff", world["teacher_id"]),
                         ("student", world["student_id"])]:
        r = client.post(f"{P}/credentials/generate", headers=bh,
                        json={"kind": kind, "target_id": target})
        assert r.status_code == 404


def test_regenerate_invalidates_old_pin_and_parent_credentials(client, world, db):
    old = world["student_cred"]
    new = _gen(client, world, "student", world["student_id"])
    assert new["username"] == old["username"]
    if new["pin"] != old["pin"]:
        assert _login(client, "student", old["username"], old["pin"]).status_code == 401
    assert _login(client, "student", new["username"], new["pin"]).status_code == 200
    world["student_cred"] = new
    # Parent: create from student guardian phone, linked, login identifier=phone.
    cred = _gen(client, world, "parent", world["student2_id"],
                create_parent_for_student=True)
    assert cred["username"] == "03007654321" and cred["login_path"] == "/parent"
    parent = db.query(ParentAccount).filter(ParentAccount.id == cred["account_id"]).first()
    assert parent.school_id == 1
    link = (db.query(ParentStudentLink)
            .filter(ParentStudentLink.parent_account_id == parent.id,
                    ParentStudentLink.student_id == world["student2_id"]).first())
    assert link is not None
    # Staff-user PIN reset.
    cred = _gen(client, world, "staff_user", world["users"]["cashier"][0])
    assert cred["username"] == world["users"]["cashier"][1] and cred["pin"]


def test_custom_roles_assignment_and_permission_check(client, world):
    ah = _h(world["users"]["admin"][1])
    vh = _h(world["users"]["viewer"][1])
    # Viewer baseline: view yes, collect no.
    r = client.get(f"{P}/permissions/check", headers=vh,
                   params={"permission": "fees.collect"})
    assert r.json()["allowed"] is False
    r = client.post(f"{P}/roles", headers=ah, json={
        "name": f"Fee Helper {S}", "description": "Collect fees",
        "permissions": ["fees.collect", "reports.view"]})
    assert r.status_code == 201, r.text
    role = r.json()
    assert client.post(f"{P}/roles", headers=ah, json={
        "name": f"Fee Helper {S}", "permissions": []}).status_code == 409
    assert client.post(f"{P}/roles", headers=ah, json={
        "name": f"Bad {S}", "permissions": ["nope.nope"]}).status_code == 422
    # Non-admin cannot manage roles.
    assert client.post(f"{P}/roles", headers=vh, json={
        "name": f"X {S}", "permissions": []}).status_code == 403
    viewer_id = world["users"]["viewer"][0]
    r = client.post(f"{P}/roles/{role['id']}/assign", headers=ah,
                    json={"user_id": viewer_id})
    assert r.status_code == 201, r.text
    assert client.post(f"{P}/roles/{role['id']}/assign", headers=ah,
                       json={"user_id": viewer_id}).status_code == 409
    r = client.get(f"{P}/permissions/check", headers=vh,
                   params={"permission": "fees.collect"})
    assert r.json()["allowed"] is True
    me = client.get(f"{P}/permissions/me", headers=vh).json()
    assert f"Fee Helper {S}" in me["custom_roles"]
    assert "fees.collect" in me["permissions"]
    # Cross-school: B admin cannot assign A's role or A's user.
    bh = _h(world["users"]["admin_b"][1])
    assert client.post(f"{P}/roles/{role['id']}/assign", headers=bh,
                       json={"user_id": viewer_id}).status_code == 404
    assert client.get(f"{P}/roles", headers=bh).json() == []
    # Unassign removes the grant; delete cleans up.
    r = client.delete(f"{P}/roles/{role['id']}/assign/{viewer_id}", headers=ah)
    assert r.status_code == 200
    r = client.get(f"{P}/permissions/check", headers=vh,
                   params={"permission": "fees.collect"})
    assert r.json()["allowed"] is False
    assert client.delete(f"{P}/roles/{role['id']}", headers=ah).status_code == 200


def test_login_lockout_log_and_report(client, world):
    cred = _gen(client, world, "student", world["other_id"])
    for _ in range(5):
        assert _login(client, "student", cred["username"], "000000").status_code in (401,)
    # Locked: even the correct PIN is refused until reset/regenerate.
    assert _login(client, "student", cred["username"], cred["pin"]).status_code == 401
    cred2 = _gen(client, world, "student", world["other_id"])
    assert _login(client, "student", cred2["username"], cred2["pin"]).status_code == 200
    ah = _h(world["users"]["admin"][1])
    rows = client.get(f"{P}/login-attempts", headers=ah,
                      params={"actor_type": "student", "limit": 50}).json()
    mine = [r for r in rows if r["identifier"] == cred["username"]]
    assert any(not r["success"] for r in mine) and any(r["success"] for r in mine)
    assert all(r["school_id"] == 1 for r in mine)
    summary = client.get(f"{P}/login-attempts/summary", headers=ah).json()
    assert summary["total"] >= len(mine) and summary["failed"] >= 5
    assert "student" in summary["by_actor_type"]
    # School B report does not contain school A attempts.
    bh = _h(world["users"]["admin_b"][1])
    brows = client.get(f"{P}/login-attempts", headers=bh).json()
    assert all(r["identifier"] != cred["username"] for r in brows)


def test_ip_filter_default_off_block_and_allowlist(client, world, db):
    from backend.app.api.v1.endpoints.phase7a import check_ip_allowed
    ah = _h(world["users"]["admin"][1])
    state = client.get(f"{P}/ip-filter", headers=ah).json()
    assert state["enabled"] is False  # default OFF
    assert check_ip_allowed(db, 1, "203.0.113.9") == (True, "filter_off")
    # Invalid CIDR rejected.
    assert client.post(f"{P}/ip-filter/rules", headers=ah, json={
        "list_type": "block", "cidr": "not-an-ip"}).status_code == 422
    r = client.post(f"{P}/ip-filter/rules", headers=ah, json={
        "list_type": "block", "cidr": "203.0.113.0/24", "note": "test"})
    assert r.status_code == 201, r.text
    block_id = r.json()["id"]
    # Still off -> allowed despite block rule.
    chk = client.post(f"{P}/ip-filter/check", headers=ah,
                      json={"ip_address": "203.0.113.9"}).json()
    assert chk["allowed"] is True
    client.put(f"{P}/ip-filter", headers=ah,
               json={"enabled": True, "mode": "blocklist"})
    chk = client.post(f"{P}/ip-filter/check", headers=ah,
                      json={"ip_address": "203.0.113.9"}).json()
    assert chk["allowed"] is False and chk["reason"] == "ip_blocked"
    chk = client.post(f"{P}/ip-filter/check", headers=ah,
                      json={"ip_address": "198.51.100.4"}).json()
    assert chk["allowed"] is True
    # Login enforcement with a real client IP (fake request object).
    from backend.app.api.v1.endpoints.phase7a import PortalLoginRequest, teacher_login
    cred = world["teacher_cred"]
    fake = SimpleNamespace(client=SimpleNamespace(host="203.0.113.9"),
                           headers={"user-agent": "pytest"})
    with pytest.raises(Exception) as exc:
        teacher_login(PortalLoginRequest(username=cred["username"], pin=cred["pin"]),
                      fake, db)
    assert getattr(exc.value, "status_code", None) == 403
    # Allowlist: no allow rules yet = permissive (no self-lockout);
    # once an allow rule exists, unlisted IPs are denied, block still wins.
    client.put(f"{P}/ip-filter", headers=ah,
               json={"enabled": True, "mode": "allowlist"})
    assert check_ip_allowed(db, 1, "198.51.100.4")[0] is True
    r = client.post(f"{P}/ip-filter/rules", headers=ah, json={
        "list_type": "allow", "cidr": "198.51.100.0/24"})
    assert r.status_code == 201
    allow_id = r.json()["id"]
    assert check_ip_allowed(db, 1, "198.51.100.4") == (True, "ok")
    assert check_ip_allowed(db, 1, "192.0.2.7") == (False, "ip_not_allowlisted")
    assert check_ip_allowed(db, 1, "203.0.113.9") == (False, "ip_blocked")
    # Other school unaffected.
    assert check_ip_allowed(db, world["school_b"], "203.0.113.9")[0] is True
    # Cleanup: back to OFF so later suites/logins are unaffected.
    client.delete(f"{P}/ip-filter/rules/{block_id}", headers=ah)
    client.delete(f"{P}/ip-filter/rules/{allow_id}", headers=ah)
    client.put(f"{P}/ip-filter", headers=ah,
               json={"enabled": False, "mode": "blocklist"})
    assert client.get(f"{P}/ip-filter", headers=ah).json()["enabled"] is False
