"""Super Admin centre: owner-only platform management."""
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.core.config import settings
from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]
WORLD = {}


def _headers(user):
    return {"Authorization": f"Bearer {create_access_token({'sub': user.username, 'uid': user.id, 'role': user.role, 'school_id': user.school_id, 'typ': 'staff'})}"}


def _world(client, db):
    if WORLD:
        return WORLD
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    owner = User(name="Owner", username=f"sa_owner_{SUFFIX}",
                 pin_hash=hash_pin("123456"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=True)
    db.add(owner)
    db.commit()
    db.refresh(owner)
    WORLD["owner"] = owner
    return WORLD


def test_only_super_admin_can_use_centre(client, db):
    w = _world(client, db)
    plain = User(name="Plain", username=f"sa_plain_{SUFFIX}",
                 pin_hash=hash_pin("123456"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=False)
    db.add(plain)
    db.commit()
    db.refresh(plain)
    assert client.get("/api/v1/super-admin/overview",
                      headers=_headers(plain)).status_code == 403
    assert client.get("/api/v1/super-admin/schools",
                      headers=_headers(plain)).status_code == 403
    ok = client.get("/api/v1/super-admin/overview", headers=_headers(w["owner"]))
    assert ok.status_code == 200, ok.text
    assert ok.json()["licensing_enforced"] is False
    assert settings.LICENSE_AUTH_ENABLED is False


def test_create_pay_extend_suspend_reactivate(client, db):
    w = _world(client, db)
    h = _headers(w["owner"])
    created = client.post("/api/v1/super-admin/schools", headers=h, json={
        "name": f"Platform School {SUFFIX}", "plan": "Basic",
        "admin_name": "School Admin",
        "admin_username": f"sa_school_admin_{SUFFIX}",
        "admin_pin": "654321", "contact_phone": "03001234567"})
    assert created.status_code == 201, created.text
    school = created.json()
    assert school["state"] == "trial" and school["students"] == 0
    sid = school["id"]
    WORLD["school_id"] = sid

    end = (datetime.now(timezone.utc) + timedelta(days=365)).isoformat()
    paid = client.post(f"/api/v1/super-admin/schools/{sid}/payments",
                       headers=h, json={
                           "amount": "50000", "method": "Bank transfer",
                           "plan": "Pro", "period_end": end,
                           "reference": "TEST-1"})
    assert paid.status_code == 201, paid.text
    assert paid.json()["school"]["state"] == "paid"
    assert paid.json()["school"]["total_paid"] == "50000.00"
    assert paid.json()["school"]["plan"] == "Pro"

    extended = client.post(f"/api/v1/super-admin/schools/{sid}/extend",
                           headers=h, json={"days": 30})
    assert extended.status_code == 200, extended.text
    assert extended.json()["days_left"] >= 390

    detail = client.get(f"/api/v1/super-admin/schools/{sid}", headers=h)
    assert detail.status_code == 200
    assert len(detail.json()["payments"]) == 1
    assert detail.json()["backup"]["drive_connected"] is False

    admin = db.query(User).filter(
        User.username == f"sa_school_admin_{SUFFIX}").first()
    admin.must_change_pin = False
    db.commit()
    suspended = client.post(f"/api/v1/super-admin/schools/{sid}/suspend",
                            headers=h, json={"reason": "Test suspend"})
    assert suspended.json()["state"] == "suspended"
    blocked = client.get("/api/v1/schools/current", headers=_headers(admin))
    assert blocked.status_code == 403, blocked.text
    # Owner is never blocked by a school suspension.
    assert client.get("/api/v1/super-admin/overview",
                      headers=h).status_code == 200
    back = client.post(f"/api/v1/super-admin/schools/{sid}/reactivate",
                       headers=h)
    assert back.json()["state"] == "paid"
    assert client.get("/api/v1/schools/current",
                      headers=_headers(admin)).status_code == 200

    found = client.get("/api/v1/super-admin/schools",
                       params={"search": "Platform School", "state": "paid"},
                       headers=h)
    assert [r["id"] for r in found.json()] == [sid]


def test_demo_lead_convert_clean_and_tickets_audit(client, db):
    w = _world(client, db)
    h = _headers(w["owner"])
    demo = School(name=f"Demo Lead {SUFFIX}", slug=f"demo-lead-{SUFFIX}",
                  plan="Trial", is_demo=True,
                  demo_expires_at=datetime.now(timezone.utc) + timedelta(days=5),
                  demo_contact_name="Lead Person",
                  demo_contact_email=f"lead-{SUFFIX}@example.com",
                  contact_phone="03009998888")
    db.add(demo)
    db.flush()
    db.add(Student(student_id=f"DEMO-{SUFFIX}", first_name="Sample",
                   father_name="Demo", guardian_phone="03000000000",
                   class_name="Grade 1", admission_date="2026-12-01", school_id=demo.id))
    db.commit()
    db.refresh(demo)

    leads = client.get("/api/v1/super-admin/demo-leads", headers=h)
    assert any(r["id"] == demo.id and r["lead_status"] == "New"
               for r in leads.json())
    upd = client.patch(f"/api/v1/super-admin/demo-leads/{demo.id}",
                       headers=h, json={"lead_status": "Interested",
                                        "lead_note": "Called"})
    assert upd.json()["lead_status"] == "Interested"

    converted = client.post(
        f"/api/v1/super-admin/demo-leads/{demo.id}/convert", headers=h,
        json={"name": f"Converted School {SUFFIX}", "plan": "Basic",
              "admin_name": "Lead Person",
              "admin_username": f"lead-{SUFFIX}@example.com",
              "admin_pin": "246810"})
    assert converted.status_code == 201, converted.text
    real = converted.json()["school"]
    assert real["is_demo"] is False and real["students"] == 0
    assert converted.json()["demo"]["lead_status"] == "Converted"
    assert converted.json()["demo"]["converted_school_id"] == real["id"]
    again = client.post(f"/api/v1/super-admin/demo-leads/{demo.id}/convert",
                        headers=h, json={
                            "name": "Again", "admin_name": "Again Admin",
                            "admin_username": "again@example.com",
                            "admin_pin": "246810"})
    assert again.status_code == 409

    ticket = client.post("/api/v1/super-admin/tickets", headers=h, json={
        "school_id": real["id"], "title": "Training help",
        "details": "Needs fee training", "priority": "High"})
    assert ticket.status_code == 201, ticket.text
    tid = ticket.json()["id"]
    done = client.patch(f"/api/v1/super-admin/tickets/{tid}", headers=h,
                        json={"status": "Resolved",
                              "resolution_note": "Trained"})
    assert done.json()["status"] == "Resolved"
    assert done.json()["resolved_at"]

    audit = client.get("/api/v1/super-admin/audit", headers=h)
    actions = {r["action"] for r in audit.json()}
    assert {"PLATFORM_SCHOOL_CREATED", "PLATFORM_PAYMENT_RECORDED",
            "PLATFORM_SCHOOL_SUSPENDED", "PLATFORM_DEMO_CONVERTED",
            "PLATFORM_TICKET_CREATED"} <= actions
