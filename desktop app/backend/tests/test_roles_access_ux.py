"""Roles & Access UX regressions (Worker E).

Proves the exact flows the /roles page drives: issue teacher / student /
parent credentials and sign into each portal with them, reset PIN (old
PIN fails, new works), disable (sign-in fails) / enable, parent account
list + disable, and class-wise bulk issue (safe default: only people
without a login; parents de-duplicated by guardian phone; explicit
reset-all invalidates old PINs).
"""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase7a as m7
from backend.app.models.phase4c import StaffMember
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
_D = str(int(uuid.uuid4().hex[:8], 16))[-7:].zfill(7)
PHONE_TEACHER = f"0301{_D}"
PHONE_SIB = f"0302{_D}"
PHONE_SOLO = f"0303{_D}"
CLS = f"RolesUX {S}"
P = "/api/v1/phase7a"
_W = {}


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(name="RolesUX Admin", username=f"rolesux_admin_{S}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1)
    teacher = StaffMember(school_id=1, name=f"Bilal Teacher {S}",
                          designation="Teacher", phone=PHONE_TEACHER,
                          is_active=True)
    db.add_all([admin, teacher])
    db.commit()
    db.refresh(admin)
    db.refresh(teacher)

    def mk(code, phone):
        s = Student(school_id=1, student_id=f"{code}-{S}", first_name=code,
                    last_name="RolesUX", father_name="Father RolesUX",
                    guardian_phone=phone, class_name=CLS, section="A",
                    admission_date="2026-04-01", status="Active")
        db.add(s)
        db.commit()
        db.refresh(s)
        return s

    # Two siblings share a guardian phone; one other family; one bad phone.
    sib1 = mk("SibOne", PHONE_SIB)
    sib2 = mk("SibTwo", PHONE_SIB)
    solo = mk("Solo", PHONE_SOLO)
    nophone = mk("NoPhone", "123")
    _W.update(admin=admin.username, teacher_id=teacher.id,
              sib1=sib1.id, sib2=sib2.id, solo=solo.id,
              nophone=nophone.id)
    return _W


def _gen(client, world, kind, target_id, **kw):
    r = client.post(f"{P}/credentials/generate", headers=_h(world["admin"]),
                    json={"kind": kind, "target_id": target_id, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_issued_logins_sign_into_each_portal(client, world):
    t = _gen(client, world, "staff", world["teacher_id"])
    r = client.post(f"{P}/teacher/login",
                    json={"username": t["username"], "pin": t["pin"]})
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]

    s = _gen(client, world, "student", world["solo"])
    r = client.post(f"{P}/student/login",
                    json={"username": s["username"], "pin": s["pin"]})
    assert r.status_code == 200, r.text

    p = _gen(client, world, "parent", world["solo"],
             create_parent_for_student=True)
    assert p["username"] == PHONE_SOLO and p["login_path"] == "/parent"
    r = client.post("/api/v1/parent-portal/login",
                    json={"phone": p["username"], "pin": p["pin"]})
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]


def test_reset_pin_old_fails_new_works(client, world):
    first = _gen(client, world, "student", world["sib1"])
    second = _gen(client, world, "student", world["sib1"])
    assert first["username"] == second["username"]
    r = client.post(f"{P}/student/login",
                    json={"username": first["username"], "pin": first["pin"]})
    assert r.status_code == 401, r.text
    r = client.post(f"{P}/student/login",
                    json={"username": second["username"], "pin": second["pin"]})
    assert r.status_code == 200, r.text


def test_disabled_teacher_and_parent_cannot_sign_in(client, world):
    t = _gen(client, world, "staff", world["teacher_id"])
    r = client.patch(f"{P}/teacher-accounts/{t['account_id']}",
                     headers=_h(world["admin"]), json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False
    assert r.json()["phone"] == PHONE_TEACHER
    r = client.post(f"{P}/teacher/login",
                    json={"username": t["username"], "pin": t["pin"]})
    assert r.status_code == 403, r.text
    client.patch(f"{P}/teacher-accounts/{t['account_id']}",
                 headers=_h(world["admin"]), json={"is_active": True})
    r = client.post(f"{P}/teacher/login",
                    json={"username": t["username"], "pin": t["pin"]})
    assert r.status_code == 200, r.text

    p = _gen(client, world, "parent", world["solo"],
             create_parent_for_student=True)
    r = client.get(f"{P}/parent-accounts", headers=_h(world["admin"]))
    assert r.status_code == 200, r.text
    mine = [a for a in r.json() if a["id"] == p["account_id"]]
    assert mine and mine[0]["children"], r.text
    assert mine[0]["children"][0]["class_name"] == CLS
    r = client.patch(f"{P}/parent-accounts/{p['account_id']}",
                     headers=_h(world["admin"]), json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False
    r = client.post("/api/v1/parent-portal/login",
                    json={"phone": p["username"], "pin": p["pin"]})
    assert r.status_code in (401, 403), r.text
    client.patch(f"{P}/parent-accounts/{p['account_id']}",
                 headers=_h(world["admin"]), json={"is_active": True})
    r = client.post("/api/v1/parent-portal/login",
                    json={"phone": p["username"], "pin": p["pin"]})
    assert r.status_code == 200, r.text


def test_bulk_student_safe_default_then_reset_all(client, world):
    body = {"kind": "student", "class_name": CLS, "section": "A",
            "only_without_account": True}
    r = client.post(f"{P}/credentials/bulk", headers=_h(world["admin"]),
                    json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    # sib2 + nophone have no login yet (solo/sib1 issued above).
    assert data["issued"] == 2, data
    assert len(data["skipped"]) == 2
    slip = data["slips"][0]
    r = client.post(f"{P}/student/login",
                    json={"username": slip["username"], "pin": slip["pin"]})
    assert r.status_code == 200, r.text
    # Safe default again: nobody new, nobody reset.
    r = client.post(f"{P}/credentials/bulk", headers=_h(world["admin"]),
                    json=body)
    assert r.json()["issued"] == 0 and len(r.json()["skipped"]) == 4
    r = client.post(f"{P}/student/login",
                    json={"username": slip["username"], "pin": slip["pin"]})
    assert r.status_code == 200, r.text
    # Explicit reset-all: fresh PINs, old PIN dies.
    r = client.post(f"{P}/credentials/bulk", headers=_h(world["admin"]),
                    json={**body, "only_without_account": False})
    assert r.json()["issued"] == 4, r.text
    r = client.post(f"{P}/student/login",
                    json={"username": slip["username"], "pin": slip["pin"]})
    assert r.status_code == 401, r.text


def test_bulk_parent_dedupes_siblings_and_skips_bad_phone(client, world):
    body = {"kind": "parent", "class_name": CLS, "section": "A",
            "only_without_account": True}
    r = client.post(f"{P}/credentials/bulk", headers=_h(world["admin"]),
                    json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    # Siblings share one slip; solo's parent already exists; bad phone skipped.
    assert data["issued"] == 1, data
    slip = data["slips"][0]
    assert slip["username"] == PHONE_SIB
    assert "SibOne" in slip["detail"] and "SibTwo" in slip["detail"]
    reasons = " ".join(x["reason"] for x in data["skipped"])
    assert "already has a login" in reasons
    assert "guardian phone" in reasons
    r = client.post("/api/v1/parent-portal/login",
                    json={"phone": slip["username"], "pin": slip["pin"]})
    assert r.status_code == 200, r.text
    assert r.json()["must_change_pin"] is True
    r = client.post("/api/v1/parent/change-pin",
                    headers={"Authorization": f"Bearer {r.json()['access_token']}"},
                    json={"current_pin": slip["pin"], "new_pin": "112233",
                          "confirm_pin": "112233"})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    r = client.get("/api/v1/parent-portal/children",
                   headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert len(r.json()) == 2, r.text


def test_bulk_validation_errors_are_plain(client, world):
    r = client.post(f"{P}/credentials/bulk", headers=_h(world["admin"]),
                    json={"kind": "staff", "class_name": CLS})
    assert r.status_code == 422
    r = client.post(f"{P}/credentials/bulk", headers=_h(world["admin"]),
                    json={"kind": "student", "class_name": f"Nope {S}"})
    assert r.status_code == 404
    assert "No active students" in r.json()["detail"]
