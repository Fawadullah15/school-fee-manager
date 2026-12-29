"""Role API groups (R2): /api/v1/teacher | /student | /parent (+ office chat).

Thin role shells over the shared core services: every handler checks
the portal token type (staff/parent/teacher/student tokens are not
interchangeable) plus an ownership scope -- teacher = my classes /
my subjects, student = me, parent = my linked children. Old endpoint
groups (/phase7a/*, /parent-portal/*, /homework-submissions/*,
/notifications/*) keep working unchanged; these groups reuse the same
service functions so behaviour cannot drift.

Decisions applied: office fee collection (no parent payment endpoint),
teacher own classes/subjects only, student portal all grades, chat
parent<->office first, paths not subdomains.
"""
from datetime import date, datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.class_names import class_aliases
from backend.app.core.auth_deps import get_current_active_user
from backend.app.core.parent_auth import get_current_parent
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import (
    AttendanceRecord, ExamMark, ExamSubject, ExamTerm)
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import (
    Notice, ParentAccount, ParentStudentLink)
from backend.app.models.phase4c import (
    Payslip, PayrollRun, StudentTransportAssignment, TimetableEntry,
    TransportRoute, TransportVehicle)
from backend.app.models.phase5 import HomeworkEntry, LeaveApplication
from backend.app.models.phase6c import LibraryBook, LibraryIssue, LibraryMember
from backend.app.models.phase7a import StudentAccount, TeacherAccount
from backend.app.models.phase7d import HostelAllocation, HostelDorm, HostelRoom
from backend.app.models.phase8a import HomeworkSubmission
from backend.app.models.role_separation import (
    NoticeRead, OfficeChatMessage, OfficeChatThread)
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.schemas.parent_portal import ParentLoginRequest
from backend.app.schemas.phase5 import LeaveApplyRequest
from backend.app.services import parent_portal_service as parent_svc
from backend.app.services import phase5_service as phase5_svc
from backend.app.services import role_flow_service as flow
from backend.app.api.v1.endpoints import phase7a as p7
from backend.app.api.v1.endpoints import phase8a as p8

teacher_router = APIRouter()
student_router = APIRouter()
parent_router = APIRouter()
office_chat_router = APIRouter()

get_current_teacher = p7.get_current_teacher
get_current_student = p7.get_current_student


def _portal_logout(authorization, db):
    """Sign out a portal session: denylist its token server-side."""
    from backend.app.core.security import revoke_token
    token = ""
    if authorization:
        token = authorization.split(" ", 1)[1] if authorization.startswith("Bearer ") else authorization
    revoke_token(token, db=db)
    return {"success": True, "message": "Logged out successfully."}


@teacher_router.post("/logout")
def teacher_logout(authorization: Optional[str] = Header(None),
                   db: Session = Depends(get_db)):
    return _portal_logout(authorization, db)


@student_router.post("/logout")
def student_logout(authorization: Optional[str] = Header(None),
                   db: Session = Depends(get_db)):
    return _portal_logout(authorization, db)


@parent_router.post("/logout")
def parent_logout(authorization: Optional[str] = Header(None),
                  db: Session = Depends(get_db)):
    return _portal_logout(authorization, db)


@teacher_router.post("/change-pin")
def teacher_change_pin(payload: p7.ChangePinRequest,
                       account: TeacherAccount = Depends(get_current_teacher),
                       db: Session = Depends(get_db)):
    return p7.portal_change_pin(db, account, "teacher", payload)


@student_router.post("/change-pin")
def student_change_pin(payload: p7.ChangePinRequest,
                       account: StudentAccount = Depends(get_current_student),
                       db: Session = Depends(get_db)):
    return p7.portal_change_pin(db, account, "student", payload)


@parent_router.post("/change-pin")
def parent_change_pin(payload: p7.ChangePinRequest,
                      parent: ParentAccount = Depends(get_current_parent),
                      db: Session = Depends(get_db)):
    return p7.portal_change_pin(db, parent, "parent", payload)


def _now():
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Shared ownership helpers
# ---------------------------------------------------------------------------
def _child_or_404(db, parent: ParentAccount, student_id: int) -> Student:
    linked = (db.query(ParentStudentLink)
              .filter(ParentStudentLink.school_id == parent.school_id,
                      ParentStudentLink.parent_account_id == parent.id,
                      ParentStudentLink.student_id == student_id).first())
    student = None
    if linked is not None:
        student = (db.query(Student)
                   .filter(Student.id == student_id,
                           Student.school_id == parent.school_id).first())
    if student is None:
        # Other child / other school: reveal nothing.
        raise HTTPException(404, "Child not found for this parent account.")
    return student


def _me_student(db, account: StudentAccount) -> Student:
    student = p7._student_of(db, account)
    if student is None:
        raise HTTPException(404, "Student record not found.")
    return student


def _attendance_summary(db, school_id, student_id, month=None):
    q = (db.query(AttendanceRecord)
         .filter(AttendanceRecord.school_id == school_id,
                 AttendanceRecord.student_id == student_id))
    if month:
        q = q.filter(AttendanceRecord.attendance_date.like(f"{month}-%"))
    rows = q.order_by(AttendanceRecord.attendance_date.desc()).all()
    counts = {"Present": 0, "Absent": 0, "Leave": 0}
    for r in rows:
        if r.status in counts:
            counts[r.status] += 1
    marked = sum(counts.values())
    return {
        "present": counts["Present"], "absent": counts["Absent"],
        "leave": counts["Leave"], "marked_days": marked,
        "attendance_percentage": (
            round(100.0 * counts["Present"] / marked, 1) if marked else None),
        "records": [{"date": r.attendance_date, "status": r.status,
                     "remarks": r.remarks} for r in rows[:92]],
    }


def _results(db, school_id, student_id):
    rows = (db.query(ExamMark, ExamSubject, ExamTerm)
            .join(ExamSubject, ExamMark.exam_subject_id == ExamSubject.id)
            .join(ExamTerm, ExamSubject.exam_term_id == ExamTerm.id)
            .filter(ExamMark.school_id == school_id,
                    ExamMark.student_id == student_id)
            .order_by(ExamTerm.id.desc(), ExamSubject.name).all())
    terms = {}
    for mark, subject, term in rows:
        entry = terms.setdefault(term.id, {
            "term_id": term.id, "term_name": term.name,
            "academic_year": term.academic_year, "subjects": []})
        entry["subjects"].append({
            "subject": subject.name, "total_marks": subject.total_marks,
            "pass_marks": subject.pass_marks,
            "marks_obtained": mark.marks_obtained,
            "is_absent": mark.is_absent, "remarks": mark.remarks})
    return list(terms.values())


def _transport(db, school_id, student_id):
    row = (db.query(StudentTransportAssignment)
           .filter(StudentTransportAssignment.school_id == school_id,
                   StudentTransportAssignment.student_id == student_id,
                   StudentTransportAssignment.is_active.is_(True)).first())
    if row is None:
        return None
    route = (db.query(TransportRoute)
             .filter(TransportRoute.id == row.route_id,
                     TransportRoute.school_id == school_id).first())
    vehicle = None
    if route is not None and route.vehicle_id:
        vehicle = (db.query(TransportVehicle)
                   .filter(TransportVehicle.id == route.vehicle_id,
                           TransportVehicle.school_id == school_id).first())
    return {
        "route": route.name if route else None,
        "start_point": route.start_point if route else None,
        "end_point": route.end_point if route else None,
        "stops": route.stops if route else None,
        "pickup_stop": row.pickup_stop,
        "monthly_fee": row.monthly_fee,
        "vehicle": ({"registration": getattr(vehicle, "registration_number", None),
                     "driver_name": getattr(vehicle, "driver_name", None),
                     "driver_phone": getattr(vehicle, "driver_phone", None)}
                    if vehicle else None),
    }


def _library(db, school_id, student_id):
    members = (db.query(LibraryMember)
               .filter(LibraryMember.school_id == school_id,
                       LibraryMember.student_id == student_id).all())
    if not members:
        return []
    rows = (db.query(LibraryIssue, LibraryBook)
            .join(LibraryBook, LibraryIssue.book_id == LibraryBook.id)
            .filter(LibraryIssue.school_id == school_id,
                    LibraryIssue.member_id.in_([m.id for m in members]))
            .order_by(LibraryIssue.id.desc()).all())
    today = date.today().isoformat()
    return [{"book": book.title, "author": book.author,
             "issue_date": issue.issue_date, "due_date": issue.due_date,
             "return_date": issue.return_date, "status": issue.status,
             "is_overdue": bool(issue.status == "Issued"
                                and issue.due_date < today),
             "fine_amount": issue.fine_amount, "fine_paid": issue.fine_paid}
            for issue, book in rows]


def _hostel(db, school_id, student_id):
    row = (db.query(HostelAllocation)
           .filter(HostelAllocation.school_id == school_id,
                   HostelAllocation.student_id == student_id,
                   HostelAllocation.status == "active").first())
    if row is None:
        return None
    room = (db.query(HostelRoom)
            .filter(HostelRoom.id == row.room_id,
                    HostelRoom.school_id == school_id).first())
    dorm = None
    if room is not None:
        dorm = (db.query(HostelDorm)
                .filter(HostelDorm.id == room.dorm_id,
                        HostelDorm.school_id == school_id).first())
    return {"dorm": dorm.name if dorm else None,
            "warden_name": dorm.warden_name if dorm else None,
            "warden_phone": dorm.warden_phone if dorm else None,
            "room_number": room.room_number if room else None,
            "bed_number": row.bed_number,
            "allocation_date": row.allocation_date,
            "monthly_fee": row.monthly_fee, "status": row.status}


def _services(db, school_id, student_id):
    """Transport/library/hostel visibility for parent + student."""
    return {"transport": _transport(db, school_id, student_id),
            "library": _library(db, school_id, student_id),
            "hostel": _hostel(db, school_id, student_id)}


def _notice_dict(db, notice, reader_type, reader_id):
    read = (db.query(NoticeRead)
            .filter(NoticeRead.school_id == notice.school_id,
                    NoticeRead.notice_id == notice.id,
                    NoticeRead.reader_type == reader_type,
                    NoticeRead.reader_id == reader_id).first())
    return {"id": notice.id, "title": notice.title, "body": notice.body,
            "audience": notice.audience, "class_name": notice.class_name,
            "section": getattr(notice, "section", None),
            "published_at": (notice.published_at.isoformat()
                             if notice.published_at else None),
            "is_read": read is not None,
            "read_at": read.read_at.isoformat() if read else None}


def _notice_visible(notice, class_scopes):
    """class_scopes: {(class_name, section|None)}; section None in a
    scope means the whole class, notice section None means whole class."""
    if notice.audience != "class":
        return True
    return any(notice.class_name == cls
               and (not getattr(notice, "section", None)
                    or sec is None or notice.section == sec)
               for cls, sec in class_scopes)


def _visible_notices(db, school_id, class_scopes):
    rows = (db.query(Notice)
            .filter(Notice.school_id == school_id,
                    Notice.is_published.is_(True))
            .order_by(Notice.published_at.desc(), Notice.id.desc())
            .all())
    now = _now()
    out = []
    for n in rows:
        if n.expires_at is not None:
            exp = n.expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp < now:
                continue
        if not _notice_visible(n, class_scopes):
            continue
        out.append(n)
        if len(out) >= 100:
            break
    return out


def _mark_notice_read(db, school_id, notice_id, reader_type, reader_id,
                      class_scopes):
    notice = (db.query(Notice)
              .filter(Notice.id == notice_id, Notice.school_id == school_id,
                      Notice.is_published.is_(True)).first())
    expired = False
    if notice is not None and notice.expires_at is not None:
        exp = notice.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        expired = exp < _now()
    if notice is None or expired or not _notice_visible(notice, class_scopes):
        raise HTTPException(404, "Notice not found.")
    row = (db.query(NoticeRead)
           .filter(NoticeRead.school_id == school_id,
                   NoticeRead.notice_id == notice_id,
                   NoticeRead.reader_type == reader_type,
                   NoticeRead.reader_id == reader_id).first())
    if row is None:
        row = NoticeRead(school_id=school_id, notice_id=notice_id,
                         reader_type=reader_type, reader_id=reader_id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return {"notice_id": notice_id, "is_read": True,
            "read_at": row.read_at.isoformat() if row.read_at else None}


# ===========================================================================
# TEACHER  (my classes / my subjects only; no money screens)
# ===========================================================================
@teacher_router.post("/login")
def teacher_login(payload: p7.PortalLoginRequest, request: Request,
                  db: Session = Depends(get_db)):
    return p7.teacher_login(payload, request, db)


@teacher_router.get("/me")
def teacher_me(account: TeacherAccount = Depends(get_current_teacher),
               db: Session = Depends(get_db)):
    return p7.teacher_me(account, db)


@teacher_router.get("/home")
def teacher_home(account: TeacherAccount = Depends(get_current_teacher),
                 db: Session = Depends(get_db)):
    today = date.today()
    timetable = [t for t in p7.teacher_timetable(account, db)
                 if t["day_of_week"] == today.strftime("%A")]
    pending = [s for s in p8.teacher_list_submissions(account, db)
               if s["status"] == "submitted"]
    return {"me": p7.teacher_me(account, db),
            "classes": p7.teacher_classes(account, db),
            "today": today.isoformat(), "today_timetable": timetable,
            "pending_homework_checks": len(pending),
            "unread_notifications": p8.teacher_unread(account, db)}


@teacher_router.get("/classes")
def teacher_classes(account: TeacherAccount = Depends(get_current_teacher),
                    db: Session = Depends(get_db)):
    return p7.teacher_classes(account, db)


@teacher_router.get("/students")
def teacher_students(class_name: str, section: Optional[str] = None,
                     account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    p7._require_teacher_scope(db, account, class_name, section)
    q = (db.query(Student)
         .filter(Student.school_id == account.school_id,
                 Student.class_name == class_name,
                 Student.status == "Active"))
    if section:
        q = q.filter(Student.section == section)
    return [{"student_id": s.id, "student_code": s.student_id,
             "name": s.full_name, "section": s.section}
            for s in q.order_by(Student.first_name, Student.last_name).all()]


@teacher_router.get("/timetable")
def teacher_timetable(account: TeacherAccount = Depends(get_current_teacher),
                      db: Session = Depends(get_db)):
    return p7.teacher_timetable(account, db)


@teacher_router.get("/attendance")
def teacher_attendance(class_name: str, date: str,
                       section: Optional[str] = None,
                       account: TeacherAccount = Depends(get_current_teacher),
                       db: Session = Depends(get_db)):
    return p7.teacher_attendance_roster(class_name, date, section, account, db)


@teacher_router.post("/attendance")
def teacher_mark_attendance(payload: p7.TeacherAttendanceSubmit,
                            account: TeacherAccount = Depends(get_current_teacher),
                            db: Session = Depends(get_db)):
    result = p7.teacher_mark_attendance(payload, account, db)
    flow.safe(flow.on_attendance_marked, db, account.school_id, payload.date,
              [(m.student_id, m.status) for m in payload.marks])
    return result


@teacher_router.get("/homework")
def teacher_homework(account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    return p7.teacher_homework(account, db)


@teacher_router.post("/homework", status_code=201)
def teacher_create_homework(payload: p7.TeacherHomeworkCreate,
                            account: TeacherAccount = Depends(get_current_teacher),
                            db: Session = Depends(get_db)):
    result = p7.teacher_create_homework(payload, account, db)
    entry = db.query(HomeworkEntry).filter(
        HomeworkEntry.id == result["id"]).first()
    if entry is not None:
        flow.safe(flow.on_homework_assigned, db, account.school_id, entry)
    return result


@teacher_router.get("/homework-submissions")
def teacher_submissions(account: TeacherAccount = Depends(get_current_teacher),
                        db: Session = Depends(get_db)):
    return p8.teacher_list_submissions(account, db)


@teacher_router.post("/homework-submissions/{submission_id}/evaluate")
def teacher_evaluate(submission_id: int, payload: p8.EvaluateIn,
                     account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    return p8.teacher_evaluate(submission_id, payload, account, db)


def _teacher_subject_scope(db, account, subject: ExamSubject) -> bool:
    """Own subjects: class in scope AND (subject taught there OR the
    teacher is class teacher / whole-class assignment without subject)."""
    scope = p7.teacher_scope(db, account)
    for (cls, sec), info in scope.items():
        if cls != subject.class_name:
            continue
        if sec is not None and subject.section is not None and sec != subject.section:
            continue
        if info["is_class_teacher"] or not info["subjects"]:
            return True
        if subject.name.strip().lower() in {
                s.strip().lower() for s in info["subjects"]}:
            return True
    return False


@teacher_router.get("/exams/subjects")
def teacher_exam_subjects(exam_term_id: Optional[int] = None,
                          account: TeacherAccount = Depends(get_current_teacher),
                          db: Session = Depends(get_db)):
    q = (db.query(ExamSubject, ExamTerm)
         .join(ExamTerm, ExamSubject.exam_term_id == ExamTerm.id)
         .filter(ExamSubject.school_id == account.school_id))
    if exam_term_id:
        q = q.filter(ExamSubject.exam_term_id == exam_term_id)
    return [{"id": s.id, "exam_term_id": s.exam_term_id, "term_name": t.name,
             "class_name": s.class_name, "section": s.section,
             "subject": s.name, "total_marks": s.total_marks,
             "pass_marks": s.pass_marks}
            for s, t in q.order_by(ExamTerm.id.desc(), ExamSubject.name).all()
            if _teacher_subject_scope(db, account, s)]


class TeacherExamSubjectIn(BaseModel):
    term_name: str = Field(..., min_length=1, max_length=120)
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: str = Field(..., min_length=1, max_length=120)
    total_marks: float = Field(100.0, gt=0)
    pass_marks: float = Field(40.0, ge=0)


@teacher_router.post("/exams/subjects", status_code=201)
def teacher_create_exam_subject(
        payload: TeacherExamSubjectIn,
        account: TeacherAccount = Depends(get_current_teacher),
        db: Session = Depends(get_db)):
    """Create (or reuse) an exam term+subject for my own class, so a
    teacher can enter marks without waiting for the office to set the
    subject up first. Scope-checked exactly like marks entry."""
    if payload.pass_marks > payload.total_marks:
        raise HTTPException(422, "Pass marks cannot exceed total marks.")
    probe = ExamSubject(school_id=account.school_id,
                        class_name=payload.class_name.strip(),
                        section=(payload.section or "").strip() or None,
                        name=payload.subject.strip(),
                        total_marks=payload.total_marks,
                        pass_marks=payload.pass_marks)
    if not _teacher_subject_scope(db, account, probe):
        raise HTTPException(
            403, "This subject/class is not assigned to you.")
    term = (db.query(ExamTerm)
            .filter(ExamTerm.school_id == account.school_id,
                    ExamTerm.name == payload.term_name.strip()).first())
    if term is None:
        term = ExamTerm(school_id=account.school_id,
                        name=payload.term_name.strip(), is_active=True)
        db.add(term)
        db.flush()
    existing = (db.query(ExamSubject)
                .filter(ExamSubject.school_id == account.school_id,
                        ExamSubject.exam_term_id == term.id,
                        ExamSubject.class_name == probe.class_name,
                        ExamSubject.section == probe.section,
                        ExamSubject.name == probe.name).first())
    if existing is not None:
        return {"id": existing.id, "exam_term_id": term.id,
                "term_name": term.name, "class_name": existing.class_name,
                "section": existing.section, "subject": existing.name,
                "total_marks": existing.total_marks,
                "pass_marks": existing.pass_marks, "created": False}
    probe.exam_term_id = term.id
    db.add(probe)
    db.commit()
    db.refresh(probe)
    return {"id": probe.id, "exam_term_id": term.id, "term_name": term.name,
            "class_name": probe.class_name, "section": probe.section,
            "subject": probe.name, "total_marks": probe.total_marks,
            "pass_marks": probe.pass_marks, "created": True}


class TeacherMarkEntry(BaseModel):
    student_id: int
    marks_obtained: Optional[float] = None
    is_absent: bool = False
    remarks: Optional[str] = Field(None, max_length=500)

    @field_validator("marks_obtained", mode="before")
    @classmethod
    def _marks_must_be_number(cls, value):
        # Reject bools/strings instead of crashing or silently coercing.
        if value is not None and (isinstance(value, bool)
                                  or not isinstance(value, (int, float))):
            raise ValueError("marks_obtained must be a number")
        return value


class TeacherMarksIn(BaseModel):
    exam_subject_id: int
    marks: List[TeacherMarkEntry] = Field(default_factory=list)


@teacher_router.get("/exams/marks")
def teacher_marks_sheet(exam_subject_id: int,
                        account: TeacherAccount = Depends(get_current_teacher),
                        db: Session = Depends(get_db)):
    subject = (db.query(ExamSubject)
               .filter(ExamSubject.id == exam_subject_id,
                       ExamSubject.school_id == account.school_id).first())
    if subject is None:
        raise HTTPException(404, "Exam subject not found.")
    if not _teacher_subject_scope(db, account, subject):
        raise HTTPException(403, "This subject/class is not assigned to you.")
    q = (db.query(Student)
         .filter(Student.school_id == account.school_id,
                 Student.class_name.in_(class_aliases(subject.class_name)),
                 Student.status == "Active"))
    if subject.section:
        q = q.filter(Student.section == subject.section)
    students = q.order_by(Student.first_name, Student.last_name).all()
    marks = {m.student_id: m for m in db.query(ExamMark).filter(
        ExamMark.school_id == account.school_id,
        ExamMark.exam_subject_id == subject.id).all()}
    return {"exam_subject_id": subject.id, "subject": subject.name,
            "class_name": subject.class_name, "section": subject.section,
            "total_marks": subject.total_marks,
            "students": [{"student_id": s.id, "student_code": s.student_id,
                          "name": s.full_name, "section": s.section,
                          "marks_obtained": (marks[s.id].marks_obtained
                                             if s.id in marks else None),
                          "is_absent": (marks[s.id].is_absent
                                        if s.id in marks else False)}
                         for s in students]}


@teacher_router.post("/exams/marks")
def teacher_save_marks(payload: TeacherMarksIn,
                       account: TeacherAccount = Depends(get_current_teacher),
                       db: Session = Depends(get_db)):
    subject = (db.query(ExamSubject)
               .filter(ExamSubject.id == payload.exam_subject_id,
                       ExamSubject.school_id == account.school_id).first())
    if subject is None:
        raise HTTPException(404, "Exam subject not found.")
    if not _teacher_subject_scope(db, account, subject):
        raise HTTPException(403, "This subject/class is not assigned to you.")
    # No false success: an empty sheet or all-blank entries save
    # nothing and must say so, never report saved.
    if not payload.marks or all(
            m.marks_obtained is None and not m.is_absent
            for m in payload.marks):
        raise HTTPException(
            422, "No marks entered. Load the class and enter marks first.")
    ids = [m.student_id for m in payload.marks]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Duplicate student entries in one marks submission.")
    saved, entries = 0, []
    for item in payload.marks:
        student = (db.query(Student)
                   .filter(Student.id == item.student_id,
                           Student.school_id == account.school_id,
                           Student.class_name.in_(
                               class_aliases(subject.class_name)),
                           Student.status == "Active").first())
        if student is None or (subject.section
                               and student.section != subject.section):
            raise HTTPException(
                404, f"Student {item.student_id} is not in this class.")
        marks = None if item.is_absent else item.marks_obtained
        if marks is not None and not (0 <= marks <= subject.total_marks):
            raise HTTPException(422, "Marks must be between 0 and total marks.")
        row = (db.query(ExamMark)
               .filter(ExamMark.exam_subject_id == subject.id,
                       ExamMark.student_id == student.id).first())
        if row is None:
            row = ExamMark(school_id=account.school_id,
                           exam_subject_id=subject.id, student_id=student.id)
            db.add(row)
        row.marks_obtained = marks
        row.is_absent = item.is_absent
        row.remarks = item.remarks
        saved += 1
        entries.append((student.id, marks))
    db.commit()
    flow.safe(flow.on_marks_saved, db, account.school_id, subject.id, entries)
    return {"saved": saved, "exam_subject_id": subject.id}


@teacher_router.get("/notices")
def teacher_notices(account: TeacherAccount = Depends(get_current_teacher),
                    db: Session = Depends(get_db)):
    scopes = set(p7.teacher_scope(db, account))
    return [_notice_dict(db, n, "teacher", account.id)
            for n in _visible_notices(db, account.school_id, scopes)]


class TeacherNoticeIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1)
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)


@teacher_router.post("/notices", status_code=201)
def teacher_create_notice(payload: TeacherNoticeIn,
                          account: TeacherAccount = Depends(get_current_teacher),
                          db: Session = Depends(get_db)):
    # Notices to my class/section only (never school-wide, and a
    # section teacher's notice must not reach other sections).
    title, body = payload.title.strip(), payload.body.strip()
    if not title or not body:
        raise HTTPException(422, "Notice title and message are required.")
    scope = p7.teacher_scope(db, account)
    sections = {sec for (cls, sec) in scope if cls == payload.class_name}
    if not sections:
        raise HTTPException(403, "This class is not assigned to you.")
    section = (payload.section or "").strip() or None
    if section is not None:
        if section not in sections and None not in sections:
            raise HTTPException(403, "This section is not assigned to you.")
    elif None not in sections:
        if len(sections) == 1:
            section = next(iter(sections))
        else:
            raise HTTPException(
                422, "Choose which of your sections this notice is for.")
    notice = Notice(school_id=account.school_id, title=title,
                    body=body, audience="class",
                    class_name=payload.class_name, section=section,
                    is_published=True)
    db.add(notice)
    db.commit()
    db.refresh(notice)
    flow.safe(flow.on_notice_published, db, account.school_id, notice)
    return _notice_dict(db, notice, "teacher", account.id)


@teacher_router.post("/notices/{notice_id}/read")
def teacher_notice_read(notice_id: int,
                        account: TeacherAccount = Depends(get_current_teacher),
                        db: Session = Depends(get_db)):
    scopes = set(p7.teacher_scope(db, account))
    return _mark_notice_read(db, account.school_id, notice_id,
                             "teacher", account.id, scopes)


@teacher_router.get("/leave")
def teacher_leave(account: TeacherAccount = Depends(get_current_teacher),
                  db: Session = Depends(get_db)):
    scope = p7.teacher_scope(db, account)
    rows = (db.query(LeaveApplication, Student)
            .join(Student, LeaveApplication.student_id == Student.id)
            .filter(LeaveApplication.school_id == account.school_id)
            .order_by(LeaveApplication.id.desc()).limit(200).all())
    return [{"id": a.id, "student_id": s.id, "student_name": s.full_name,
             "class_name": s.class_name, "section": s.section,
             "start_date": a.start_date, "end_date": a.end_date,
             "reason": a.reason, "status": a.status}
            for a, s in rows
            if p7._teacher_may_access(scope, s.class_name, s.section)]


@teacher_router.get("/payslips")
def teacher_payslips(account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    rows = (db.query(Payslip, PayrollRun)
            .join(PayrollRun, Payslip.payroll_run_id == PayrollRun.id)
            .filter(Payslip.school_id == account.school_id,
                    Payslip.staff_id == account.staff_member_id,
                    PayrollRun.status == "Finalized")
            .order_by(PayrollRun.payroll_year.desc(),
                      PayrollRun.payroll_month.desc()).all())
    return [{"id": p.id, "year": r.payroll_year, "month": r.payroll_month,
             "basic_salary": p.basic_salary, "allowances": p.allowances,
             "deductions": p.deductions, "bonus": p.bonus,
             "net_pay": p.net_pay, "is_paid": p.is_paid,
             "payment_method": p.payment_method} for p, r in rows]


@teacher_router.get("/notifications")
def teacher_notifications(unread_only: bool = False,
                          account: TeacherAccount = Depends(get_current_teacher),
                          db: Session = Depends(get_db)):
    return p8.teacher_inbox(unread_only=unread_only, limit=100, account=account, db=db)


@teacher_router.post("/notifications/{notification_id}/read")
def teacher_notification_read(notification_id: int,
                              account: TeacherAccount = Depends(get_current_teacher),
                              db: Session = Depends(get_db)):
    return p8.teacher_read(notification_id, account, db)


# ===========================================================================
# STUDENT  (me only; all grades -- parent covers younger children too)
# ===========================================================================
@student_router.post("/login")
def student_login(payload: p7.PortalLoginRequest, request: Request,
                  db: Session = Depends(get_db)):
    return p7.student_login(payload, request, db)


@student_router.get("/me")
def student_me(account: StudentAccount = Depends(get_current_student),
               db: Session = Depends(get_db)):
    return p7.student_me(account, db)


@student_router.get("/home")
def student_home(account: StudentAccount = Depends(get_current_student),
                 db: Session = Depends(get_db)):
    me = p7.student_me(account, db)
    today = date.today()
    return {"me": me, "today": today.isoformat(),
            "today_timetable": [t for t in student_timetable(account, db)
                                if t["day_of_week"] == today.strftime("%A")],
            "homework": p7.student_homework(account, db)[:10],
            "notices": student_notices(account, db)[:5],
            "attendance": _attendance_summary(
                db, account.school_id, account.student_id,
                today.strftime("%Y-%m")),
            "unread_notifications": p8.student_unread(account, db)}


@student_router.get("/timetable")
def student_timetable(account: StudentAccount = Depends(get_current_student),
                      db: Session = Depends(get_db)):
    s = _me_student(db, account)
    rows = (db.query(TimetableEntry)
            .filter(TimetableEntry.school_id == account.school_id,
                    TimetableEntry.class_name == s.class_name)
            .order_by(TimetableEntry.period_number).all())
    order = {d: i for i, d in enumerate(
        ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
         "Sunday"])}
    rows = [t for t in rows if not s.section or t.section in (None, s.section)]
    rows.sort(key=lambda t: (order.get(t.day_of_week, 9), t.period_number))
    return [{"id": t.id, "day_of_week": t.day_of_week,
             "period_number": t.period_number, "start_time": t.start_time,
             "end_time": t.end_time, "subject": t.subject,
             "teacher_name": t.teacher_name, "room": t.room} for t in rows]


@student_router.get("/attendance")
def student_attendance(month: Optional[str] = None,
                       account: StudentAccount = Depends(get_current_student),
                       db: Session = Depends(get_db)):
    return _attendance_summary(db, account.school_id, account.student_id, month)


@student_router.get("/fees")
def student_fees(account: StudentAccount = Depends(get_current_student),
                 db: Session = Depends(get_db)):
    return p7.student_fees(account, db)


@student_router.get("/results")
def student_results(account: StudentAccount = Depends(get_current_student),
                    db: Session = Depends(get_db)):
    return _results(db, account.school_id, account.student_id)


@student_router.get("/homework")
def student_homework(account: StudentAccount = Depends(get_current_student),
                     db: Session = Depends(get_db)):
    rows = p7.student_homework(account, db)
    subs = {s.homework_entry_id: s for s in db.query(HomeworkSubmission).filter(
        HomeworkSubmission.school_id == account.school_id,
        HomeworkSubmission.student_id == account.student_id).all()}
    for row in rows:
        sub = subs.get(row["id"])
        row["submission_status"] = sub.status if sub else "not_submitted"
        row["marks_obtained"] = sub.marks_obtained if sub else None
        row["total_marks"] = sub.total_marks if sub else None
        row["remarks"] = sub.remarks if sub else None
    return rows


@student_router.post("/homework/submit", status_code=201)
def student_submit_homework(payload: p8.SubmissionIn,
                            account: StudentAccount = Depends(get_current_student),
                            db: Session = Depends(get_db)):
    # student_id in payload is ignored: a student submits only as self.
    return p8.student_submit(payload, account, db)


@student_router.get("/homework/submissions")
def student_submissions(account: StudentAccount = Depends(get_current_student),
                        db: Session = Depends(get_db)):
    return p8.student_my_submissions(account, db)


@student_router.get("/notices")
def student_notices(account: StudentAccount = Depends(get_current_student),
                    db: Session = Depends(get_db)):
    s = _me_student(db, account)
    return [_notice_dict(db, n, "student", s.id)
            for n in _visible_notices(db, account.school_id,
                                      {(s.class_name, s.section)})]


@student_router.post("/notices/{notice_id}/read")
def student_notice_read(notice_id: int,
                        account: StudentAccount = Depends(get_current_student),
                        db: Session = Depends(get_db)):
    s = _me_student(db, account)
    return _mark_notice_read(db, account.school_id, notice_id,
                             "student", s.id, {(s.class_name, s.section)})


@student_router.get("/study-material")
def student_study_material(account: StudentAccount = Depends(get_current_student),
                           db: Session = Depends(get_db)):
    return p7.student_study_material(account, db)


@student_router.get("/services")
def student_services(account: StudentAccount = Depends(get_current_student),
                     db: Session = Depends(get_db)):
    return _services(db, account.school_id, account.student_id)


@student_router.get("/leave")
def student_leave(account: StudentAccount = Depends(get_current_student),
                  db: Session = Depends(get_db)):
    rows = (db.query(LeaveApplication)
            .filter(LeaveApplication.school_id == account.school_id,
                    LeaveApplication.student_id == account.student_id)
            .order_by(LeaveApplication.id.desc()).all())
    return [{"id": a.id, "start_date": a.start_date, "end_date": a.end_date,
             "reason": a.reason, "status": a.status,
             "admin_note": a.admin_note} for a in rows]


@student_router.get("/notifications")
def student_notifications(unread_only: bool = False,
                          account: StudentAccount = Depends(get_current_student),
                          db: Session = Depends(get_db)):
    return p8.student_inbox(unread_only=unread_only, limit=100,
                            account=account, db=db)


@student_router.post("/notifications/{notification_id}/read")
def student_notification_read(notification_id: int,
                              account: StudentAccount = Depends(get_current_student),
                              db: Session = Depends(get_db)):
    return p8.student_read(notification_id, account, db)


# ===========================================================================
# PARENT  (my linked children only; Urdu-first UI is frontend, API is
# language-neutral; fees are view/voucher/history -- office collection)
# ===========================================================================
@parent_router.post("/login")
def parent_login(payload: ParentLoginRequest, db: Session = Depends(get_db)):
    return parent_svc.parent_login(db, payload)


@parent_router.get("/me")
def parent_me(parent: ParentAccount = Depends(get_current_parent),
              db: Session = Depends(get_db)):
    return {"id": parent.id, "name": parent.name, "phone": parent.phone,
            "school_id": parent.school_id,
            "must_change_pin": bool(getattr(parent, "must_change_pin", False)),
            "children": parent_svc.children_for_parent(db, parent)}


@parent_router.get("/home")
def parent_home(parent: ParentAccount = Depends(get_current_parent),
                db: Session = Depends(get_db)):
    children = parent_svc.children_for_parent(db, parent)
    return {"me": {"id": parent.id, "name": parent.name,
                   "phone": parent.phone, "school_id": parent.school_id},
            "children": children,
            "total_balance": round(sum(c.balance for c in children), 2),
            "notices": parent_notices(parent, db)[:5],
            "unread_notifications": p8.parent_unread(parent, db),
            "unread_chat_messages": _parent_unread_chat(db, parent)}


@parent_router.get("/children")
def parent_children(parent: ParentAccount = Depends(get_current_parent),
                    db: Session = Depends(get_db)):
    return parent_svc.children_for_parent(db, parent)


@parent_router.get("/children/{student_id}")
def parent_child(student_id: int,
                 parent: ParentAccount = Depends(get_current_parent),
                 db: Session = Depends(get_db)):
    _child_or_404(db, parent, student_id)
    return parent_svc.child_detail(db, parent, student_id)


@parent_router.get("/children/{student_id}/attendance")
def parent_child_attendance(student_id: int, month: Optional[str] = None,
                            parent: ParentAccount = Depends(get_current_parent),
                            db: Session = Depends(get_db)):
    _child_or_404(db, parent, student_id)
    return _attendance_summary(db, parent.school_id, student_id, month)


@parent_router.get("/children/{student_id}/results")
def parent_child_results(student_id: int,
                         parent: ParentAccount = Depends(get_current_parent),
                         db: Session = Depends(get_db)):
    _child_or_404(db, parent, student_id)
    return _results(db, parent.school_id, student_id)


@parent_router.get("/children/{student_id}/homework")
def parent_child_homework(student_id: int,
                          parent: ParentAccount = Depends(get_current_parent),
                          db: Session = Depends(get_db)):
    child = _child_or_404(db, parent, student_id)
    rows = (db.query(HomeworkEntry)
            .filter(HomeworkEntry.school_id == parent.school_id,
                    HomeworkEntry.class_name == child.class_name,
                    HomeworkEntry.is_published.is_(True))
            .order_by(HomeworkEntry.homework_date.desc(),
                      HomeworkEntry.id.desc()).limit(100).all())
    subs = {s.homework_entry_id: s for s in db.query(HomeworkSubmission).filter(
        HomeworkSubmission.school_id == parent.school_id,
        HomeworkSubmission.student_id == student_id).all()}
    out = []
    for h in rows:
        if h.section is not None and h.section != child.section:
            continue
        sub = subs.get(h.id)
        out.append({**p7._homework_dict(h),
                    "submission_status": sub.status if sub else "not_submitted",
                    "marks_obtained": sub.marks_obtained if sub else None,
                    "total_marks": sub.total_marks if sub else None,
                    "remarks": sub.remarks if sub else None})
    return out


@parent_router.get("/children/{student_id}/services")
def parent_child_services(student_id: int,
                          parent: ParentAccount = Depends(get_current_parent),
                          db: Session = Depends(get_db)):
    _child_or_404(db, parent, student_id)
    return _services(db, parent.school_id, student_id)


@parent_router.get("/homework")
def parent_homework(parent: ParentAccount = Depends(get_current_parent),
                    db: Session = Depends(get_db)):
    return phase5_svc.homework_for_parent(db, parent)


@parent_router.post("/homework/submit", status_code=201)
def parent_submit_homework(payload: p8.SubmissionIn,
                           parent: ParentAccount = Depends(get_current_parent),
                           db: Session = Depends(get_db)):
    return p8.parent_submit(payload, parent, db)


@parent_router.get("/homework/submissions")
def parent_submissions(parent: ParentAccount = Depends(get_current_parent),
                       db: Session = Depends(get_db)):
    return p8.parent_my_submissions(parent, db)


@parent_router.get("/notices")
def parent_notices(parent: ParentAccount = Depends(get_current_parent),
                   db: Session = Depends(get_db)):
    scopes = {(s.class_name, s.section)
              for s in parent_svc._linked_students(db, parent)}
    return [_notice_dict(db, n, "parent", parent.id)
            for n in _visible_notices(db, parent.school_id, scopes)]


@parent_router.post("/notices/{notice_id}/read")
def parent_notice_read(notice_id: int,
                       parent: ParentAccount = Depends(get_current_parent),
                       db: Session = Depends(get_db)):
    scopes = {(s.class_name, s.section)
              for s in parent_svc._linked_students(db, parent)}
    return _mark_notice_read(db, parent.school_id, notice_id,
                             "parent", parent.id, scopes)


@parent_router.post("/leave", status_code=201)
def parent_apply_leave(payload: LeaveApplyRequest,
                       parent: ParentAccount = Depends(get_current_parent),
                       db: Session = Depends(get_db)):
    _child_or_404(db, parent, payload.student_id)
    result = phase5_svc.apply_leave(db, parent, payload)
    application = db.query(LeaveApplication).filter(
        LeaveApplication.id == result.id).first()
    if application is not None:
        flow.safe(flow.on_leave_applied, db, parent.school_id, application)
    return result


@parent_router.get("/leave")
def parent_leave(parent: ParentAccount = Depends(get_current_parent),
                 db: Session = Depends(get_db)):
    return phase5_svc.leave_for_parent(db, parent)


@parent_router.post("/leave/{application_id}/cancel")
def parent_cancel_leave(application_id: int,
                        parent: ParentAccount = Depends(get_current_parent),
                        db: Session = Depends(get_db)):
    return phase5_svc.cancel_leave(db, parent, application_id)


@parent_router.get("/notifications")
def parent_notifications(unread_only: bool = False,
                         parent: ParentAccount = Depends(get_current_parent),
                         db: Session = Depends(get_db)):
    return p8.parent_inbox(unread_only=unread_only, limit=100,
                           parent=parent, db=db)


@parent_router.post("/notifications/{notification_id}/read")
def parent_notification_read(notification_id: int,
                             parent: ParentAccount = Depends(get_current_parent),
                             db: Session = Depends(get_db)):
    return p8.parent_read(notification_id, parent, db)


# ---------------------------------------------------------------------------
# Parent <-> office chat (parent side)
# ---------------------------------------------------------------------------
class ChatMessageIn(BaseModel):
    body: str = Field(..., min_length=1, max_length=5000)
    student_id: Optional[int] = None
    subject: Optional[str] = Field(None, max_length=200)


def _thread_dict(db, thread, viewer_type):
    last = (db.query(OfficeChatMessage)
            .filter(OfficeChatMessage.thread_id == thread.id)
            .order_by(OfficeChatMessage.id.desc()).first())
    unread = (db.query(func.count(OfficeChatMessage.id))
              .filter(OfficeChatMessage.thread_id == thread.id,
                      OfficeChatMessage.sender_type != viewer_type,
                      OfficeChatMessage.read_at.is_(None)).scalar() or 0)
    parent = db.query(ParentAccount).filter(
        ParentAccount.id == thread.parent_account_id).first()
    student = None
    if thread.student_id:
        student = db.query(Student).filter(
            Student.id == thread.student_id).first()
    return {"id": thread.id, "parent_account_id": thread.parent_account_id,
            "parent_name": parent.name if parent else None,
            "parent_phone": parent.phone if parent else None,
            "student_id": thread.student_id,
            "student_name": student.full_name if student else None,
            "subject": thread.subject, "status": thread.status,
            "unread_count": int(unread),
            "last_message": _message_dict(last) if last else None,
            "last_message_at": (thread.last_message_at.isoformat()
                                if thread.last_message_at else None)}


def _message_dict(m):
    return {"id": m.id, "thread_id": m.thread_id,
            "sender_type": m.sender_type, "sender_id": m.sender_id,
            "sender_name": m.sender_name, "body": m.body,
            "read_at": m.read_at.isoformat() if m.read_at else None,
            "created_at": m.created_at.isoformat() if m.created_at else None}


def _parent_unread_chat(db, parent):
    return int(db.query(func.count(OfficeChatMessage.id))
               .join(OfficeChatThread,
                     OfficeChatMessage.thread_id == OfficeChatThread.id)
               .filter(OfficeChatThread.school_id == parent.school_id,
                       OfficeChatThread.parent_account_id == parent.id,
                       OfficeChatMessage.sender_type == "staff",
                       OfficeChatMessage.read_at.is_(None)).scalar() or 0)


def _post_chat(db, school_id, thread, sender_type, sender_id, sender_name,
               body):
    if not (body or "").strip():
        raise HTTPException(422, "Message cannot be empty.")
    msg = OfficeChatMessage(
        school_id=school_id, thread_id=thread.id, sender_type=sender_type,
        sender_id=sender_id, sender_name=sender_name, body=body.strip())
    db.add(msg)
    thread.last_message_at = _now()
    thread.status = "open"
    db.commit()
    db.refresh(msg)
    return msg


@parent_router.get("/chat/threads")
def parent_chat_threads(parent: ParentAccount = Depends(get_current_parent),
                        db: Session = Depends(get_db)):
    rows = (db.query(OfficeChatThread)
            .filter(OfficeChatThread.school_id == parent.school_id,
                    OfficeChatThread.parent_account_id == parent.id)
            .order_by(OfficeChatThread.last_message_at.desc()).all())
    return [_thread_dict(db, t, "parent") for t in rows]


@parent_router.post("/chat/messages", status_code=201)
def parent_chat_send(payload: ChatMessageIn,
                     parent: ParentAccount = Depends(get_current_parent),
                     db: Session = Depends(get_db)):
    if payload.student_id is not None:
        _child_or_404(db, parent, payload.student_id)
    thread = (db.query(OfficeChatThread)
              .filter(OfficeChatThread.school_id == parent.school_id,
                      OfficeChatThread.parent_account_id == parent.id,
                      OfficeChatThread.student_id == payload.student_id,
                      OfficeChatThread.status == "open")
              .order_by(OfficeChatThread.id.desc()).first())
    if thread is None:
        thread = OfficeChatThread(
            school_id=parent.school_id, parent_account_id=parent.id,
            student_id=payload.student_id, subject=payload.subject)
        db.add(thread)
        db.commit()
        db.refresh(thread)
    msg = _post_chat(db, parent.school_id, thread, "parent", parent.id,
                     parent.name, payload.body)
    flow.safe(flow.notify_staff, db, parent.school_id,
              title=f"Parent message: {parent.name}", body=payload.body[:200],
              category="chat", dedupe_key=f"office-chat:{msg.id}",
              link_url=f"/chat?thread={thread.id}#office-chat",
              related_type="office_chat_thread",
              related_id=thread.id)
    return {"thread": _thread_dict(db, thread, "parent"),
            "message": _message_dict(msg)}


@parent_router.get("/chat/threads/{thread_id}/messages")
def parent_chat_messages(thread_id: int,
                         parent: ParentAccount = Depends(get_current_parent),
                         db: Session = Depends(get_db)):
    thread = (db.query(OfficeChatThread)
              .filter(OfficeChatThread.id == thread_id,
                      OfficeChatThread.school_id == parent.school_id,
                      OfficeChatThread.parent_account_id == parent.id).first())
    if thread is None:
        raise HTTPException(404, "Chat thread not found.")
    rows = (db.query(OfficeChatMessage)
            .filter(OfficeChatMessage.thread_id == thread.id,
                    OfficeChatMessage.school_id == parent.school_id)
            .order_by(OfficeChatMessage.id).all())
    # Read receipt: office messages in this thread are now read.
    changed = False
    for m in rows:
        if m.sender_type == "staff" and m.read_at is None:
            m.read_at = _now()
            changed = True
    if changed:
        db.commit()
    return [_message_dict(m) for m in rows]


# ===========================================================================
# OFFICE CHAT (staff side; chat.view/chat.use via permission matrix)
# ===========================================================================
def _staff_school(db, user):
    return active_tenant(db) or user.school_id or 1


@office_chat_router.get("/threads")
def office_chat_threads(status_filter: Optional[str] = Query(None, alias="status"),
                        user: User = Depends(get_current_active_user),
                        db: Session = Depends(get_db)):
    school = _staff_school(db, user)
    q = (db.query(OfficeChatThread)
         .filter(OfficeChatThread.school_id == school))
    if status_filter:
        q = q.filter(OfficeChatThread.status == status_filter)
    rows = q.order_by(OfficeChatThread.last_message_at.desc()).limit(200).all()
    return [_thread_dict(db, t, "staff") for t in rows]


@office_chat_router.get("/threads/{thread_id}/messages")
def office_chat_messages(thread_id: int,
                         user: User = Depends(get_current_active_user),
                         db: Session = Depends(get_db)):
    school = _staff_school(db, user)
    thread = (db.query(OfficeChatThread)
              .filter(OfficeChatThread.id == thread_id,
                      OfficeChatThread.school_id == school).first())
    if thread is None:
        raise HTTPException(404, "Chat thread not found.")
    rows = (db.query(OfficeChatMessage)
            .filter(OfficeChatMessage.thread_id == thread.id,
                    OfficeChatMessage.school_id == school)
            .order_by(OfficeChatMessage.id).all())
    changed = False
    for m in rows:
        if m.sender_type == "parent" and m.read_at is None:
            m.read_at = _now()
            changed = True
    if changed:
        db.commit()
    return [_message_dict(m) for m in rows]


class OfficeReplyIn(BaseModel):
    body: str = Field(..., min_length=1, max_length=5000)


@office_chat_router.post("/threads/{thread_id}/messages", status_code=201)
def office_chat_reply(thread_id: int, payload: OfficeReplyIn,
                      user: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    school = _staff_school(db, user)
    thread = (db.query(OfficeChatThread)
              .filter(OfficeChatThread.id == thread_id,
                      OfficeChatThread.school_id == school).first())
    if thread is None:
        raise HTTPException(404, "Chat thread not found.")
    if thread.status == "closed":
        raise HTTPException(
            409, "This chat is closed. The parent can start a new one.")
    msg = _post_chat(db, school, thread, "staff", user.id, user.name,
                     payload.body)
    flow.safe(flow.notify, db, school, audience="parent",
              recipient_id=thread.parent_account_id,
              title="School office replied", body=payload.body[:200],
              category="chat", dedupe_key=f"office-chat:{msg.id}",
              link_url="/parent", related_type="office_chat_thread",
              related_id=thread.id)
    return {"thread": _thread_dict(db, thread, "staff"),
            "message": _message_dict(msg)}


@office_chat_router.post("/threads/{thread_id}/close")
def office_chat_close(thread_id: int,
                      user: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    school = _staff_school(db, user)
    thread = (db.query(OfficeChatThread)
              .filter(OfficeChatThread.id == thread_id,
                      OfficeChatThread.school_id == school).first())
    if thread is None:
        raise HTTPException(404, "Chat thread not found.")
    thread.status = "closed"
    db.commit()
    return _thread_dict(db, thread, "staff")


@office_chat_router.get("/notices/{notice_id}/read-receipts")
def notice_read_receipts(notice_id: int,
                         user: User = Depends(get_current_active_user),
                         db: Session = Depends(get_db)):
    school = _staff_school(db, user)
    notice = (db.query(Notice)
              .filter(Notice.id == notice_id,
                      Notice.school_id == school).first())
    if notice is None:
        raise HTTPException(404, "Notice not found.")
    rows = (db.query(NoticeRead)
            .filter(NoticeRead.school_id == school,
                    NoticeRead.notice_id == notice_id)
            .order_by(NoticeRead.read_at).all())
    return {"notice_id": notice_id, "title": notice.title,
            "read_count": len(rows),
            "readers": [{"reader_type": r.reader_type,
                         "reader_id": r.reader_id,
                         "read_at": r.read_at.isoformat() if r.read_at else None}
                        for r in rows]}
