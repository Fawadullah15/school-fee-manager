"""Phase 8A endpoints (schemas inline, new-file only): homework
submission/evaluation, birthday alerts, notifications centre, PWA push
subscription storage + VAPID-ready payload builder.

Routers / suggested mounts (coordinator, api.py):
  homework_submissions_router /homework-submissions
      POST /parent, GET /parent/mine     parent submits for a linked child
      POST /student, GET /student/mine   student submits own work
      GET  "" , POST /record             staff list / record on behalf
      POST /{id}/evaluate                staff evaluate / return
      GET  /teacher, POST /teacher/{id}/evaluate   scoped teacher
      GET  /report?homework_entry_id=|class_name=  class submission report
  birthdays_router            /birthdays
      GET "" ?on=&days=  today + upcoming (students + staff)
      PUT/DELETE /staff/{staff_member_id}   staff date of birth
      POST /generate-notices  birthday Notice + notification (idempotent)
  notifications_router        /notifications
      POST "" (staff create), DELETE /{id} (admin)
      GET /staff|/parent|/student|/teacher (+ /unread-count,
          POST /{audience}/read-all, POST /{audience}/{id}/read)
      POST /generate/fee-alerts|absence-alerts|exam-alerts (from live data)
      POST /push/{staff,parent,student,teacher}  store subscription
      GET/DELETE /push/staff[/{id}]  masked list / remove own
      GET /push/vapid-public-key, POST /push/payload-preview
Also register models in db/base.py and add a phase8a migration.

Free push limits (documented, no paid sending anywhere in this phase):
Web Push itself has no per-message fee -- delivery runs over the browser
vendor's push service (FCM / Mozilla autopush / Apple) -- but it is not
magic: it needs HTTPS, a self-generated VAPID keypair (free; public key
via env VAPID_PUBLIC_KEY, private key stays server-side and is never
returned), explicit user permission per browser/device, and on iOS an
installed PWA (16.4+). Subscriptions expire or are revoked (a sender must
prune 404/410 endpoints), payloads are capped around 4 KB, delivery is
best-effort with a TTL, and there is no delivery receipt. Encrypting and
signing a real send needs RFC 8291/8292 implementation (e.g. pywebpush),
which is not a current dependency, so this phase stores subscriptions and
builds the exact payload/headers a sender would use, and sends nothing.
The in-app notifications centre is therefore the source of truth; push,
when wired later, is only a wake-up copy of the same row.
"""
import hashlib
import os
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.api.v1.endpoints.phase7a import (
    _teacher_may_access, get_current_student, get_current_teacher,
    teacher_scope)
from backend.app.core.auth_deps import (get_current_active_user, require_admin,
                                        require_cashier_or_admin)
from backend.app.core.parent_auth import get_current_parent
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import (AttendanceRecord, ExamSubject,
                                                 ExamTerm)
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import (Notice, ParentAccount,
                                              ParentStudentLink)
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase5 import HomeworkEntry
from backend.app.models.phase7a import (StudentAccount, TeacherAccount,
                                        TeacherClassAssignment)
from backend.app.models.phase8a import (AppNotification, HomeworkSubmission,
                                        NotificationRead, PushSubscription,
                                        StaffBirthday)
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services import role_flow_service as _flow

homework_submissions_router = APIRouter()
birthdays_router = APIRouter()
notifications_router = APIRouter()

AUDIENCES = ("staff", "parent", "student", "teacher", "all")
CATEGORIES = ("general", "fee", "absence", "exam", "homework", "birthday",
              "notice")
FREE_PUSH_LIMITS = {
    "cost": "No per-message fee: browser-vendor push services are free; "
            "no paid provider is used or required.",
    "requirements": ["HTTPS origin", "self-generated VAPID keypair (free)",
                     "user permission per browser/device",
                     "iOS: installed PWA, iOS 16.4+"],
    "limits": ["payload ~4 KB max", "best-effort delivery, TTL-bound, "
               "no delivery receipts",
               "subscriptions expire/are revoked; prune on 404/410",
               "one subscription per browser/device, not per person"],
    "status": "Subscriptions are stored and payloads built; nothing is "
              "sent until an RFC 8291 sender (e.g. pywebpush) is wired. "
              "The in-app centre is the source of truth.",
}


# ---------------------------------------------------------------- helpers
def _school(db, actor):
    return active_tenant(db) or getattr(actor, "school_id", None) or 1


def _parse_date(value, field="date"):
    try:
        return date.fromisoformat(str(value)[:10])
    except Exception:
        raise HTTPException(422, f"Invalid {field}: {value!r} (expected YYYY-MM-DD)")


def _today():
    return date.today()


def _check_link_url(url, field="file_url"):
    if url is None:
        return None
    url = url.strip()
    if not url:
        return None
    if url.startswith("/") and not url.startswith("//"):
        return url
    if urlparse(url).scheme in ("http", "https"):
        return url
    raise HTTPException(422, f"{field} must be an http(s) link or an in-app /path")


def _notify(db, school, *, audience, title, body=None, category="general",
            recipient_id=None, class_name=None, section=None, link_url=None,
            related_type=None, related_id=None, dedupe_key=None,
            created_by_user_id=None):
    """Create a notification, or return (existing, False) on dedupe hit."""
    if dedupe_key:
        existing = (db.query(AppNotification)
                    .filter(AppNotification.school_id == school,
                            AppNotification.dedupe_key == dedupe_key).first())
        if existing:
            return existing, False
    row = AppNotification(
        school_id=school, audience=audience, recipient_id=recipient_id,
        class_name=class_name, section=section, category=category,
        title=title[:300], body=body, link_url=link_url,
        related_type=related_type, related_id=related_id,
        dedupe_key=dedupe_key, created_by_user_id=created_by_user_id)
    db.add(row)
    db.flush()
    return row, True


def _parents_of(db, school, student_id):
    return [link.parent_account_id for link in
            db.query(ParentStudentLink)
            .filter(ParentStudentLink.school_id == school,
                    ParentStudentLink.student_id == student_id).all()]


def _notify_family(db, school, student, *, title, body, category,
                   dedupe_prefix, link_url=None, related_type=None,
                   related_id=None):
    """Parents of the student, or the student directly if none linked."""
    parents = _parents_of(db, school, student.id)
    created = 0
    if parents:
        for pid in parents:
            _, made = _notify(
                db, school, audience="parent", recipient_id=pid, title=title,
                body=body, category=category, link_url=link_url,
                related_type=related_type, related_id=related_id,
                dedupe_key=f"{dedupe_prefix}:parent:{pid}")
            created += int(made)
    else:
        _, made = _notify(
            db, school, audience="student", recipient_id=student.id,
            title=title, body=body, category=category, link_url=link_url,
            related_type=related_type, related_id=related_id,
            dedupe_key=f"{dedupe_prefix}:student:{student.id}")
        created += int(made)
    return created


# ================================================================ HOMEWORK
class SubmissionIn(BaseModel):
    homework_entry_id: int
    student_id: Optional[int] = None  # parent/staff only; student = own
    submission_text: Optional[str] = Field(None, max_length=20000)
    file_url: Optional[str] = Field(None, max_length=1000)
    file_name: Optional[str] = Field(None, max_length=300)


class EvaluateIn(BaseModel):
    status: str = Field("evaluated",
                        pattern="^(evaluated|returned|checked)$")
    marks_obtained: Optional[float] = None
    total_marks: Optional[float] = None
    remarks: Optional[str] = Field(None, max_length=5000)


def _entry_and_student(db, school, entry_id, student):
    entry = (db.query(HomeworkEntry)
             .filter(HomeworkEntry.id == entry_id,
                     HomeworkEntry.school_id == school).first())
    if not entry or not entry.is_published:
        raise HTTPException(404, "Homework entry not found")
    if (entry.class_name != student.class_name
            or (entry.section and entry.section != student.section)):
        raise HTTPException(
            403, "This homework is not for this student's class/section")
    return entry


def _sub_dict(db, row):
    student = db.query(Student).filter(Student.id == row.student_id).first()
    entry = (db.query(HomeworkEntry)
             .filter(HomeworkEntry.id == row.homework_entry_id).first())
    return {
        "id": row.id, "homework_entry_id": row.homework_entry_id,
        "student_id": row.student_id,
        "student_name": student.full_name if student else None,
        "class_name": entry.class_name if entry else None,
        "section": entry.section if entry else None,
        "subject": entry.subject if entry else None,
        "homework_title": entry.title if entry else None,
        "due_date": entry.due_date if entry else None,
        "submitted_by_type": row.submitted_by_type,
        "submission_text": row.submission_text, "file_url": row.file_url,
        "file_name": row.file_name, "status": row.status,
        "is_late": bool(row.is_late), "attempt_count": row.attempt_count,
        "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
        "marks_obtained": row.marks_obtained, "total_marks": row.total_marks,
        "remarks": row.remarks,
        "evaluated_at": row.evaluated_at.isoformat() if row.evaluated_at else None,
    }


def _upsert_submission(db, school, entry, student, payload, by_type,
                       parent_id=None, student_account_id=None):
    text = (payload.submission_text or "").strip() or None
    file_url = _check_link_url(payload.file_url)
    if not text and not file_url:
        raise HTTPException(422, "Submit homework text or a file link (or both)")
    is_late = bool(entry.due_date and entry.due_date < _today().isoformat())
    row = (db.query(HomeworkSubmission)
           .filter(HomeworkSubmission.school_id == school,
                   HomeworkSubmission.homework_entry_id == entry.id,
                   HomeworkSubmission.student_id == student.id).first())
    if row and row.status == "evaluated":
        raise HTTPException(
            409, "This homework is already evaluated. Ask the teacher to "
                 "return it before resubmitting.")
    if row:
        row.submission_text, row.file_url = text, file_url
        row.file_name = payload.file_name
        row.submitted_by_type = by_type
        row.parent_account_id = parent_id
        row.student_account_id = student_account_id
        row.status, row.is_late = "submitted", is_late
        row.attempt_count = (row.attempt_count or 1) + 1
        row.submitted_at = datetime.now(timezone.utc)
        row.marks_obtained = row.total_marks = row.remarks = None
        row.evaluated_by_user_id = row.evaluated_by_teacher_id = None
        row.evaluated_at = None
    else:
        row = HomeworkSubmission(
            school_id=school, homework_entry_id=entry.id,
            student_id=student.id, submitted_by_type=by_type,
            parent_account_id=parent_id,
            student_account_id=student_account_id, submission_text=text,
            file_url=file_url, file_name=payload.file_name,
            status="submitted", is_late=is_late, attempt_count=1)
        db.add(row)
    db.flush()
    _notify(db, school, audience="staff", category="homework",
            title=f"Homework submitted: {entry.subject} ({entry.class_name})",
            body=f"{student.full_name} submitted attempt {row.attempt_count}"
                 f"{' (late)' if is_late else ''}.",
            link_url="/notifications", related_type="homework_submission",
            related_id=row.id,
            dedupe_key=f"hw-sub:{row.id}:{row.attempt_count}")
    db.commit()
    db.refresh(row)
    return row


def _evaluate(db, school, row, payload, user_id=None, teacher_id=None):
    if payload.status == "evaluated":
        if payload.marks_obtained is None or payload.total_marks is None:
            raise HTTPException(422, "marks_obtained and total_marks are "
                                     "required to evaluate")
        if payload.total_marks <= 0 or not (
                0 <= payload.marks_obtained <= payload.total_marks):
            raise HTTPException(422, "Marks must be between 0 and total_marks")
    elif payload.marks_obtained is not None and payload.total_marks:
        if not (0 <= payload.marks_obtained <= payload.total_marks):
            raise HTTPException(422, "Marks must be between 0 and total_marks")
    row.status = payload.status
    row.marks_obtained = payload.marks_obtained
    row.total_marks = payload.total_marks
    row.remarks = payload.remarks
    row.evaluated_by_user_id = user_id
    row.evaluated_by_teacher_id = teacher_id
    row.evaluated_at = datetime.now(timezone.utc)
    db.flush()
    student = db.query(Student).filter(Student.id == row.student_id).first()
    entry = (db.query(HomeworkEntry)
             .filter(HomeworkEntry.id == row.homework_entry_id).first())
    if student and entry:
        if payload.status == "checked":
            title = f"Homework checked: {entry.subject}"
            body = (f"{student.full_name}'s homework was checked."
                    + (f" {payload.remarks}" if payload.remarks else ""))
        elif payload.status == "evaluated":
            title = f"Homework evaluated: {entry.subject}"
            body = (f"{student.full_name} scored {payload.marks_obtained:g}/"
                    f"{payload.total_marks:g}."
                    + (f" {payload.remarks}" if payload.remarks else ""))
        else:
            title = f"Homework returned: {entry.subject}"
            body = (f"{student.full_name}'s homework was returned for "
                    f"resubmission."
                    + (f" {payload.remarks}" if payload.remarks else ""))
        _notify_family(
            db, school, student, title=title, body=body, category="homework",
            link_url="/notifications", related_type="homework_submission",
            related_id=row.id,
            dedupe_prefix=(f"hw-eval:{row.id}:{row.attempt_count}:"
                           f"{payload.status}:{payload.marks_obtained}"))
    db.commit()
    db.refresh(row)
    return row


@homework_submissions_router.post("/parent", status_code=201)
def parent_submit(payload: SubmissionIn,
                  parent: ParentAccount = Depends(get_current_parent),
                  db: Session = Depends(get_db)):
    school = parent.school_id
    if not payload.student_id:
        raise HTTPException(422, "student_id is required")
    linked = (db.query(ParentStudentLink)
              .filter(ParentStudentLink.school_id == school,
                      ParentStudentLink.parent_account_id == parent.id,
                      ParentStudentLink.student_id == payload.student_id)
              .first())
    if not linked:
        raise HTTPException(403, "This student is not linked to your account")
    student = (db.query(Student)
               .filter(Student.id == payload.student_id,
                       Student.school_id == school).first())
    if not student:
        raise HTTPException(404, "Student not found")
    entry = _entry_and_student(db, school, payload.homework_entry_id, student)
    row = _upsert_submission(db, school, entry, student, payload, "parent",
                             parent_id=parent.id)
    _flow.safe(_flow.on_homework_submitted, db, school, row)
    return _sub_dict(db, row)


@homework_submissions_router.get("/parent/mine")
def parent_my_submissions(parent: ParentAccount = Depends(get_current_parent),
                          db: Session = Depends(get_db)):
    child_ids = [l.student_id for l in db.query(ParentStudentLink).filter(
        ParentStudentLink.school_id == parent.school_id,
        ParentStudentLink.parent_account_id == parent.id).all()]
    rows = (db.query(HomeworkSubmission)
            .filter(HomeworkSubmission.school_id == parent.school_id,
                    HomeworkSubmission.student_id.in_(child_ids or [-1]))
            .order_by(HomeworkSubmission.id.desc()).limit(200).all())
    return [_sub_dict(db, r) for r in rows]


@homework_submissions_router.post("/student", status_code=201)
def student_submit(payload: SubmissionIn,
                   account: StudentAccount = Depends(get_current_student),
                   db: Session = Depends(get_db)):
    student = (db.query(Student)
               .filter(Student.id == account.student_id,
                       Student.school_id == account.school_id).first())
    if not student:
        raise HTTPException(404, "Student not found")
    entry = _entry_and_student(db, account.school_id,
                               payload.homework_entry_id, student)
    row = _upsert_submission(db, account.school_id, entry, student, payload,
                             "student", student_account_id=account.id)
    _flow.safe(_flow.on_homework_submitted, db, account.school_id, row)
    return _sub_dict(db, row)


@homework_submissions_router.get("/student/mine")
def student_my_submissions(
        account: StudentAccount = Depends(get_current_student),
        db: Session = Depends(get_db)):
    rows = (db.query(HomeworkSubmission)
            .filter(HomeworkSubmission.school_id == account.school_id,
                    HomeworkSubmission.student_id == account.student_id)
            .order_by(HomeworkSubmission.id.desc()).limit(200).all())
    return [_sub_dict(db, r) for r in rows]


@homework_submissions_router.get("")
def staff_list_submissions(
        homework_entry_id: Optional[int] = None,
        class_name: Optional[str] = None, status: Optional[str] = None,
        user: User = Depends(get_current_active_user),
        db: Session = Depends(get_db)):
    school = _school(db, user)
    q = (db.query(HomeworkSubmission)
         .filter(HomeworkSubmission.school_id == school))
    if homework_entry_id:
        q = q.filter(HomeworkSubmission.homework_entry_id == homework_entry_id)
    if status:
        q = q.filter(HomeworkSubmission.status == status)
    rows = q.order_by(HomeworkSubmission.id.desc()).limit(500).all()
    out = [_sub_dict(db, r) for r in rows]
    if class_name:
        out = [o for o in out if o["class_name"] == class_name]
    return out


@homework_submissions_router.post("/record", status_code=201)
def staff_record_submission(payload: SubmissionIn,
                            user: User = Depends(require_cashier_or_admin),
                            db: Session = Depends(get_db)):
    """Staff record a submission handed in on paper / in class."""
    school = _school(db, user)
    if not payload.student_id:
        raise HTTPException(422, "student_id is required")
    student = (db.query(Student)
               .filter(Student.id == payload.student_id,
                       Student.school_id == school).first())
    if not student:
        raise HTTPException(404, "Student not found")
    entry = _entry_and_student(db, school, payload.homework_entry_id, student)
    row = _upsert_submission(db, school, entry, student, payload, "staff")
    return _sub_dict(db, row)


@homework_submissions_router.get("/report")
def class_submission_report(
        homework_entry_id: Optional[int] = None,
        class_name: Optional[str] = None, section: Optional[str] = None,
        user: User = Depends(get_current_active_user),
        db: Session = Depends(get_db)):
    school = _school(db, user)
    if homework_entry_id:
        entry = (db.query(HomeworkEntry)
                 .filter(HomeworkEntry.id == homework_entry_id,
                         HomeworkEntry.school_id == school).first())
        if not entry:
            raise HTTPException(404, "Homework entry not found")
        roster_q = (db.query(Student)
                    .filter(Student.school_id == school,
                            Student.class_name == entry.class_name,
                            Student.status == "Active"))
        if entry.section:
            roster_q = roster_q.filter(Student.section == entry.section)
        roster = roster_q.order_by(Student.first_name).all()
        subs = {s.student_id: s for s in db.query(HomeworkSubmission).filter(
            HomeworkSubmission.school_id == school,
            HomeworkSubmission.homework_entry_id == entry.id).all()}
        rows, marks = [], []
        for st in roster:
            sub = subs.get(st.id)
            if sub and sub.status == "evaluated" and sub.marks_obtained is not None:
                marks.append(sub.marks_obtained)
            rows.append({
                "student_id": st.id, "student_name": st.full_name,
                "section": st.section,
                "submission_status": sub.status if sub else "missing",
                "is_late": bool(sub.is_late) if sub else False,
                "marks_obtained": sub.marks_obtained if sub else None,
                "total_marks": sub.total_marks if sub else None,
                "submission_id": sub.id if sub else None})
        submitted = sum(1 for r in rows if r["submission_status"] != "missing")
        return {
            "homework_entry_id": entry.id, "class_name": entry.class_name,
            "section": entry.section, "subject": entry.subject,
            "due_date": entry.due_date, "total_students": len(rows),
            "submitted": submitted, "missing": len(rows) - submitted,
            "evaluated": sum(1 for r in rows
                             if r["submission_status"] == "evaluated"),
            "returned": sum(1 for r in rows
                            if r["submission_status"] == "returned"),
            "late": sum(1 for r in rows if r["is_late"]),
            "average_marks": round(sum(marks) / len(marks), 2) if marks else None,
            "students": rows}
    if class_name:
        entries = (db.query(HomeworkEntry)
                   .filter(HomeworkEntry.school_id == school,
                           HomeworkEntry.class_name == class_name)
                   .order_by(HomeworkEntry.homework_date.desc()).all())
        if section:
            entries = [e for e in entries if e.section in (None, section)]
        roster = (db.query(Student)
                  .filter(Student.school_id == school,
                          Student.class_name == class_name,
                          Student.status == "Active").count())
        per_entry = []
        for e in entries:
            subs = (db.query(HomeworkSubmission)
                    .filter(HomeworkSubmission.school_id == school,
                            HomeworkSubmission.homework_entry_id == e.id)
                    .all())
            per_entry.append({
                "homework_entry_id": e.id, "subject": e.subject,
                "homework_date": e.homework_date, "due_date": e.due_date,
                "submitted": len(subs),
                "evaluated": sum(1 for s in subs if s.status == "evaluated"),
                "missing": max(0, roster - len(subs))})
        return {"class_name": class_name, "section": section,
                "total_students": roster, "entries": per_entry}
    raise HTTPException(422, "Give homework_entry_id or class_name")





@homework_submissions_router.get("/teacher")
def teacher_list_submissions(
        account: TeacherAccount = Depends(get_current_teacher),
        db: Session = Depends(get_db)):
    scope = teacher_scope(db, account)
    classes = {cls for cls, _sec in scope}
    if not classes:
        return []
    rows = (db.query(HomeworkSubmission, HomeworkEntry, Student)
            .join(HomeworkEntry,
                  HomeworkSubmission.homework_entry_id == HomeworkEntry.id)
            .join(Student, HomeworkSubmission.student_id == Student.id)
            .filter(HomeworkSubmission.school_id == account.school_id,
                    HomeworkEntry.class_name.in_(classes))
            .order_by(HomeworkSubmission.id.desc()).all())
    out = []
    for r, entry, student in rows:
        # A whole-class entry still has per-student submissions: a
        # section teacher must only see their own section's students.
        if not _teacher_may_access(scope, entry.class_name, student.section):
            continue
        out.append(_sub_dict(db, r))
        if len(out) >= 500:
            break
    return out


@homework_submissions_router.post("/teacher/{submission_id}/evaluate")
def teacher_evaluate(submission_id: int, payload: EvaluateIn,
                     account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    row = (db.query(HomeworkSubmission)
           .filter(HomeworkSubmission.id == submission_id,
                   HomeworkSubmission.school_id == account.school_id).first())
    if not row:
        raise HTTPException(404, "Submission not found")
    student = db.query(Student).filter(Student.id == row.student_id).first()
    entry = (db.query(HomeworkEntry)
             .filter(HomeworkEntry.id == row.homework_entry_id).first())
    scope = teacher_scope(db, account)
    if not student or not entry or not _teacher_may_access(
            scope, entry.class_name, student.section):
        raise HTTPException(403, "This class is not assigned to you")
    return _sub_dict(db, _evaluate(db, account.school_id, row, payload,
                                   teacher_id=account.id))


@homework_submissions_router.post("/{submission_id}/evaluate")
def staff_evaluate(submission_id: int, payload: EvaluateIn,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    school = _school(db, user)
    row = (db.query(HomeworkSubmission)
           .filter(HomeworkSubmission.id == submission_id,
                   HomeworkSubmission.school_id == school).first())
    if not row:
        raise HTTPException(404, "Submission not found")
    return _sub_dict(db, _evaluate(db, school, row, payload, user_id=user.id))


# ================================================================ BIRTHDAYS
class StaffBirthdayIn(BaseModel):
    date_of_birth: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    show_year: bool = True


class BirthdayNoticeIn(BaseModel):
    on: Optional[str] = None
    audience: str = Field("all", pattern="^(all|staff|parent|student|teacher)$")


def _next_birthday(dob, on):
    """Next occurrence on/after ``on``; 29 Feb is observed 28 Feb in
    non-leap years. Returns (occurrence_date, days_until, turning_age)."""
    def occurrence(year):
        try:
            return date(year, dob.month, dob.day)
        except ValueError:  # 29 Feb in a non-leap year
            return date(year, 2, 28)
    occ = occurrence(on.year)
    if occ < on:
        occ = occurrence(on.year + 1)
    return occ, (occ - on).days, occ.year - dob.year


def _birthdays(db, school, on, days):
    today_list, upcoming, skipped = [], [], 0

    def add(kind, person_id, name, dob_raw, extra, show_year=True):
        nonlocal skipped
        try:
            dob = date.fromisoformat(str(dob_raw)[:10])
        except Exception:
            skipped += 1
            return
        occ, until, age = _next_birthday(dob, on)
        if until > days:
            return
        item = {"person_type": kind, "person_id": person_id, "name": name,
                "date_of_birth": dob.isoformat() if show_year
                else dob.strftime("--%m-%d"),
                "occurrence_date": occ.isoformat(), "days_until": until,
                "turning_age": age if show_year else None, **extra}
        (today_list if until == 0 else upcoming).append(item)

    for st in (db.query(Student)
               .filter(Student.school_id == school,
                       Student.status == "Active",
                       Student.date_of_birth.isnot(None)).all()):
        if st.date_of_birth:
            add("student", st.id, st.full_name, st.date_of_birth,
                {"class_name": st.class_name, "section": st.section})
    staff_rows = (db.query(StaffBirthday, StaffMember)
                  .join(StaffMember,
                        StaffMember.id == StaffBirthday.staff_member_id)
                  .filter(StaffBirthday.school_id == school,
                          StaffMember.school_id == school,
                          StaffMember.is_active.is_(True)).all())
    for bday, staff in staff_rows:
        add("staff", staff.id, staff.name, bday.date_of_birth,
            {"designation": staff.designation}, show_year=bool(bday.show_year))
    key = lambda i: (i["days_until"], i["name"].lower())
    return sorted(today_list, key=key), sorted(upcoming, key=key), skipped


@birthdays_router.get("")
def list_birthdays(on: Optional[str] = None,
                   days: int = Query(30, ge=0, le=366),
                   user: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    on_date = _parse_date(on, "on") if on else _today()
    today_list, upcoming, skipped = _birthdays(
        db, _school(db, user), on_date, days)
    return {"on": on_date.isoformat(), "days": days, "today": today_list,
            "upcoming": upcoming, "skipped_invalid_dob": skipped}


@birthdays_router.put("/staff/{staff_member_id}")
def set_staff_birthday(staff_member_id: int, payload: StaffBirthdayIn,
                       user: User = Depends(require_cashier_or_admin),
                       db: Session = Depends(get_db)):
    school = _school(db, user)
    staff = (db.query(StaffMember)
             .filter(StaffMember.id == staff_member_id,
                     StaffMember.school_id == school).first())
    if not staff:
        raise HTTPException(404, "Staff member not found")
    dob = _parse_date(payload.date_of_birth, "date_of_birth")
    if dob > _today() or dob.year < 1900:
        raise HTTPException(422, "date_of_birth must be a past date")
    row = (db.query(StaffBirthday)
           .filter(StaffBirthday.school_id == school,
                   StaffBirthday.staff_member_id == staff_member_id).first())
    if row:
        row.date_of_birth, row.show_year = dob.isoformat(), payload.show_year
    else:
        row = StaffBirthday(school_id=school, staff_member_id=staff_member_id,
                            date_of_birth=dob.isoformat(),
                            show_year=payload.show_year)
        db.add(row)
    db.commit()
    return {"staff_member_id": staff_member_id, "name": staff.name,
            "date_of_birth": row.date_of_birth, "show_year": bool(row.show_year)}


@birthdays_router.delete("/staff/{staff_member_id}")
def delete_staff_birthday(staff_member_id: int,
                          user: User = Depends(require_cashier_or_admin),
                          db: Session = Depends(get_db)):
    school = _school(db, user)
    row = (db.query(StaffBirthday)
           .filter(StaffBirthday.school_id == school,
                   StaffBirthday.staff_member_id == staff_member_id).first())
    if not row:
        raise HTTPException(404, "Staff birthday not found")
    db.delete(row)
    db.commit()
    return {"deleted": True, "staff_member_id": staff_member_id}


@birthdays_router.post("/generate-notices", status_code=201)
def generate_birthday_notices(payload: BirthdayNoticeIn,
                              user: User = Depends(require_cashier_or_admin),
                              db: Session = Depends(get_db)):
    """Birthday Notice (existing notices board) + notification for each of
    today's birthdays. Idempotent per person per occurrence date."""
    school = _school(db, user)
    on_date = _parse_date(payload.on, "on") if payload.on else _today()
    today_list, _, _ = _birthdays(db, school, on_date, 0)
    created, skipped, items = 0, 0, []
    for item in today_list:
        age = (f" (turning {item['turning_age']})"
               if item["turning_age"] else "")
        detail = (f"{item['class_name']}" if item["person_type"] == "student"
                  else item.get("designation") or "staff")
        title = f"Happy Birthday, {item['name']}!"
        body = f"Today is the birthday of {item['name']} ({detail}){age}."
        notif, made = _notify(
            db, school, audience=payload.audience, category="birthday",
            title=title, body=body, link_url="/notifications",
            related_type=item["person_type"], related_id=item["person_id"],
            dedupe_key=(f"birthday:{item['person_type']}:{item['person_id']}:"
                        f"{item['occurrence_date']}"),
            created_by_user_id=user.id)
        if made:
            db.add(Notice(school_id=school, title=title, body=body,
                          audience="school", is_published=True,
                          created_by_user_id=user.id))
            created += 1
        else:
            skipped += 1
        items.append({**item, "notification_id": notif.id, "created": made})
    db.commit()
    return {"on": on_date.isoformat(), "created": created,
            "already_generated": skipped, "birthdays": items}


# ============================================================ NOTIFICATIONS
class NotificationIn(BaseModel):
    audience: str = Field(..., pattern="^(staff|parent|student|teacher|all)$")
    title: str = Field(..., min_length=1, max_length=300)
    body: Optional[str] = Field(None, max_length=5000)
    category: str = Field("general",
                          pattern="^(general|fee|absence|exam|homework|birthday|notice)$")
    recipient_id: Optional[int] = None
    class_name: Optional[str] = Field(None, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    link_url: Optional[str] = Field(None, max_length=1000)
    expires_on: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class GenerateIn(BaseModel):
    on: Optional[str] = None
    due_within_days: int = Field(3, ge=0, le=90)     # fee alerts
    within_days: int = Field(14, ge=0, le=180)       # exam alerts


def _reader_classes(db, school, reader_type, reader_id):
    """{(class, section|None)} a reader belongs to; None = school-wide."""
    if reader_type == "staff":
        return None
    if reader_type == "student":
        st = (db.query(Student).filter(Student.id == reader_id,
                                       Student.school_id == school).first())
        return {(st.class_name, st.section)} if st else set()
    if reader_type == "parent":
        child_ids = [l.student_id for l in db.query(ParentStudentLink).filter(
            ParentStudentLink.school_id == school,
            ParentStudentLink.parent_account_id == reader_id).all()]
        return {(s.class_name, s.section) for s in db.query(Student).filter(
            Student.id.in_(child_ids or [-1]),
            Student.school_id == school).all()}
    if reader_type == "teacher":
        account = (db.query(TeacherAccount)
                   .filter(TeacherAccount.id == reader_id,
                           TeacherAccount.school_id == school).first())
        return set(teacher_scope(db, account).keys()) if account else set()
    return set()


def _visible_notifications(db, school, reader_type, reader_id, limit=200):
    classes = _reader_classes(db, school, reader_type, reader_id)
    rows = (db.query(AppNotification)
            .filter(AppNotification.school_id == school,
                    AppNotification.audience.in_([reader_type, "all"]))
            .order_by(AppNotification.id.desc()).limit(1000).all())
    today = _today().isoformat()
    out = []
    for n in rows:
        if n.expires_on and n.expires_on < today:
            continue
        if n.recipient_id is not None:
            if n.audience != reader_type or n.recipient_id != reader_id:
                continue
        elif n.class_name and classes is not None:
            if not any(cls == n.class_name
                       and (n.section is None or sec is None
                            or sec == n.section)
                       for cls, sec in classes):
                continue
        out.append(n)
        if len(out) >= limit:
            break
    return out


def _notif_dicts(db, school, reader_type, reader_id, rows):
    read_ids = {r.notification_id for r in db.query(NotificationRead).filter(
        NotificationRead.school_id == school,
        NotificationRead.reader_type == reader_type,
        NotificationRead.reader_id == reader_id).all()}
    return [{
        "id": n.id, "audience": n.audience, "category": n.category,
        "title": n.title, "body": n.body, "link_url": n.link_url,
        "class_name": n.class_name, "section": n.section,
        "related_type": n.related_type, "related_id": n.related_id,
        "is_read": n.id in read_ids,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    } for n in rows]


def _list_for(db, school, reader_type, reader_id, unread_only, limit):
    rows = _visible_notifications(db, school, reader_type, reader_id, limit)
    items = _notif_dicts(db, school, reader_type, reader_id, rows)
    if unread_only:
        items = [i for i in items if not i["is_read"]]
    return items


def _mark_read(db, school, reader_type, reader_id, notification_id):
    visible = {n.id for n in _visible_notifications(
        db, school, reader_type, reader_id, limit=1000)}
    if notification_id not in visible:
        raise HTTPException(404, "Notification not found")
    existing = (db.query(NotificationRead)
                .filter(NotificationRead.school_id == school,
                        NotificationRead.notification_id == notification_id,
                        NotificationRead.reader_type == reader_type,
                        NotificationRead.reader_id == reader_id).first())
    if not existing:
        db.add(NotificationRead(school_id=school,
                                notification_id=notification_id,
                                reader_type=reader_type, reader_id=reader_id))
        db.commit()
    return {"id": notification_id, "is_read": True}


def _mark_all_read(db, school, reader_type, reader_id):
    rows = _visible_notifications(db, school, reader_type, reader_id, 1000)
    read_ids = {r.notification_id for r in db.query(NotificationRead).filter(
        NotificationRead.school_id == school,
        NotificationRead.reader_type == reader_type,
        NotificationRead.reader_id == reader_id).all()}
    marked = 0
    for n in rows:
        if n.id not in read_ids:
            db.add(NotificationRead(school_id=school, notification_id=n.id,
                                    reader_type=reader_type,
                                    reader_id=reader_id))
            marked += 1
    db.commit()
    return {"marked_read": marked}


def _unread_count(db, school, reader_type, reader_id):
    items = _list_for(db, school, reader_type, reader_id, True, 1000)
    return {"unread": len(items)}


@notifications_router.post("", status_code=201)
def create_notification(payload: NotificationIn,
                        user: User = Depends(require_cashier_or_admin),
                        db: Session = Depends(get_db)):
    school = _school(db, user)
    if payload.recipient_id is not None:
        if payload.audience == "all":
            raise HTTPException(422, "recipient_id needs a specific audience")
        model = {"staff": User, "parent": ParentAccount, "student": Student,
                 "teacher": TeacherAccount}[payload.audience]
        found = (db.query(model).filter(model.id == payload.recipient_id,
                                        model.school_id == school).first())
        if not found:
            raise HTTPException(404, "Recipient not found in this school")
    row, _ = _notify(
        db, school, audience=payload.audience, title=payload.title,
        body=payload.body, category=payload.category,
        recipient_id=payload.recipient_id, class_name=payload.class_name,
        section=payload.section,
        link_url=_check_link_url(payload.link_url, "link_url"),
        created_by_user_id=user.id)
    if payload.expires_on:
        _parse_date(payload.expires_on, "expires_on")
        row.expires_on = payload.expires_on
    db.commit()
    db.refresh(row)
    return _notif_dicts(db, school, "staff", user.id, [row])[0] | {
        "recipient_id": row.recipient_id}


@notifications_router.delete("/{notification_id}")
def delete_notification(notification_id: int,
                        user: User = Depends(require_admin),
                        db: Session = Depends(get_db)):
    school = _school(db, user)
    row = (db.query(AppNotification)
           .filter(AppNotification.id == notification_id,
                   AppNotification.school_id == school).first())
    if not row:
        raise HTTPException(404, "Notification not found")
    db.query(NotificationRead).filter(
        NotificationRead.notification_id == notification_id).delete()
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": notification_id}


# -- per-audience inbox (staff / parent / student / teacher) --
@notifications_router.get("/staff")
def staff_inbox(unread_only: bool = False,
                limit: int = Query(100, ge=1, le=500),
                user: User = Depends(get_current_active_user),
                db: Session = Depends(get_db)):
    return _list_for(db, _school(db, user), "staff", user.id, unread_only, limit)


@notifications_router.get("/staff/unread-count")
def staff_unread(user: User = Depends(get_current_active_user),
                 db: Session = Depends(get_db)):
    return _unread_count(db, _school(db, user), "staff", user.id)


@notifications_router.post("/staff/read-all")
def staff_read_all(user: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    return _mark_all_read(db, _school(db, user), "staff", user.id)


@notifications_router.post("/staff/{notification_id}/read")
def staff_read(notification_id: int,
               user: User = Depends(get_current_active_user),
               db: Session = Depends(get_db)):
    return _mark_read(db, _school(db, user), "staff", user.id, notification_id)


@notifications_router.get("/parent")
def parent_inbox(unread_only: bool = False,
                 limit: int = Query(100, ge=1, le=500),
                 parent: ParentAccount = Depends(get_current_parent),
                 db: Session = Depends(get_db)):
    return _list_for(db, parent.school_id, "parent", parent.id,
                     unread_only, limit)


@notifications_router.get("/parent/unread-count")
def parent_unread(parent: ParentAccount = Depends(get_current_parent),
                  db: Session = Depends(get_db)):
    return _unread_count(db, parent.school_id, "parent", parent.id)


@notifications_router.post("/parent/read-all")
def parent_read_all(parent: ParentAccount = Depends(get_current_parent),
                    db: Session = Depends(get_db)):
    return _mark_all_read(db, parent.school_id, "parent", parent.id)


@notifications_router.post("/parent/{notification_id}/read")
def parent_read(notification_id: int,
                parent: ParentAccount = Depends(get_current_parent),
                db: Session = Depends(get_db)):
    return _mark_read(db, parent.school_id, "parent", parent.id,
                      notification_id)


@notifications_router.get("/student")
def student_inbox(unread_only: bool = False,
                  limit: int = Query(100, ge=1, le=500),
                  account: StudentAccount = Depends(get_current_student),
                  db: Session = Depends(get_db)):
    return _list_for(db, account.school_id, "student", account.student_id,
                     unread_only, limit)


@notifications_router.get("/student/unread-count")
def student_unread(account: StudentAccount = Depends(get_current_student),
                   db: Session = Depends(get_db)):
    return _unread_count(db, account.school_id, "student", account.student_id)


@notifications_router.post("/student/read-all")
def student_read_all(account: StudentAccount = Depends(get_current_student),
                     db: Session = Depends(get_db)):
    return _mark_all_read(db, account.school_id, "student", account.student_id)


@notifications_router.post("/student/{notification_id}/read")
def student_read(notification_id: int,
                 account: StudentAccount = Depends(get_current_student),
                 db: Session = Depends(get_db)):
    return _mark_read(db, account.school_id, "student", account.student_id,
                      notification_id)


@notifications_router.get("/teacher")
def teacher_inbox(unread_only: bool = False,
                  limit: int = Query(100, ge=1, le=500),
                  account: TeacherAccount = Depends(get_current_teacher),
                  db: Session = Depends(get_db)):
    return _list_for(db, account.school_id, "teacher", account.id,
                     unread_only, limit)


@notifications_router.get("/teacher/unread-count")
def teacher_unread(account: TeacherAccount = Depends(get_current_teacher),
                   db: Session = Depends(get_db)):
    return _unread_count(db, account.school_id, "teacher", account.id)


@notifications_router.post("/teacher/read-all")
def teacher_read_all(account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    return _mark_all_read(db, account.school_id, "teacher", account.id)


@notifications_router.post("/teacher/{notification_id}/read")
def teacher_read(notification_id: int,
                 account: TeacherAccount = Depends(get_current_teacher),
                 db: Session = Depends(get_db)):
    return _mark_read(db, account.school_id, "teacher", account.id,
                      notification_id)


# -- generators from existing data (idempotent via dedupe_key) --
@notifications_router.post("/generate/fee-alerts", status_code=201)
def generate_fee_alerts(payload: GenerateIn,
                        user: User = Depends(require_cashier_or_admin),
                        db: Session = Depends(get_db)):
    school = _school(db, user)
    on = _parse_date(payload.on, "on") if payload.on else _today()
    horizon = (on + timedelta(days=payload.due_within_days)).isoformat()
    fees = (db.query(MonthlyFee)
            .filter(MonthlyFee.school_id == school,
                    MonthlyFee.status.in_(["Unpaid", "Partially Paid"]),
                    MonthlyFee.due_date.isnot(None),
                    MonthlyFee.due_date <= horizon)
            .order_by(MonthlyFee.due_date).limit(500).all())
    created = checked = 0
    for fee in fees:
        remaining = round(float(fee.total_due or 0) - float(fee.paid_amount or 0), 2)
        if remaining <= 0:
            continue
        checked += 1
        student = (db.query(Student).filter(Student.id == fee.student_id,
                                            Student.school_id == school)
                   .first())
        if not student:
            continue
        overdue = fee.due_date < on.isoformat()
        created += _notify_family(
            db, school, student, category="fee",
            title=f"Fee {'overdue' if overdue else 'due soon'}: "
                  f"{fee.billing_period}",
            body=(f"Rs {remaining:,.0f} is payable for {student.full_name} "
                  f"({fee.billing_period}), due {fee.due_date}."),
            link_url="/parent", related_type="monthly_fee", related_id=fee.id,
            dedupe_prefix=f"fee:{fee.id}:{on.isoformat()}")
    db.commit()
    return {"on": on.isoformat(), "fees_checked": checked,
            "notifications_created": created}


@notifications_router.post("/generate/absence-alerts", status_code=201)
def generate_absence_alerts(payload: GenerateIn,
                            user: User = Depends(require_cashier_or_admin),
                            db: Session = Depends(get_db)):
    school = _school(db, user)
    on = _parse_date(payload.on, "on") if payload.on else _today()
    records = (db.query(AttendanceRecord)
               .filter(AttendanceRecord.school_id == school,
                       AttendanceRecord.attendance_date == on.isoformat(),
                       AttendanceRecord.status == "Absent")
               .limit(500).all())
    created = 0
    for rec in records:
        student = (db.query(Student).filter(Student.id == rec.student_id,
                                            Student.school_id == school)
                   .first())
        if not student:
            continue
        created += _notify_family(
            db, school, student, category="absence",
            title=f"Absent today: {student.full_name}",
            body=(f"{student.full_name} ({rec.class_name}) was marked "
                  f"absent on {rec.attendance_date}."
                  + (f" {rec.remarks}" if rec.remarks else "")),
            link_url="/parent", related_type="attendance_record",
            related_id=rec.id, dedupe_prefix=f"absence:{rec.id}")
    db.commit()
    return {"on": on.isoformat(), "absences_checked": len(records),
            "notifications_created": created}


@notifications_router.post("/generate/exam-alerts", status_code=201)
def generate_exam_alerts(payload: GenerateIn,
                         user: User = Depends(require_cashier_or_admin),
                         db: Session = Depends(get_db)):
    school = _school(db, user)
    on = _parse_date(payload.on, "on") if payload.on else _today()
    horizon = (on + timedelta(days=payload.within_days)).isoformat()
    terms = (db.query(ExamTerm)
             .filter(ExamTerm.school_id == school,
                     ExamTerm.start_date.isnot(None),
                     ExamTerm.start_date <= horizon)
             .all())
    terms = [t for t in terms
             if (t.end_date or t.start_date) >= on.isoformat()]
    created = subjects_checked = 0
    for term in terms:
        subjects = (db.query(ExamSubject)
                    .filter(ExamSubject.school_id == school,
                            ExamSubject.exam_term_id == term.id).all())
        for subj in subjects:
            subjects_checked += 1
            for audience in ("parent", "student"):
                _, made = _notify(
                    db, school, audience=audience, category="exam",
                    class_name=subj.class_name, section=subj.section,
                    title=f"Exam coming: {subj.name} ({term.name})",
                    body=(f"{term.name} starts {term.start_date}. "
                          f"{subj.name} for {subj.class_name}"
                          f"{' ' + subj.section if subj.section else ''}: "
                          f"{subj.total_marks:g} marks, pass "
                          f"{subj.pass_marks:g}."),
                    link_url="/notifications", related_type="exam_subject",
                    related_id=subj.id,
                    dedupe_key=f"exam:{subj.id}:{audience}:{term.start_date}",
                    created_by_user_id=user.id)
                created += int(made)
    db.commit()
    return {"on": on.isoformat(), "terms_checked": len(terms),
            "subjects_checked": subjects_checked,
            "notifications_created": created}


# -- PWA push: subscription storage + VAPID-ready payload (no sending) --
class PushKeys(BaseModel):
    p256dh: str = Field(..., min_length=20, max_length=500)
    auth: str = Field(..., min_length=8, max_length=200)


class PushSubscribeIn(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=2000)
    keys: PushKeys
    user_agent: Optional[str] = Field(None, max_length=300)


class PayloadPreviewIn(BaseModel):
    notification_id: int
    ttl_seconds: int = Field(86400, ge=0, le=2419200)  # max 4 weeks


def _subscribe(db, school, owner_type, owner_id, payload):
    if urlparse(payload.endpoint).scheme != "https":
        raise HTTPException(422, "Push endpoint must be an https URL")
    endpoint_hash = hashlib.sha256(payload.endpoint.encode()).hexdigest()
    row = (db.query(PushSubscription)
           .filter(PushSubscription.school_id == school,
                   PushSubscription.endpoint_hash == endpoint_hash).first())
    if row and (row.owner_type, row.owner_id) != (owner_type, owner_id):
        # Same browser re-registered by someone else: hand it over, the old
        # owner must not keep receiving this device's pushes.
        row.owner_type, row.owner_id = owner_type, owner_id
    if row:
        row.p256dh, row.auth = payload.keys.p256dh, payload.keys.auth
        row.user_agent = payload.user_agent
        row.is_active = True
        row.last_seen_at = datetime.now(timezone.utc)
    else:
        row = PushSubscription(
            school_id=school, owner_type=owner_type, owner_id=owner_id,
            endpoint=payload.endpoint, endpoint_hash=endpoint_hash,
            p256dh=payload.keys.p256dh, auth=payload.keys.auth,
            user_agent=payload.user_agent, is_active=True)
        db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "owner_type": row.owner_type,
            "endpoint_host": urlparse(row.endpoint).netloc,
            "is_active": bool(row.is_active)}


@notifications_router.post("/push/staff", status_code=201)
def push_subscribe_staff(payload: PushSubscribeIn,
                         user: User = Depends(get_current_active_user),
                         db: Session = Depends(get_db)):
    return _subscribe(db, _school(db, user), "staff", user.id, payload)


@notifications_router.post("/push/parent", status_code=201)
def push_subscribe_parent(payload: PushSubscribeIn,
                          parent: ParentAccount = Depends(get_current_parent),
                          db: Session = Depends(get_db)):
    return _subscribe(db, parent.school_id, "parent", parent.id, payload)


@notifications_router.post("/push/student", status_code=201)
def push_subscribe_student(payload: PushSubscribeIn,
                           account: StudentAccount = Depends(get_current_student),
                           db: Session = Depends(get_db)):
    return _subscribe(db, account.school_id, "student", account.student_id,
                      payload)


@notifications_router.post("/push/teacher", status_code=201)
def push_subscribe_teacher(payload: PushSubscribeIn,
                           account: TeacherAccount = Depends(get_current_teacher),
                           db: Session = Depends(get_db)):
    return _subscribe(db, account.school_id, "teacher", account.id, payload)


@notifications_router.get("/push/staff")
def push_list_staff(user: User = Depends(get_current_active_user),
                    db: Session = Depends(get_db)):
    rows = (db.query(PushSubscription)
            .filter(PushSubscription.school_id == _school(db, user),
                    PushSubscription.owner_type == "staff",
                    PushSubscription.owner_id == user.id).all())
    return [{"id": r.id, "endpoint_host": urlparse(r.endpoint).netloc,
             "user_agent": r.user_agent, "is_active": bool(r.is_active),
             "last_seen_at": r.last_seen_at.isoformat()
             if r.last_seen_at else None} for r in rows]


@notifications_router.delete("/push/staff/{subscription_id}")
def push_delete_staff(subscription_id: int,
                      user: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    row = (db.query(PushSubscription)
           .filter(PushSubscription.id == subscription_id,
                   PushSubscription.school_id == _school(db, user),
                   PushSubscription.owner_type == "staff",
                   PushSubscription.owner_id == user.id).first())
    if not row:
        raise HTTPException(404, "Subscription not found")
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": subscription_id}


@notifications_router.get("/push/vapid-public-key")
def vapid_public_key(user: User = Depends(get_current_active_user)):
    public_key = (os.environ.get("VAPID_PUBLIC_KEY")
                  or os.environ.get("SFM_VAPID_PUBLIC_KEY"))
    return {"configured": bool(public_key), "public_key": public_key,
            "free_push_limits": FREE_PUSH_LIMITS,
            "note": "Generate a free VAPID keypair and set VAPID_PUBLIC_KEY "
                    "(and the private key server-side only) to enable a "
                    "future sender. Until then subscriptions are stored "
                    "and payloads can be previewed; nothing is sent."}


def build_push_payload(notification):
    """The exact JSON a service worker ``push`` handler would receive."""
    return {
        "title": notification.title,
        "body": (notification.body or "")[:500],
        "icon": "/icons/icon-192.png",
        "badge": "/icons/icon-192.png",
        "tag": f"sfm-{notification.category}-{notification.id}",
        "data": {"url": notification.link_url or "/notifications",
                 "notification_id": notification.id,
                 "category": notification.category},
    }


@notifications_router.post("/push/payload-preview")
def push_payload_preview(payload: PayloadPreviewIn,
                         user: User = Depends(require_cashier_or_admin),
                         db: Session = Depends(get_db)):
    school = _school(db, user)
    notif = (db.query(AppNotification)
             .filter(AppNotification.id == payload.notification_id,
                     AppNotification.school_id == school).first())
    if not notif:
        raise HTTPException(404, "Notification not found")
    q = (db.query(PushSubscription)
         .filter(PushSubscription.school_id == school,
                 PushSubscription.is_active.is_(True)))
    if notif.recipient_id is not None and notif.audience != "all":
        q = q.filter(PushSubscription.owner_type == notif.audience,
                     PushSubscription.owner_id == notif.recipient_id)
    elif notif.audience != "all":
        q = q.filter(PushSubscription.owner_type == notif.audience)
    subs = q.all()
    if notif.class_name and notif.recipient_id is None:
        class_student_ids = {s.id for s in db.query(Student).filter(
            Student.school_id == school,
            Student.class_name == notif.class_name).all()
            if not notif.section or s.section == notif.section}
        class_parent_ids = {l.parent_account_id for l in
                            db.query(ParentStudentLink).filter(
                                ParentStudentLink.school_id == school,
                                ParentStudentLink.student_id.in_(
                                    class_student_ids or {-1})).all()}
        class_teacher_ids = {a.teacher_account_id for a in
                             db.query(TeacherClassAssignment).filter(
                                 TeacherClassAssignment.school_id == school,
                                 TeacherClassAssignment.class_name
                                 == notif.class_name).all()}
        keep = {"student": class_student_ids, "parent": class_parent_ids,
                "teacher": class_teacher_ids}
        subs = [s for s in subs
                if s.owner_type == "staff"
                or s.owner_id in keep.get(s.owner_type, set())]
    return {
        "sent": False,
        "reason": "Payload builder only -- no paid/free sending is wired "
                  "yet (see free_push_limits).",
        "vapid_configured": bool(os.environ.get("VAPID_PUBLIC_KEY")
                                 or os.environ.get("SFM_VAPID_PUBLIC_KEY")),
        "subscription_count": len(subs),
        "subscriptions": [{"id": s.id, "owner_type": s.owner_type,
                           "owner_id": s.owner_id,
                           "endpoint_host": urlparse(s.endpoint).netloc}
                          for s in subs],
        "payload": build_push_payload(notif),
        "headers": {"TTL": str(payload.ttl_seconds),
                    "Urgency": "normal",
                    "Topic": f"sfm-{notif.category}"[:32]},
        "free_push_limits": FREE_PUSH_LIMITS,
    }
