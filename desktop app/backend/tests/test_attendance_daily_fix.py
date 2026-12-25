"""Daily Attendance regression: Fawad 2026-12-25 "this do not work".

Root cause was frontend: selected status used `bg-blue-600` which did not
exist in globals.css while `text-white` did, so the selected label vanished
(white on white) and counts never updated until save. Backend flow is
covered here end-to-end; the UI contract is asserted from source.
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SFX = uuid.uuid4().hex[:8]
CLASS = f"AttFix {SFX}"
TODAY = date.today().isoformat()


def _world(client, db):
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    admin = User(name="Att Admin", username=f"att_admin_{uuid.uuid4().hex[:8]}",
                 pin_hash=hash_pin("123456"), role="Administrator",
                 is_active=True, school_id=1)
    db.add(admin); db.commit(); db.refresh(admin)
    h = {"Authorization": f"Bearer {create_access_token({'sub': admin.username})}"}
    students = []
    for name in ("Bilal", "Hamza", "Hassan"):
        s = Student(student_id=f"ATT-{uuid.uuid4().hex[:8].upper()}",
                    first_name=name, last_name="Test", father_name="Father",
                    guardian_phone="03001234567", class_name=CLASS,
                    section="A", admission_date=TODAY, monthly_fee=5000,
                    status="Active", school_id=1)
        db.add(s); db.commit(); db.refresh(s); students.append(s)
    return h, students


def test_daily_attendance_save_reload_monthly_duplicate(client, db):
    h, students = _world(client, db)
    day = client.get("/api/v1/attendance/day", headers=h, params={
        "class_name": CLASS, "attendance_date": TODAY}).json()
    assert day["counts"] == {"Present": 0, "Absent": 0, "Leave": 0,
                             "Unmarked": 3}
    entries = [{"student_id": students[0].id, "status": "Absent"},
               {"student_id": students[1].id, "status": "Leave"},
               {"student_id": students[2].id, "status": "Present"}]
    r = client.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLASS, "attendance_date": TODAY, "entries": entries})
    assert r.status_code == 200, r.text
    assert r.json()["counts"] == {"Present": 1, "Absent": 1, "Leave": 1,
                                  "Unmarked": 0}
    # reload persists
    day = client.get("/api/v1/attendance/day", headers=h, params={
        "class_name": CLASS, "attendance_date": TODAY}).json()
    assert {s["id"]: s["status"] for s in day["students"]} == {
        students[0].id: "Absent", students[1].id: "Leave",
        students[2].id: "Present"}
    # duplicate save upserts, no double count
    r = client.post("/api/v1/attendance/mark", headers=h, json={
        "class_name": CLASS, "attendance_date": TODAY, "entries": entries})
    assert r.json()["counts"]["Unmarked"] == 0
    monthly = client.get("/api/v1/attendance/monthly-summary", headers=h,
                         params={"class_name": CLASS,
                                 "month": TODAY[:7]}).json()
    rows = {x["id"]: x for x in monthly["students"]}
    assert rows[students[2].id]["attendance_percentage"] == 100.0
    assert rows[students[0].id]["absent"] == 1
    assert rows[students[1].id]["leave"] == 1


def test_attendance_ui_selected_state_is_visible():
    repo = Path(__file__).resolve().parents[3]
    page = (repo / "website/app/attendance/page.tsx").read_text()
    css = (repo / "website/app/globals.css").read_text()
    # selected status must have a real filled style + aria state + live counts
    assert "STATUS_STYLE" in page and "aria-pressed" in page
    assert "liveCounts" in page and "Mark all Present" in page
    assert 'marks[s.id] || "Present"' not in page  # no silent default
    assert ".bg-blue-600" in css  # chat/leave selected filters visible too


def test_class_names_canonical_no_duplicates(client, db):
    from backend.app.core.class_names import canonical_class_name
    from backend.app.models.academic import SchoolClass
    assert canonical_class_name("Class 5") == "Grade 5"
    assert canonical_class_name("grade-3") == "Grade 3"
    assert canonical_class_name("Playgroup") == "Playgroup"
    h, students = _world(client, db)
    # legacy-named student + duplicate configured classes
    legacy = Student(student_id=f"LEG-{SFX}", first_name="Legacy",
                     last_name="Kid", father_name="F",
                     guardian_phone="03001234567", class_name="Class 3",
                     section="A", admission_date=TODAY, monthly_fee=5000,
                     status="Active", school_id=1)
    db.add(legacy)
    db.add(SchoolClass(name="Class 3", display_order=5, is_active=True, school_id=1))
    db.add(SchoolClass(name="Grade 3", display_order=6, is_active=True, school_id=1))
    db.commit(); db.refresh(legacy)
    classes = client.get("/api/v1/students/classes/list", headers=h).json()
    names = classes if isinstance(classes, list) else classes.get("classes", [])
    assert names.count("Grade 3") == 1 and "Class 3" not in names
    import re as _re
    assert not any(_re.match(r"Class \d+$", str(c)) for c in names)  # custom names like "Class DuesA" from other tests are fine
    # attendance picker/filter: Grade 3 finds legacy Class 3 student too
    day = client.get("/api/v1/attendance/day", headers=h, params={
        "class_name": "Grade 3", "attendance_date": TODAY}).json()
    assert legacy.id in [s["id"] for s in day["students"]]
    day2 = client.get("/api/v1/attendance/day", headers=h, params={
        "class_name": "Class 3", "attendance_date": TODAY}).json()
    assert day2["class_name"] == "Grade 3"
    assert legacy.id in [s["id"] for s in day2["students"]]


def test_bulk_voucher_periods_and_template_json_string(client, db):
    """Bulk Print showed 0 students: template fields_config stored as a
    JSON string 500ed, Promise.all rejected, students never loaded; and
    the modal defaulted to a hardcoded month with no fees."""
    from backend.app.schemas.voucher_template import VoucherTemplateResponse
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    resp = VoucherTemplateResponse(
        id=1, name="Template", created_at=now, updated_at=now,
        fields_config='[{"field_id":"student_name","label":"Name"}]',
        styling_config='{"primary_color":"#000"}')
    assert resp.fields_config[0].field_id == "student_name"
    assert resp.styling_config["primary_color"] == "#000"
    h, students = _world(client, db)
    from backend.app.models.monthly_fee import MonthlyFee
    for s in students:
        db.add(MonthlyFee(student_id=s.id, billing_year=2026,
                          billing_month=12, billing_period="December 2026",
                          class_name=CLASS, total_due=5000, school_id=1))
    db.commit()
    r = client.get("/api/v1/monthly-fees/billing-periods", headers=h)
    assert r.status_code == 200, r.text
    periods = r.json()["periods"]
    dec = [x for x in periods if x["billing_period"] == "December 2026"]
    assert dec and dec[0]["fee_count"] >= 3
    assert set(s.id for s in students) <= set(dec[0]["student_ids"])
    repo = Path(__file__).resolve().parents[3]
    modal = (repo / "website/components/fee-generation/BulkPrintVoucherModal.tsx").read_text()
    assert "allSettled" in modal and "getBillingPeriods" in modal
    assert "August 2026" not in modal and "Switch to" in modal
