"""Phase 8B tests: sessions/holidays/calendar, student categories/groups/
documents, chapters/topics, departments/job letters, date sheet, bank
challan, reminder schedule, Excel exports, owner reports.

Until integration mounts routers in api.py / registers models in db/base.py,
this module mounts them and creates its tables itself (idempotent).
"""
import io
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase8b as m
from backend.app.models.expense import Expense, ExpenseCategory
from backend.app.models.fee_structure import FeeHead
from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
from backend.app.models.payment import Payment
from backend.app.models.phase4c import StaffMember
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

_paths = {getattr(r, "path", "") for r in app.routes}
if "/api/v1/academic-setup/sessions" not in _paths:
    from backend.app.api.v1.endpoints import phase8b as ep
    for router, prefix in [
            (ep.academic_setup_router, "/api/v1/academic-setup"),
            (ep.student_records_router, "/api/v1/student-records"),
            (ep.curriculum_router, "/api/v1/curriculum"),
            (ep.departments_router, "/api/v1/departments"),
            (ep.date_sheet_router, "/api/v1/date-sheet"),
            (ep.challan_router, "/api/v1/challan"),
            (ep.reminders_router, "/api/v1/reminders"),
            (ep.exports_router, "/api/v1/exports"),
            (ep.owner_reports_router, "/api/v1/owner-reports")]:
        app.include_router(router, prefix=prefix)
Base.metadata.create_all(bind=engine, tables=[
    getattr(m, n).__table__ for n in (
        "AcademicSession", "Holiday", "StudentCategory",
        "StudentCategoryMember", "StudentGroup", "StudentGroupMember",
        "StudentDocument", "SubjectChapter", "ChapterTopic", "Department",
        "JobLetter", "DateSheetEntry", "ChallanSetting", "ReminderRule",
        "ReminderLog")])

S = uuid.uuid4().hex[:8]
_W = {}
TODAY = date.today()


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    school_b = School(name=f"P8B School B {S}", slug=f"p8b-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"P8B {key}", username=f"p8b_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True,
                 school_id=sid)
        db.add(u); db.commit(); db.refresh(u); users[key] = u.username
    cls = f"P8BClass{S}"
    student = Student(student_id=f"P8B-{S}", first_name="Ali", last_name="Khan",
                      father_name="Father Khan", guardian_phone="03001234567",
                      class_name=cls, section="A",
                      admission_date="2026-01-01", monthly_fee=5000,
                      status="Active", school_id=1)
    student_b = Student(student_id=f"P8BB-{S}", first_name="Bee",
                        father_name="F", guardian_phone="03009999999",
                        class_name=cls, admission_date="2026-01-01",
                        monthly_fee=9000, status="Active",
                        school_id=school_b.id)
    db.add_all([student, student_b]); db.commit()
    db.refresh(student); db.refresh(student_b)
    due = (TODAY + timedelta(days=3)).isoformat()  # before_due(3) hits today
    fee = MonthlyFee(student_id=student.id, billing_year=TODAY.year,
                     billing_month=TODAY.month, billing_period="Test Month",
                     class_name=cls, due_date=due, current_amount=5000,
                     previous_arrears=1000, late_fee=200, total_due=6200,
                     paid_amount=1200, status="Partial", school_id=1)
    db.add(fee); db.commit(); db.refresh(fee)
    head = FeeHead(name=f"P8B Tuition {S}", fee_type="Recurring",
                   default_amount=5000, school_id=1)
    db.add(head); db.commit(); db.refresh(head)
    db.add(MonthlyFeeItem(monthly_fee_id=fee.id, fee_head_id=head.id,
                          head_name="Tuition",
                          fee_type="Recurring", amount=5000,
                          concession_amount=0, final_amount=5000, school_id=1))
    db.add(Payment(receipt_number=f"P8B-R-{S}", student_id=student.id,
                   payment_date=TODAY.isoformat(), amount=1200,
                   payment_method="Cash", school_id=1))
    db.add(Payment(receipt_number=f"P8B-RX-{S}", student_id=student.id,
                   payment_date=TODAY.isoformat(), amount=999,
                   payment_method="Cash", is_reversed=True, school_id=1))
    cat = ExpenseCategory(name=f"P8B Cat {S}", school_id=1)
    db.add(cat); db.commit(); db.refresh(cat)
    db.add(Expense(title="P8B expense", category_id=cat.id, amount=700,
                   expense_date=TODAY, school_id=1))
    staff = StaffMember(name="Sara Teacher", designation="Teacher",
                        basic_salary=45000, school_id=1)
    db.add(staff); db.commit(); db.refresh(staff)
    _W.update(users)
    _W.update(school_b=school_b.id, student_id=student.id,
              student_b_id=student_b.id, fee_id=fee.id, class_name=cls,
              staff_id=staff.id, due_date=due)
    return _W


def test_sessions_holidays_calendar_and_tenant_isolation(client, world):
    h, hb, hv = _h(world["admin"]), _h(world["admin_b"]), _h(world["viewer"])
    r = client.post("/api/v1/academic-setup/sessions", headers=h, json={
        "name": f"2026-27-{S}", "start_date": "2026-04-01",
        "end_date": "2027-03-31", "weekend_days": "5,6", "is_current": True})
    assert r.status_code == 201, r.text
    session = r.json()
    assert session["is_current"] is True
    # duplicate + bad dates + viewer write rejected
    assert client.post("/api/v1/academic-setup/sessions", headers=h, json={
        "name": f"2026-27-{S}", "start_date": "2026-04-01",
        "end_date": "2027-03-31"}).status_code == 409
    assert client.post("/api/v1/academic-setup/sessions", headers=h, json={
        "name": f"bad-{S}", "start_date": "2027-01-01",
        "end_date": "2026-01-01"}).status_code == 422
    assert client.post("/api/v1/academic-setup/sessions", headers=hv, json={
        "name": f"viewer-{S}", "start_date": "2026-04-01",
        "end_date": "2027-03-31"}).status_code == 403
    # tenant isolation: school B sees none of A's sessions, cannot edit
    assert all(s["id"] != session["id"] for s in client.get(
        "/api/v1/academic-setup/sessions", headers=hb).json())
    assert client.put(f"/api/v1/academic-setup/sessions/{session['id']}",
                      headers=hb, json={"name": "hijack"}).status_code == 404
    hol = client.post("/api/v1/academic-setup/holidays", headers=h, json={
        "session_id": session["id"], "name": f"Eid Break {S}",
        "start_date": "2026-04-06", "end_date": "2026-04-07",
        "holiday_type": "public"})
    assert hol.status_code == 201, hol.text
    cal = client.get("/api/v1/academic-setup/calendar", headers=h, params={
        "date_from": "2026-04-04", "date_to": "2026-04-08"}).json()
    by_date = {d["date"]: d for d in cal["days"]}
    assert by_date["2026-04-04"]["is_weekend"] is True    # Saturday
    assert by_date["2026-04-06"]["is_holiday"] is True     # Monday holiday
    assert by_date["2026-04-06"]["is_school_day"] is False
    assert by_date["2026-04-08"]["is_school_day"] is True  # Wednesday
    assert cal["summary"] == {"school_days": 1, "weekend_days": 2,
                              "holiday_days": 2}
    assert client.get("/api/v1/academic-setup/calendar", headers=h, params={
        "date_from": "2026-01-01", "date_to": "2027-06-01"}
    ).status_code == 422


def test_categories_groups_documents(client, world):
    h, hb = _h(world["admin"]), _h(world["admin_b"])
    cat = client.post("/api/v1/student-records/categories", headers=h,
                      json={"name": f"Merit {S}"}).json()
    added = client.post(
        f"/api/v1/student-records/categories/{cat['id']}/members",
        headers=h, json={"student_ids": [world["student_id"],
                                         world["student_id"]]})
    assert added.status_code == 201 and added.json()["added_count"] == 1
    again = client.post(
        f"/api/v1/student-records/categories/{cat['id']}/members",
        headers=h, json={"student_ids": [world["student_id"]]})
    assert again.json()["already_member"] == [world["student_id"]]
    # cross-tenant student cannot be added
    assert client.post(
        f"/api/v1/student-records/categories/{cat['id']}/members",
        headers=h, json={"student_ids": [world["student_b_id"]]}
    ).status_code == 404
    members = client.get(
        f"/api/v1/student-records/categories/{cat['id']}/members",
        headers=h).json()
    assert members[0]["student_name"] == "Ali Khan"
    assert client.get(
        f"/api/v1/student-records/categories/{cat['id']}/members",
        headers=hb).status_code == 404

    grp = client.post("/api/v1/student-records/groups", headers=h, json={
        "name": f"Red House {S}", "group_type": "house"}).json()
    client.post(f"/api/v1/student-records/groups/{grp['id']}/members",
                headers=h, json={"student_ids": [world["student_id"]],
                                 "role": "Captain"})
    gm = client.get(f"/api/v1/student-records/groups/{grp['id']}/members",
                    headers=h).json()
    assert gm[0]["role"] == "Captain"

    expiry = (TODAY + timedelta(days=10)).isoformat()
    doc = client.post("/api/v1/student-records/documents", headers=h, json={
        "student_id": world["student_id"], "document_type": "b_form",
        "title": "B-Form copy", "reference_number": f"BF-{S}",
        "expiry_date": expiry, "status": "verified"})
    assert doc.status_code == 201, doc.text
    assert doc.json()["expires_within_30_days"] is True
    assert client.post("/api/v1/student-records/documents", headers=h, json={
        "student_id": world["student_b_id"], "document_type": "photo",
        "title": "x"}).status_code == 404
    expiring = client.get("/api/v1/student-records/documents", headers=h,
                          params={"expiring_within_days": 30}).json()
    assert any(d["id"] == doc.json()["id"] for d in expiring)
    summary = client.get(
        f"/api/v1/student-records/students/{world['student_id']}/summary",
        headers=h).json()
    assert summary["categories"][0]["name"] == f"Merit {S}"
    assert summary["groups"][0]["name"] == f"Red House {S}"
    assert len(summary["documents"]) == 1


def test_chapters_topics_progress(client, world):
    h, hb = _h(world["admin"]), _h(world["admin_b"])
    ch = client.post("/api/v1/curriculum/chapters", headers=h, json={
        "class_name": world["class_name"], "subject": "Mathematics",
        "chapter_number": 1, "title": "Numbers"})
    assert ch.status_code == 201, ch.text
    ch = ch.json()
    for title, status in [("Counting", "completed"), ("Addition", "planned")]:
        r = client.post(f"/api/v1/curriculum/chapters/{ch['id']}/topics",
                        headers=h, json={"title": title, "status": status})
        assert r.status_code == 201
        if status == "completed":
            assert r.json()["taught_date"] == TODAY.isoformat()
    detail = client.get(f"/api/v1/curriculum/chapters/{ch['id']}",
                        headers=h).json()
    assert detail["topic_count"] == 2 and detail["progress_percent"] == 50.0
    assert client.get(f"/api/v1/curriculum/chapters/{ch['id']}",
                      headers=hb).status_code == 404
    prog = client.get("/api/v1/curriculum/progress", headers=h, params={
        "class_name": world["class_name"], "subject": "Mathematics"}).json()
    assert prog["progress_percent"] == 50.0


def test_departments_and_job_letter_pdf(client, world):
    h, hb = _h(world["admin"]), _h(world["admin_b"])
    dept = client.post("/api/v1/departments", headers=h, json={
        "name": f"Science {S}", "code": "SCI",
        "head_staff_id": world["staff_id"]})
    assert dept.status_code == 201, dept.text
    dept = dept.json()
    assert dept["head_name"] == "Sara Teacher"
    letter = client.post("/api/v1/departments/job-letters", headers=h, json={
        "staff_id": world["staff_id"], "department_id": dept["id"],
        "letter_type": "appointment", "joining_date": "2026-04-01",
        "probation_months": 3, "status": "issued"})
    assert letter.status_code == 201, letter.text
    letter = letter.json()
    assert letter["employee_name"] == "Sara Teacher"
    assert letter["salary"] == 45000
    assert letter["reference_number"].startswith("JL-")
    pdf = client.get(f"/api/v1/departments/job-letters/{letter['id']}/pdf",
                     headers=h)
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"
    assert client.get(f"/api/v1/departments/job-letters/{letter['id']}/pdf",
                      headers=hb).status_code == 404
    assert client.post("/api/v1/departments/job-letters", headers=h,
                       json={}).status_code == 422


def test_date_sheet_conflicts_and_print(client, world):
    h = _h(world["admin"])
    exam = f"First Term {S}"
    base = {"exam_name": exam, "class_name": world["class_name"],
            "section": "A", "exam_date": "2026-05-04",
            "start_time": "09:00", "end_time": "12:00", "room": "Hall 1",
            "max_marks": 100}
    r = client.post("/api/v1/date-sheet", headers=h,
                    json={**base, "subject": "Mathematics"})
    assert r.status_code == 201, r.text
    # same subject again -> 409; overlapping time -> 409
    assert client.post("/api/v1/date-sheet", headers=h, json={
        **base, "subject": "Mathematics", "exam_date": "2026-05-05"}
    ).status_code == 409
    assert client.post("/api/v1/date-sheet", headers=h, json={
        **base, "subject": "English", "start_time": "11:00",
        "end_time": "13:00"}).status_code == 409
    ok = client.post("/api/v1/date-sheet", headers=h, json={
        **base, "subject": "English", "exam_date": "2026-05-05"})
    assert ok.status_code == 201
    rows = client.get("/api/v1/date-sheet", headers=h,
                      params={"exam_name": exam}).json()
    assert [r["subject"] for r in rows] == ["Mathematics", "English"]
    assert rows[0]["weekday"] == "Monday"
    page = client.get("/api/v1/date-sheet/print", headers=h,
                      params={"exam_name": exam})
    assert page.status_code == 200 and "Date Sheet" in page.text
    assert "Mathematics" in page.text and "Hall 1" in page.text


def test_bank_challan_data_and_print(client, world):
    h, hb = _h(world["admin"]), _h(world["admin_b"])
    put = client.put("/api/v1/challan/settings", headers=h, json={
        "bank_name": "Test Bank", "branch_name": "Main Branch",
        "account_title": "Default School", "account_number": "0123456789",
        "iban": "PK00TEST0123456789", "show_bank_copy": True})
    assert put.status_code == 200, put.text
    data = client.get(f"/api/v1/challan/{world['fee_id']}", headers=h).json()
    assert data["balance"] == 5000 and data["amount_payable"] == 5000
    assert data["amount_in_words"] == "Five Thousand Rupees Only"
    assert data["bank_configured"] is True
    assert data["items"][0]["head_name"] == "Tuition"
    page = client.get(f"/api/v1/challan/{world['fee_id']}/print", headers=h)
    assert page.status_code == 200
    for label in ("Bank Copy", "School Copy", "Student Copy",
                  "0123456789", "Ali Khan", "Five Thousand"):
        assert label in page.text, label
    assert client.get(f"/api/v1/challan/{world['fee_id']}",
                      headers=hb).status_code == 404


def test_reminder_schedule_due_and_mark_sent(client, world):
    h = _h(world["admin"])
    seed = client.post("/api/v1/reminders/rules/seed-defaults", headers=h)
    assert seed.status_code == 201
    assert client.post("/api/v1/reminders/rules/seed-defaults",
                       headers=h).json()["created"] == 0  # idempotent
    due = client.get("/api/v1/reminders/due", headers=h).json()
    mine = [r for r in due["reminders"]
            if r["monthly_fee_id"] == world["fee_id"]]
    assert len(mine) == 1, due
    row = mine[0]
    assert row["balance"] == 5000 and row["phone_valid"] is True
    assert row["whatsapp_url"].startswith("https://wa.me/923001234567")
    assert "Ali Khan" in row["message"]
    marked = client.post("/api/v1/reminders/mark-sent", headers=h, json={
        "rule_id": row["rule_id"], "monthly_fee_id": world["fee_id"]})
    assert marked.status_code == 201
    due2 = client.get("/api/v1/reminders/due", headers=h).json()
    assert not [r for r in due2["reminders"]
                if r["monthly_fee_id"] == world["fee_id"]]
    due3 = client.get("/api/v1/reminders/due", headers=h,
                      params={"include_sent": True}).json()
    assert [r for r in due3["reminders"]
            if r["monthly_fee_id"] == world["fee_id"]
            and r["already_sent_today"]]


def test_excel_exports_real_xlsx_and_admin_only(client, world):
    h, hv = _h(world["admin"]), _h(world["viewer"])
    from openpyxl import load_workbook
    for path, needle in [("/api/v1/exports/students.xlsx", "Ali Khan"),
                         ("/api/v1/exports/fees.xlsx", "Test Month"),
                         ("/api/v1/exports/payments.xlsx", f"P8B-R-{S}")]:
        r = client.get(path, headers=h)
        assert r.status_code == 200, (path, r.text[:200])
        assert r.headers["x-export-format"] == "xlsx"
        assert r.content[:2] == b"PK"  # real xlsx zip
        wb = load_workbook(io.BytesIO(r.content))
        values = [str(c.value) for row in wb.active.iter_rows()
                  for c in row if c.value is not None]
        assert needle in values, (path, values[:20])
        assert client.get(path, headers=hv).status_code == 403


def test_owner_reports(client, world):
    h, hv = _h(world["admin"]), _h(world["viewer"])
    r = client.get("/api/v1/owner-reports/summary", headers=h,
                   params={"period": "custom",
                           "date_from": TODAY.isoformat(),
                           "date_to": TODAY.isoformat()})
    assert r.status_code == 200, r.text
    rep = r.json()
    assert rep["income"] >= 1200          # reversed 999 excluded below
    assert rep["expense"] >= 700
    assert rep["net"] == round(rep["income"] - rep["expense"], 2)
    # Pool outstanding: current 5000 + late 200 - paid 1200 = 4000
    # (previous_arrears 1000 excluded, it re-includes prior charges).
    # Exact, module-isolated value; previously other modules' dues
    # inflated this school-wide total past 5000.
    assert rep["outstanding_total"] == 4000
    methods = {x["method"]: x["amount"] for x in rep["income_by_method"]}
    assert methods.get("Cash", 0) >= 1200
    assert rep["series"] and rep["series_granularity"] == "day"
    assert client.get("/api/v1/owner-reports/summary", headers=hv
                      ).status_code == 403
    trend = client.get("/api/v1/owner-reports/monthly-trend", headers=h,
                       params={"months": 6}).json()
    assert len(trend["series"]) == 6
    classes = client.get("/api/v1/owner-reports/class-collection",
                         headers=h).json()
    mine = [c for c in classes["classes"]
            if c["class_name"] == world["class_name"]]
    assert mine and mine[0]["billed"] >= 6200 and mine[0]["balance"] >= 5000


def test_amount_in_words():
    from backend.app.api.v1.endpoints.phase8b import amount_in_words
    assert amount_in_words(0) == "Zero Rupees Only"
    assert amount_in_words(1500) == "One Thousand Five Hundred Rupees Only"
    assert amount_in_words(125000) == \
        "One Lakh Twenty Five Thousand Rupees Only"
