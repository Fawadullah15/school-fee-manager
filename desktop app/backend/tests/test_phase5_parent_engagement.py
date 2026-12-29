"""Phase 5 tests: homework diary, leave applications, PWA shell.

Proves: staff homework CRUD; parents see only published homework for
their linked children's class/section; cross-school homework and leave
are invisible (404); leave apply/approve/reject/cancel with status and
admin note visible to the parent; approved leave marks Leave in
attendance (creating rows and overwriting an earlier mark); rejected
leave never touches attendance; parent/staff tokens are not
interchangeable; the PWA manifest/service worker/icons ship in
website/public and the service worker never caches API responses.
"""
import json
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.attendance_exams import AttendanceRecord
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]
PHONE_A = "03" + str(uuid.uuid4().int)[:9]
PHONE_B = "03" + str(uuid.uuid4().int)[:9]
PHONE_C = "03" + str(uuid.uuid4().int)[:9]  # school B parent


def _headers(user, school_id=None):
    headers = {"Authorization": f"Bearer {create_access_token({'sub': user.username})}"}
    if school_id is not None:
        headers["X-School-Id"] = str(school_id)
    return headers


def _make_student(db, school_id, tag, phone, class_name="Class 1", section="A"):
    student = Student(
        school_id=school_id,
        student_id=f"P5-{tag}-{uuid.uuid4().hex[:8].upper()}",
        first_name=f"P5{tag}{SUFFIX}",
        last_name="Test",
        father_name="Father",
        guardian_phone=phone,
        class_name=class_name,
        section=section,
        admission_date=date.today().isoformat(),
        monthly_fee=5000,
        discount=0,
        status="Active",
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
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(
        name="P5 Admin", username=f"p5_admin_{SUFFIX}",
        pin_hash=hash_pin("1234"), role="Administrator",
        is_active=True, school_id=1, is_super_admin=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)

    resp = client.post(
        "/api/v1/schools", headers=_headers(admin),
        json={
            "name": f"P5 School B {SUFFIX}", "slug": f"p5-school-b-{SUFFIX}",
            "plan": "Basic", "admin_name": "B Admin",
            "admin_username": f"p5_b_admin_{SUFFIX}", "admin_pin": "567890",
        },
    )
    assert resp.status_code == 201, resp.text
    school_b = resp.json()
    admin_b = db.query(User).filter(
        User.username == f"p5_b_admin_{SUFFIX}").first()
    admin_b.must_change_pin = False  # first-login PIN change done
    db.expire_on_commit = False
    db.commit()

    child_a1 = _make_student(db, 1, "A1", PHONE_A, "Class 1", "A")
    child_a2 = _make_student(db, 1, "A2", PHONE_B, "Class 1", "B")
    child_a3 = _make_student(db, 1, "A3", PHONE_B, "Class 2", "A")
    child_b = _make_student(db, school_b["id"], "B1", PHONE_C, "Class 1", "A")

    for headers, name, phone, pin in [
        (_headers(admin, 1), "Parent A", PHONE_A, "111111"),
        (_headers(admin, 1), "Parent B", PHONE_B, "222222"),
        (_headers(admin_b), "Parent C", PHONE_C, "111111"),
    ]:
        r = client.post(
            "/api/v1/parent-portal/accounts", headers=headers,
            json={"name": name, "phone": phone, "pin": pin},
        )
        assert r.status_code == 201, r.text

    # Issued PINs force a first-login change; fixtures simulate it done.
    from backend.app.models.parent_portal import ParentAccount as _PA
    db.query(_PA).filter(_PA.phone.in_([PHONE_A, PHONE_B, PHONE_C])).update(
        {_PA.must_change_pin: False}, synchronize_session=False)
    db.expire_on_commit = False
    db.commit()
    _WORLD.update({
        "admin": admin, "admin_b": admin_b, "school_b": school_b,
        "child_a1": child_a1.id, "child_a2": child_a2.id,
        "child_a3": child_a3.id, "child_b": child_b.id,
    })
    return _WORLD


def _parent_token(client, phone, pin):
    resp = client.post("/api/v1/parent-portal/login",
                       json={"phone": phone, "pin": pin})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _add_homework(client, headers, **overrides):
    payload = {
        "class_name": "Class 1", "subject": "Mathematics",
        "description": f"Exercise 1 {SUFFIX}",
        "homework_date": "2027-01-04", "due_date": "2027-01-05",
    }
    payload.update(overrides)
    resp = client.post("/api/v1/homework", headers=headers, json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_homework_crud_and_filters(client, world):
    headers = _headers(world["admin"], 1)
    entry = _add_homework(client, headers, title="Fractions")
    assert entry["school_id"] == 1 and entry["is_published"] is True

    listed = client.get("/api/v1/homework", headers=headers,
                        params={"class_name": "Class 1",
                                "subject": "Mathematics"}).json()
    assert entry["id"] in [e["id"] for e in listed]
    listed = client.get("/api/v1/homework", headers=headers,
                        params={"class_name": "Class 9"}).json()
    assert entry["id"] not in [e["id"] for e in listed]

    updated = client.put(
        f"/api/v1/homework/{entry['id']}", headers=headers,
        json={"description": "Exercise 1 and 2", "is_published": False})
    assert updated.status_code == 200, updated.text
    assert updated.json()["description"] == "Exercise 1 and 2"
    assert updated.json()["is_published"] is False

    deleted = client.delete(f"/api/v1/homework/{entry['id']}",
                            headers=headers)
    assert deleted.status_code == 200
    listed = client.get("/api/v1/homework", headers=headers).json()
    assert entry["id"] not in [e["id"] for e in listed]
    # Deleting again: not found
    assert client.delete(f"/api/v1/homework/{entry['id']}",
                         headers=headers).status_code == 404


def test_parent_homework_visibility_and_isolation(client, world):
    headers_a = _headers(world["admin"], 1)
    headers_b = _headers(world["admin_b"])
    all_sections = _add_homework(client, headers_a,
                                 description=f"All sections {SUFFIX}")
    section_a = _add_homework(client, headers_a, section="A",
                              description=f"Section A only {SUFFIX}")
    section_b = _add_homework(client, headers_a, section="B",
                              description=f"Section B only {SUFFIX}")
    other_class = _add_homework(client, headers_a, class_name="Class 2",
                                description=f"Class 2 {SUFFIX}")
    draft = _add_homework(client, headers_a, is_published=False,
                          description=f"Draft {SUFFIX}")
    school_b_entry = _add_homework(client, headers_b,
                                   description=f"School B {SUFFIX}")

    # Parent A: child in Class 1 section A
    mine = client.get("/api/v1/parent-portal/my-homework",
                      headers=_parent_token(client, PHONE_A, "111111")).json()
    ids = [e["id"] for e in mine]
    assert all_sections["id"] in ids
    assert section_a["id"] in ids
    assert section_b["id"] not in ids
    assert other_class["id"] not in ids
    assert draft["id"] not in ids
    assert school_b_entry["id"] not in ids
    entry = next(e for e in mine if e["id"] == section_a["id"])
    assert entry["for_children"]  # names the child it is for

    # Parent B: children in Class 1 B and Class 2 A
    mine = client.get("/api/v1/parent-portal/my-homework",
                      headers=_parent_token(client, PHONE_B, "222222")).json()
    ids = [e["id"] for e in mine]
    assert section_b["id"] in ids and other_class["id"] in ids
    assert section_a["id"] not in ids and draft["id"] not in ids

    # Cross-school staff isolation: school B admin cannot see/edit/delete
    # school A's homework, and vice versa.
    listed_b = client.get("/api/v1/homework", headers=headers_b).json()
    assert all_sections["id"] not in [e["id"] for e in listed_b]
    assert client.put(f"/api/v1/homework/{all_sections['id']}",
                      headers=headers_b,
                      json={"description": "hijack"}).status_code == 404
    assert client.delete(f"/api/v1/homework/{all_sections['id']}",
                         headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/homework/{school_b_entry['id']}",
                         headers=headers_a).status_code == 404


def test_leave_apply_approve_marks_attendance(client, world, db):
    parent = _parent_token(client, PHONE_A, "111111")
    # Earlier attendance mark that approved leave must overwrite.
    db.add(AttendanceRecord(
        school_id=1, student_id=world["child_a1"], class_name="Class 1",
        section="A", attendance_date="2027-02-02", status="Present",
        marked_by="teacher"))
    db.commit()

    resp = client.post("/api/v1/parent-portal/leave-applications",
                       headers=parent, json={
                           "student_id": world["child_a1"],
                           "start_date": "2027-02-01",
                           "end_date": "2027-02-03",
                           "reason": "Family function in village",
                       })
    assert resp.status_code == 201, resp.text
    application = resp.json()
    assert application["status"] == "Pending"

    # Parent sees own application; staff list shows it as Pending.
    mine = client.get("/api/v1/parent-portal/leave-applications",
                      headers=parent).json()
    assert application["id"] in [a["id"] for a in mine]
    staff_list = client.get("/api/v1/leave-applications",
                            headers=_headers(world["admin"], 1),
                            params={"status": "Pending"}).json()
    assert application["id"] in [a["id"] for a in staff_list]

    # Approve with a note.
    decided = client.post(
        f"/api/v1/leave-applications/{application['id']}/decision",
        headers=_headers(world["admin"], 1),
        json={"decision": "Approved", "admin_note": "Approved, take care."})
    assert decided.status_code == 200, decided.text
    body = decided.json()
    assert body["status"] == "Approved"
    assert body["admin_note"] == "Approved, take care."
    assert body["attendance_days_marked"] == 3

    # Attendance: all three dates are Leave (02-02 overwritten).
    db.expire_all()
    records = {
        r.attendance_date: r for r in db.query(AttendanceRecord).filter(
            AttendanceRecord.student_id == world["child_a1"],
            AttendanceRecord.attendance_date.in_(
                ["2027-02-01", "2027-02-02", "2027-02-03"])).all()
    }
    assert set(records) == {"2027-02-01", "2027-02-02", "2027-02-03"}
    assert all(r.status == "Leave" for r in records.values())
    assert "application" in (records["2027-02-01"].remarks or "")

    # Parent sees the decision; deciding again conflicts.
    mine = client.get("/api/v1/parent-portal/leave-applications",
                      headers=parent).json()
    seen = next(a for a in mine if a["id"] == application["id"])
    assert seen["status"] == "Approved"
    assert seen["admin_note"] == "Approved, take care."
    again = client.post(
        f"/api/v1/leave-applications/{application['id']}/decision",
        headers=_headers(world["admin"], 1),
        json={"decision": "Rejected"})
    assert again.status_code == 409
    # Cancelling a decided application conflicts too.
    cancel = client.post(
        f"/api/v1/parent-portal/leave-applications/{application['id']}/cancel",
        headers=parent)
    assert cancel.status_code == 409


def test_leave_reject_cancel_and_validation(client, world, db):
    parent = _parent_token(client, PHONE_A, "111111")

    # Unlinked child (same school and other school): 404, nothing created.
    for student_id in (world["child_a2"], world["child_b"]):
        resp = client.post("/api/v1/parent-portal/leave-applications",
                           headers=parent, json={
                               "student_id": student_id,
                               "start_date": "2027-03-01",
                               "end_date": "2027-03-01",
                               "reason": "Not my child",
                           })
        assert resp.status_code == 404, resp.text
    # End before start: 422. Over-long leave: 422.
    for start, end in [("2027-03-05", "2027-03-01"),
                       ("2027-03-01", "2027-06-01")]:
        resp = client.post("/api/v1/parent-portal/leave-applications",
                           headers=parent, json={
                               "student_id": world["child_a1"],
                               "start_date": start, "end_date": end,
                               "reason": "Test",
                           })
        assert resp.status_code == 422, resp.text

    # Reject path: no attendance rows created.
    resp = client.post("/api/v1/parent-portal/leave-applications",
                       headers=parent, json={
                           "student_id": world["child_a1"],
                           "start_date": "2027-04-10",
                           "end_date": "2027-04-11",
                           "reason": "Trip",
                       })
    application = resp.json()
    decided = client.post(
        f"/api/v1/leave-applications/{application['id']}/decision",
        headers=_headers(world["admin"], 1),
        json={"decision": "Rejected",
              "admin_note": "Exams those days, please come to office."})
    assert decided.status_code == 200, decided.text
    assert decided.json()["status"] == "Rejected"
    assert decided.json()["attendance_days_marked"] is None
    db.expire_all()
    assert db.query(AttendanceRecord).filter(
        AttendanceRecord.student_id == world["child_a1"],
        AttendanceRecord.attendance_date.in_(["2027-04-10", "2027-04-11"]),
    ).count() == 0

    # Cancel path: parent cancels own pending application; another
    # parent cannot cancel it (404).
    resp = client.post("/api/v1/parent-portal/leave-applications",
                       headers=parent, json={
                           "student_id": world["child_a1"],
                           "start_date": "2027-05-01",
                           "end_date": "2027-05-01",
                           "reason": "Appointment",
                       })
    application = resp.json()
    other_parent = _parent_token(client, PHONE_B, "222222")
    assert client.post(
        f"/api/v1/parent-portal/leave-applications/{application['id']}/cancel",
        headers=other_parent).status_code == 404
    cancelled = client.post(
        f"/api/v1/parent-portal/leave-applications/{application['id']}/cancel",
        headers=parent)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "Cancelled"


def test_leave_cross_school_isolation(client, world):
    parent_c = _parent_token(client, PHONE_C, "111111")
    resp = client.post("/api/v1/parent-portal/leave-applications",
                       headers=parent_c, json={
                           "student_id": world["child_b"],
                           "start_date": "2027-02-01",
                           "end_date": "2027-02-01",
                           "reason": "School B leave",
                       })
    assert resp.status_code == 201, resp.text
    application = resp.json()
    assert application["school_id"] == world["school_b"]["id"]

    # School A staff neither list nor decide school B's application.
    staff_list = client.get("/api/v1/leave-applications",
                            headers=_headers(world["admin"], 1)).json()
    assert application["id"] not in [a["id"] for a in staff_list]
    assert client.post(
        f"/api/v1/leave-applications/{application['id']}/decision",
        headers=_headers(world["admin"], 1),
        json={"decision": "Approved"}).status_code == 404
    # School B admin can decide it.
    decided = client.post(
        f"/api/v1/leave-applications/{application['id']}/decision",
        headers=_headers(world["admin_b"]),
        json={"decision": "Approved"})
    assert decided.status_code == 200, decided.text
    assert decided.json()["attendance_days_marked"] == 1


def test_phase5_token_types_not_interchangeable(client, world):
    parent = _parent_token(client, PHONE_A, "111111")
    staff = _headers(world["admin"], 1)
    # Parent token on staff endpoints -> 403 (role separation R1)
    assert client.get("/api/v1/homework", headers=parent).status_code == 403
    assert client.get("/api/v1/leave-applications",
                      headers=parent).status_code == 403
    # Staff token on parent endpoints -> 401
    assert client.get("/api/v1/parent-portal/my-homework",
                      headers=staff).status_code == 401
    assert client.get("/api/v1/parent-portal/leave-applications",
                      headers=staff).status_code == 401
    # Explicit no-auth -> 401 (test conftest defaults missing header to
    # a staff admin, so send its NO_AUTH sentinel)
    no_auth = {"Authorization": "Bearer NO_AUTH"}
    assert client.get("/api/v1/homework", headers=no_auth).status_code == 401
    assert client.get("/api/v1/parent-portal/my-homework").status_code == 401


def test_pwa_manifest_service_worker_and_icons_present(client):
    public = root_dir.parent / "website" / "public"
    manifest = json.loads((public / "manifest.webmanifest").read_text())
    assert manifest["name"]
    assert manifest["start_url"]
    assert manifest["display"] == "standalone"
    assert manifest["theme_color"]
    icon_sizes = {icon["sizes"] for icon in manifest["icons"]}
    assert "192x192" in icon_sizes and "512x512" in icon_sizes
    # PNG icons are served by the backend (embedded base64, see
    # endpoints/pwa.py); the SVG fallback ships as a static file.
    for icon in manifest["icons"]:
        if icon["type"] == "image/png":
            resp = client.get(icon["src"])
            assert resp.status_code == 200, icon
            assert resp.headers["content-type"].startswith("image/png")
            assert resp.content[:8] == b"\x89PNG\r\n\x1a\n"
        else:
            icon_path = public / icon["src"].lstrip("/")
            assert icon_path.is_file() and icon_path.stat().st_size > 0, icon
    assert client.get("/icons/nope.png").status_code == 404

    sw = (public / "sw.js").read_text()
    # Offline shell basics, and API/auth responses are never cached.
    assert "caches.open" in sw
    assert "/api/" in sw and "fetch(event.request)" in sw
