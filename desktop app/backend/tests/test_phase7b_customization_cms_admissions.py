"""Phase 7B tests: themes, custom fields, report layouts, module toggles,
website CMS + public page, online admissions + letter, enquiry CRM.

Proves tenant isolation (other school: list-empty / 404), public page is
published-only and slug-scoped (draft section/profile never leak),
admission honeypot drop + per-phone rate limit + review/convert/letter,
enquiry pipeline/follow-ups/convert, typed custom-field validation.
Routers/tables self-register until the coordinator wires api.py/base.py.
"""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]
TABLES = []


def _ensure_registered():
    from backend.app.api.v1.endpoints import phase7b
    from backend.app.db.session import Base, engine
    from backend.app.main import app
    from backend.app.models import phase7b as m

    models = [m.ThemeSetting, m.ReportLayoutSetting, m.ModuleToggle,
              m.WebsiteProfile, m.WebsiteSection, m.CustomFieldDefinition,
              m.CustomFieldValue, m.AdmissionApplication, m.Enquiry,
              m.EnquiryFollowUp]
    Base.metadata.create_all(bind=engine,
                             tables=[x.__table__ for x in models],
                             checkfirst=True)
    existing = {getattr(r, "path", "") for r in app.routes}
    if "/api/v1/public/schools/{slug}" not in existing:
        app.include_router(phase7b.public_router, prefix="/api/v1/public")
        app.include_router(phase7b.customization_router,
                           prefix="/api/v1/customization")
        app.include_router(phase7b.website_router, prefix="/api/v1/website-cms")
        app.include_router(phase7b.admissions_router, prefix="/api/v1/admissions")
        app.include_router(phase7b.enquiries_router, prefix="/api/v1/enquiries")


def _h(username, school_id=None):
    h = {"Authorization": f"Bearer {create_access_token({'sub': username})}"}
    if school_id is not None:
        h["X-School-Id"] = str(school_id)
    return h


_WORLD = {}


@pytest.fixture()
def world(client, db):
    _ensure_registered()
    if _WORLD:
        return _WORLD
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    other = School(name=f"P7B Other {SUFFIX}", slug=f"p7b-other-{SUFFIX}")
    db.add(other); db.commit(); db.refresh(other)
    admin = User(name="P7B Admin", username=f"p7b_admin_{SUFFIX}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=True)
    viewer = User(name="P7B Viewer", username=f"p7b_viewer_{SUFFIX}",
                  pin_hash=hash_pin("1234"), role="Viewer",
                  is_active=True, school_id=1)
    db.add_all([admin, viewer]); db.commit()
    student = Student(school_id=1, student_id=f"P7B-{SUFFIX.upper()}",
                      first_name="P7B", last_name="Kid", father_name="Dad",
                      guardian_phone="03001234567", class_name="Class 1",
                      admission_date="2025-04-01", monthly_fee=1000,
                      status="Active")
    db.add(student); db.commit(); db.refresh(student)
    _WORLD.update(other_id=other.id, other_slug=other.slug,
                  admin=admin.username, viewer=viewer.username,
                  student_id=student.id)
    return _WORLD


def test_theme_report_modules_and_isolation(client, world):
    h, ho = _h(world["admin"]), _h(world["admin"], world["other_id"])
    r = client.put("/api/v1/customization/theme", headers=h,
                   json={"primary_color": "#123abc"})
    assert r.status_code == 200 and r.json()["primary_color"] == "#123abc"
    assert client.get("/api/v1/customization/theme", headers=ho).json(
    )["primary_color"] != "#123abc"
    assert client.put("/api/v1/customization/theme", headers=h,
                      json={"primary_color": "red"}).status_code == 422
    # Viewer cannot write theme (admin only)
    assert client.put("/api/v1/customization/theme",
                      headers=_h(world["viewer"]),
                      json={"primary_color": "#000000"}).status_code == 403

    r = client.put("/api/v1/customization/report-layout", headers=h, json={
        "layout": "modern", "paper_size": "A5",
        "options": {"dues": {"aging": True}}})
    assert r.status_code == 200 and r.json()["options"]["dues"]["aging"] is True
    assert client.get("/api/v1/customization/report-layout",
                      headers=ho).json()["layout"] == "classic"

    r = client.put("/api/v1/customization/modules", headers=h,
                   json={"modules": {"library": False}})
    assert r.status_code == 200 and r.json()["modules"]["library"] is False
    assert client.get("/api/v1/customization/modules/check/library",
                      headers=h).json()["enabled"] is False
    # Minimal menu: library is off by default for the other school.
    assert client.get("/api/v1/customization/modules/check/library",
                      headers=ho).json()["enabled"] is False
    assert client.post("/api/v1/customization/modules/check", headers=h,
                       json={"module": "exams"}).json()["enabled"] is True
    assert client.put("/api/v1/customization/modules", headers=h,
                      json={"modules": {"students": False}}).status_code == 422
    # restore
    client.put("/api/v1/customization/modules", headers=h,
               json={"modules": {"library": True}})


def test_custom_fields_typed_values(client, world):
    h, ho = _h(world["admin"]), _h(world["admin"], world["other_id"])
    key = f"blood_group_{SUFFIX}"
    r = client.post("/api/v1/customization/custom-fields", headers=h, json={
        "field_key": key, "label": "Blood Group", "field_type": "select",
        "options": ["A+", "B+"], "is_required": True})
    assert r.status_code == 201, r.text
    fid = r.json()["id"]
    assert client.post("/api/v1/customization/custom-fields", headers=h, json={
        "field_key": key, "label": "Dup", "field_type": "text"}
    ).status_code == 409
    assert client.post("/api/v1/customization/custom-fields", headers=h, json={
        "field_key": f"sel_{SUFFIX}", "label": "S", "field_type": "select"}
    ).status_code == 422
    sid = world["student_id"]
    url = f"/api/v1/customization/students/{sid}/custom-values"
    assert client.put(url, headers=h,
                      json={"values": {key: "Z-"}}).status_code == 422
    r = client.put(url, headers=h, json={"values": {key: "A+"}})
    assert r.status_code == 200 and r.json()["values"][key] == "A+"
    # required cannot be cleared; unknown key rejected; other school 404
    assert client.put(url, headers=h,
                      json={"values": {key: None}}).status_code == 422
    assert client.put(url, headers=h,
                      json={"values": {"nope": "x"}}).status_code == 422
    assert client.get(url, headers=ho).status_code == 404
    assert client.patch(f"/api/v1/customization/custom-fields/{fid}",
                        headers=ho, json={"label": "X"}).status_code == 404
    assert all(f["field_key"] != key for f in client.get(
        "/api/v1/customization/custom-fields", headers=ho).json())


def _publish_school_one(client, world):
    h = _h(world["admin"])
    client.put("/api/v1/website-cms/profile", headers=h, json={
        "is_published": True, "admissions_open": True,
        "tagline": f"Tagline {SUFFIX}"})
    pub = client.post("/api/v1/website-cms/sections", headers=h, json={
        "section_type": "hero", "title": f"Welcome {SUFFIX}",
        "is_published": True, "sort_order": 1}).json()
    draft = client.post("/api/v1/website-cms/sections", headers=h, json={
        "section_type": "news", "title": f"SecretDraft {SUFFIX}",
        "is_published": False, "sort_order": 2}).json()
    return pub, draft


def test_public_page_published_only_and_slug_scoped(client, world, db):
    pub, draft = _publish_school_one(client, world)
    slug = db.query(School).filter(School.id == 1).first().slug
    r = client.get(f"/api/v1/public/schools/{slug}")
    assert r.status_code == 200, r.text
    titles = [s["title"] for s in r.json()["sections"]]
    assert f"Welcome {SUFFIX}" in titles
    assert f"SecretDraft {SUFFIX}" not in titles
    assert "school_id" not in r.json()["sections"][0]
    # Other school never published -> 404; unknown slug -> 404
    assert client.get(f"/api/v1/public/schools/{world['other_slug']}"
                      ).status_code == 404
    assert client.get("/api/v1/public/schools/no-such-school-xyz"
                      ).status_code == 404
    # Admin of other school cannot see/edit school 1 sections
    ho = _h(world["admin"], world["other_id"])
    assert client.get("/api/v1/website-cms/sections", headers=ho).json() == []
    assert client.patch(f"/api/v1/website-cms/sections/{pub['id']}",
                        headers=ho, json={"title": "Hacked"}).status_code == 404
    world["slug"] = slug


def test_online_admission_flow_honeypot_letter_convert(client, world):
    slug = world.get("slug") or "default"
    h, ho = _h(world["admin"]), _h(world["admin"], world["other_id"])
    payload = {"child_first_name": f"Adm{SUFFIX}", "child_last_name": "Kid",
               "class_applying_for": "Class 2", "guardian_name": "Parent",
               "guardian_phone": f"03{SUFFIX[:8]}"}
    r = client.post(f"/api/v1/public/schools/{slug}/admissions", json=payload)
    assert r.status_code == 201, r.text
    ref = r.json()["reference_code"]
    assert ref
    # Honeypot: accepted-looking but nothing stored
    before = len(client.get("/api/v1/admissions", headers=h).json())
    r = client.post(f"/api/v1/public/schools/{slug}/admissions",
                    json={**payload, "website": "http://spam.example",
                          "guardian_phone": "03999999999"})
    assert r.status_code == 201 and r.json()["reference_code"] is None
    assert len(client.get("/api/v1/admissions", headers=h).json()) == before
    # Closed school rejects public submit
    assert client.post(
        f"/api/v1/public/schools/{world['other_slug']}/admissions",
        json=payload).status_code in (404, 409)

    rows = [a for a in client.get("/api/v1/admissions", headers=h).json()
            if a["reference_code"] == ref]
    assert len(rows) == 1
    aid = rows[0]["id"]
    # Isolation + letter before approval
    assert client.get(f"/api/v1/admissions/{aid}", headers=ho).status_code == 404
    assert client.get(f"/api/v1/admissions/{aid}/letter.pdf",
                      headers=h).status_code == 409
    r = client.post(f"/api/v1/admissions/{aid}/review", headers=h,
                    json={"status": "Approved", "review_note": "Docs ok"})
    assert r.status_code == 200 and r.json()["status"] == "Approved"
    r = client.get(f"/api/v1/admissions/{aid}/letter.pdf", headers=h)
    assert r.status_code == 200 and r.content[:4] == b"%PDF"
    r = client.post(f"/api/v1/admissions/{aid}/convert", headers=h,
                    json={"section": "A", "monthly_fee": 5000})
    assert r.status_code == 200, r.text
    assert r.json()["student_code"] and not r.json()["already_converted"]
    again = client.post(f"/api/v1/admissions/{aid}/convert", headers=h,
                        json={}).json()
    assert again["already_converted"] is True
    assert again["student_id"] == r.json()["student_id"]


def test_admission_phone_rate_limit(client, world):
    slug = world.get("slug") or "default"
    phone = f"0377{SUFFIX[:6]}"
    payload = {"child_first_name": "Rate", "class_applying_for": "Class 1",
               "guardian_name": "P", "guardian_phone": phone}
    codes = [client.post(f"/api/v1/public/schools/{slug}/admissions",
                         json=payload).status_code for _ in range(6)]
    assert codes[:5] == [201] * 5 and codes[5] == 429, codes


def test_enquiry_crm_pipeline_followup_convert(client, world):
    h, ho = _h(world["admin"]), _h(world["admin"], world["other_id"])
    r = client.post("/api/v1/enquiries", headers=h, json={
        "parent_name": f"Enq {SUFFIX}", "phone": "03001112223",
        "child_name": "Little One", "class_interested": "Class 3",
        "source": "Website"})
    assert r.status_code == 201, r.text
    eid = r.json()["id"]
    assert client.get(f"/api/v1/enquiries/{eid}", headers=ho).status_code == 404
    assert client.get("/api/v1/enquiries", headers=ho).json() == []
    r = client.post(f"/api/v1/enquiries/{eid}/follow-ups", headers=h, json={
        "note": "Called parent", "follow_up_date": "2026-01-10",
        "stage": "Contacted"})
    assert r.status_code == 201
    got = client.get(f"/api/v1/enquiries/{eid}", headers=h).json()
    assert got["stage"] == "Contacted"
    assert got["next_follow_up_date"] == "2026-01-10"
    assert len(client.get(f"/api/v1/enquiries/{eid}/follow-ups",
                          headers=h).json()) == 1
    pipe = client.get("/api/v1/enquiries/pipeline", headers=h).json()
    assert {s["stage"]: s["count"] for s in pipe["stages"]}["Contacted"] >= 1
    due = client.get("/api/v1/enquiries?due_before=2026-01-10",
                     headers=h).json()
    assert any(e["id"] == eid for e in due)
    r = client.post(f"/api/v1/enquiries/{eid}/convert", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["admission"]["child_first_name"] == "Little"
    assert r.json()["enquiry"]["stage"] == "Applied"
    again = client.post(f"/api/v1/enquiries/{eid}/convert", headers=h).json()
    assert again["already_converted"] is True
    # Lost enquiry cannot convert
    lost = client.post("/api/v1/enquiries", headers=h, json={
        "parent_name": "Lost One", "phone": "03001112224",
        "stage": "Lost"}).json()
    assert client.post(f"/api/v1/enquiries/{lost['id']}/convert",
                       headers=h).status_code == 409
    # Unauthenticated admin access rejected (conftest NO_AUTH sentinel)
    assert client.get("/api/v1/enquiries",
                      headers={"Authorization": "Bearer NO_AUTH"}
                      ).status_code == 401
