"""Self-service demo registration: isolated demo tenant, email login,
duplicate handling, 14-day expiry (demo tenants only), rate limit."""
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]

import os
os.environ["SFM_TRUST_PROXY"] = "1"  # per-test client IPs below


def _register(client, payload):
    ip = f"10.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}.7"
    return client.post("/api/v1/auth/register-demo", json=payload,
                       headers={"X-Forwarded-For": ip})


def _payload(tag, **over):
    data = {
        "name": "Demo Tester",
        "email": f"demo-{tag}-{SUFFIX}@example.com",
        "school_name": f"Demo School {tag} {SUFFIX}",
        "phone": "03001234567",
        "pin": "246810",
        "confirm_pin": "246810",
    }
    data.update(over)
    return data


def test_register_creates_isolated_demo_and_signs_in(client, db):
    resp = _register(client, _payload("a"))
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["is_demo"] is True
    assert body["demo_days"] == 14
    assert body["access_token"]
    assert body["user"]["username"].endswith("@example.com")
    assert body["user"]["is_super_admin"] is False

    school = db.query(School).filter(
        School.slug == body["school_slug"]).first()
    assert school is not None and school.is_demo is True
    expiry = school.demo_expires_at
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    assert timedelta(days=13) < expiry - datetime.now(timezone.utc) \
        < timedelta(days=15)

    # Sample data seeded inside the demo tenant only.
    students = db.query(Student).filter(
        Student.school_id == school.id).all()
    assert len(students) == 6
    assert all("Demo" in (s.remarks or "") for s in students)
    # Correct genders (2026-12-30 live-test defect: all were Male).
    by_name = {s.first_name: s.gender for s in students}
    assert by_name["Fatima"] == "Female"
    assert by_name["Ayesha"] == "Female"
    assert by_name["Zainab"] == "Female"
    assert by_name["Ali"] == "Male"
    # Seeded fee due date is never already past on arrival.
    from datetime import date as _date
    from backend.app.models.monthly_fee import MonthlyFee
    fees = db.query(MonthlyFee).filter(
        MonthlyFee.school_id == school.id).all()
    assert len(fees) == 6
    assert all(f.due_date > _date.today().isoformat() for f in fees)
    # Richer sample data across modules, tenant-scoped.
    from backend.app.models.attendance_exams import (
        AttendanceRecord, ExamMark, ExamTerm)
    from backend.app.models.expense import Expense
    from backend.app.models.parent_portal import Notice
    from backend.app.models.phase4c import StaffMember, TimetableEntry
    from backend.app.models.phase5 import HomeworkEntry
    for model, minimum in ((StaffMember, 2), (AttendanceRecord, 6),
                           (HomeworkEntry, 2), (Notice, 1),
                           (TimetableEntry, 30), (Expense, 2),
                           (ExamTerm, 1), (ExamMark, 12)):
        count = db.query(model).filter(
            model.school_id == school.id).count()
        assert count >= minimum, (model.__tablename__, count)

    # Signed in straight away: own students visible, dashboard works.
    headers = {"Authorization": f"Bearer {body['access_token']}"}
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200, me.text
    current = client.get("/api/v1/schools/current", headers=headers)
    assert current.status_code == 200, current.text
    assert current.json()["is_demo"] is True
    assert current.json()["id"] == school.id
    # Fee-generation class picker source lists real demo classes.
    classes = client.get("/api/v1/students/classes/list",
                         headers=headers)
    assert classes.status_code == 200, classes.text
    assert "Grade 1" in classes.json()
    assert "Grade 2" in classes.json()
    listed = client.get("/api/v1/students", headers=headers)
    assert listed.status_code == 200, listed.text
    rows = listed.json()
    rows = rows.get("items", rows) if isinstance(rows, dict) else rows
    assert len(rows) == 6
    assert all(r["school_id"] == school.id for r in rows
               if isinstance(r, dict) and "school_id" in r)


def test_second_demo_cannot_see_first(client, db):
    first = _register(client, _payload("iso1")).json()
    second = _register(client, _payload("iso2")).json()
    assert first["school_slug"] != second["school_slug"]
    headers = {"Authorization": f"Bearer {second['access_token']}"}
    current = client.get("/api/v1/schools/current", headers=headers)
    assert current.json()["slug"] == second["school_slug"]
    # Schools list for a demo admin shows only their own school.
    schools = client.get("/api/v1/schools", headers=headers)
    assert schools.status_code == 200
    assert [s["slug"] for s in schools.json()] == [second["school_slug"]]


def test_duplicate_email_clear_409(client):
    payload = _payload("dup")
    assert _register(client, payload).status_code == 201
    again = _register(client, payload)
    assert again.status_code == 409
    assert "already registered" in again.text


def test_validation_and_honeypot(client):
    bad_email = _register(client, _payload("v1", email="not-an-email"))
    assert bad_email.status_code == 422
    bad_pin = _register(client, _payload("v2", pin="12345",
                                        confirm_pin="12345"))
    assert bad_pin.status_code == 422
    mismatch = _register(client, _payload("v3", confirm_pin="999999"))
    assert mismatch.status_code == 400
    honeypot = _register(client, _payload("v4", website="http://spam"))
    assert honeypot.status_code == 400


def test_email_login_after_registration(client):
    payload = _payload("login")
    assert _register(client, payload).status_code == 201
    resp = client.post("/api/v1/auth/login", json={
        "username": payload["email"], "pin": payload["pin"]})
    assert resp.status_code == 200, resp.text
    assert resp.json()["user"]["username"] == payload["email"]


def test_expired_demo_blocked_real_school_untouched(client, db):
    body = _register(client, _payload("exp")).json()
    school = db.query(School).filter(
        School.slug == body["school_slug"]).first()
    school.demo_expires_at = datetime.now(timezone.utc) - timedelta(days=1)
    db.commit()
    headers = {"Authorization": f"Bearer {body['access_token']}"}
    blocked = client.get("/api/v1/auth/me", headers=headers)
    assert blocked.status_code == 403
    assert "demo has ended" in blocked.text
    login = client.post("/api/v1/auth/login", json={
        "username": body["user"]["username"], "pin": "246810"})
    assert login.status_code == 403

    # A real (non-demo) school with an old plan expiry is NOT locked
    # by demo expiry; licence enforcement stays OFF.
    real = School(name=f"Real {SUFFIX}", slug=f"real-{SUFFIX}",
                  is_demo=False,
                  plan_expires_at=datetime.now(timezone.utc)
                  - timedelta(days=30))
    db.add(real)
    db.flush()
    from backend.app.core.security import create_access_token, hash_pin, pin_version
    admin = User(name="Real Admin", username=f"real-{SUFFIX}",
                 pin_hash=hash_pin("135790"), role="Administrator",
                 is_active=True, school_id=real.id)
    db.add(admin)
    db.commit()
    db.refresh(admin)
    token = create_access_token({
        "sub": admin.username, "typ": "staff", "role": admin.role,
        "uid": admin.id, "school_id": admin.school_id,
        "pv": pin_version(admin.pin_hash)})
    ok = client.get("/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {token}"})
    assert ok.status_code == 200, ok.text
