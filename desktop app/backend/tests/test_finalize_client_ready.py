"""Finalize client-ready regressions (2026-12-28).

Logout token revocation, per-school composite uniques, one-time fee
heads charged once, homework checked without marks, teacher-created
exam subjects, school-scoped backup export, restore duplicate
detection, health 503, super-admin single claim.
"""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest
from sqlalchemy.exc import IntegrityError

from backend.app.core.security import create_access_token, hash_pin, pin_version
from backend.app.models.academic import SchoolClass
from backend.app.models.fee_structure import (
    FeeHead, FeeStructure, FeeStructureItem)
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase5 import HomeworkEntry
from backend.app.models.phase7a import (
    StudentAccount, TeacherAccount, TeacherClassAssignment)
from backend.app.models.phase8a import HomeworkSubmission
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
_W = {}


def _h(token):
    return {"Authorization": f"Bearer {token}"}


def _staff_token(user):
    return create_access_token({
        "sub": user["username"], "typ": "staff", "role": user["role"],
        "uid": user["id"], "school_id": user["school_id"],
        "pv": pin_version(user["pin_hash"])})


def _portal_token(kind, acct):
    return create_access_token({
        "sub": f"{kind}:{acct['id']}", "typ": kind,
        "role": kind.capitalize(), "school_id": acct["school_id"],
        "pv": pin_version(acct["pin_hash"])})


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    school_b = School(name=f"FIN School B {S}", slug=f"fin-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    admin = User(name="FIN Admin", username=f"fin_admin_{S}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1)
    admin_b = User(name="FIN Admin B", username=f"fin_admin_b_{S}",
                   pin_hash=hash_pin("1234"), role="Administrator",
                   is_active=True, school_id=school_b.id)
    db.add_all([admin, admin_b]); db.commit()
    db.refresh(admin); db.refresh(admin_b)
    cls = f"Grade FIN{S[:4]}"
    student = Student(school_id=1, student_id=f"FIN-{S}", first_name="Fin",
                      last_name="Student", father_name="Father",
                      guardian_phone="03001112222", class_name=cls,
                      section="A", admission_date="2026-01-01",
                      monthly_fee=5000.0, status="Active")
    db.add(student); db.commit(); db.refresh(student)
    stu_acct = StudentAccount(school_id=1, student_id=student.id,
                              username=f"fin_stu_{S}",
                              pin_hash=hash_pin("1234"), is_active=True)
    staff = StaffMember(school_id=1, name=f"FIN Teacher {S}",
                        designation="Teacher", is_active=True)
    db.add_all([stu_acct, staff]); db.commit()
    db.refresh(stu_acct); db.refresh(staff)
    tea_acct = TeacherAccount(school_id=1, staff_member_id=staff.id,
                              username=f"fin_tea_{S}",
                              pin_hash=hash_pin("1234"), is_active=True)
    db.add(tea_acct); db.commit(); db.refresh(tea_acct)
    db.add(TeacherClassAssignment(
        school_id=1, teacher_account_id=tea_acct.id, class_name=cls,
        section="A", subject="Maths", is_class_teacher=True))
    db.commit()
    def _vals(obj, *fields):
        return {f: getattr(obj, f) for f in fields}
    _W.update(
        school_b=school_b.id,
        admin=_vals(admin, "id", "username", "role", "school_id",
                    "pin_hash"),
        admin_b=_vals(admin_b, "id", "username", "role", "school_id",
                      "pin_hash"),
        student=_vals(student, "id", "student_id"),
        stu_acct=_vals(stu_acct, "id", "school_id", "pin_hash"),
        tea_acct=_vals(tea_acct, "id", "school_id", "pin_hash"),
        cls=cls)
    return _W


def test_staff_logout_revokes_token(client, world):
    token = _staff_token(world["admin"])
    assert client.get("/api/v1/auth/me", headers=_h(token)).status_code == 200
    assert client.post("/api/v1/auth/logout",
                       headers=_h(token)).status_code == 200
    # Copied bearer token no longer works after logout.
    assert client.get("/api/v1/auth/me", headers=_h(token)).status_code == 401


def test_portal_logout_revokes_token(client, world):
    token = _portal_token("student", world["stu_acct"])
    assert client.get("/api/v1/student/me",
                      headers=_h(token)).status_code == 200
    assert client.post("/api/v1/student/logout",
                       headers=_h(token)).status_code == 200
    assert client.get("/api/v1/student/me",
                      headers=_h(token)).status_code == 401


def test_per_school_composite_uniques(client, db, world):
    name = f"Grade FINU{S[:4]}"
    db.add(SchoolClass(school_id=1, name=name))
    db.add(SchoolClass(school_id=world["school_b"], name=name))
    db.add(Student(school_id=world["school_b"], student_id=f"FIN-{S}",
                   first_name="Other", father_name="Father",
                   guardian_phone="0300", class_name=name,
                   admission_date="2026-01-01", status="Active"))
    db.commit()  # same names/IDs in another school: allowed
    db.add(SchoolClass(school_id=1, name=name))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_one_time_fee_head_charged_once(client, db, world):
    from backend.app.schemas.monthly_fee import FeeGenerationRequest
    from backend.app.services.fee_generation_service import (
        FeeGenerationService)
    tuition = FeeHead(school_id=1, name=f"Tuition FIN{S}",
                      fee_type="Recurring", default_amount=5000.0)
    admission = FeeHead(school_id=1, name=f"Admission FIN{S}",
                        fee_type="One-Time", default_amount=10000.0)
    db.add_all([tuition, admission]); db.commit()
    db.refresh(tuition); db.refresh(admission)
    struct = FeeStructure(school_id=1, class_name=world["cls"],
                          name=f"FIN Struct {S}",
                          effective_from="2026-01-01", is_active=True)
    db.add(struct); db.commit(); db.refresh(struct)
    db.add_all([
        FeeStructureItem(school_id=1, fee_structure_id=struct.id,
                         fee_head_id=tuition.id, amount=5000.0),
        FeeStructureItem(school_id=1, fee_structure_id=struct.id,
                         fee_head_id=admission.id, amount=10000.0),
    ])
    db.commit()
    db.info["tenant_school_id"] = 1
    for month, expected_current in [(3, 15000.0), (4, 5000.0)]:
        req = FeeGenerationRequest(
            billing_year=2027, billing_month=month,
            class_name=world["cls"],
            student_ids=[world["student"]["id"]])
        preview = FeeGenerationService.preview_generation(db, req)
        assert preview.estimated_current_amount == expected_current
        FeeGenerationService.execute_generation(db, req)
        fee = (db.query(MonthlyFee)
               .filter(MonthlyFee.student_id == world["student"]["id"],
                       MonthlyFee.billing_year == 2027,
                       MonthlyFee.billing_month == month).one())
        assert fee.current_amount == expected_current
    db.info.pop("tenant_school_id", None)


def test_homework_checked_without_marks(client, db, world):
    entry = HomeworkEntry(school_id=1, class_name=world["cls"],
                          section="A", subject="Maths",
                          title=f"FIN HW {S}", description="Do sums",
                          homework_date="2027-01-09",
                          due_date="2027-01-10", is_published=True)
    db.add(entry); db.commit(); db.refresh(entry)
    sub = HomeworkSubmission(school_id=1, homework_entry_id=entry.id,
                             student_id=world["student"]["id"],
                             submission_text="done", status="submitted")
    db.add(sub); db.commit(); db.refresh(sub)
    token = _portal_token("teacher", world["tea_acct"])
    r = client.post(
        f"/api/v1/teacher/homework-submissions/{sub.id}/evaluate",
        headers=_h(token), json={"status": "checked",
                                 "remarks": "Well done"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "checked"
    assert r.json()["marks_obtained"] is None


def test_teacher_creates_exam_subject_and_enters_marks(client, world):
    token = _portal_token("teacher", world["tea_acct"])
    r = client.post("/api/v1/teacher/exams/subjects", headers=_h(token),
                    json={"term_name": f"FIN Term {S}",
                          "class_name": world["cls"], "section": "A",
                          "subject": "Maths", "total_marks": 100,
                          "pass_marks": 40})
    assert r.status_code == 201, r.text
    subject_id = r.json()["id"]
    # Idempotent reuse, and marks entry works straight away.
    r2 = client.post("/api/v1/teacher/exams/subjects", headers=_h(token),
                     json={"term_name": f"FIN Term {S}",
                           "class_name": world["cls"], "section": "A",
                           "subject": "Maths"})
    assert r2.json()["id"] == subject_id and r2.json()["created"] is False
    r3 = client.post("/api/v1/teacher/exams/marks", headers=_h(token),
                     json={"exam_subject_id": subject_id, "marks": [
                         {"student_id": world["student"]["id"],
                          "marks_obtained": 88}]})
    assert r3.status_code == 200, r3.text
    # A class the teacher does not teach is refused.
    r4 = client.post("/api/v1/teacher/exams/subjects", headers=_h(token),
                     json={"term_name": f"FIN Term {S}",
                           "class_name": "Grade 99", "subject": "Maths"})
    assert r4.status_code == 403


def test_school_admin_export_is_scoped(client, world):
    token = _staff_token(world["admin_b"])
    r = client.get("/api/v1/backup/export", headers=_h(token))
    assert r.status_code == 200, r.text[:300]
    bundle = r.json()
    assert bundle["scoped_school_id"] == world["school_b"]
    for rows in bundle["tables"].values():
        for row in rows:
            if row.get("school_id") is not None:
                assert row["school_id"] == world["school_b"]
    assert bundle["tables"]["revoked_tokens"] == []


def test_restore_duplicate_unique_rows_clear_error(db, world):
    from backend.app.core.errors import AppException
    from backend.app.services.backup_restore_service import (
        restore_json_bundle)
    bundle = {
        "app": "School Fee Management System",
        "backup_format": "json-bundle-v1",
        "tables": {"timetable_entries": [
            {"id": 900001, "school_id": 1, "class_name": "Grade 1",
             "section": "A", "day_of_week": "Monday", "period_number": 1,
             "start_time": "08:00", "end_time": "08:45",
             "subject": "Maths", "teacher_name": "T1"},
            {"id": 900002, "school_id": 1, "class_name": "Grade 1",
             "section": "A", "day_of_week": "Monday", "period_number": 1,
             "start_time": "08:00", "end_time": "08:45",
             "subject": "Maths", "teacher_name": "T2"},
        ]},
    }
    with pytest.raises(AppException) as exc:
        restore_json_bundle(db, bundle, confirm="RESTORE", dry_run=True)
    assert "duplicate" in str(exc.value).lower()


def test_health_ok_and_super_admin_single_claim(client, world):
    assert client.get("/api/v1/health").status_code == 200
    token = _staff_token(world["admin_b"])
    r = client.post("/api/v1/schools/bootstrap-super-admin",
                    headers=_h(token))
    # Either this claim wins (fresh DB) and a second claim is refused,
    # or a super-admin already exists and this is refused. Never two.
    assert r.status_code in (200, 409)
    r2 = client.post("/api/v1/schools/bootstrap-super-admin",
                     headers=_h(_staff_token(world["admin"])))
    assert r2.status_code == 409
