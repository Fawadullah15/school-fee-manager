"""Phase 7A: teacher + student portals, custom roles/permissions,
auto-generated credentials, login-attempt log/report, IP allow/block.

Mount (coordinator): ``api_router.include_router(phase7a.router,
prefix="/phase7a", tags=["Portals, Roles & Login Security (Phase 7A)"])``
and import the models in ``app/db/base.py`` BEFORE the tenancy model cache
is first built (see integration notes). Every query below also filters
``school_id`` explicitly, so isolation holds even if that cache predates
these models.

Token-type separation (mirrors Phase 4 parent portal):
teacher typ='teacher' sub='teacher:<id>', student typ='student'
sub='student:<id>'. Staff auth looks users up by username == sub, so a
portal token can never resolve as staff; portal deps reject any token
whose typ is not exactly theirs, so staff/parent tokens cannot enter.
After resolving a portal account the session tenant is pinned to its
school via apply_tenant_context.
"""
import ipaddress
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import get_current_active_user, require_admin
from backend.app.core.security import (
    create_access_token, decode_access_token, hash_pin, pin_version,
    token_pin_current, verify_pin, verify_pin_dummy)
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant, apply_tenant_context
from backend.app.models.attendance_exams import AttendanceRecord, ExamMark, ExamSubject, ExamTerm
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import Notice, ParentAccount, ParentStudentLink
from backend.app.models.payment import Payment
from backend.app.models.phase4c import StaffMember, TimetableEntry
from backend.app.models.phase5 import HomeworkEntry
from backend.app.models.phase6b import StudyMaterialEntry
from backend.app.models.phase7a import (
    CustomRole, IpAccessRule, IpFilterSetting, LoginAttemptLog,
    StudentAccount, TeacherAccount, TeacherClassAssignment, UserCustomRole,
)
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.parent_portal_service import normalize_phone

router = APIRouter()
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 15

# --------------------------------------------------------------------------
# Permission catalog + enforcement helper
# --------------------------------------------------------------------------
# R1: catalog + matrix live in core.permissions (single source of
# truth, enforced on every staff request); re-exported here for the
# existing Phase 7A endpoints/tests that import these names.
from backend.app.core.permissions import (  # noqa: E402
    BUILTIN_ROLE_PERMISSIONS, PERMISSION_CATALOG, effective_permissions,
    user_has_permission)


def require_permission(permission: str):
    """Dependency factory enforcing one matrix permission:

        @router.post(..., dependencies=[Depends(require_permission("fees.collect"))])
    """
    if permission not in PERMISSION_CATALOG:
        raise ValueError(f"Unknown permission: {permission}")

    def _dep(current_user: User = Depends(get_current_active_user),
             db: Session = Depends(get_db)) -> User:
        if not user_has_permission(db, current_user, permission):
            raise HTTPException(status_code=403, detail=(
                f"You do not have the '{permission}' permission. "
                "Ask the administrator to assign it to your role."))
        return current_user
    return _dep


# --------------------------------------------------------------------------
# Login log + IP filter (middleware-ready)
# --------------------------------------------------------------------------
def record_login_attempt(db, *, actor_type, identifier, success, reason,
                         school_id=None, account_id=None, ip_address=None,
                         user_agent=None, commit=True):
    """Single writer for the login log. Coordinator: call this from staff
    (/auth/login) and parent login too, so the report covers everyone."""
    row = LoginAttemptLog(
        school_id=school_id, actor_type=actor_type,
        identifier=(identifier or "")[:120] or None, account_id=account_id,
        success=bool(success), reason=reason,
        ip_address=(ip_address or "")[:64] or None,
        user_agent=(user_agent or "")[:300] or None)
    db.add(row)
    if commit:
        db.commit()
    return row


def _ip_matches(ip_str: str, cidr: str) -> bool:
    try:
        ip = ipaddress.ip_address((ip_str or "").strip())
        net = ipaddress.ip_network((cidr or "").strip(), strict=False)
        return ip.version == net.version and ip in net
    except ValueError:
        return False


def check_ip_allowed(db: Session, school_id: Optional[int],
                     ip_address: Optional[str]):
    """Middleware-ready decision: returns (allowed: bool, reason: str).

    Default OFF: no setting row or enabled=False -> always allowed.
    Block rules always win. In allowlist mode with at least one active
    allow rule, an unlisted IP is denied; with no allow rules yet the
    filter stays permissive so an admin cannot lock the school out by
    enabling it before adding their own IP (documented in the UI).
    Unknown/unparseable client IP is allowed unless allowlist has rules
    (then it cannot prove membership -> denied).
    """
    if not school_id:
        return True, "no_school"
    setting = (db.query(IpFilterSetting)
               .filter(IpFilterSetting.school_id == school_id).first())
    if setting is None or not setting.enabled:
        return True, "filter_off"
    rules = (db.query(IpAccessRule)
             .filter(IpAccessRule.school_id == school_id,
                     IpAccessRule.is_active.is_(True)).all())
    for rule in rules:
        if rule.list_type == "block" and ip_address and _ip_matches(ip_address, rule.cidr):
            return False, "ip_blocked"
    if setting.mode == "allowlist":
        allow_rules = [r for r in rules if r.list_type == "allow"]
        if allow_rules and not any(
                ip_address and _ip_matches(ip_address, r.cidr) for r in allow_rules):
            return False, "ip_not_allowlisted"
    return True, "ok"


def enforce_ip_for_school(db, school_id, request: Optional[Request]):
    from backend.app.core.middleware import client_ip
    ip = client_ip(request) if request is not None else None
    allowed, reason = check_ip_allowed(db, school_id, ip)
    return allowed, reason, ip


# --------------------------------------------------------------------------
# Shared helpers
# --------------------------------------------------------------------------
def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def _generate_pin() -> str:
    return f"{secrets.randbelow(900000) + 100000}"  # 6 digits, shown once


def _slugify_username(raw: str, prefix: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (raw or "").strip().lower()).strip("-")
    return f"{prefix}-{slug}"[:80] if slug else f"{prefix}-{secrets.token_hex(3)}"


def _unique_username(db, model, school_id, base):
    candidate, n = base, 2
    while db.query(model).filter(model.school_id == school_id,
                                 model.username == candidate).first():
        candidate = f"{base}-{n}"[:80]
        n += 1
    return candidate


def _admin_school_id(db, admin) -> int:
    return active_tenant(db) or getattr(admin, "school_id", None) or 1


def _client_meta(request):
    from backend.app.core.middleware import client_ip
    ip = client_ip(request) if request is not None else None
    ua = request.headers.get("user-agent") if request is not None else None
    return ip, ua


class PortalLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=80)
    pin: str = Field(..., min_length=4, max_length=32)
    school_slug: Optional[str] = None


def _portal_login(db, request, *, model, actor_type, payload, name_of):
    """Username+PIN login shared by teacher/student, parent-portal style:
    candidates across schools, slug disambiguates, lockout after 5 fails,
    every outcome written to the login log, IP filter checked per school."""
    ip, ua = _client_meta(request)
    username = payload.username.strip().lower()
    candidates = db.query(model).filter(model.username == username).all()
    if payload.school_slug:
        school = (db.query(School)
                  .filter(School.slug == payload.school_slug.strip().lower()).first())
        candidates = [c for c in candidates
                      if school is not None and c.school_id == school.id]
    now = _now()
    matched, ip_denied = [], []
    for cand in candidates:
        allowed, _reason = check_ip_allowed(db, cand.school_id, ip)
        if not allowed:
            ip_denied.append(cand)
            continue
        if _aware(cand.locked_until) and _aware(cand.locked_until) > now:
            continue
        if verify_pin(payload.pin, cand.pin_hash):
            matched.append(cand)
    if ip_denied and not matched and len(ip_denied) == len(candidates):
        record_login_attempt(db, actor_type=actor_type, identifier=username,
                             success=False, reason="ip_blocked",
                             school_id=ip_denied[0].school_id,
                             account_id=ip_denied[0].id, ip_address=ip, user_agent=ua)
        raise HTTPException(status_code=403, detail=(
            "Sign-in from this network is not allowed for your school. "
            "Please contact the school office."))
    if len(matched) > 1:
        record_login_attempt(db, actor_type=actor_type, identifier=username,
                             success=False, reason="ambiguous",
                             ip_address=ip, user_agent=ua)
        raise HTTPException(status_code=409, detail=(
            "This username and PIN match more than one school. "
            "Please enter your school code."))
    if not matched:
        locked = any(_aware(c.locked_until) and _aware(c.locked_until) > now
                     for c in candidates)
        if not candidates:
            verify_pin_dummy(payload.pin)  # timing: hide username existence
        # Count failures only for an unambiguous account: the same
        # username in several schools must not let one attacker lock
        # every school's account (IP rate limiting covers that case).
        if len(candidates) == 1:
            cand = candidates[0]
            if not (_aware(cand.locked_until) and _aware(cand.locked_until) > now):
                cand.failed_attempts = (cand.failed_attempts or 0) + 1
                if cand.failed_attempts >= MAX_FAILED_ATTEMPTS:
                    cand.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
                    cand.failed_attempts = 0
                db.commit()
        record_login_attempt(
            db, actor_type=actor_type, identifier=username, success=False,
            reason="locked" if locked and candidates else "bad_credentials",
            school_id=candidates[0].school_id if len(candidates) == 1 else None,
            account_id=candidates[0].id if len(candidates) == 1 else None,
            ip_address=ip, user_agent=ua)
        raise HTTPException(status_code=401, detail=(
            "Username or PIN is incorrect. Please check and try again, "
            "or ask the school office to reset your PIN."))
    account = matched[0]
    if not account.is_active:
        record_login_attempt(db, actor_type=actor_type, identifier=username,
                             success=False, reason="disabled",
                             school_id=account.school_id, account_id=account.id,
                             ip_address=ip, user_agent=ua)
        raise HTTPException(status_code=403, detail=(
            "This account has been disabled. Please contact the school office."))
    account.failed_attempts = 0
    account.locked_until = None
    account.last_login_at = now
    db.commit()
    record_login_attempt(db, actor_type=actor_type, identifier=username,
                         success=True, reason="ok", school_id=account.school_id,
                         account_id=account.id, ip_address=ip, user_agent=ua)
    school = db.query(School).filter(School.id == account.school_id).first()
    token = create_access_token({
        "sub": f"{actor_type}:{account.id}", "typ": actor_type, "role": actor_type.capitalize(),
        "school_id": account.school_id, "pv": pin_version(account.pin_hash)})
    return {"access_token": token, "token_type": "bearer",
            "name": name_of(db, account), "school_id": account.school_id,
            "school_name": school.name if school else "School",
            "must_change_pin": bool(getattr(account, "must_change_pin", False))}


def _portal_dep(model, actor_type, label):
    def _dep(request: Request = None,
             authorization: Optional[str] = Header(None),
             db: Session = Depends(get_db)):
        token = None
        if authorization:
            token = authorization.split(" ", 1)[1] if authorization.startswith("Bearer ") else authorization
        payload = decode_access_token(token) if token else None
        if not payload or payload.get("typ") != actor_type or (
                payload.get("role") not in (None, actor_type.capitalize())):
            raise HTTPException(status_code=401, detail=(
                f"{label} sign-in required. Please sign in with your username and PIN."),
                headers={"WWW-Authenticate": "Bearer"})
        sub = str(payload.get("sub", ""))
        if not sub.startswith(f"{actor_type}:"):
            raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
        try:
            account_id = int(sub.split(":", 1)[1])
        except ValueError:
            raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")
        account = db.query(model).filter(model.id == account_id).first()
        if account is None or payload.get("school_id") != account.school_id:
            raise HTTPException(status_code=401, detail=f"{label} account not found. Please sign in again.")
        if not token_pin_current(payload, account.pin_hash):
            raise HTTPException(status_code=401, detail=(
                "Your PIN was reset. Please sign in again with the new PIN."))
        if not account.is_active:
            raise HTTPException(status_code=403, detail=(
                "This account has been disabled. Please contact the school office."))
        apply_tenant_context(db, account)
        from backend.app.core.auth_deps import enforce_must_change_pin
        enforce_must_change_pin(request, account)
        return account
    return _dep


get_current_teacher = _portal_dep(TeacherAccount, "teacher", "Teacher")
get_current_student = _portal_dep(StudentAccount, "student", "Student")


class ChangePinRequest(BaseModel):
    current_pin: str
    new_pin: str = Field(..., min_length=6, max_length=12)
    confirm_pin: str = Field(..., min_length=6, max_length=12)


def portal_change_pin(db, account, actor_type, payload):
    """Self-service PIN change for teacher/student/parent accounts.
    Returns a fresh token; earlier tokens stop working (pv claim)."""
    if payload.new_pin != payload.confirm_pin:
        raise HTTPException(status_code=400,
                            detail="PIN and Confirmation PIN do not match.")
    if not payload.new_pin.isdigit():
        raise HTTPException(status_code=400,
                            detail="New PIN must contain digits only.")
    if not verify_pin(payload.current_pin, account.pin_hash):
        raise HTTPException(status_code=401,
                            detail="Current PIN is incorrect.")
    if payload.new_pin == payload.current_pin:
        raise HTTPException(
            status_code=400,
            detail="Choose a different PIN from the one issued to you.")
    account.pin_hash = hash_pin(payload.new_pin)
    account.must_change_pin = False
    account.failed_attempts = 0
    account.locked_until = None
    db.commit()
    role = actor_type.capitalize()
    token = create_access_token({
        "sub": f"{actor_type}:{account.id}", "typ": actor_type,
        "role": role, "school_id": account.school_id,
        "pv": pin_version(account.pin_hash)})
    return {"access_token": token, "token_type": "bearer",
            "must_change_pin": False,
            "message": "PIN changed successfully."}


@router.post("/teacher/change-pin")
def teacher_change_pin(payload: ChangePinRequest,
                       account: TeacherAccount = Depends(get_current_teacher),
                       db: Session = Depends(get_db)):
    return portal_change_pin(db, account, "teacher", payload)


@router.post("/student/change-pin")
def student_change_pin(payload: ChangePinRequest,
                       account: StudentAccount = Depends(get_current_student),
                       db: Session = Depends(get_db)):
    return portal_change_pin(db, account, "student", payload)


# --------------------------------------------------------------------------
# Teacher portal
# --------------------------------------------------------------------------
def _staff_of(db, account: TeacherAccount) -> Optional[StaffMember]:
    return (db.query(StaffMember)
            .filter(StaffMember.id == account.staff_member_id,
                    StaffMember.school_id == account.school_id).first())


def teacher_scope(db, account: TeacherAccount):
    """Own classes: explicit assignments UNION timetable entries whose
    teacher_name matches the staff member. Returns {(class, section|None):
    {subjects:set, is_class_teacher:bool, sources:set}}."""
    scope = {}
    for a in (db.query(TeacherClassAssignment)
              .filter(TeacherClassAssignment.teacher_account_id == account.id,
                      TeacherClassAssignment.school_id == account.school_id).all()):
        entry = scope.setdefault((a.class_name, a.section),
                                 {"subjects": set(), "is_class_teacher": False,
                                  "sources": set()})
        if a.subject:
            entry["subjects"].add(a.subject)
        entry["is_class_teacher"] = entry["is_class_teacher"] or bool(a.is_class_teacher)
        entry["sources"].add("assigned")
    staff = _staff_of(db, account)
    if staff is not None:
        rows = (db.query(TimetableEntry)
                .filter(TimetableEntry.school_id == account.school_id,
                        func.lower(TimetableEntry.teacher_name) == staff.name.strip().lower())
                .all())
        for t in rows:
            entry = scope.setdefault((t.class_name, t.section),
                                     {"subjects": set(), "is_class_teacher": False,
                                      "sources": set()})
            if t.subject:
                entry["subjects"].add(t.subject)
            entry["sources"].add("timetable")
    return scope


def _teacher_may_access(scope, class_name, section, allow_whole=False) -> bool:
    """Scope section None = whole class. A section-scoped teacher may not
    act on the whole class (section=None request); allow_whole is only
    for reading whole-class items such as homework entries."""
    for (cls, sec) in scope:
        if cls == class_name and (sec is None or sec == section
                                  or (allow_whole and section is None)):
            return True
    return False


def _require_teacher_scope(db, account, class_name, section):
    if not _teacher_may_access(teacher_scope(db, account), class_name, section):
        raise HTTPException(status_code=403, detail=(
            "This class is not assigned to you. Ask the administrator "
            "to assign it before marking or viewing it."))


@router.post("/teacher/login")
def teacher_login(payload: PortalLoginRequest, request: Request,
                  db: Session = Depends(get_db)):
    return _portal_login(db, request, model=TeacherAccount, actor_type="teacher",
                         payload=payload,
                         name_of=lambda d, a: (_staff_of(d, a).name if _staff_of(d, a) else a.username))


@router.get("/teacher/me")
def teacher_me(account: TeacherAccount = Depends(get_current_teacher),
               db: Session = Depends(get_db)):
    staff = _staff_of(db, account)
    return {"id": account.id, "username": account.username,
            "staff_member_id": account.staff_member_id,
            "name": staff.name if staff else account.username,
            "designation": staff.designation if staff else None,
            "school_id": account.school_id,
            "must_change_pin": bool(getattr(account, "must_change_pin", False))}


@router.get("/teacher/classes")
def teacher_classes(account: TeacherAccount = Depends(get_current_teacher),
                    db: Session = Depends(get_db)):
    out = []
    for (class_name, section), info in sorted(
            teacher_scope(db, account).items(), key=lambda kv: (kv[0][0], kv[0][1] or "")):
        q = (db.query(Student).filter(Student.school_id == account.school_id,
                                      Student.class_name == class_name,
                                      Student.status == "Active"))
        if section:
            q = q.filter(Student.section == section)
        out.append({"class_name": class_name, "section": section,
                    "subjects": sorted(info["subjects"]),
                    "is_class_teacher": info["is_class_teacher"],
                    "sources": sorted(info["sources"]),
                    "student_count": q.count()})
    return out


@router.get("/teacher/timetable")
def teacher_timetable(account: TeacherAccount = Depends(get_current_teacher),
                      db: Session = Depends(get_db)):
    staff = _staff_of(db, account)
    if staff is None:
        return []
    rows = (db.query(TimetableEntry)
            .filter(TimetableEntry.school_id == account.school_id,
                    func.lower(TimetableEntry.teacher_name) == staff.name.strip().lower())
            .order_by(TimetableEntry.day_of_week, TimetableEntry.period_number).all())
    return [{"id": t.id, "class_name": t.class_name, "section": t.section,
             "day_of_week": t.day_of_week, "period_number": t.period_number,
             "start_time": t.start_time, "end_time": t.end_time,
             "subject": t.subject, "room": t.room} for t in rows]


def _homework_dict(h):
    return {"id": h.id, "class_name": h.class_name, "section": h.section,
            "subject": h.subject, "title": h.title, "description": h.description,
            "homework_date": h.homework_date, "due_date": h.due_date,
            "is_published": h.is_published}


@router.get("/teacher/homework")
def teacher_homework(account: TeacherAccount = Depends(get_current_teacher),
                     db: Session = Depends(get_db)):
    scope = teacher_scope(db, account)
    classes = {cls for cls, _sec in scope}
    if not classes:
        return []
    rows = (db.query(HomeworkEntry)
            .filter(HomeworkEntry.school_id == account.school_id,
                    HomeworkEntry.class_name.in_(classes))
            .order_by(HomeworkEntry.homework_date.desc(), HomeworkEntry.id.desc())
            .all())
    return [_homework_dict(h) for h in rows
            if _teacher_may_access(scope, h.class_name, h.section,
                                   allow_whole=True)][:200]


class TeacherHomeworkCreate(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: str = Field(..., min_length=1, max_length=100)
    title: Optional[str] = Field(None, max_length=200)
    description: str = Field(..., min_length=1)
    homework_date: str = Field(..., max_length=20)
    due_date: Optional[str] = Field(None, max_length=20)


@router.post("/teacher/homework", status_code=201)
def teacher_create_homework(payload: TeacherHomeworkCreate,
                            account: TeacherAccount = Depends(get_current_teacher),
                            db: Session = Depends(get_db)):
    _require_teacher_scope(db, account, payload.class_name, payload.section)
    data = payload.model_dump()
    for field in ("class_name", "subject", "description"):
        data[field] = (data[field] or "").strip()
    data["section"] = (data["section"] or "").strip() or None
    data["title"] = (data["title"] or "").strip() or None
    if not data["subject"] or not data["description"]:
        raise HTTPException(422, "Subject and homework text are required.")
    try:
        hw_date = date.fromisoformat(data["homework_date"])
        due = date.fromisoformat(data["due_date"]) if data["due_date"] else None
    except (TypeError, ValueError):
        raise HTTPException(422, "Dates must be valid (YYYY-MM-DD).")
    if due is not None and due < hw_date:
        raise HTTPException(422, "Due date cannot be before the homework date.")
    row = HomeworkEntry(school_id=account.school_id, **data,
                        is_published=True)
    db.add(row)
    db.commit()
    db.refresh(row)
    from backend.app.services import role_flow_service as _flow
    _flow.safe(_flow.on_homework_assigned, db, account.school_id, row)
    return _homework_dict(row)


@router.get("/teacher/attendance")
def teacher_attendance_roster(class_name: str, date: str,
                              section: Optional[str] = None,
                              account: TeacherAccount = Depends(get_current_teacher),
                              db: Session = Depends(get_db)):
    """Attendance-marking scope: roster + existing marks for an own class."""
    _require_teacher_scope(db, account, class_name, section)
    q = (db.query(Student).filter(Student.school_id == account.school_id,
                                  Student.class_name == class_name,
                                  Student.status == "Active"))
    if section:
        q = q.filter(Student.section == section)
    students = q.order_by(Student.first_name, Student.last_name).all()
    marks = {r.student_id: r for r in db.query(AttendanceRecord).filter(
        AttendanceRecord.school_id == account.school_id,
        AttendanceRecord.attendance_date == date,
        AttendanceRecord.student_id.in_([s.id for s in students] or [-1])).all()}
    return {"class_name": class_name, "section": section, "date": date,
            "students": [{"student_id": s.id, "student_code": s.student_id,
                          "name": s.full_name, "section": s.section,
                          "status": marks[s.id].status if s.id in marks else None,
                          "remarks": marks[s.id].remarks if s.id in marks else None}
                         for s in students]}


class AttendanceMark(BaseModel):
    student_id: int
    status: str = Field(..., max_length=20)  # Present|Absent|Leave
    remarks: Optional[str] = None


class TeacherAttendanceSubmit(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    date: str = Field(..., max_length=20)
    marks: List[AttendanceMark] = Field(default_factory=list)


@router.post("/teacher/attendance")
def teacher_mark_attendance(payload: TeacherAttendanceSubmit,
                            account: TeacherAccount = Depends(get_current_teacher),
                            db: Session = Depends(get_db)):
    _require_teacher_scope(db, account, payload.class_name, payload.section)
    try:
        mark_date = date.fromisoformat(payload.date)
    except (TypeError, ValueError):
        raise HTTPException(422, "Date must be valid (YYYY-MM-DD).")
    if mark_date > date.today():
        raise HTTPException(422, "Attendance cannot be marked for a future date.")
    ids = [m.student_id for m in payload.marks]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Duplicate student entries in one attendance submission.")
    staff = _staff_of(db, account)
    saved = 0
    for mark in payload.marks:
        if mark.status not in ("Present", "Absent", "Leave"):
            raise HTTPException(status_code=422, detail=(
                "Attendance status must be Present, Absent or Leave."))
        student = (db.query(Student).filter(
            Student.id == mark.student_id,
            Student.school_id == account.school_id,
            Student.class_name == payload.class_name,
            Student.status == "Active").first())
        if student is None or (payload.section and student.section != payload.section):
            raise HTTPException(status_code=404, detail=(
                f"Student {mark.student_id} is not in this class."))
        row = (db.query(AttendanceRecord).filter(
            AttendanceRecord.student_id == student.id,
            AttendanceRecord.attendance_date == payload.date).first())
        if row is None:
            row = AttendanceRecord(school_id=account.school_id,
                                   student_id=student.id,
                                   attendance_date=payload.date)
            db.add(row)
        row.class_name = student.class_name
        row.section = student.section
        row.status = mark.status
        row.remarks = mark.remarks
        row.marked_by = staff.name if staff else account.username
        saved += 1
    db.commit()
    from backend.app.services import role_flow_service as _flow
    _flow.safe(_flow.on_attendance_marked, db, account.school_id, payload.date,
               [(m.student_id, m.status) for m in payload.marks])
    return {"saved": saved, "class_name": payload.class_name,
            "section": payload.section, "date": payload.date}

# --------------------------------------------------------------------------
# Student portal (own record only)
# --------------------------------------------------------------------------
def _student_of(db, account: StudentAccount) -> Optional[Student]:
    return (db.query(Student)
            .filter(Student.id == account.student_id,
                    Student.school_id == account.school_id).first())


@router.post("/student/login")
def student_login(payload: PortalLoginRequest, request: Request,
                  db: Session = Depends(get_db)):
    return _portal_login(db, request, model=StudentAccount, actor_type="student",
                         payload=payload,
                         name_of=lambda d, a: (_student_of(d, a).full_name
                                               if _student_of(d, a) else a.username))


@router.get("/student/me")
def student_me(account: StudentAccount = Depends(get_current_student),
               db: Session = Depends(get_db)):
    s = _student_of(db, account)
    if s is None:
        raise HTTPException(status_code=404, detail="Student record not found.")
    fees = (db.query(MonthlyFee)
            .filter(MonthlyFee.school_id == account.school_id,
                    MonthlyFee.student_id == s.id).all())
    balance = round(sum(max(0.0, (f.total_due or 0) - (f.paid_amount or 0))
                        for f in fees if f.status != "Cancelled"), 2)
    return {"id": account.id, "username": account.username,
            "student_id": s.id, "student_code": s.student_id, "name": s.full_name,
            "class_name": s.class_name, "section": s.section, "status": s.status,
            "school_id": account.school_id, "fee_balance": balance,
            "must_change_pin": bool(getattr(account, "must_change_pin", False))}


@router.get("/student/fees")
def student_fees(account: StudentAccount = Depends(get_current_student),
                 db: Session = Depends(get_db)):
    s = _student_of(db, account)
    fees = (db.query(MonthlyFee)
            .filter(MonthlyFee.school_id == account.school_id,
                    MonthlyFee.student_id == s.id,
                    MonthlyFee.status != "Cancelled")
            .order_by(MonthlyFee.billing_year.desc(), MonthlyFee.billing_month.desc())
            .all())
    payments = (db.query(Payment)
                .filter(Payment.school_id == account.school_id,
                        Payment.student_id == s.id)
                .order_by(Payment.payment_date.desc(), Payment.id.desc()).all())
    return {
        "fees": [{"billing_period": f.billing_period, "due_date": f.due_date,
                  "total_due": f.total_due, "paid_amount": f.paid_amount,
                  "balance": round(max(0.0, (f.total_due or 0) - (f.paid_amount or 0)), 2),
                  "status": f.status} for f in fees],
        "payments": [{"receipt_number": p.receipt_number,
                      "payment_date": p.payment_date, "amount": p.amount,
                      "payment_method": p.payment_method,
                      "is_reversed": p.is_reversed} for p in payments],
        "balance": round(sum(max(0.0, (f.total_due or 0) - (f.paid_amount or 0))
                             for f in fees if f.status != "Cancelled"), 2)}


@router.get("/student/results")
def student_results(account: StudentAccount = Depends(get_current_student),
                    db: Session = Depends(get_db)):
    s = _student_of(db, account)
    rows = (db.query(ExamMark, ExamSubject, ExamTerm)
            .join(ExamSubject, ExamMark.exam_subject_id == ExamSubject.id)
            .join(ExamTerm, ExamSubject.exam_term_id == ExamTerm.id)
            .filter(ExamMark.school_id == account.school_id,
                    ExamMark.student_id == s.id)
            .order_by(ExamTerm.id.desc(), ExamSubject.name).all())
    terms = {}
    for mark, subject, term in rows:
        entry = terms.setdefault(term.id, {"term_id": term.id, "term_name": term.name,
                                           "academic_year": term.academic_year,
                                           "subjects": []})
        entry["subjects"].append({
            "subject": subject.name, "total_marks": subject.total_marks,
            "pass_marks": subject.pass_marks,
            "marks_obtained": mark.marks_obtained, "is_absent": mark.is_absent,
            "remarks": mark.remarks})
    return list(terms.values())


@router.get("/student/homework")
def student_homework(account: StudentAccount = Depends(get_current_student),
                     db: Session = Depends(get_db)):
    s = _student_of(db, account)
    rows = (db.query(HomeworkEntry)
            .filter(HomeworkEntry.school_id == account.school_id,
                    HomeworkEntry.class_name == s.class_name,
                    HomeworkEntry.is_published.is_(True))
            .order_by(HomeworkEntry.homework_date.desc(), HomeworkEntry.id.desc())
            .limit(100).all())
    return [_homework_dict(h) for h in rows
            if h.section is None or h.section == s.section]


@router.get("/student/notices")
def student_notices(account: StudentAccount = Depends(get_current_student),
                    db: Session = Depends(get_db)):
    s = _student_of(db, account)
    rows = (db.query(Notice)
            .filter(Notice.school_id == account.school_id,
                    Notice.is_published.is_(True))
            .order_by(Notice.published_at.desc(), Notice.id.desc()).limit(100).all())
    now = _now()
    out = []
    for n in rows:
        if n.expires_at is not None and _aware(n.expires_at) < now:
            continue
        if n.audience == "class" and (
                n.class_name != s.class_name
                or (getattr(n, "section", None) and n.section != s.section)):
            continue
        out.append({"id": n.id, "title": n.title, "body": n.body,
                    "audience": n.audience, "class_name": n.class_name,
                    "published_at": n.published_at.isoformat() if n.published_at else None})
    return out


@router.get("/student/study-material")
def student_study_material(account: StudentAccount = Depends(get_current_student),
                           db: Session = Depends(get_db)):
    s = _student_of(db, account)
    rows = (db.query(StudyMaterialEntry)
            .filter(StudyMaterialEntry.school_id == account.school_id,
                    StudyMaterialEntry.class_name == s.class_name,
                    StudyMaterialEntry.is_parent_visible.is_(True))
            .order_by(StudyMaterialEntry.subject, StudyMaterialEntry.sort_order,
                      StudyMaterialEntry.id).all())
    return [{"id": m.id, "subject": m.subject, "chapter": m.chapter,
             "title": m.title, "description": m.description,
             "material_type": m.material_type, "file_url": m.file_url,
             "section": m.section}
            for m in rows if m.section is None or m.section == s.section]

# --------------------------------------------------------------------------
# Admin: portal accounts + teacher assignments
# --------------------------------------------------------------------------
def _teacher_account_dict(db, a, staff=None, _bulk=False):
    if not _bulk:
        staff = _staff_of(db, a)
    return {"id": a.id, "username": a.username, "staff_member_id": a.staff_member_id,
            "name": staff.name if staff else None,
            "designation": staff.designation if staff else None,
            "phone": staff.phone if staff else None,
            "is_active": a.is_active, "school_id": a.school_id,
            "last_login_at": a.last_login_at.isoformat() if a.last_login_at else None}


def _student_account_dict(db, a, s=None, _bulk=False):
    if not _bulk:
        s = _student_of(db, a)
    return {"id": a.id, "username": a.username, "student_id": a.student_id,
            "name": s.full_name if s else None,
            "student_code": s.student_id if s else None,
            "class_name": s.class_name if s else None,
            "section": s.section if s else None,
            "father_name": s.father_name if s else None,
            "guardian_phone": s.guardian_phone if s else None,
            "is_active": a.is_active, "school_id": a.school_id,
            "last_login_at": a.last_login_at.isoformat() if a.last_login_at else None}


@router.get("/teacher-accounts")
def list_teacher_accounts(limit: int = Query(500, ge=1, le=500),
                          offset: int = Query(0, ge=0),
                          admin: User = Depends(require_admin),
                          db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    rows = (db.query(TeacherAccount).filter(TeacherAccount.school_id == sid)
            .order_by(TeacherAccount.username)
            .offset(offset).limit(limit).all())
    staff = {}
    if rows:
        staff = {m.id: m for m in db.query(StaffMember).filter(
            StaffMember.school_id == sid,
            StaffMember.id.in_({a.staff_member_id for a in rows})).all()}
    return [_teacher_account_dict(db, a, staff=staff.get(a.staff_member_id),
                                  _bulk=True) for a in rows]


@router.get("/student-accounts")
def list_student_accounts(limit: int = Query(500, ge=1, le=500),
                          offset: int = Query(0, ge=0),
                          admin: User = Depends(require_admin),
                          db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    rows = (db.query(StudentAccount).filter(StudentAccount.school_id == sid)
            .order_by(StudentAccount.username)
            .offset(offset).limit(limit).all())
    students = {}
    if rows:
        students = {st.id: st for st in db.query(Student).filter(
            Student.school_id == sid,
            Student.id.in_({a.student_id for a in rows})).all()}
    return [_student_account_dict(db, a, s=students.get(a.student_id),
                                  _bulk=True) for a in rows]


class AccountPatch(BaseModel):
    is_active: bool


def _patch_account(db, model, account_id, sid, is_active):
    row = (db.query(model).filter(model.id == account_id,
                                  model.school_id == sid).first())
    if row is None:
        raise HTTPException(status_code=404, detail="Account not found in this school.")
    row.is_active = is_active
    if is_active:
        row.failed_attempts = 0
        row.locked_until = None
    db.commit()
    db.refresh(row)
    return row


@router.patch("/teacher-accounts/{account_id}")
def patch_teacher_account(account_id: int, payload: AccountPatch,
                          admin: User = Depends(require_admin),
                          db: Session = Depends(get_db)):
    row = _patch_account(db, TeacherAccount, account_id,
                         _admin_school_id(db, admin), payload.is_active)
    return _teacher_account_dict(db, row)


@router.patch("/student-accounts/{account_id}")
def patch_student_account(account_id: int, payload: AccountPatch,
                          admin: User = Depends(require_admin),
                          db: Session = Depends(get_db)):
    row = _patch_account(db, StudentAccount, account_id,
                         _admin_school_id(db, admin), payload.is_active)
    return _student_account_dict(db, row)


class TeacherAssignmentCreate(BaseModel):
    teacher_account_id: int
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: Optional[str] = Field(None, max_length=100)
    is_class_teacher: bool = False


def _assignment_dict(a):
    return {"id": a.id, "teacher_account_id": a.teacher_account_id,
            "class_name": a.class_name, "section": a.section,
            "subject": a.subject, "is_class_teacher": a.is_class_teacher,
            "school_id": a.school_id}


@router.get("/teacher-assignments")
def list_teacher_assignments(limit: int = Query(500, ge=1, le=500),
                             offset: int = Query(0, ge=0),
                             admin: User = Depends(require_admin),
                             db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    rows = (db.query(TeacherClassAssignment)
            .filter(TeacherClassAssignment.school_id == sid)
            .order_by(TeacherClassAssignment.class_name)
            .offset(offset).limit(limit).all())
    return [_assignment_dict(a) for a in rows]


@router.post("/teacher-assignments", status_code=201)
def create_teacher_assignment(payload: TeacherAssignmentCreate,
                              admin: User = Depends(require_admin),
                              db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    account = (db.query(TeacherAccount)
               .filter(TeacherAccount.id == payload.teacher_account_id,
                       TeacherAccount.school_id == sid).first())
    if account is None:
        raise HTTPException(status_code=404, detail="Teacher account not found in this school.")
    dupe = (db.query(TeacherClassAssignment).filter(
        TeacherClassAssignment.teacher_account_id == account.id,
        TeacherClassAssignment.class_name == payload.class_name,
        TeacherClassAssignment.section == payload.section,
        TeacherClassAssignment.subject == payload.subject).first())
    if dupe is not None:
        raise HTTPException(status_code=409, detail="This class assignment already exists.")
    row = TeacherClassAssignment(school_id=sid, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return _assignment_dict(row)


@router.delete("/teacher-assignments/{assignment_id}")
def delete_teacher_assignment(assignment_id: int,
                              admin: User = Depends(require_admin),
                              db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    row = (db.query(TeacherClassAssignment)
           .filter(TeacherClassAssignment.id == assignment_id,
                   TeacherClassAssignment.school_id == sid).first())
    if row is None:
        raise HTTPException(status_code=404, detail="Assignment not found in this school.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": assignment_id}


# --------------------------------------------------------------------------
# Admin: auto-generate credentials on demand (PIN shown exactly once)
# --------------------------------------------------------------------------
class CredentialGenerateRequest(BaseModel):
    # staff (staff_member -> teacher login) | staff_user (users row PIN reset)
    # student | parent (existing parent account PIN reset)
    kind: str = Field(..., max_length=20)
    target_id: int
    username: Optional[str] = Field(None, max_length=80)
    # parent only: if target_id is a student id and this is true, create/link
    # a parent account from the student's guardian phone when none exists.
    create_parent_for_student: bool = False


@router.post("/credentials/generate")
def generate_credentials(payload: CredentialGenerateRequest,
                         admin: User = Depends(require_admin),
                         db: Session = Depends(get_db)):
    """Creates or resets the login and returns the PIN once. Only the
    PBKDF2 hash is stored; re-generating issues a fresh PIN and unlocks."""
    sid = _admin_school_id(db, admin)
    pin = _generate_pin()

    def _audit(kind, account_id, username):
        try:
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db, action="CREDENTIAL_GENERATED", module="AUTH",
                username=admin.username, user_id=admin.id,
                details=f"Generated/reset {kind} login PIN for '{username}'.",
                status="SUCCESS", entity_type=kind, entity_id=account_id)
        except Exception:
            pass
    note = "Shown once — give it to the person now; it cannot be viewed again."
    if payload.kind in ("staff", "teacher"):
        staff = (db.query(StaffMember).filter(StaffMember.id == payload.target_id,
                                              StaffMember.school_id == sid).first())
        if staff is None:
            raise HTTPException(status_code=404, detail="Staff member not found in this school.")
        account = (db.query(TeacherAccount).filter(
            TeacherAccount.school_id == sid,
            TeacherAccount.staff_member_id == staff.id).first())
        if account is None:
            base = (payload.username.strip().lower() if payload.username
                    else _slugify_username(staff.name, "t"))
            account = TeacherAccount(
                school_id=sid, staff_member_id=staff.id,
                username=_unique_username(db, TeacherAccount, sid, base),
                pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
            db.add(account)
        else:
            account.pin_hash = hash_pin(pin)
            account.must_change_pin = True
            account.is_active = True
            account.failed_attempts = 0
            account.locked_until = None
        db.commit()
        db.refresh(account)
        _audit("teacher", account.id, account.username)
        return {"kind": "staff", "account_id": account.id, "name": staff.name,
                "username": account.username, "pin": pin,
                "login_path": "/teacher", "note": note}
    if payload.kind == "staff_user":
        user = (db.query(User).filter(User.id == payload.target_id,
                                      User.school_id == sid).first())
        if user is None:
            raise HTTPException(status_code=404, detail="Staff user not found in this school.")
        if getattr(user, "is_super_admin", False) and not getattr(
                admin, "is_super_admin", False):
            raise HTTPException(status_code=403, detail=(
                "Only the super administrator can reset that account's PIN."))
        user.pin_hash = hash_pin(pin)
        user.must_change_pin = True
        user.failed_attempts = 0
        user.locked_until = None
        db.commit()
        _audit("staff_user", user.id, user.username)
        return {"kind": "staff_user", "account_id": user.id, "name": user.name,
                "username": user.username, "pin": pin,
                "login_path": "/admin-login", "note": note}
    if payload.kind == "student":
        student = (db.query(Student).filter(Student.id == payload.target_id,
                                            Student.school_id == sid).first())
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found in this school.")
        account = (db.query(StudentAccount).filter(
            StudentAccount.school_id == sid,
            StudentAccount.student_id == student.id).first())
        if account is None:
            base = (payload.username.strip().lower() if payload.username
                    else _slugify_username(student.student_id, "s"))
            account = StudentAccount(
                school_id=sid, student_id=student.id,
                username=_unique_username(db, StudentAccount, sid, base),
                pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
            db.add(account)
        else:
            account.pin_hash = hash_pin(pin)
            account.must_change_pin = True
            account.is_active = True
            account.failed_attempts = 0
            account.locked_until = None
        db.commit()
        db.refresh(account)
        _audit("student", account.id, account.username)
        return {"kind": "student", "account_id": account.id,
                "name": student.full_name, "username": account.username,
                "pin": pin, "login_path": "/student", "note": note}
    if payload.kind == "parent":
        parent = None
        if payload.create_parent_for_student:
            student = (db.query(Student).filter(Student.id == payload.target_id,
                                                Student.school_id == sid).first())
            if student is None:
                raise HTTPException(status_code=404, detail="Student not found in this school.")
            phone = normalize_phone(student.guardian_phone)
            if len(phone) < 10:
                raise HTTPException(status_code=422, detail=(
                    "This student has no valid guardian phone for a parent login."))
            parent = (db.query(ParentAccount).filter(
                ParentAccount.school_id == sid,
                ParentAccount.phone == phone).first())
            if parent is None:
                parent = ParentAccount(
                    school_id=sid, name=student.father_name or "Parent",
                    phone=phone, pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
                db.add(parent)
                db.flush()
            link = (db.query(ParentStudentLink).filter(
                ParentStudentLink.parent_account_id == parent.id,
                ParentStudentLink.student_id == student.id).first())
            if link is None:
                db.add(ParentStudentLink(school_id=sid,
                                         parent_account_id=parent.id,
                                         student_id=student.id))
        else:
            parent = (db.query(ParentAccount).filter(
                ParentAccount.id == payload.target_id,
                ParentAccount.school_id == sid).first())
            if parent is None:
                raise HTTPException(status_code=404, detail="Parent account not found in this school.")
        parent.pin_hash = hash_pin(pin)
        parent.must_change_pin = True
        parent.is_active = True
        parent.failed_attempts = 0
        parent.locked_until = None
        db.commit()
        db.refresh(parent)
        _audit("parent", parent.id, parent.phone)
        return {"kind": "parent", "account_id": parent.id, "name": parent.name,
                "username": parent.phone, "pin": pin,
                "login_path": "/parent", "note": note}
    raise HTTPException(status_code=422, detail=(
        "kind must be staff, staff_user, student or parent."))


# --------------------------------------------------------------------------
# Admin: parent accounts (list / disable / enable) for Roles & Access
# --------------------------------------------------------------------------
def _parent_account_dict(db, a, children=None):
    if children is None:
        links = (db.query(ParentStudentLink)
                 .filter(ParentStudentLink.parent_account_id == a.id).all())
        kids = {}
        if links:
            kids = {s.id: s for s in db.query(Student).filter(
                Student.school_id == a.school_id,
                Student.id.in_({l.student_id for l in links})).all()}
        children = [{"id": s.id, "name": s.full_name,
                     "class_name": s.class_name, "section": s.section}
                    for s in kids.values()]
    return {"id": a.id, "name": a.name, "phone": a.phone,
            "username": a.phone, "children": children,
            "is_active": a.is_active, "school_id": a.school_id,
            "last_login_at": a.last_login_at.isoformat()
            if a.last_login_at else None}


@router.get("/parent-accounts")
def list_parent_accounts_admin(limit: int = Query(500, ge=1, le=500),
                               offset: int = Query(0, ge=0),
                               admin: User = Depends(require_admin),
                               db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    rows = (db.query(ParentAccount).filter(ParentAccount.school_id == sid)
            .order_by(ParentAccount.name).offset(offset).limit(limit).all())
    children = {a.id: [] for a in rows}
    if rows:
        links = (db.query(ParentStudentLink).filter(
            ParentStudentLink.school_id == sid,
            ParentStudentLink.parent_account_id.in_(
                {a.id for a in rows})).all())
        kids = {}
        if links:
            kids = {s.id: s for s in db.query(Student).filter(
                Student.school_id == sid,
                Student.id.in_({l.student_id for l in links})).all()}
        for link in links:
            s = kids.get(link.student_id)
            if s is not None:
                children[link.parent_account_id].append(
                    {"id": s.id, "name": s.full_name,
                     "class_name": s.class_name, "section": s.section})
    return [_parent_account_dict(db, a, children=children[a.id])
            for a in rows]


@router.patch("/parent-accounts/{account_id}")
def patch_parent_account(account_id: int, payload: AccountPatch,
                         admin: User = Depends(require_admin),
                         db: Session = Depends(get_db)):
    row = _patch_account(db, ParentAccount, account_id,
                         _admin_school_id(db, admin), payload.is_active)
    return _parent_account_dict(db, row)


# --------------------------------------------------------------------------
# Admin: bulk class-wise credential issue (PINs shown exactly once)
# --------------------------------------------------------------------------
class CredentialBulkRequest(BaseModel):
    kind: str = Field(..., max_length=20)  # student | parent
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    # Safe default: only people WITHOUT a login get one. Setting this
    # False resets the PIN of everyone in the class (old PINs stop
    # working) — the UI must confirm that explicitly.
    only_without_account: bool = True


@router.post("/credentials/bulk")
def generate_credentials_bulk(payload: CredentialBulkRequest,
                              admin: User = Depends(require_admin),
                              db: Session = Depends(get_db)):
    """Issue student or parent logins for a whole class in one go.

    Returns printable slips (PINs shown once, only hashes stored) plus
    a skipped list with plain reasons. Parents are de-duplicated by
    guardian phone, so siblings share one slip. Capped at 300 slips.
    """
    if payload.kind not in ("student", "parent"):
        raise HTTPException(status_code=422, detail=(
            "Bulk issue is for students or parents. "
            "Issue teacher logins one by one."))
    sid = _admin_school_id(db, admin)
    q = (db.query(Student).filter(Student.school_id == sid,
                                  Student.class_name == payload.class_name,
                                  Student.status == "Active"))
    if payload.section:
        q = q.filter(Student.section == payload.section)
    students = q.order_by(Student.first_name, Student.last_name).all()
    if not students:
        raise HTTPException(status_code=404, detail=(
            "No active students found in that class. "
            "Check the class and section, then try again."))
    slips, skipped = [], []
    if payload.kind == "student":
        existing = {a.student_id: a for a in db.query(StudentAccount).filter(
            StudentAccount.school_id == sid,
            StudentAccount.student_id.in_({s.id for s in students})).all()}
        for s in students:
            if len(slips) >= 300:
                skipped.append({"name": s.full_name,
                                "reason": "Class too large — issue the rest separately."})
                continue
            account = existing.get(s.id)
            if account is not None and payload.only_without_account:
                skipped.append({"name": s.full_name,
                                "reason": "Already has a login."})
                continue
            pin = _generate_pin()
            if account is None:
                account = StudentAccount(
                    school_id=sid, student_id=s.id,
                    username=_unique_username(
                        db, StudentAccount, sid,
                        _slugify_username(s.student_id, "s")),
                    pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
                db.add(account)
                db.flush()
            else:
                account.pin_hash = hash_pin(pin)
                account.must_change_pin = True
                account.is_active = True
                account.failed_attempts = 0
                account.locked_until = None
            slips.append({"kind": "student", "account_id": account.id,
                          "name": s.full_name,
                          "detail": f"{s.class_name}"
                                    f"{' (' + s.section + ')' if s.section else ''}"
                                    f" · {s.student_id}",
                          "username": account.username, "pin": pin,
                          "login_path": "/student"})
    else:  # parent, one slip per guardian phone
        by_phone = {}
        for s in students:
            phone = normalize_phone(s.guardian_phone)
            if len(phone) < 10:
                skipped.append({"name": s.full_name,
                                "reason": "No valid guardian phone on record."})
                continue
            by_phone.setdefault(phone, []).append(s)
        existing = {a.phone: a for a in db.query(ParentAccount).filter(
            ParentAccount.school_id == sid,
            ParentAccount.phone.in_(set(by_phone) or {""})).all()}
        for phone, kids in by_phone.items():
            label = ", ".join(k.full_name for k in kids)
            if len(slips) >= 300:
                skipped.append({"name": label,
                                "reason": "Class too large — issue the rest separately."})
                continue
            parent = existing.get(phone)
            if parent is not None and payload.only_without_account:
                # Still link any unlinked children so the portal is right.
                for k in kids:
                    if not db.query(ParentStudentLink).filter(
                            ParentStudentLink.parent_account_id == parent.id,
                            ParentStudentLink.student_id == k.id).first():
                        db.add(ParentStudentLink(
                            school_id=sid, parent_account_id=parent.id,
                            student_id=k.id))
                skipped.append({"name": label,
                                "reason": "Parent already has a login (children linked)."})
                continue
            pin = _generate_pin()
            if parent is None:
                parent = ParentAccount(
                    school_id=sid, name=kids[0].father_name or "Parent",
                    phone=phone, pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
                db.add(parent)
                db.flush()
            else:
                parent.pin_hash = hash_pin(pin)
                parent.must_change_pin = True
                parent.is_active = True
                parent.failed_attempts = 0
                parent.locked_until = None
            for k in kids:
                if not db.query(ParentStudentLink).filter(
                        ParentStudentLink.parent_account_id == parent.id,
                        ParentStudentLink.student_id == k.id).first():
                    db.add(ParentStudentLink(
                        school_id=sid, parent_account_id=parent.id,
                        student_id=k.id))
            slips.append({"kind": "parent", "account_id": parent.id,
                          "name": parent.name, "detail": label,
                          "username": parent.phone, "pin": pin,
                          "login_path": "/parent"})
    db.commit()
    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db, action="CREDENTIAL_BULK_GENERATED", module="AUTH",
            username=admin.username, user_id=admin.id,
            details=(f"Bulk-issued {len(slips)} {payload.kind} login(s) "
                     f"for {payload.class_name}"
                     f"{' (' + payload.section + ')' if payload.section else ''}; "
                     f"{len(skipped)} skipped."),
            status="SUCCESS", entity_type=payload.kind, entity_id=None)
    except Exception:
        pass
    return {"kind": payload.kind, "class_name": payload.class_name,
            "section": payload.section, "issued": len(slips),
            "slips": slips, "skipped": skipped,
            "note": "PINs are shown once — print or copy the slips now; "
                    "they cannot be viewed again."}

# --------------------------------------------------------------------------
# Custom roles + assignments + permission check
# --------------------------------------------------------------------------
def _validate_permissions(permissions):
    unknown = [p for p in (permissions or []) if p not in PERMISSION_CATALOG]
    if unknown:
        raise HTTPException(status_code=422, detail=(
            f"Unknown permission(s): {', '.join(sorted(set(unknown)))}."))
    return sorted(set(permissions or []))


def _role_dict(db, role, count=None):
    if count is None:
        count = (db.query(UserCustomRole)
                 .filter(UserCustomRole.custom_role_id == role.id).count())
    return {"id": role.id, "name": role.name, "description": role.description,
            "permissions": role.permissions, "is_active": role.is_active,
            "school_id": role.school_id, "assigned_user_count": count}


class CustomRoleCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    description: Optional[str] = None
    permissions: List[str] = Field(default_factory=list)


class CustomRolePatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    description: Optional[str] = None
    permissions: Optional[List[str]] = None
    is_active: Optional[bool] = None


@router.get("/permissions/catalog")
def permissions_catalog(current_user: User = Depends(get_current_active_user)):
    return [{"key": k, "label": v} for k, v in sorted(PERMISSION_CATALOG.items())]


@router.get("/permissions/me")
def my_permissions(current_user: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    roles = (db.query(CustomRole)
             .join(UserCustomRole, UserCustomRole.custom_role_id == CustomRole.id)
             .filter(UserCustomRole.user_id == current_user.id,
                     CustomRole.school_id == current_user.school_id,
                     CustomRole.is_active.is_(True)).all())
    return {"user_id": current_user.id, "username": current_user.username,
            "builtin_role": current_user.role,
            "custom_roles": [r.name for r in roles],
            "permissions": effective_permissions(db, current_user)}


@router.get("/permissions/check")
def check_permission(permission: str,
                     current_user: User = Depends(get_current_active_user),
                     db: Session = Depends(get_db)):
    if permission not in PERMISSION_CATALOG:
        raise HTTPException(status_code=422, detail=f"Unknown permission: {permission}")
    return {"permission": permission,
            "allowed": user_has_permission(db, current_user, permission)}


@router.get("/roles")
def list_roles(limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               admin: User = Depends(require_admin),
               db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    rows = (db.query(CustomRole).filter(CustomRole.school_id == sid)
            .order_by(CustomRole.name).offset(offset).limit(limit).all())
    counts = {}
    if rows:
        counts = dict(db.query(UserCustomRole.custom_role_id,
                               func.count(UserCustomRole.id))
                      .filter(UserCustomRole.custom_role_id.in_(
                          [r.id for r in rows]))
                      .group_by(UserCustomRole.custom_role_id).all())
    return [_role_dict(db, r, count=counts.get(r.id, 0)) for r in rows]


@router.post("/roles", status_code=201)
def create_role(payload: CustomRoleCreate, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    name = payload.name.strip()
    if db.query(CustomRole).filter(CustomRole.school_id == sid,
                                   func.lower(CustomRole.name) == name.lower()).first():
        raise HTTPException(status_code=409, detail="A role with this name already exists in this school.")
    role = CustomRole(school_id=sid, name=name, description=payload.description,
                      is_active=True)
    role.permissions = _validate_permissions(payload.permissions)
    db.add(role)
    db.commit()
    db.refresh(role)
    return _role_dict(db, role)


def _get_role_or_404(db, role_id, sid):
    role = (db.query(CustomRole).filter(CustomRole.id == role_id,
                                        CustomRole.school_id == sid).first())
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found in this school.")
    return role


@router.patch("/roles/{role_id}")
def patch_role(role_id: int, payload: CustomRolePatch,
               admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    role = _get_role_or_404(db, role_id, sid)
    if payload.name is not None:
        name = payload.name.strip()
        dupe = (db.query(CustomRole).filter(
            CustomRole.school_id == sid, CustomRole.id != role.id,
            func.lower(CustomRole.name) == name.lower()).first())
        if dupe is not None:
            raise HTTPException(status_code=409, detail="A role with this name already exists in this school.")
        role.name = name
    if payload.description is not None:
        role.description = payload.description
    if payload.permissions is not None:
        role.permissions = _validate_permissions(payload.permissions)
    if payload.is_active is not None:
        role.is_active = payload.is_active
    db.commit()
    db.refresh(role)
    return _role_dict(db, role)


@router.delete("/roles/{role_id}")
def delete_role(role_id: int, admin: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    role = _get_role_or_404(db, role_id, _admin_school_id(db, admin))
    db.query(UserCustomRole).filter(
        UserCustomRole.custom_role_id == role.id).delete(synchronize_session=False)
    db.delete(role)
    db.commit()
    return {"deleted": True, "id": role_id}


class RoleAssignRequest(BaseModel):
    user_id: int


@router.get("/roles/{role_id}/users")
def role_users(role_id: int, admin: User = Depends(require_admin),
               db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    role = _get_role_or_404(db, role_id, sid)
    rows = (db.query(User).join(UserCustomRole, UserCustomRole.user_id == User.id)
            .filter(UserCustomRole.custom_role_id == role.id,
                    User.school_id == sid).all())
    return [{"user_id": u.id, "username": u.username, "name": u.name,
             "builtin_role": u.role} for u in rows]


@router.post("/roles/{role_id}/assign", status_code=201)
def assign_role(role_id: int, payload: RoleAssignRequest,
                admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    role = _get_role_or_404(db, role_id, sid)
    user = (db.query(User).filter(User.id == payload.user_id,
                                  User.school_id == sid).first())
    if user is None:
        raise HTTPException(status_code=404, detail="Staff user not found in this school.")
    existing = (db.query(UserCustomRole).filter(
        UserCustomRole.user_id == user.id,
        UserCustomRole.custom_role_id == role.id).first())
    if existing is not None:
        raise HTTPException(status_code=409, detail="This user already has this role.")
    row = UserCustomRole(school_id=sid, user_id=user.id, custom_role_id=role.id,
                         assigned_by_user_id=admin.id)
    db.add(row)
    db.commit()
    return {"id": row.id, "user_id": user.id, "custom_role_id": role.id,
            "role_name": role.name}


@router.delete("/roles/{role_id}/assign/{user_id}")
def unassign_role(role_id: int, user_id: int,
                  admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    _get_role_or_404(db, role_id, sid)
    row = (db.query(UserCustomRole).filter(
        UserCustomRole.custom_role_id == role_id,
        UserCustomRole.user_id == user_id,
        UserCustomRole.school_id == sid).first())
    if row is None:
        raise HTTPException(status_code=404, detail="Assignment not found in this school.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "custom_role_id": role_id, "user_id": user_id}


# --------------------------------------------------------------------------
# Login-attempt report (admin)
# --------------------------------------------------------------------------
def _attempt_dict(r):
    return {"id": r.id, "actor_type": r.actor_type, "identifier": r.identifier,
            "account_id": r.account_id, "success": r.success, "reason": r.reason,
            "ip_address": r.ip_address, "school_id": r.school_id,
            "created_at": r.created_at.isoformat() if r.created_at else None}


@router.get("/login-attempts")
def list_login_attempts(actor_type: Optional[str] = None,
                        success: Optional[bool] = None,
                        limit: int = Query(100, ge=1, le=500),
                        admin: User = Depends(require_admin),
                        db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    q = db.query(LoginAttemptLog).filter(LoginAttemptLog.school_id == sid)
    if actor_type:
        q = q.filter(LoginAttemptLog.actor_type == actor_type)
    if success is not None:
        q = q.filter(LoginAttemptLog.success.is_(success))
    rows = q.order_by(LoginAttemptLog.id.desc()).limit(limit).all()
    return [_attempt_dict(r) for r in rows]


@router.get("/login-attempts/summary")
def login_attempts_summary(days: int = Query(7, ge=1, le=90),
                           admin: User = Depends(require_admin),
                           db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    since = _now() - timedelta(days=days)
    rows = (db.query(LoginAttemptLog)
            .filter(LoginAttemptLog.school_id == sid,
                    LoginAttemptLog.created_at >= since.replace(tzinfo=None))
            .all())
    by_actor, by_reason, by_ip = {}, {}, {}
    for r in rows:
        a = by_actor.setdefault(r.actor_type, {"success": 0, "failed": 0})
        a["success" if r.success else "failed"] += 1
        by_reason[r.reason or "unknown"] = by_reason.get(r.reason or "unknown", 0) + 1
        if not r.success and r.ip_address:
            by_ip[r.ip_address] = by_ip.get(r.ip_address, 0) + 1
    top_ips = sorted(({"ip_address": k, "failed": v} for k, v in by_ip.items()),
                     key=lambda x: -x["failed"])[:10]
    return {"days": days, "total": len(rows),
            "success": sum(1 for r in rows if r.success),
            "failed": sum(1 for r in rows if not r.success),
            "by_actor_type": by_actor, "by_reason": by_reason,
            "top_failed_ips": top_ips}


# --------------------------------------------------------------------------
# IP allow/block settings (admin, default OFF)
# --------------------------------------------------------------------------
def _ip_setting_dict(db, sid):
    setting = (db.query(IpFilterSetting)
               .filter(IpFilterSetting.school_id == sid).first())
    rules = (db.query(IpAccessRule).filter(IpAccessRule.school_id == sid)
             .order_by(IpAccessRule.list_type, IpAccessRule.cidr).all())
    return {"enabled": bool(setting.enabled) if setting else False,
            "mode": setting.mode if setting else "blocklist",
            "school_id": sid,
            "rules": [{"id": r.id, "list_type": r.list_type, "cidr": r.cidr,
                       "note": r.note, "is_active": r.is_active} for r in rules]}


@router.get("/ip-filter")
def get_ip_filter(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _ip_setting_dict(db, _admin_school_id(db, admin))


class IpFilterSettingUpdate(BaseModel):
    enabled: bool
    mode: str = Field("blocklist", max_length=20)


@router.put("/ip-filter")
def update_ip_filter(payload: IpFilterSettingUpdate,
                     admin: User = Depends(require_admin),
                     db: Session = Depends(get_db)):
    if payload.mode not in ("allowlist", "blocklist"):
        raise HTTPException(status_code=422, detail="mode must be allowlist or blocklist.")
    sid = _admin_school_id(db, admin)
    setting = (db.query(IpFilterSetting)
               .filter(IpFilterSetting.school_id == sid).first())
    if setting is None:
        setting = IpFilterSetting(school_id=sid)
        db.add(setting)
    setting.enabled = payload.enabled
    setting.mode = payload.mode
    setting.updated_by_user_id = admin.id
    db.commit()
    return _ip_setting_dict(db, sid)


class IpRuleCreate(BaseModel):
    list_type: str = Field(..., max_length=10)  # allow|block
    cidr: str = Field(..., min_length=1, max_length=64)
    note: Optional[str] = Field(None, max_length=200)


@router.post("/ip-filter/rules", status_code=201)
def create_ip_rule(payload: IpRuleCreate, admin: User = Depends(require_admin),
                   db: Session = Depends(get_db)):
    if payload.list_type not in ("allow", "block"):
        raise HTTPException(status_code=422, detail="list_type must be allow or block.")
    try:
        network = ipaddress.ip_network(payload.cidr.strip(), strict=False)
    except ValueError:
        raise HTTPException(status_code=422, detail=(
            "Enter a valid IP address (e.g. 203.0.113.5) or network (e.g. 203.0.113.0/24)."))
    sid = _admin_school_id(db, admin)
    cidr = str(network)
    if db.query(IpAccessRule).filter(IpAccessRule.school_id == sid,
                                     IpAccessRule.list_type == payload.list_type,
                                     IpAccessRule.cidr == cidr).first():
        raise HTTPException(status_code=409, detail="This IP rule already exists.")
    row = IpAccessRule(school_id=sid, list_type=payload.list_type, cidr=cidr,
                       note=payload.note, is_active=True)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "list_type": row.list_type, "cidr": row.cidr,
            "note": row.note, "is_active": row.is_active}


@router.delete("/ip-filter/rules/{rule_id}")
def delete_ip_rule(rule_id: int, admin: User = Depends(require_admin),
                   db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    row = (db.query(IpAccessRule).filter(IpAccessRule.id == rule_id,
                                         IpAccessRule.school_id == sid).first())
    if row is None:
        raise HTTPException(status_code=404, detail="IP rule not found in this school.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": rule_id}


class IpCheckRequest(BaseModel):
    ip_address: str = Field(..., max_length=64)


@router.post("/ip-filter/check")
def check_ip(payload: IpCheckRequest, admin: User = Depends(require_admin),
             db: Session = Depends(get_db)):
    sid = _admin_school_id(db, admin)
    allowed, reason = check_ip_allowed(db, sid, payload.ip_address)
    return {"ip_address": payload.ip_address, "allowed": allowed, "reason": reason}
