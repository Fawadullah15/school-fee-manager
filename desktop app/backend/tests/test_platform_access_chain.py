"""Connected access chain, isolated data only (2026-12-30):

Super Admin creates a school and gives School Admin access ->
that School Admin gives Teacher, Student and Parent logins ->
each login opens only its own module/data; ordinary school
admin is blocked from Platform Control (403); access counts in
the Super Admin school detail reflect the chain.
"""
import sys, uuid
from pathlib import Path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))
from backend.app.core.security import hash_pin
from backend.app.models.phase4c import StaffMember
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
PHONE = "0300" + str(int(S, 16) % 9000000 + 1000000)


def _token(resp):
    return resp.json().get("access_token") or resp.json().get("token")


def test_super_admin_to_school_to_portal_logins(client, db):
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    owner = User(name="Owner", username=f"chain_owner_{S}",
                 pin_hash=hash_pin("123456"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=True)
    db.add(owner)
    db.commit()
    login = client.post("/api/v1/auth/login",
                        json={"username": owner.username, "pin": "123456"})
    assert login.status_code == 200, login.text
    assert login.json()["user"]["is_super_admin"] is True
    h = {"Authorization": f"Bearer {_token(login)}"}

    # 1) Super Admin creates school + School Admin access.
    created = client.post("/api/v1/super-admin/schools", headers=h, json={
        "name": f"Chain School {S}", "plan": "Basic",
        "admin_name": "Chain Admin",
        "admin_username": f"chain_admin_{S}", "admin_pin": "654321"})
    assert created.status_code == 201, created.text
    sid = created.json()["id"]
    assert created.json()["access"] == {
        "school_admin": True, "admin_last_login_at": None,
        "teachers": 0, "students": 0, "parents": 0}

    # 2) School Admin signs in to school software only.
    alogin = client.post("/api/v1/auth/login", json={
        "username": f"chain_admin_{S}", "pin": "654321"})
    assert alogin.status_code == 200, alogin.text
    assert alogin.json()["user"]["is_super_admin"] is False
    ah = {"Authorization": f"Bearer {_token(alogin)}"}
    assert client.get("/api/v1/super-admin/overview",
                      headers=ah).status_code == 403
    changed = client.post("/api/v1/auth/change-pin", headers=ah, json={
        "current_pin": "654321", "new_pin": "112233",
        "confirm_pin": "112233"})
    assert changed.status_code == 200, changed.text
    ah = {"Authorization": f"Bearer {_token(changed) or _token(alogin)}"}

    # Records the School Admin manages inside this school only.
    staff = StaffMember(school_id=sid, name="Chain Teacher",
                        designation="Teacher")
    student = Student(school_id=sid, student_id=f"CH-{S}",
                      first_name="Chain", last_name="Student",
                      father_name="Chain Father", guardian_phone=PHONE,
                      class_name="Grade 1", section="A", status="Active",
                      admission_date="2026-12-30")
    db.add_all([staff, student])
    db.commit()
    db.refresh(staff)
    db.refresh(student)

    # 3) School Admin gives Teacher / Student / Parent logins.
    creds = {}
    for kind, target, extra in (
            ("staff", staff.id, {}),
            ("student", student.id, {}),
            ("parent", student.id, {"create_parent_for_student": True})):
        r = client.post("/api/v1/phase7a/credentials/generate", headers=ah,
                        json={"kind": kind, "target_id": target, **extra})
        assert r.status_code == 200, (kind, r.text)
        creds[kind] = r.json()
    assert creds["staff"]["login_path"] == "/teacher"
    assert creds["student"]["login_path"] == "/student"

    # 4) Each login opens only its own module.
    t = client.post("/api/v1/phase7a/teacher/login", json={
        "username": creds["staff"]["username"],
        "pin": creds["staff"]["pin"]})
    assert t.status_code == 200, t.text
    th = {"Authorization": f"Bearer {_token(t)}"}
    me = client.get("/api/v1/phase7a/teacher/me", headers=th)
    assert me.status_code == 200 and me.json()["school_id"] == sid
    assert client.get("/api/v1/super-admin/overview",
                      headers=th).status_code in (401, 403)

    st = client.post("/api/v1/phase7a/student/login", json={
        "username": creds["student"]["username"],
        "pin": creds["student"]["pin"]})
    assert st.status_code == 200, st.text
    sh = {"Authorization": f"Bearer {_token(st)}"}
    sme = client.get("/api/v1/phase7a/student/me", headers=sh)
    assert sme.status_code == 200 and sme.json()["school_id"] == sid
    assert client.get("/api/v1/phase7a/teacher/me",
                      headers=sh).status_code in (401, 403)

    pa = client.post("/api/v1/parent/login", json={
        "phone": PHONE, "pin": creds["parent"]["pin"]})
    assert pa.status_code == 200, pa.text
    ph = {"Authorization": f"Bearer {_token(pa)}"}
    # Issued PIN must be changed before parent data opens.
    assert client.get("/api/v1/parent/children",
                      headers=ph).status_code == 403
    pchanged = client.post("/api/v1/parent/change-pin", headers=ph, json={
        "current_pin": creds["parent"]["pin"], "new_pin": "445566",
        "confirm_pin": "445566"})
    assert pchanged.status_code == 200, pchanged.text
    ph = {"Authorization": f"Bearer {_token(pchanged) or _token(pa)}"}
    children = client.get("/api/v1/parent/children", headers=ph)
    assert children.status_code == 200, children.text
    assert client.get("/api/v1/super-admin/overview",
                      headers=ph).status_code in (401, 403)

    # 5) Super Admin detail shows the completed chain.
    detail = client.get(f"/api/v1/super-admin/schools/{sid}", headers=h)
    assert detail.status_code == 200, detail.text
    access = detail.json()["access"]
    assert access["school_admin"] is True
    assert access["teachers"] == 1
    assert access["students"] == 1
    assert access["parents"] == 1
