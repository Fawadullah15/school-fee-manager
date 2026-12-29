"""Phase 6A tests: certificates + ID cards + admit cards.

Proves: the four standard certificate templates seed per school and are
editable (unknown placeholders rejected); issuing renders placeholders,
allocates unique serials and snapshots the wording; verify/revoke by
serial; certificate PDF; student + staff ID cards with photo_url and QR
payload, bulk print sheet PDF/HTML creating missing profiles; admit
cards bulk-generated per exam term/class with subjects, re-generation
updating instead of duplicating, bulk print PDF/HTML; and cross-school
isolation throughout (other school's records list-empty / 404 / verify
not-found). Viewer writes are 403, unauthenticated is 401.

The Phase 6A routers/tables are registered by the coordinator in
api.py / db/base.py; until then this module mounts them itself (only
when not already present, so it stays correct after integration).
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.attendance_exams import ExamSubject, ExamTerm
from backend.app.models.phase4c import StaffMember
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]


def _ensure_phase6a_registered():
    from backend.app.api.v1.endpoints import phase6a
    from backend.app.db.session import Base, engine
    from backend.app.main import app
    from backend.app.models.phase6a import (  # noqa: F401
        AdmitCard, CertificateTemplate, IdCardProfile, IssuedCertificate,
    )

    Base.metadata.create_all(
        bind=engine,
        tables=[CertificateTemplate.__table__,
                IssuedCertificate.__table__,
                IdCardProfile.__table__,
                AdmitCard.__table__],
        checkfirst=True,
    )
    existing = {getattr(r, "path", "") for r in app.routes}
    if "/api/v1/certificates/templates" not in existing:
        app.include_router(phase6a.certificates_router,
                           prefix="/api/v1/certificates",
                           tags=["Certificates (Phase 6A)"])
        app.include_router(phase6a.id_cards_router,
                           prefix="/api/v1/id-cards",
                           tags=["ID Cards (Phase 6A)"])
        app.include_router(phase6a.admit_cards_router,
                           prefix="/api/v1/admit-cards",
                           tags=["Admit Cards (Phase 6A)"])


def _headers(username, school_id=None):
    headers = {"Authorization":
               f"Bearer {create_access_token({'sub': username})}"}
    if school_id is not None:
        headers["X-School-Id"] = str(school_id)
    return headers


def _make_student(db, school_id, tag, class_name="Class 1", section="A"):
    student = Student(
        school_id=school_id,
        student_id=f"P6-{tag}-{uuid.uuid4().hex[:8].upper()}",
        first_name=f"P6{tag}{SUFFIX}", last_name="Test",
        father_name="Father", guardian_phone="03001234567",
        class_name=class_name, section=section,
        admission_date="2025-04-01", date_of_birth="2015-05-06",
        monthly_fee=5000, discount=0, status="Active")
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


_WORLD = {}


@pytest.fixture()
def world(client, db):
    _ensure_phase6a_registered()
    if _WORLD:
        return _WORLD
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(name="P6 Admin", username=f"p6_admin_{SUFFIX}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=True)
    viewer = User(name="P6 Viewer", username=f"p6_viewer_{SUFFIX}",
                  pin_hash=hash_pin("1234"), role="Viewer",
                  is_active=True, school_id=1)
    db.add_all([admin, viewer])
    db.commit()
    db.refresh(admin)
    db.refresh(viewer)

    resp = client.post("/api/v1/schools", headers=_headers(admin.username), json={
        "name": f"P6 School B {SUFFIX}", "slug": f"p6-school-b-{SUFFIX}",
        "plan": "Basic", "admin_name": "B Admin",
        "admin_username": f"p6_b_admin_{SUFFIX}", "admin_pin": "567890"})
    assert resp.status_code == 201, resp.text
    school_b = resp.json()
    admin_b = db.query(User).filter(
        User.username == f"p6_b_admin_{SUFFIX}").first()
    admin_b.must_change_pin = False  # first-login PIN change done
    db.expire_on_commit = False
    db.commit()

    s_a1 = _make_student(db, 1, "A1", "Class 1", "A")
    s_a2 = _make_student(db, 1, "A2", "Class 1", "A")
    s_a3 = _make_student(db, 1, "A3", "Class 1", "B")
    s_b = _make_student(db, school_b["id"], "B1", "Class 1", "A")

    staff_a = StaffMember(school_id=1, name=f"Teacher {SUFFIX}",
                          designation="Teacher", phone="03007654321",
                          is_active=True)
    staff_b = StaffMember(school_id=school_b["id"],
                          name=f"B Teacher {SUFFIX}",
                          designation="Teacher", is_active=True)
    term_a = ExamTerm(school_id=1, name=f"First Term {SUFFIX}",
                      academic_year="2026-27", start_date="2026-12-10",
                      end_date="2026-12-20", is_active=True)
    term_b = ExamTerm(school_id=school_b["id"],
                      name=f"B Term {SUFFIX}", is_active=True)
    db.add_all([staff_a, staff_b, term_a, term_b])
    db.commit()
    for obj in (staff_a, staff_b, term_a, term_b):
        db.refresh(obj)
    db.add_all([
        ExamSubject(school_id=1, exam_term_id=term_a.id,
                    class_name="Class 1", name="Mathematics"),
        ExamSubject(school_id=1, exam_term_id=term_a.id,
                    class_name="Class 1", name="English"),
    ])
    db.commit()

    _WORLD.update({
        "admin": admin.username, "viewer": viewer.username,
        "admin_b": admin_b.username,
        "school_b_id": school_b["id"],
        "s_a1": s_a1.id, "s_a2": s_a2.id, "s_a3": s_a3.id,
        "s_b": s_b.id, "s_a1_code": s_a1.student_id,
        "s_a1_name": s_a1.full_name,
        "staff_a": staff_a.id, "staff_b": staff_b.id,
        "term_a": term_a.id, "term_b": term_b.id,
    })
    return _WORLD


def _admin(world):
    return _headers(world["admin"], 1)


def _admin_b(world):
    return _headers(world["admin_b"])


# ---------------------------------------------------------------------------
# Templates
# ---------------------------------------------------------------------------

def test_templates_seed_four_types_and_are_editable(client, world):
    resp = client.get("/api/v1/certificates/templates",
                      headers=_admin(world))
    assert resp.status_code == 200, resp.text
    templates = resp.json()
    assert {t["cert_type"] for t in templates} >= {
        "character", "bonafide", "leaving", "merit"}
    assert all(t["school_id"] == 1 for t in templates)

    placeholders = client.get("/api/v1/certificates/placeholders",
                              headers=_admin(world))
    assert placeholders.status_code == 200
    assert "{student_name}" in {
        p["placeholder"] for p in placeholders.json()}

    character = next(t for t in templates
                     if t["cert_type"] == "character" and t["is_default"])
    edited = client.put(
        f"/api/v1/certificates/templates/{character['id']}",
        headers=_admin(world),
        json={"body": "Certified: {student_name} of {school_name} "
                      "has good conduct. Issued for {purpose}. "
                      "({serial_number})",
              "signatory_name": "Principal Name"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["signatory_name"] == "Principal Name"

    bad = client.post("/api/v1/certificates/templates",
                      headers=_admin(world), json={
                          "cert_type": "custom", "name": f"Bad {SUFFIX}",
                          "title": "Bad", "body": "Hello {nickname}"})
    assert bad.status_code == 422, bad.text
    assert "nickname" in bad.text

    custom = client.post("/api/v1/certificates/templates",
                         headers=_admin(world), json={
                             "cert_type": "custom",
                             "name": f"Sports {SUFFIX}",
                             "title": "Sports Certificate",
                             "body": "{student_name} played well.",
                             "is_default": True})
    assert custom.status_code == 201, custom.text
    duplicate = client.post("/api/v1/certificates/templates",
                            headers=_admin(world), json={
                                "cert_type": "custom",
                                "name": f"Sports {SUFFIX}",
                                "title": "Again", "body": "x"})
    assert duplicate.status_code == 409, duplicate.text


# ---------------------------------------------------------------------------
# Issue / list / verify / revoke / PDF
# ---------------------------------------------------------------------------

def test_issue_verify_revoke_and_pdf(client, world):
    issued = client.post("/api/v1/certificates/issue",
                         headers=_admin(world), json={
                             "student_id": world["s_a1"],
                             "cert_type": "character",
                             "purpose": "admission to college"})
    assert issued.status_code == 201, issued.text
    cert = issued.json()
    year = date.today().year
    assert cert["serial_number"].startswith(f"CERT-1-{year}-")
    assert world["s_a1_name"] in cert["rendered_body"]
    assert "admission to college" in cert["rendered_body"]
    assert cert["status"] == "Issued"
    world["cert_a"] = cert

    second = client.post("/api/v1/certificates/issue",
                         headers=_admin(world), json={
                             "student_id": world["s_a2"],
                             "cert_type": "merit",
                             "extra": {"achievement": "1st position in "
                                       "Mathematics",
                                       "position": "1st",
                                       "academic_year": "2026-27"}})
    assert second.status_code == 201, second.text
    assert second.json()["serial_number"] != cert["serial_number"]
    assert "1st position in Mathematics" in second.json()["rendered_body"]

    listed = client.get("/api/v1/certificates",
                        headers=_admin(world),
                        params={"student_id": world["s_a1"]})
    assert listed.status_code == 200
    assert [c["id"] for c in listed.json()] == [cert["id"]]
    searched = client.get("/api/v1/certificates", headers=_admin(world),
                          params={"search": cert["serial_number"]})
    assert [c["id"] for c in searched.json()] == [cert["id"]]

    verify = client.get(
        f"/api/v1/certificates/verify/{cert['serial_number']}",
        headers=_admin(world))
    assert verify.status_code == 200, verify.text
    assert verify.json()["found"] is True
    assert verify.json()["valid"] is True
    assert verify.json()["student_code"] == world["s_a1_code"]

    pdf = client.get(f"/api/v1/certificates/{cert['id']}.pdf",
                     headers=_admin(world))
    assert pdf.status_code == 200, pdf.text
    assert pdf.headers["content-type"].startswith("application/pdf")
    assert pdf.content.startswith(b"%PDF")

    revoked = client.post(f"/api/v1/certificates/{cert['id']}/revoke",
                          headers=_admin(world),
                          json={"reason": "Issued in error"})
    assert revoked.status_code == 200, revoked.text
    assert revoked.json()["status"] == "Revoked"
    again = client.post(f"/api/v1/certificates/{cert['id']}/revoke",
                        headers=_admin(world), json={})
    assert again.status_code == 422
    verify_after = client.get(
        f"/api/v1/certificates/verify/{cert['serial_number']}",
        headers=_admin(world))
    assert verify_after.json()["found"] is True
    assert verify_after.json()["valid"] is False
    assert verify_after.json()["status"] == "Revoked"


def test_template_edit_does_not_rewrite_issued_snapshot(client, world):
    issued = client.post("/api/v1/certificates/issue",
                         headers=_admin(world), json={
                             "student_id": world["s_a3"],
                             "cert_type": "bonafide",
                             "purpose": "bank account"})
    assert issued.status_code == 201, issued.text
    cert = issued.json()
    assert "bonafide student" in cert["rendered_body"]
    template_id = cert["template_id"]
    edited = client.put(
        f"/api/v1/certificates/templates/{template_id}",
        headers=_admin(world),
        json={"body": "Completely new wording for {student_name}."})
    assert edited.status_code == 200, edited.text
    fetched = client.get(f"/api/v1/certificates/{cert['id']}",
                         headers=_admin(world))
    assert "bonafide student" in fetched.json()["rendered_body"]
    # Restore a sensible default body for any later use.
    client.put(f"/api/v1/certificates/templates/{template_id}",
               headers=_admin(world),
               json={"body": "This is to certify that {student_name} is "
                             "a bonafide student of {school_name}."})


# ---------------------------------------------------------------------------
# ID cards
# ---------------------------------------------------------------------------

def test_id_cards_student_staff_and_bulk_print(client, world):
    created = client.post("/api/v1/id-cards", headers=_admin(world),
                          json={"person_type": "student",
                                "student_id": world["s_a1"],
                                "photo_url": "https://example.com/a1.jpg",
                                "blood_group": "B+",
                                "valid_until": "2027-03-31"})
    assert created.status_code == 200, created.text
    card = created.json()
    assert card["name"] == world["s_a1_name"]
    assert card["photo_url"] == "https://example.com/a1.jpg"
    assert card["card_number"] in card["qr_payload"]
    assert "SFM|IDCARD" in card["qr_payload"]
    world["id_card_a1"] = card["id"]

    # Upsert updates the same profile instead of duplicating it.
    updated = client.post("/api/v1/id-cards", headers=_admin(world),
                          json={"person_type": "student",
                                "student_id": world["s_a1"],
                                "emergency_contact": "03009998887"})
    assert updated.json()["id"] == card["id"]
    assert updated.json()["emergency_contact"] == "03009998887"
    assert updated.json()["photo_url"] == "https://example.com/a1.jpg"

    staff_card = client.post("/api/v1/id-cards", headers=_admin(world),
                             json={"person_type": "staff",
                                   "staff_id": world["staff_a"]})
    assert staff_card.status_code == 200, staff_card.text
    assert staff_card.json()["detail_line"] == "Teacher"

    duplicate_number = client.post(
        "/api/v1/id-cards", headers=_admin(world),
        json={"person_type": "student", "student_id": world["s_a2"],
              "card_number": card["card_number"]})
    assert duplicate_number.status_code == 409, duplicate_number.text

    listed = client.get("/api/v1/id-cards", headers=_admin(world),
                        params={"person_type": "student",
                                "class_name": "Class 1", "section": "A"})
    assert listed.status_code == 200
    assert world["s_a1"] in {c["student_id"] for c in listed.json()}

    # Bulk sheet creates the missing profile for s_a2 (Class 1 A).
    pdf = client.post("/api/v1/id-cards/bulk-print.pdf",
                      headers=_admin(world),
                      json={"person_type": "student",
                            "class_name": "Class 1", "section": "A",
                            "valid_until": "2027-03-31"})
    assert pdf.status_code == 200, pdf.text
    assert pdf.content.startswith(b"%PDF")
    after = client.get("/api/v1/id-cards", headers=_admin(world),
                       params={"person_type": "student",
                               "class_name": "Class 1", "section": "A"})
    assert {world["s_a1"], world["s_a2"]} <= {
        c["student_id"] for c in after.json()}

    sheet = client.get("/api/v1/id-cards/print-sheet.html",
                       headers=_admin(world),
                       params={"person_type": "student",
                               "class_name": "Class 1", "section": "A"})
    assert sheet.status_code == 200, sheet.text
    assert world["s_a1_name"] in sheet.text
    assert "Student Identity Card" in sheet.text

    lost = client.put(f"/api/v1/id-cards/{card['id']}",
                      headers=_admin(world), json={"status": "Lost"})
    assert lost.json()["status"] == "Lost"
    client.put(f"/api/v1/id-cards/{card['id']}", headers=_admin(world),
               json={"status": "Active"})


# ---------------------------------------------------------------------------
# Admit cards
# ---------------------------------------------------------------------------

def test_admit_cards_bulk_generate_and_print(client, db, world):
    # Dedicated term/class/students: the shared test database also holds
    # "Class 1" section "A" students created by earlier test modules, and
    # bulk generation correctly includes every active student in the
    # class/section — so this test must not reuse the shared class.
    class_name = f"AdmitClass{SUFFIX}"
    term = ExamTerm(school_id=1, name=f"Admit Term {SUFFIX}",
                    academic_year="2026-27", is_active=True)
    db.add(term)
    db.commit()
    db.refresh(term)
    db.add_all([
        ExamSubject(school_id=1, exam_term_id=term.id,
                    class_name=class_name, name="Mathematics"),
        ExamSubject(school_id=1, exam_term_id=term.id,
                    class_name=class_name, name="English"),
    ])
    db.commit()
    _make_student(db, 1, "AD1", class_name, "A")
    _make_student(db, 1, "AD2", class_name, "A")
    _make_student(db, 1, "AD3", class_name, "B")  # other section: excluded
    bulk = client.post("/api/v1/admit-cards/bulk", headers=_admin(world),
                       json={"exam_term_id": term.id,
                             "class_name": class_name, "section": "A",
                             "room": "Room 5", "roll_prefix": "R-",
                             "roll_start": 101})
    assert bulk.status_code == 201, bulk.text
    result = bulk.json()
    assert result["total"] == 2
    assert result["created"] == 2
    rolls = sorted(c["roll_number"] for c in result["cards"])
    assert rolls == ["R-101", "R-102"]
    assert result["cards"][0]["subjects"] == ["Mathematics", "English"]
    assert "SFM|ADMIT" in result["cards"][0]["qr_payload"]

    # Re-generating updates in place (no duplicates).
    again = client.post("/api/v1/admit-cards/bulk", headers=_admin(world),
                        json={"exam_term_id": term.id,
                              "class_name": class_name, "section": "A",
                              "room": "Room 6", "roll_prefix": "R-",
                              "roll_start": 101})
    assert again.json()["created"] == 0
    assert again.json()["updated"] == 2
    assert {c["room"] for c in again.json()["cards"]} == {"Room 6"}

    listed = client.get("/api/v1/admit-cards", headers=_admin(world),
                        params={"exam_term_id": term.id,
                                "class_name": class_name})
    assert listed.status_code == 200
    assert len(listed.json()) == 2

    pdf = client.get("/api/v1/admit-cards/print.pdf",
                     headers=_admin(world),
                     params={"exam_term_id": term.id,
                             "class_name": class_name, "section": "A"})
    assert pdf.status_code == 200, pdf.text
    assert pdf.content.startswith(b"%PDF")

    sheet = client.get("/api/v1/admit-cards/print-sheet.html",
                       headers=_admin(world),
                       params={"exam_term_id": term.id,
                               "class_name": class_name, "section": "A"})
    assert sheet.status_code == 200
    assert "Admit Card" in sheet.text
    assert "R-101" in sheet.text

    empty = client.post("/api/v1/admit-cards/bulk", headers=_admin(world),
                        json={"exam_term_id": term.id,
                              "class_name": "Class 99"})
    assert empty.status_code == 422


# ---------------------------------------------------------------------------
# Isolation + auth
# ---------------------------------------------------------------------------

def test_cross_school_isolation(client, world):
    cert = world["cert_a"]
    # School B sees none of school A's certificates/templates/cards.
    assert client.get("/api/v1/certificates",
                      headers=_admin_b(world)).json() == []
    assert client.get(f"/api/v1/certificates/{cert['id']}",
                      headers=_admin_b(world)).status_code == 404
    verify = client.get(
        f"/api/v1/certificates/verify/{cert['serial_number']}",
        headers=_admin_b(world))
    assert verify.json()["found"] is False
    b_templates = client.get("/api/v1/certificates/templates",
                             headers=_admin_b(world)).json()
    assert b_templates
    assert all(t["school_id"] == world["school_b_id"]
               for t in b_templates)
    a_template_id = cert["template_id"]
    assert client.put(
        f"/api/v1/certificates/templates/{a_template_id}",
        headers=_admin_b(world),
        json={"body": "hijack {student_name}"}).status_code == 404

    # School B cannot issue to / card school A's student.
    assert client.post("/api/v1/certificates/issue",
                       headers=_admin_b(world),
                       json={"student_id": world["s_a1"],
                             "cert_type": "bonafide"}
                       ).status_code == 404
    assert client.post("/api/v1/id-cards", headers=_admin_b(world),
                       json={"person_type": "student",
                             "student_id": world["s_a1"]}
                       ).status_code == 404
    assert client.get(f"/api/v1/id-cards/{world['id_card_a1']}",
                      headers=_admin_b(world)).status_code == 404
    assert client.get("/api/v1/id-cards",
                      headers=_admin_b(world)).json() == []

    # Admit cards: A's term is invisible to B and vice versa.
    assert client.get("/api/v1/admit-cards", headers=_admin_b(world),
                      params={"exam_term_id": world["term_a"]}
                      ).status_code == 404
    assert client.post("/api/v1/admit-cards/bulk",
                       headers=_admin_b(world),
                       json={"exam_term_id": world["term_a"],
                             "class_name": "Class 1"}).status_code == 404
    assert client.get("/api/v1/admit-cards", headers=_admin_b(world),
                      params={"exam_term_id": world["term_b"]}
                      ).json() == []

    # School B issues its own certificate: serial carries B's school id
    # and its own sequence.
    b_cert = client.post("/api/v1/certificates/issue",
                         headers=_admin_b(world),
                         json={"student_id": world["s_b"],
                               "cert_type": "bonafide",
                               "purpose": "official use"})
    assert b_cert.status_code == 201, b_cert.text
    assert b_cert.json()["serial_number"].startswith(
        f"CERT-{world['school_b_id']}-")
    assert b_cert.json()["school_id"] == world["school_b_id"]


def test_auth_and_roles(client, world):
    no_auth = {"Authorization": "Bearer NO_AUTH"}
    assert client.get("/api/v1/certificates",
                      headers=no_auth).status_code == 401
    assert client.get("/api/v1/id-cards",
                      headers=no_auth).status_code == 401
    viewer = _headers(world["viewer"], 1)
    assert client.get("/api/v1/certificates",
                      headers=viewer).status_code == 200
    assert client.post("/api/v1/certificates/issue", headers=viewer,
                       json={"student_id": world["s_a1"],
                             "cert_type": "bonafide"}
                       ).status_code == 403
    assert client.post("/api/v1/id-cards/bulk-print.pdf",
                       headers=viewer,
                       json={"person_type": "student"}
                       ).status_code == 403
