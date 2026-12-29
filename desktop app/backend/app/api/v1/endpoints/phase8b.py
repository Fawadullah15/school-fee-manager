"""Phase 8B endpoints (schemas inline, new-file only).

Routers / suggested mounts (coordinator, api.py):
  academic_setup_router /academic-setup  sessions, holidays, calendar
  student_records_router/student-records categories, groups, documents
  curriculum_router     /curriculum      chapters + topics per subject
  departments_router    /departments     departments + job letters (PDF)
  date_sheet_router     /date-sheet      exam date sheet + print HTML
  challan_router        /challan         bank settings, challan data/print
  reminders_router      /reminders       schedule rules + due list (WhatsApp)
  exports_router        /exports         Excel XLSX students/fees/payments
  owner_reports_router  /owner-reports   income/expense/collection by period
Also register models in db/base.py and add migration 014_phase8b.
Auth: reads = active user, writes = cashier-or-admin, deletes = admin,
exports + owner reports = admin (money/PII). Every query is explicitly
scoped to the active school, in addition to the session tenant filter.
"""
import csv
import html
import io
import re
from calendar import monthrange
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (get_current_active_user, require_admin,
                                        require_cashier_or_admin)
from backend.app.core.whatsapp_utils import (build_whatsapp_message_url,
                                             normalize_phone_number)
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import ExamTerm
from backend.app.models.expense import Expense, ExpenseCategory
from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
from backend.app.models.payment import Payment
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase8b import (
    AcademicSession, ChallanSetting, ChapterTopic, DateSheetEntry, Department,
    Holiday, JobLetter, ReminderLog, ReminderRule, StudentCategory,
    StudentCategoryMember, StudentDocument, StudentGroup, StudentGroupMember,
    SubjectChapter)
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

academic_setup_router = APIRouter()
student_records_router = APIRouter()
curriculum_router = APIRouter()
departments_router = APIRouter()
date_sheet_router = APIRouter()
challan_router = APIRouter()
reminders_router = APIRouter()
exports_router = APIRouter()
owner_reports_router = APIRouter()

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"
TIME_PATTERN = r"^([01]\d|2[0-3]):[0-5]\d$"
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
            "Saturday", "Sunday"]


def _school(db, user):
    return active_tenant(db) or getattr(user, "school_id", None) or 1


def _today():
    return date.today()


def _parse_date(d, field="date"):
    try:
        return date.fromisoformat(d)
    except Exception:
        raise HTTPException(422, f"Invalid {field}: {d!r} (expected YYYY-MM-DD)")


def _get(db, model, row_id, school, label):
    row = db.query(model).filter(model.id == row_id,
                                 model.school_id == school).first()
    if not row:
        raise HTTPException(404, f"{label} not found")
    return row


def _dump(row, fields):
    out = {}
    for f in fields:
        v = getattr(row, f, None)
        out[f] = v.isoformat() if isinstance(v, datetime) else v
    return out


def _apply(row, data, fields):
    for f in fields:
        if f in data and data[f] is not None:
            setattr(row, f, data[f])


def _student_name(s):
    return f"{s.first_name} {s.last_name or ''}".strip() if s else ""


def _money(v):
    return round(float(v or 0), 2)


# ================= ACADEMIC SESSIONS / HOLIDAYS / CALENDAR =================
SESSION_FIELDS = ["id", "name", "start_date", "end_date", "weekend_days",
                  "is_current", "is_active", "description"]


class SessionIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    start_date: str = Field(..., pattern=DATE_PATTERN)
    end_date: str = Field(..., pattern=DATE_PATTERN)
    weekend_days: str = Field("5,6", max_length=20)
    is_current: bool = False
    is_active: bool = True
    description: Optional[str] = None


class SessionUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    start_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    end_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    weekend_days: Optional[str] = Field(None, max_length=20)
    is_current: Optional[bool] = None
    is_active: Optional[bool] = None
    description: Optional[str] = None


def _weekend_set(raw):
    days = set()
    for part in str(raw or "").split(","):
        part = part.strip()
        if not part:
            continue
        if not part.isdigit() or not 0 <= int(part) <= 6:
            raise HTTPException(
                422, "weekend_days must be comma-separated weekday numbers "
                     "0 (Monday) to 6 (Sunday), e.g. '5,6' for Sat+Sun")
        days.add(int(part))
    if len(days) >= 7:
        raise HTTPException(422, "weekend_days cannot cover every day")
    return days


def _validate_session(db, school, name, start, end, weekend, exclude_id=None):
    if _parse_date(end, "end_date") < _parse_date(start, "start_date"):
        raise HTTPException(422, "end_date must not be before start_date")
    _weekend_set(weekend)
    q = db.query(AcademicSession).filter(
        AcademicSession.school_id == school, AcademicSession.name == name)
    if exclude_id:
        q = q.filter(AcademicSession.id != exclude_id)
    if q.first():
        raise HTTPException(409, f"Session '{name}' already exists")


def _make_current(db, school, session):
    db.query(AcademicSession).filter(
        AcademicSession.school_id == school,
        AcademicSession.id != session.id).update(
        {"is_current": False}, synchronize_session=False)
    session.is_current = True


@academic_setup_router.get("/sessions")
def list_sessions(db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    rows = db.query(AcademicSession).filter(
        AcademicSession.school_id == _school(db, user)).order_by(
        AcademicSession.start_date.desc()).all()
    return [_dump(r, SESSION_FIELDS) for r in rows]


@academic_setup_router.post("/sessions", status_code=201)
def create_session(payload: SessionIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _validate_session(db, school, payload.name, payload.start_date,
                      payload.end_date, payload.weekend_days)
    row = AcademicSession(school_id=school, **payload.model_dump())
    db.add(row); db.flush()
    if payload.is_current:
        _make_current(db, school, row)
    db.commit(); db.refresh(row)
    return _dump(row, SESSION_FIELDS)


@academic_setup_router.put("/sessions/{session_id}")
def update_session(session_id: int, payload: SessionUpdate,
                   db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, AcademicSession, session_id, school, "Session")
    data = payload.model_dump(exclude_unset=True)
    _validate_session(db, school, data.get("name", row.name),
                      data.get("start_date", row.start_date),
                      data.get("end_date", row.end_date),
                      data.get("weekend_days", row.weekend_days),
                      exclude_id=row.id)
    _apply(row, data, SESSION_FIELDS[1:])
    if data.get("is_current"):
        _make_current(db, school, row)
    db.commit(); db.refresh(row)
    return _dump(row, SESSION_FIELDS)


@academic_setup_router.post("/sessions/{session_id}/set-current")
def set_current_session(session_id: int, db: Session = Depends(get_db),
                        user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, AcademicSession, session_id, school, "Session")
    _make_current(db, school, row)
    db.commit(); db.refresh(row)
    return _dump(row, SESSION_FIELDS)


@academic_setup_router.delete("/sessions/{session_id}")
def delete_session(session_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, AcademicSession, session_id, _school(db, user), "Session")
    db.delete(row); db.commit()
    return {"deleted": True, "id": session_id}


HOLIDAY_FIELDS = ["id", "session_id", "name", "start_date", "end_date",
                  "holiday_type", "description", "is_active"]


class HolidayIn(BaseModel):
    session_id: Optional[int] = None
    name: str = Field(..., min_length=1, max_length=200)
    start_date: str = Field(..., pattern=DATE_PATTERN)
    end_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    holiday_type: str = Field(
        "school", pattern="^(public|school|vacation|exam_break|other)$")
    description: Optional[str] = None
    is_active: bool = True


class HolidayUpdate(BaseModel):
    session_id: Optional[int] = None
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    start_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    end_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    holiday_type: Optional[str] = Field(
        None, pattern="^(public|school|vacation|exam_break|other)$")
    description: Optional[str] = None
    is_active: Optional[bool] = None


def _validate_holiday(db, school, data, row=None):
    start = data.get("start_date") or (row.start_date if row else None)
    end = data.get("end_date") or (row.end_date if row else None) or start
    if _parse_date(end, "end_date") < _parse_date(start, "start_date"):
        raise HTTPException(422, "end_date must not be before start_date")
    sid = data.get("session_id", row.session_id if row else None)
    if sid:
        _get(db, AcademicSession, sid, school, "Session")
    return end


@academic_setup_router.get("/holidays")
def list_holidays(session_id: Optional[int] = None,
                  date_from: Optional[str] = Query(None, pattern=DATE_PATTERN),
                  date_to: Optional[str] = Query(None, pattern=DATE_PATTERN),
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    q = db.query(Holiday).filter(Holiday.school_id == _school(db, user))
    if session_id:
        q = q.filter(Holiday.session_id == session_id)
    if date_from:
        q = q.filter(Holiday.end_date >= date_from)
    if date_to:
        q = q.filter(Holiday.start_date <= date_to)
    rows = q.order_by(Holiday.start_date).all()
    out = []
    for r in rows:
        d = _dump(r, HOLIDAY_FIELDS)
        d["days"] = (_parse_date(r.end_date) - _parse_date(r.start_date)).days + 1
        out.append(d)
    return out


@academic_setup_router.post("/holidays", status_code=201)
def create_holiday(payload: HolidayIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    data = payload.model_dump()
    data["end_date"] = _validate_holiday(db, school, data)
    row = Holiday(school_id=school, **data)
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, HOLIDAY_FIELDS)


@academic_setup_router.put("/holidays/{holiday_id}")
def update_holiday(holiday_id: int, payload: HolidayUpdate,
                   db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, Holiday, holiday_id, school, "Holiday")
    data = payload.model_dump(exclude_unset=True)
    data["end_date"] = _validate_holiday(db, school, data, row)
    _apply(row, data, HOLIDAY_FIELDS[1:])
    db.commit(); db.refresh(row)
    return _dump(row, HOLIDAY_FIELDS)


@academic_setup_router.delete("/holidays/{holiday_id}")
def delete_holiday(holiday_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, Holiday, holiday_id, _school(db, user), "Holiday")
    db.delete(row); db.commit()
    return {"deleted": True, "id": holiday_id}


@academic_setup_router.get("/calendar")
def calendar(date_from: str = Query(..., pattern=DATE_PATTERN),
             date_to: str = Query(..., pattern=DATE_PATTERN),
             session_id: Optional[int] = None,
             db: Session = Depends(get_db),
             user: User = Depends(get_current_active_user)):
    """Day-by-day school calendar: weekend + holiday + school-day flags."""
    school = _school(db, user)
    start, end = _parse_date(date_from), _parse_date(date_to)
    if end < start:
        raise HTTPException(422, "date_to must not be before date_from")
    if (end - start).days > 365:
        raise HTTPException(422, "Calendar range is limited to 366 days")
    session = None
    if session_id:
        session = _get(db, AcademicSession, session_id, school, "Session")
    else:
        session = db.query(AcademicSession).filter(
            AcademicSession.school_id == school,
            AcademicSession.is_current.is_(True)).first()
    weekend = _weekend_set(session.weekend_days if session else "5,6")
    holidays = db.query(Holiday).filter(
        Holiday.school_id == school, Holiday.is_active.is_(True),
        Holiday.start_date <= date_to, Holiday.end_date >= date_from).all()
    days, counts = [], {"school_days": 0, "weekend_days": 0, "holiday_days": 0}
    cur = start
    while cur <= end:
        iso = cur.isoformat()
        names = [h.name for h in holidays if h.start_date <= iso <= h.end_date]
        is_weekend = cur.weekday() in weekend
        is_holiday = bool(names)
        is_school = not is_weekend and not is_holiday
        counts["school_days"] += is_school
        counts["weekend_days"] += is_weekend
        counts["holiday_days"] += is_holiday and not is_weekend
        days.append({"date": iso, "weekday": WEEKDAYS[cur.weekday()],
                     "is_weekend": is_weekend, "is_holiday": is_holiday,
                     "holidays": names, "is_school_day": is_school})
        cur += timedelta(days=1)
    return {"date_from": date_from, "date_to": date_to,
            "session": _dump(session, SESSION_FIELDS) if session else None,
            "weekend_days": sorted(weekend), "summary": counts, "days": days}


# ================= STUDENT CATEGORIES / GROUPS / DOCUMENTS =================
def _member_out(db, school, member, extra_fields):
    s = db.query(Student).filter(Student.id == member.student_id,
                                 Student.school_id == school).first()
    out = _dump(member, ["id", "student_id", "created_at"] + extra_fields)
    out.update({"student_code": s.student_id if s else None,
                "student_name": _student_name(s),
                "class_name": s.class_name if s else None,
                "section": s.section if s else None,
                "status": s.status if s else None})
    return out


def _add_members(db, school, model, fk_field, parent_id, student_ids, extra):
    added, skipped = [], []
    for sid in dict.fromkeys(student_ids):
        _get(db, Student, sid, school, "Student")
        exists = db.query(model).filter(
            getattr(model, fk_field) == parent_id,
            model.student_id == sid, model.school_id == school).first()
        if exists:
            skipped.append(sid)
            continue
        row = model(school_id=school, student_id=sid,
                    **{fk_field: parent_id}, **extra)
        db.add(row); db.flush(); added.append(sid)
    db.commit()
    return {"added": added, "already_member": skipped,
            "added_count": len(added)}


class MembersIn(BaseModel):
    student_ids: List[int] = Field(..., min_length=1, max_length=500)
    note: Optional[str] = Field(None, max_length=300)
    role: Optional[str] = Field(None, max_length=60)


# --- categories ---
CATEGORY_FIELDS = ["id", "name", "description", "color", "is_active"]


class CategoryIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = None
    color: Optional[str] = Field(None, max_length=20)
    is_active: bool = True


class CategoryUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    description: Optional[str] = None
    color: Optional[str] = Field(None, max_length=20)
    is_active: Optional[bool] = None


def _unique_name(db, model, school, name, label, exclude_id=None):
    q = db.query(model).filter(model.school_id == school, model.name == name)
    if exclude_id:
        q = q.filter(model.id != exclude_id)
    if q.first():
        raise HTTPException(409, f"{label} '{name}' already exists")


@student_records_router.get("/categories")
def list_categories(db: Session = Depends(get_db),
                    user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = db.query(StudentCategory).filter(
        StudentCategory.school_id == school).order_by(
        StudentCategory.name).all()
    counts = dict(db.query(StudentCategoryMember.category_id, func.count(
        StudentCategoryMember.id)).filter(
        StudentCategoryMember.school_id == school).group_by(
        StudentCategoryMember.category_id).all())
    out = []
    for r in rows:
        d = _dump(r, CATEGORY_FIELDS)
        d["member_count"] = counts.get(r.id, 0)
        out.append(d)
    return out


@student_records_router.post("/categories", status_code=201)
def create_category(payload: CategoryIn, db: Session = Depends(get_db),
                    user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _unique_name(db, StudentCategory, school, payload.name, "Category")
    row = StudentCategory(school_id=school, **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, CATEGORY_FIELDS)


@student_records_router.put("/categories/{category_id}")
def update_category(category_id: int, payload: CategoryUpdate,
                    db: Session = Depends(get_db),
                    user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, StudentCategory, category_id, school, "Category")
    data = payload.model_dump(exclude_unset=True)
    if data.get("name"):
        _unique_name(db, StudentCategory, school, data["name"], "Category",
                     exclude_id=row.id)
    _apply(row, data, CATEGORY_FIELDS[1:])
    db.commit(); db.refresh(row)
    return _dump(row, CATEGORY_FIELDS)


@student_records_router.delete("/categories/{category_id}")
def delete_category(category_id: int, db: Session = Depends(get_db),
                    user: User = Depends(require_admin)):
    row = _get(db, StudentCategory, category_id, _school(db, user), "Category")
    db.query(StudentCategoryMember).filter(
        StudentCategoryMember.category_id == row.id).delete(
        synchronize_session=False)
    db.delete(row); db.commit()
    return {"deleted": True, "id": category_id}


@student_records_router.get("/categories/{category_id}/members")
def category_members(category_id: int, db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    _get(db, StudentCategory, category_id, school, "Category")
    rows = db.query(StudentCategoryMember).filter(
        StudentCategoryMember.category_id == category_id,
        StudentCategoryMember.school_id == school).all()
    return [_member_out(db, school, r, ["category_id", "note"]) for r in rows]


@student_records_router.post("/categories/{category_id}/members",
                             status_code=201)
def add_category_members(category_id: int, payload: MembersIn,
                         db: Session = Depends(get_db),
                         user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _get(db, StudentCategory, category_id, school, "Category")
    return _add_members(db, school, StudentCategoryMember, "category_id",
                        category_id, payload.student_ids,
                        {"note": payload.note})


@student_records_router.delete(
    "/categories/{category_id}/members/{student_id}")
def remove_category_member(category_id: int, student_id: int,
                           db: Session = Depends(get_db),
                           user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = db.query(StudentCategoryMember).filter(
        StudentCategoryMember.category_id == category_id,
        StudentCategoryMember.student_id == student_id,
        StudentCategoryMember.school_id == school).first()
    if not row:
        raise HTTPException(404, "Member not found")
    db.delete(row); db.commit()
    return {"removed": True}


# --- groups ---
GROUP_FIELDS = ["id", "name", "group_type", "class_name", "description",
                "is_active"]


class GroupIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    group_type: Optional[str] = Field(None, max_length=40)
    class_name: Optional[str] = Field(None, max_length=50)
    description: Optional[str] = None
    is_active: bool = True


class GroupUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    group_type: Optional[str] = Field(None, max_length=40)
    class_name: Optional[str] = Field(None, max_length=50)
    description: Optional[str] = None
    is_active: Optional[bool] = None


@student_records_router.get("/groups")
def list_groups(class_name: Optional[str] = None,
                db: Session = Depends(get_db),
                user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(StudentGroup).filter(StudentGroup.school_id == school)
    if class_name:
        q = q.filter(StudentGroup.class_name == class_name)
    rows = q.order_by(StudentGroup.name).all()
    counts = dict(db.query(StudentGroupMember.group_id, func.count(
        StudentGroupMember.id)).filter(
        StudentGroupMember.school_id == school).group_by(
        StudentGroupMember.group_id).all())
    out = []
    for r in rows:
        d = _dump(r, GROUP_FIELDS)
        d["member_count"] = counts.get(r.id, 0)
        out.append(d)
    return out


@student_records_router.post("/groups", status_code=201)
def create_group(payload: GroupIn, db: Session = Depends(get_db),
                 user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _unique_name(db, StudentGroup, school, payload.name, "Group")
    row = StudentGroup(school_id=school, **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, GROUP_FIELDS)


@student_records_router.put("/groups/{group_id}")
def update_group(group_id: int, payload: GroupUpdate,
                 db: Session = Depends(get_db),
                 user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, StudentGroup, group_id, school, "Group")
    data = payload.model_dump(exclude_unset=True)
    if data.get("name"):
        _unique_name(db, StudentGroup, school, data["name"], "Group",
                     exclude_id=row.id)
    _apply(row, data, GROUP_FIELDS[1:])
    db.commit(); db.refresh(row)
    return _dump(row, GROUP_FIELDS)


@student_records_router.delete("/groups/{group_id}")
def delete_group(group_id: int, db: Session = Depends(get_db),
                 user: User = Depends(require_admin)):
    row = _get(db, StudentGroup, group_id, _school(db, user), "Group")
    db.query(StudentGroupMember).filter(
        StudentGroupMember.group_id == row.id).delete(
        synchronize_session=False)
    db.delete(row); db.commit()
    return {"deleted": True, "id": group_id}


@student_records_router.get("/groups/{group_id}/members")
def group_members(group_id: int, db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    _get(db, StudentGroup, group_id, school, "Group")
    rows = db.query(StudentGroupMember).filter(
        StudentGroupMember.group_id == group_id,
        StudentGroupMember.school_id == school).all()
    return [_member_out(db, school, r, ["group_id", "role"]) for r in rows]


@student_records_router.post("/groups/{group_id}/members", status_code=201)
def add_group_members(group_id: int, payload: MembersIn,
                      db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _get(db, StudentGroup, group_id, school, "Group")
    return _add_members(db, school, StudentGroupMember, "group_id", group_id,
                        payload.student_ids, {"role": payload.role})


@student_records_router.delete("/groups/{group_id}/members/{student_id}")
def remove_group_member(group_id: int, student_id: int,
                        db: Session = Depends(get_db),
                        user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = db.query(StudentGroupMember).filter(
        StudentGroupMember.group_id == group_id,
        StudentGroupMember.student_id == student_id,
        StudentGroupMember.school_id == school).first()
    if not row:
        raise HTTPException(404, "Member not found")
    db.delete(row); db.commit()
    return {"removed": True}


# --- documents ---
DOCUMENT_FIELDS = ["id", "student_id", "document_type", "title",
                   "reference_number", "file_url", "issued_date",
                   "expiry_date", "status", "notes"]
DOC_TYPES = ("b_form|birth_certificate|father_cnic|mother_cnic|photo|"
             "previous_result|school_leaving|medical|other")


class DocumentIn(BaseModel):
    student_id: int
    document_type: str = Field(..., pattern=f"^({DOC_TYPES})$")
    title: str = Field(..., min_length=1, max_length=200)
    reference_number: Optional[str] = Field(None, max_length=100)
    file_url: Optional[str] = Field(None, max_length=1000)
    issued_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    expiry_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    status: str = Field("received",
                        pattern="^(pending|received|verified|rejected)$")
    notes: Optional[str] = None


class DocumentUpdate(BaseModel):
    document_type: Optional[str] = Field(None, pattern=f"^({DOC_TYPES})$")
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    reference_number: Optional[str] = Field(None, max_length=100)
    file_url: Optional[str] = Field(None, max_length=1000)
    issued_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    expiry_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    status: Optional[str] = Field(
        None, pattern="^(pending|received|verified|rejected)$")
    notes: Optional[str] = None


def _document_out(db, school, row):
    d = _dump(row, DOCUMENT_FIELDS)
    s = db.query(Student).filter(Student.id == row.student_id,
                                 Student.school_id == school).first()
    d["student_name"] = _student_name(s)
    d["student_code"] = s.student_id if s else None
    d["class_name"] = s.class_name if s else None
    today = _today().isoformat()
    d["is_expired"] = bool(row.expiry_date and row.expiry_date < today)
    d["expires_within_30_days"] = bool(
        row.expiry_date and today <= row.expiry_date
        <= (_today() + timedelta(days=30)).isoformat())
    return d


@student_records_router.get("/documents")
def list_documents(student_id: Optional[int] = None,
                   document_type: Optional[str] = None,
                   status: Optional[str] = None,
                   expiring_within_days: Optional[int] = Query(None, ge=0,
                                                                le=3650),
                   db: Session = Depends(get_db),
                   user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(StudentDocument).filter(StudentDocument.school_id == school)
    if student_id:
        q = q.filter(StudentDocument.student_id == student_id)
    if document_type:
        q = q.filter(StudentDocument.document_type == document_type)
    if status:
        q = q.filter(StudentDocument.status == status)
    if expiring_within_days is not None:
        limit = (_today() + timedelta(days=expiring_within_days)).isoformat()
        q = q.filter(StudentDocument.expiry_date.isnot(None),
                     StudentDocument.expiry_date <= limit)
    rows = q.order_by(StudentDocument.expiry_date.is_(None),
                      StudentDocument.expiry_date,
                      StudentDocument.id.desc()).all()
    return [_document_out(db, school, r) for r in rows]


@student_records_router.post("/documents", status_code=201)
def create_document(payload: DocumentIn, db: Session = Depends(get_db),
                    user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _get(db, Student, payload.student_id, school, "Student")
    if payload.file_url and not re.match(r"^(https?://|/)", payload.file_url):
        raise HTTPException(422, "file_url must be an http(s) link or a /path")
    if (payload.issued_date and payload.expiry_date
            and payload.expiry_date < payload.issued_date):
        raise HTTPException(422, "expiry_date must not be before issued_date")
    row = StudentDocument(school_id=school, **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _document_out(db, school, row)


@student_records_router.put("/documents/{document_id}")
def update_document(document_id: int, payload: DocumentUpdate,
                    db: Session = Depends(get_db),
                    user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, StudentDocument, document_id, school, "Document")
    _apply(row, payload.model_dump(exclude_unset=True), DOCUMENT_FIELDS[2:])
    db.commit(); db.refresh(row)
    return _document_out(db, school, row)


@student_records_router.delete("/documents/{document_id}")
def delete_document(document_id: int, db: Session = Depends(get_db),
                    user: User = Depends(require_admin)):
    row = _get(db, StudentDocument, document_id, _school(db, user), "Document")
    db.delete(row); db.commit()
    return {"deleted": True, "id": document_id}


@student_records_router.get("/students/{student_id}/summary")
def student_records_summary(student_id: int, db: Session = Depends(get_db),
                            user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    student = _get(db, Student, student_id, school, "Student")
    cats = db.query(StudentCategory).join(
        StudentCategoryMember,
        StudentCategoryMember.category_id == StudentCategory.id).filter(
        StudentCategoryMember.student_id == student_id,
        StudentCategory.school_id == school).all()
    groups = db.query(StudentGroup).join(
        StudentGroupMember,
        StudentGroupMember.group_id == StudentGroup.id).filter(
        StudentGroupMember.student_id == student_id,
        StudentGroup.school_id == school).all()
    docs = db.query(StudentDocument).filter(
        StudentDocument.student_id == student_id,
        StudentDocument.school_id == school).all()
    return {"student_id": student.id, "student_name": _student_name(student),
            "categories": [_dump(c, CATEGORY_FIELDS) for c in cats],
            "groups": [_dump(g, GROUP_FIELDS) for g in groups],
            "documents": [_document_out(db, school, d) for d in docs]}


# ================= CHAPTERS / TOPICS =================
CHAPTER_FIELDS = ["id", "class_name", "subject", "chapter_number", "title",
                  "description", "display_order", "is_active"]
TOPIC_FIELDS = ["id", "chapter_id", "title", "description", "display_order",
                "status", "planned_date", "taught_date"]


class ChapterIn(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50)
    subject: str = Field(..., min_length=1, max_length=100)
    chapter_number: Optional[int] = Field(None, ge=1, le=999)
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    display_order: int = 0
    is_active: bool = True


class ChapterUpdate(BaseModel):
    class_name: Optional[str] = Field(None, min_length=1, max_length=50)
    subject: Optional[str] = Field(None, min_length=1, max_length=100)
    chapter_number: Optional[int] = Field(None, ge=1, le=999)
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None


class TopicIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    display_order: int = 0
    status: str = Field("planned",
                        pattern="^(planned|in_progress|completed|skipped)$")
    planned_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    taught_date: Optional[str] = Field(None, pattern=DATE_PATTERN)


class TopicUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    display_order: Optional[int] = None
    status: Optional[str] = Field(
        None, pattern="^(planned|in_progress|completed|skipped)$")
    planned_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    taught_date: Optional[str] = Field(None, pattern=DATE_PATTERN)


def _chapter_out(db, school, row, with_topics=False):
    d = _dump(row, CHAPTER_FIELDS)
    topics = db.query(ChapterTopic).filter(
        ChapterTopic.chapter_id == row.id,
        ChapterTopic.school_id == school).order_by(
        ChapterTopic.display_order, ChapterTopic.id).all()
    done = sum(1 for t in topics if t.status == "completed")
    d["topic_count"] = len(topics)
    d["completed_topics"] = done
    d["progress_percent"] = round(100.0 * done / len(topics), 1) if topics else 0.0
    if with_topics:
        d["topics"] = [_dump(t, TOPIC_FIELDS) for t in topics]
    return d


@curriculum_router.get("/chapters")
def list_chapters(class_name: Optional[str] = None,
                  subject: Optional[str] = None,
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(SubjectChapter).filter(SubjectChapter.school_id == school)
    if class_name:
        q = q.filter(SubjectChapter.class_name == class_name)
    if subject:
        q = q.filter(SubjectChapter.subject == subject)
    rows = q.order_by(SubjectChapter.class_name, SubjectChapter.subject,
                      SubjectChapter.display_order,
                      SubjectChapter.chapter_number).all()
    return [_chapter_out(db, school, r) for r in rows]


@curriculum_router.post("/chapters", status_code=201)
def create_chapter(payload: ChapterIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = SubjectChapter(school_id=school, **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _chapter_out(db, school, row)


@curriculum_router.get("/chapters/{chapter_id}")
def get_chapter(chapter_id: int, db: Session = Depends(get_db),
                user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    row = _get(db, SubjectChapter, chapter_id, school, "Chapter")
    return _chapter_out(db, school, row, with_topics=True)


@curriculum_router.put("/chapters/{chapter_id}")
def update_chapter(chapter_id: int, payload: ChapterUpdate,
                   db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, SubjectChapter, chapter_id, school, "Chapter")
    _apply(row, payload.model_dump(exclude_unset=True), CHAPTER_FIELDS[1:])
    db.commit(); db.refresh(row)
    return _chapter_out(db, school, row)


@curriculum_router.delete("/chapters/{chapter_id}")
def delete_chapter(chapter_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    school = _school(db, user)
    row = _get(db, SubjectChapter, chapter_id, school, "Chapter")
    db.query(ChapterTopic).filter(ChapterTopic.chapter_id == row.id).delete(
        synchronize_session=False)
    db.delete(row); db.commit()
    return {"deleted": True, "id": chapter_id}


@curriculum_router.post("/chapters/{chapter_id}/topics", status_code=201)
def create_topic(chapter_id: int, payload: TopicIn,
                 db: Session = Depends(get_db),
                 user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _get(db, SubjectChapter, chapter_id, school, "Chapter")
    data = payload.model_dump()
    if data["status"] == "completed" and not data.get("taught_date"):
        data["taught_date"] = _today().isoformat()
    row = ChapterTopic(school_id=school, chapter_id=chapter_id, **data)
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, TOPIC_FIELDS)


@curriculum_router.put("/topics/{topic_id}")
def update_topic(topic_id: int, payload: TopicUpdate,
                 db: Session = Depends(get_db),
                 user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, ChapterTopic, topic_id, school, "Topic")
    data = payload.model_dump(exclude_unset=True)
    _apply(row, data, TOPIC_FIELDS[2:])
    if row.status == "completed" and not row.taught_date:
        row.taught_date = _today().isoformat()
    db.commit(); db.refresh(row)
    return _dump(row, TOPIC_FIELDS)


@curriculum_router.delete("/topics/{topic_id}")
def delete_topic(topic_id: int, db: Session = Depends(get_db),
                 user: User = Depends(require_admin)):
    row = _get(db, ChapterTopic, topic_id, _school(db, user), "Topic")
    db.delete(row); db.commit()
    return {"deleted": True, "id": topic_id}


@curriculum_router.get("/progress")
def curriculum_progress(class_name: Optional[str] = None,
                        subject: Optional[str] = None,
                        db: Session = Depends(get_db),
                        user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    chapters = list_chapters(class_name, subject, db, user)
    total = sum(c["topic_count"] for c in chapters)
    done = sum(c["completed_topics"] for c in chapters)
    return {"class_name": class_name, "subject": subject,
            "chapters": len(chapters), "topics": total,
            "completed_topics": done,
            "progress_percent": round(100.0 * done / total, 1) if total else 0.0,
            "chapter_progress": chapters}


# ================= DEPARTMENTS / JOB LETTERS =================
DEPARTMENT_FIELDS = ["id", "name", "code", "head_staff_id", "description",
                     "is_active"]


class DepartmentIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    code: Optional[str] = Field(None, max_length=20)
    head_staff_id: Optional[int] = None
    description: Optional[str] = None
    is_active: bool = True


class DepartmentUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    code: Optional[str] = Field(None, max_length=20)
    head_staff_id: Optional[int] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


def _department_out(db, school, row):
    d = _dump(row, DEPARTMENT_FIELDS)
    head = None
    if row.head_staff_id:
        head = db.query(StaffMember).filter(
            StaffMember.id == row.head_staff_id,
            StaffMember.school_id == school).first()
    d["head_name"] = head.name if head else None
    d["letter_count"] = db.query(func.count(JobLetter.id)).filter(
        JobLetter.department_id == row.id,
        JobLetter.school_id == school).scalar() or 0
    return d


@departments_router.get("")
def list_departments(db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = db.query(Department).filter(
        Department.school_id == school).order_by(Department.name).all()
    return [_department_out(db, school, r) for r in rows]


@departments_router.post("", status_code=201)
def create_department(payload: DepartmentIn, db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _unique_name(db, Department, school, payload.name, "Department")
    if payload.head_staff_id:
        _get(db, StaffMember, payload.head_staff_id, school, "Staff member")
    row = Department(school_id=school, **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _department_out(db, school, row)


@departments_router.put("/{department_id}")
def update_department(department_id: int, payload: DepartmentUpdate,
                      db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, Department, department_id, school, "Department")
    data = payload.model_dump(exclude_unset=True)
    if data.get("name"):
        _unique_name(db, Department, school, data["name"], "Department",
                     exclude_id=row.id)
    if data.get("head_staff_id"):
        _get(db, StaffMember, data["head_staff_id"], school, "Staff member")
    _apply(row, data, DEPARTMENT_FIELDS[1:])
    db.commit(); db.refresh(row)
    return _department_out(db, school, row)


@departments_router.delete("/{department_id}")
def delete_department(department_id: int, db: Session = Depends(get_db),
                      user: User = Depends(require_admin)):
    row = _get(db, Department, department_id, _school(db, user), "Department")
    db.delete(row); db.commit()
    return {"deleted": True, "id": department_id}


LETTER_FIELDS = ["id", "staff_id", "department_id", "employee_name",
                 "designation", "letter_type", "joining_date", "salary",
                 "probation_months", "issue_date", "reference_number",
                 "body", "status"]


class JobLetterIn(BaseModel):
    staff_id: Optional[int] = None
    department_id: Optional[int] = None
    employee_name: Optional[str] = Field(None, max_length=150)
    designation: Optional[str] = Field(None, max_length=100)
    letter_type: str = Field(
        "appointment",
        pattern="^(appointment|offer|experience|confirmation)$")
    joining_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    salary: Optional[float] = Field(None, ge=0)
    probation_months: Optional[int] = Field(None, ge=0, le=24)
    issue_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    reference_number: Optional[str] = Field(None, max_length=60)
    body: Optional[str] = None
    status: str = Field("draft", pattern="^(draft|issued)$")


class JobLetterUpdate(BaseModel):
    department_id: Optional[int] = None
    employee_name: Optional[str] = Field(None, min_length=1, max_length=150)
    designation: Optional[str] = Field(None, min_length=1, max_length=100)
    letter_type: Optional[str] = Field(
        None, pattern="^(appointment|offer|experience|confirmation)$")
    joining_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    salary: Optional[float] = Field(None, ge=0)
    probation_months: Optional[int] = Field(None, ge=0, le=24)
    issue_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    reference_number: Optional[str] = Field(None, max_length=60)
    body: Optional[str] = None
    status: Optional[str] = Field(None, pattern="^(draft|issued)$")


def _letter_out(db, school, row):
    d = _dump(row, LETTER_FIELDS)
    dept = None
    if row.department_id:
        dept = db.query(Department).filter(
            Department.id == row.department_id,
            Department.school_id == school).first()
    d["department_name"] = dept.name if dept else None
    return d


@departments_router.get("/job-letters")
def list_job_letters(status: Optional[str] = None,
                     db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(JobLetter).filter(JobLetter.school_id == school)
    if status:
        q = q.filter(JobLetter.status == status)
    rows = q.order_by(JobLetter.issue_date.desc(), JobLetter.id.desc()).all()
    return [_letter_out(db, school, r) for r in rows]


@departments_router.post("/job-letters", status_code=201)
def create_job_letter(payload: JobLetterIn, db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    data = payload.model_dump()
    if data.get("staff_id"):
        staff = _get(db, StaffMember, data["staff_id"], school, "Staff member")
        data["employee_name"] = data.get("employee_name") or staff.name
        data["designation"] = data.get("designation") or staff.designation
        if not data.get("joining_date") and staff.joining_date:
            data["joining_date"] = str(staff.joining_date)[:10]
        if data.get("salary") is None and staff.basic_salary:
            data["salary"] = float(staff.basic_salary)
    if data.get("department_id"):
        _get(db, Department, data["department_id"], school, "Department")
    if not data.get("employee_name") or not data.get("designation"):
        raise HTTPException(
            422, "employee_name and designation are required "
                 "(or give staff_id to copy them)")
    data["issue_date"] = data.get("issue_date") or _today().isoformat()
    row = JobLetter(school_id=school, **data)
    db.add(row); db.flush()
    if not row.reference_number:
        row.reference_number = f"JL-{row.issue_date[:4]}-{row.id:04d}"
    db.commit(); db.refresh(row)
    return _letter_out(db, school, row)


@departments_router.put("/job-letters/{letter_id}")
def update_job_letter(letter_id: int, payload: JobLetterUpdate,
                      db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, JobLetter, letter_id, school, "Job letter")
    data = payload.model_dump(exclude_unset=True)
    if data.get("department_id"):
        _get(db, Department, data["department_id"], school, "Department")
    _apply(row, data, LETTER_FIELDS[2:])
    db.commit(); db.refresh(row)
    return _letter_out(db, school, row)


@departments_router.delete("/job-letters/{letter_id}")
def delete_job_letter(letter_id: int, db: Session = Depends(get_db),
                      user: User = Depends(require_admin)):
    row = _get(db, JobLetter, letter_id, _school(db, user), "Job letter")
    db.delete(row); db.commit()
    return {"deleted": True, "id": letter_id}


def _school_name(db, school):
    row = db.query(School).filter(School.id == school).first()
    return row.name if row else "School"


def _letter_body(db, school, row):
    if row.body:
        return row.body
    school_name = _school_name(db, school)
    dept = _letter_out(db, school, row)["department_name"]
    lines = [f"Dear {row.employee_name},", ""]
    if row.letter_type == "experience":
        lines.append(
            f"This is to certify that {row.employee_name} has worked at "
            f"{school_name} as {row.designation}"
            + (f" in the {dept} department" if dept else "")
            + (f" since {row.joining_date}" if row.joining_date else "")
            + ". We wish them success in their future endeavours.")
    else:
        verb = {"offer": "are pleased to offer you the position of",
                "confirmation": "are pleased to confirm your appointment as",
                "appointment": "are pleased to appoint you as"}[row.letter_type]
        lines.append(
            f"We {verb} {row.designation} at {school_name}"
            + (f" in the {dept} department" if dept else "") + "."
            + (f" Your joining date is {row.joining_date}."
               if row.joining_date else "")
            + (f" Your monthly salary will be Rs {row.salary:,.0f}."
               if row.salary else "")
            + (f" This appointment is subject to a probation period of "
               f"{row.probation_months} month(s)."
               if row.probation_months else ""))
        lines += ["", "Please sign and return a copy of this letter to "
                      "confirm your acceptance."]
    lines += ["", "Yours sincerely,", school_name]
    return "\n".join(lines)


def _letter_body_ur(db, school, row):
    """Urdu system letter text; school-authored body is never
    machine-translated (it is shaped as written instead)."""
    if row.body:
        return row.body
    school_name = _school_name(db, school)
    dept = _letter_out(db, school, row)["department_name"]
    lines = [f"محترم {row.employee_name}،", ""]
    if row.letter_type == "experience":
        lines.append(
            f"تصدیق کی جاتی ہے کہ {row.employee_name} نے {school_name} "
            f"میں بطور {row.designation}"
            + (f" شعبہ {dept} میں" if dept else "")
            + (f" {row.joining_date} سے" if row.joining_date else "")
            + " خدمات انجام دی ہیں۔ ہم ان کے روشن مستقبل کے لیے "
              "نیک خواہشات رکھتے ہیں۔")
    else:
        verb = {"offer": "آپ کو تقرری کی پیشکش کی جاتی ہے",
                "confirmation": "آپ کی تقرری کی تصدیق کی جاتی ہے",
                "appointment": "آپ کو مقرر کیا جاتا ہے"}[row.letter_type]
        lines.append(
            f"ہمیں خوشی ہے کہ {school_name} میں بطور {row.designation} "
            f"{verb}۔"
            + (f" شعبہ: {dept}۔" if dept else "")
            + (f" آپ کی جوائننگ کی تاریخ {row.joining_date} ہے۔"
               if row.joining_date else "")
            + (f" آپ کی ماہانہ تنخواہ Rs {row.salary:,.0f} ہوگی۔"
               if row.salary else "")
            + (f" یہ تقرری {row.probation_months} ماہ کی آزمائشی مدت "
               f"سے مشروط ہے۔" if row.probation_months else ""))
        lines += ["", "براہ کرم قبولیت کی تصدیق کے لیے اس خط کی ایک "
                      "نقل پر دستخط کر کے واپس بھیجیں۔"]
    lines += ["", "مخلص،", school_name]
    return "\n".join(lines)


@departments_router.get("/job-letters/{letter_id}/pdf")
def job_letter_pdf(letter_id: int, lang: str = "en",
                   db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    school = _school(db, user)
    row = _get(db, JobLetter, letter_id, school, "Job letter")
    title = {"appointment": "Appointment Letter", "offer": "Offer Letter",
             "experience": "Experience Certificate",
             "confirmation": "Confirmation Letter"}[row.letter_type]
    title = pdf_i18n.translate_label(title, lang)
    body = _letter_body_ur(db, school, row) if lang == "ur" \
        else _letter_body(db, school, row)
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.units import mm
        from reportlab.pdfgen import canvas
        buf = io.BytesIO()
        pdf = canvas.Canvas(buf, pagesize=A4)
        width, height = A4
        y = height - 25 * mm
        # draw_text shapes Urdu (labels / Urdu-authored body) as
        # Nastaliq images; plain English draws exactly as before.
        pdf_i18n.draw_text(pdf, _school_name(db, school), width / 2, y,
                           "Helvetica-Bold", 16, align="center", bold=True)
        y -= 10 * mm
        pdf_i18n.draw_text(pdf, title, width / 2, y,
                           "Helvetica-Bold", 13, align="center", bold=True)
        y -= 12 * mm
        ref_label = pdf_i18n.translate_label("Ref", lang)
        date_label = pdf_i18n.translate_label("Date", lang)
        pdf_i18n.draw_text(pdf, f"{ref_label}: {row.reference_number or '-'}",
                           width - 20 * mm if lang == "ur" else 20 * mm, y,
                           "Helvetica", 11,
                           align="right" if lang == "ur" else "left")
        pdf_i18n.draw_text(pdf, f"{date_label}: {row.issue_date}",
                           20 * mm if lang == "ur" else width - 20 * mm, y,
                           "Helvetica", 11,
                           align="left" if lang == "ur" else "right")
        y -= 12 * mm
        max_w = width - 40 * mm
        for para in body.split("\n"):
            if not para:
                y -= 6 * mm
                continue
            # Wrap by measured width (Urdu image width or Helvetica).
            lines, line = [], ""
            for word in para.split():
                candidate = f"{line} {word}".strip()
                if line and pdf_i18n.text_width_pt(
                        candidate, "Helvetica", 11) > max_w:
                    lines.append(line)
                    line = word
                else:
                    line = candidate
            if line:
                lines.append(line)
            for text_line in lines:
                rtl = pdf_i18n.has_arabic(text_line) or lang == "ur"
                pdf_i18n.draw_text(
                    pdf, text_line,
                    width - 20 * mm if rtl else 20 * mm, y,
                    "Helvetica", 11, align="right" if rtl else "left")
                y -= 8 * mm if rtl else 6 * mm
                if y < 25 * mm:
                    pdf.showPage()
                    y = height - 25 * mm
        y -= 14 * mm
        sign_label = pdf_i18n.translate_label(
            "Principal / Authorised Signature", lang)
        pdf_i18n.draw_text(pdf, f"{sign_label}: __________",
                           width - 20 * mm if lang == "ur" else 20 * mm, y,
                           "Helvetica", 11,
                           align="right" if lang == "ur" else "left")
        pdf.showPage(); pdf.save()
        content, media, ext = buf.getvalue(), "application/pdf", "pdf"
    except ImportError:  # honest fallback, never fake a PDF
        content = (f"{_school_name(db, school)}\n{title}\n"
                   f"{pdf_i18n.translate_label('Ref', lang)}: "
                   f"{row.reference_number or '-'}  "
                   f"{pdf_i18n.translate_label('Date', lang)}: "
                   f"{row.issue_date}"
                   f"\n\n{body}\n").encode()
        media, ext = "text/plain", "txt"
    return Response(content=content, media_type=media, headers={
        "Content-Disposition":
            f'attachment; filename="job-letter-{row.id}.{ext}"'})


# ================= EXAM DATE SHEET =================
DATESHEET_FIELDS = ["id", "exam_term_id", "exam_name", "class_name", "section",
                    "subject", "exam_date", "start_time", "end_time", "room",
                    "max_marks", "notes"]


class DateSheetIn(BaseModel):
    exam_term_id: Optional[int] = None
    exam_name: str = Field(..., min_length=1, max_length=150)
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: str = Field(..., min_length=1, max_length=120)
    exam_date: str = Field(..., pattern=DATE_PATTERN)
    start_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    end_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    room: Optional[str] = Field(None, max_length=60)
    max_marks: Optional[float] = Field(None, gt=0)
    notes: Optional[str] = Field(None, max_length=300)


class DateSheetUpdate(BaseModel):
    exam_term_id: Optional[int] = None
    exam_name: Optional[str] = Field(None, min_length=1, max_length=150)
    class_name: Optional[str] = Field(None, min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: Optional[str] = Field(None, min_length=1, max_length=120)
    exam_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    start_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    end_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    room: Optional[str] = Field(None, max_length=60)
    max_marks: Optional[float] = Field(None, gt=0)
    notes: Optional[str] = Field(None, max_length=300)


def _datesheet_conflict(db, school, data, exclude_id=None):
    """Same class (+section) cannot sit two papers at overlapping times,
    and the same subject cannot repeat for a class in one exam."""
    if data.get("start_time") and data.get("end_time") \
            and data["end_time"] <= data["start_time"]:
        raise HTTPException(422, "end_time must be after start_time")
    q = db.query(DateSheetEntry).filter(
        DateSheetEntry.school_id == school,
        DateSheetEntry.exam_name == data["exam_name"],
        DateSheetEntry.class_name == data["class_name"])
    if exclude_id:
        q = q.filter(DateSheetEntry.id != exclude_id)
    for other in q.all():
        if (other.section or None) and data.get("section") \
                and other.section != data["section"]:
            continue
        if other.subject.lower() == data["subject"].lower():
            raise HTTPException(
                409, f"{data['subject']} is already in the date sheet for "
                     f"{data['class_name']} ({other.exam_date})")
        if other.exam_date == data["exam_date"] and data.get("start_time") \
                and other.start_time and other.end_time and data.get("end_time") \
                and data["start_time"] < other.end_time \
                and other.start_time < data["end_time"]:
            raise HTTPException(
                409, f"Time clash on {data['exam_date']} with "
                     f"{other.subject} ({other.start_time}-{other.end_time})")


def _datesheet_query(db, school, exam_name, class_name, section):
    q = db.query(DateSheetEntry).filter(DateSheetEntry.school_id == school)
    if exam_name:
        q = q.filter(DateSheetEntry.exam_name == exam_name)
    if class_name:
        q = q.filter(DateSheetEntry.class_name == class_name)
    if section:
        q = q.filter(DateSheetEntry.section == section)
    return q.order_by(DateSheetEntry.exam_date, DateSheetEntry.start_time,
                      DateSheetEntry.class_name, DateSheetEntry.subject)


@date_sheet_router.get("")
def list_date_sheet(exam_name: Optional[str] = None,
                    class_name: Optional[str] = None,
                    section: Optional[str] = None,
                    db: Session = Depends(get_db),
                    user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = _datesheet_query(db, school, exam_name, class_name, section).all()
    out = []
    for r in rows:
        d = _dump(r, DATESHEET_FIELDS)
        d["weekday"] = WEEKDAYS[_parse_date(r.exam_date).weekday()]
        out.append(d)
    return out


@date_sheet_router.post("", status_code=201)
def create_date_sheet_entry(payload: DateSheetIn,
                            db: Session = Depends(get_db),
                            user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    data = payload.model_dump()
    if data.get("exam_term_id"):
        _get(db, ExamTerm, data["exam_term_id"], school, "Exam term")
    _datesheet_conflict(db, school, data)
    row = DateSheetEntry(school_id=school, **data)
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, DATESHEET_FIELDS)


@date_sheet_router.put("/{entry_id}")
def update_date_sheet_entry(entry_id: int, payload: DateSheetUpdate,
                            db: Session = Depends(get_db),
                            user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, DateSheetEntry, entry_id, school, "Date sheet entry")
    data = {f: getattr(row, f) for f in DATESHEET_FIELDS[1:]}
    data.update(payload.model_dump(exclude_unset=True))
    if data.get("exam_term_id"):
        _get(db, ExamTerm, data["exam_term_id"], school, "Exam term")
    _datesheet_conflict(db, school, data, exclude_id=row.id)
    _apply(row, data, DATESHEET_FIELDS[1:])
    db.commit(); db.refresh(row)
    return _dump(row, DATESHEET_FIELDS)


@date_sheet_router.delete("/{entry_id}")
def delete_date_sheet_entry(entry_id: int, db: Session = Depends(get_db),
                            user: User = Depends(require_admin)):
    row = _get(db, DateSheetEntry, entry_id, _school(db, user),
               "Date sheet entry")
    db.delete(row); db.commit()
    return {"deleted": True, "id": entry_id}


@date_sheet_router.get("/print")
def print_date_sheet(exam_name: Optional[str] = None,
                     class_name: Optional[str] = None,
                     section: Optional[str] = None,
                     lang: str = "en",
                     db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    L = lambda t: pdf_i18n.translate_label(t, lang)
    school = _school(db, user)
    rows = _datesheet_query(db, school, exam_name, class_name, section).all()
    title = exam_name or (rows[0].exam_name if rows else L("Exam Date Sheet"))
    trs = "".join(
        f"<tr><td>{html.escape(r.exam_date)}<br><small>"
        f"{L(WEEKDAYS[_parse_date(r.exam_date).weekday()])}</small></td>"
        f"<td>{html.escape(r.class_name)}"
        f"{(' - ' + html.escape(r.section)) if r.section else ''}</td>"
        f"<td dir='auto'>{html.escape(r.subject)}</td>"
        f"<td>{html.escape(r.start_time or '-')} - "
        f"{html.escape(r.end_time or '-')}</td>"
        f"<td>{html.escape(r.room or '-')}</td>"
        f"<td>{('%g' % r.max_marks) if r.max_marks else '-'}</td></tr>"
        for r in rows) or f'<tr><td colspan="6">{L("No entries yet")}.</td></tr>'
    align = "right" if lang == "ur" else "left"
    page = f"""<!DOCTYPE html><html {pdf_i18n.html_attrs(lang)}><head><meta charset="utf-8">
<title>{html.escape(title)} - {L('Date Sheet')}</title>
<style>body{{font-family:{pdf_i18n.html_font_family(lang)};margin:24px;color:#111}}
h1,h2{{text-align:center;margin:4px}}table{{width:100%;border-collapse:collapse;margin-top:16px}}
th,td{{border:1px solid #555;padding:8px;text-align:{align}}}th{{background:#eef}}
@media print{{button{{display:none}}}}</style></head><body>
<h1 dir="auto">{html.escape(_school_name(db, school))}</h1>
<h2 dir="auto">{html.escape(title)} - {L('Date Sheet')}</h2>
{f'<p style="text-align:center">{L("Class")}: {html.escape(class_name)}</p>' if class_name else ''}
<table><thead><tr><th>{L('Date')}</th><th>{L('Class')}</th><th>{L('Subject')}</th><th>{L('Time')}</th>
<th>{L('Room')}</th><th>{L('Max Marks')}</th></tr></thead><tbody>{trs}</tbody></table>
<p><small>{L('Students must reach 15 minutes before the paper. Bring your roll number slip')}.</small></p><button onclick="window.print()">{L('Print')}</button>
</body></html>"""
    return Response(content=page, media_type="text/html")


# ================= BANK CHALLAN =================
CHALLAN_SETTING_FIELDS = ["id", "bank_name", "branch_name", "account_title",
                          "account_number", "iban", "instructions",
                          "late_fee_note", "show_bank_copy"]


class ChallanSettingIn(BaseModel):
    bank_name: Optional[str] = Field(None, max_length=150)
    branch_name: Optional[str] = Field(None, max_length=150)
    account_title: Optional[str] = Field(None, max_length=200)
    account_number: Optional[str] = Field(None, max_length=60)
    iban: Optional[str] = Field(None, max_length=60)
    instructions: Optional[str] = None
    late_fee_note: Optional[str] = Field(None, max_length=300)
    show_bank_copy: bool = True


def _challan_setting(db, school):
    return db.query(ChallanSetting).filter(
        ChallanSetting.school_id == school).first()


@challan_router.get("/settings")
def get_challan_settings(db: Session = Depends(get_db),
                         user: User = Depends(get_current_active_user)):
    row = _challan_setting(db, _school(db, user))
    if not row:
        return {"configured": False,
                **{f: None for f in CHALLAN_SETTING_FIELDS},
                "show_bank_copy": True}
    return {"configured": True, **_dump(row, CHALLAN_SETTING_FIELDS)}


@challan_router.put("/settings")
def put_challan_settings(payload: ChallanSettingIn,
                         db: Session = Depends(get_db),
                         user: User = Depends(require_admin)):
    school = _school(db, user)
    row = _challan_setting(db, school)
    if not row:
        row = ChallanSetting(school_id=school)
        db.add(row)
    _apply(row, payload.model_dump(), CHALLAN_SETTING_FIELDS[1:])
    db.commit(); db.refresh(row)
    return {"configured": True, **_dump(row, CHALLAN_SETTING_FIELDS)}


_ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight",
         "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen",
         "Sixteen", "Seventeen", "Eighteen", "Nineteen"]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy",
         "Eighty", "Ninety"]


def _words_under_1000(n):
    parts = []
    if n >= 100:
        parts += [_ONES[n // 100], "Hundred"]
        n %= 100
    if n >= 20:
        parts.append(_TENS[n // 10])
        n %= 10
    if n:
        parts.append(_ONES[n])
    return " ".join(parts)


def amount_in_words(amount):
    """Pakistani numbering (lakh/crore) for challan printing."""
    n = int(round(float(amount or 0)))
    if n == 0:
        return "Zero Rupees Only"
    parts = []
    for value, label in ((10_000_000, "Crore"), (100_000, "Lakh"),
                         (1_000, "Thousand")):
        if n >= value:
            parts += [_words_under_1000(n // value), label]
            n %= value
    if n:
        parts.append(_words_under_1000(n))
    return " ".join(parts) + " Rupees Only"


def _challan_data(db, school, fee_id):
    fee = _get(db, MonthlyFee, fee_id, school, "Fee voucher")
    student = db.query(Student).filter(
        Student.id == fee.student_id, Student.school_id == school).first()
    items = db.query(MonthlyFeeItem).filter(
        MonthlyFeeItem.monthly_fee_id == fee.id,
        MonthlyFeeItem.school_id == school).all()
    balance = _money(float(fee.total_due or 0) - float(fee.paid_amount or 0))
    setting = _challan_setting(db, school)
    return {
        "challan_number": f"CH-{fee.billing_year}-{fee.id:06d}",
        "school_name": _school_name(db, school),
        "student": {"id": fee.student_id,
                    "student_code": student.student_id if student else None,
                    "name": _student_name(student),
                    "father_name": student.father_name if student else None,
                    "class_name": fee.class_name,
                    "section": student.section if student else None,
                    "guardian_phone": student.guardian_phone if student else None},
        "billing_period": fee.billing_period,
        "due_date": fee.due_date,
        "items": [{"head_name": i.head_name, "amount": _money(i.amount),
                   "concession_amount": _money(i.concession_amount),
                   "final_amount": _money(i.final_amount)} for i in items],
        "current_amount": _money(fee.current_amount),
        "previous_arrears": _money(fee.previous_arrears),
        "late_fee": _money(fee.late_fee),
        "total_due": _money(fee.total_due),
        "paid_amount": _money(fee.paid_amount),
        "balance": balance,
        "amount_payable": max(balance, 0.0),
        "amount_in_words": amount_in_words(max(balance, 0)),
        "status": fee.status,
        "bank": (_dump(setting, CHALLAN_SETTING_FIELDS) if setting else None),
        "bank_configured": bool(setting and setting.account_number),
    }


@challan_router.get("/{fee_id}")
def get_challan(fee_id: int, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    return _challan_data(db, _school(db, user), fee_id)


@challan_router.get("/{fee_id}/print")
def print_challan(fee_id: int, copies: int = Query(3, ge=1, le=3),
                  lang: str = "en",
                  db: Session = Depends(get_db),
                  user: User = Depends(require_cashier_or_admin)):
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    L = lambda t: pdf_i18n.translate_label(t, lang)
    data = _challan_data(db, _school(db, user), fee_id)
    bank = data["bank"] or {}
    labels = ["Bank Copy", "School Copy", "Student Copy"][:copies]
    if not bank.get("show_bank_copy", True) and "Bank Copy" in labels:
        labels.remove("Bank Copy")
    item_rows = "".join(
        f"<tr><td dir='auto'>{html.escape(L(i['head_name']))}</td>"
        f"<td class='r'>{i['final_amount']:,.0f}</td></tr>"
        for i in data["items"]) or (
        f"<tr><td>{html.escape(data['billing_period'] + ' کی فیس') if lang == 'ur' else 'Fee for ' + html.escape(data['billing_period'])}</td>"
        f"<td class='r'>{data['current_amount']:,.0f}</td></tr>")
    if data["previous_arrears"]:
        item_rows += (f"<tr><td>{L('Previous arrears')}</td>"
                      f"<td class='r'>{data['previous_arrears']:,.0f}</td></tr>")
    if data["late_fee"]:
        item_rows += (f"<tr><td>{L('Late fee')}</td>"
                      f"<td class='r'>{data['late_fee']:,.0f}</td></tr>")
    bank_block = ""
    if data["bank_configured"]:
        bank_block = (
            f"<p><b>{L('Deposit in')}:</b> {html.escape(bank.get('bank_name') or '')}"
            f"{(' - ' + html.escape(bank['branch_name'])) if bank.get('branch_name') else ''}<br>"
            f"<b>{L('Account Title')}:</b> {html.escape(bank.get('account_title') or '')}<br>"
            f"<b>{L('Account No')}:</b> {html.escape(bank.get('account_number') or '')}"
            f"{('<br><b>' + L('IBAN') + ':</b> ' + html.escape(bank['iban'])) if bank.get('iban') else ''}</p>")
    else:
        bank_block = (f"<p><i>{L('Bank details not configured yet - pay at the school office')}.</i></p>")
    note = bank.get("instructions") or bank.get("late_fee_note") or ""
    sections = []
    for label in labels:
        sections.append(f"""<section class="copy">
<div class="head"><h1 dir="auto">{html.escape(data['school_name'])}</h1>
<h2>{L('Fee Challan')} - {L(label)}</h2></div>
<p><b>{L('Challan No')}:</b> {data['challan_number']} &nbsp; <b>{L('Month')}:</b>
{html.escape(data['billing_period'])} &nbsp; <b>{L('Due Date')}:</b>
{html.escape(data['due_date'] or '-')}</p>
<p><b>{L('Student')}:</b> {html.escape(data['student']['name'])}
({html.escape(data['student']['student_code'] or '-')}) &nbsp;
<b>{L('Father')}:</b> {html.escape(data['student']['father_name'] or '-')} &nbsp;
<b>{L('Class')}:</b> {html.escape(data['student']['class_name'])}
{html.escape(data['student']['section'] or '')}</p>
<table><thead><tr><th>{L('Fee Head')}</th><th class="r">{L('Amount (Rs)')}</th></tr></thead>
<tbody>{item_rows}
<tr class="total"><td>{L('Total Due')}</td><td class="r">{data['total_due']:,.0f}</td></tr>
<tr><td>{L('Already Paid')}</td><td class="r">{data['paid_amount']:,.0f}</td></tr>
<tr class="total"><td>{L('Amount Payable')}</td>
<td class="r">{data['amount_payable']:,.0f}</td></tr></tbody></table>
<p><b>{L('In words')}:</b> {html.escape(data['amount_in_words'])}</p>
{bank_block}
{f'<p dir="auto"><small>{html.escape(note)}</small></p>' if note else ''}
<p class="sign">{L('Depositor Signature')}: __________ &nbsp;&nbsp;
{L('Bank Stamp')}: __________</p></section>""")
    amt_align = "left" if lang == "ur" else "right"
    page = f"""<!DOCTYPE html><html {pdf_i18n.html_attrs(lang)}><head><meta charset="utf-8">
<title>{L('Fee Challan')} {data['challan_number']}</title>
<style>body{{font-family:{pdf_i18n.html_font_family(lang)};margin:16px;color:#111}}
.copy{{border:1px dashed #666;padding:16px;margin-bottom:16px}}
h1{{font-size:18px;text-align:center;margin:2px}}h2{{font-size:14px;text-align:center;margin:2px}}
table{{width:100%;border-collapse:collapse}}th,td{{border:1px solid #888;padding:6px}}
.r{{text-align:{amt_align}}}.total{{font-weight:bold;background:#eef}}
.sign{{margin-top:28px}}@media print{{button{{display:none}}}}</style></head>
<body>{''.join(sections)}<button onclick="window.print()">{L('Print')}</button>
</body></html>"""
    return Response(content=page, media_type="text/html")


# ================= REMINDER SCHEDULE =================
RULE_FIELDS = ["id", "name", "trigger_type", "offset_days", "channel",
               "send_time", "min_balance", "message_template", "is_active"]
DEFAULT_REMINDER_TEMPLATE = (
    "Assalam-o-Alaikum, this is {school_name}. Fee of Rs {balance} for "
    "{student_name} ({class_name}, {billing_period}) is due on {due_date}. "
    "Please pay at your earliest convenience. JazakAllah.")


class ReminderRuleIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    trigger_type: str = Field("before_due",
                              pattern="^(before_due|on_due|after_due)$")
    offset_days: int = Field(3, ge=0, le=90)
    channel: str = Field("whatsapp", pattern="^(whatsapp)$")
    send_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    min_balance: float = Field(1.0, ge=0)
    message_template: Optional[str] = None
    is_active: bool = True


class ReminderRuleUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    trigger_type: Optional[str] = Field(
        None, pattern="^(before_due|on_due|after_due)$")
    offset_days: Optional[int] = Field(None, ge=0, le=90)
    send_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    min_balance: Optional[float] = Field(None, ge=0)
    message_template: Optional[str] = None
    is_active: Optional[bool] = None


@reminders_router.get("/rules")
def list_reminder_rules(db: Session = Depends(get_db),
                        user: User = Depends(get_current_active_user)):
    rows = db.query(ReminderRule).filter(
        ReminderRule.school_id == _school(db, user)).order_by(
        ReminderRule.id).all()
    return [_dump(r, RULE_FIELDS) for r in rows]


@reminders_router.post("/rules", status_code=201)
def create_reminder_rule(payload: ReminderRuleIn,
                         db: Session = Depends(get_db),
                         user: User = Depends(require_cashier_or_admin)):
    if payload.trigger_type == "on_due" and payload.offset_days:
        raise HTTPException(422, "on_due rules must have offset_days 0")
    row = ReminderRule(school_id=_school(db, user), **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, RULE_FIELDS)


@reminders_router.put("/rules/{rule_id}")
def update_reminder_rule(rule_id: int, payload: ReminderRuleUpdate,
                         db: Session = Depends(get_db),
                         user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, ReminderRule, rule_id, school, "Reminder rule")
    _apply(row, payload.model_dump(exclude_unset=True), RULE_FIELDS[1:])
    if row.trigger_type == "on_due":
        row.offset_days = 0
    db.commit(); db.refresh(row)
    return _dump(row, RULE_FIELDS)


@reminders_router.delete("/rules/{rule_id}")
def delete_reminder_rule(rule_id: int, db: Session = Depends(get_db),
                         user: User = Depends(require_admin)):
    row = _get(db, ReminderRule, rule_id, _school(db, user), "Reminder rule")
    db.delete(row); db.commit()
    return {"deleted": True, "id": rule_id}


@reminders_router.post("/rules/seed-defaults", status_code=201)
def seed_reminder_rules(db: Session = Depends(get_db),
                        user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    defaults = [("3 days before due", "before_due", 3),
                ("On due date", "on_due", 0),
                ("3 days after due", "after_due", 3),
                ("7 days after due", "after_due", 7)]
    existing = {(r.trigger_type, r.offset_days) for r in db.query(
        ReminderRule).filter(ReminderRule.school_id == school).all()}
    created = 0
    for name, trigger, offset in defaults:
        if (trigger, offset) not in existing:
            db.add(ReminderRule(school_id=school, name=name,
                                trigger_type=trigger, offset_days=offset,
                                message_template=DEFAULT_REMINDER_TEMPLATE))
            created += 1
    db.commit()
    return {"created": created}


def _rule_target_due(rule, on_date):
    if rule.trigger_type == "before_due":
        return on_date + timedelta(days=rule.offset_days)
    if rule.trigger_type == "after_due":
        return on_date - timedelta(days=rule.offset_days)
    return on_date


@reminders_router.get("/due")
def reminders_due(on_date: Optional[str] = Query(None, pattern=DATE_PATTERN),
                  include_sent: bool = False,
                  db: Session = Depends(get_db),
                  user: User = Depends(require_cashier_or_admin)):
    """Who should get a fee reminder on `on_date` (default today), per rule.
    Each row carries a ready WhatsApp deep-link; staff send it themselves."""
    school = _school(db, user)
    day = _parse_date(on_date) if on_date else _today()
    rules = db.query(ReminderRule).filter(
        ReminderRule.school_id == school,
        ReminderRule.is_active.is_(True)).all()
    sent = {(log.rule_id, log.monthly_fee_id) for log in db.query(
        ReminderLog).filter(ReminderLog.school_id == school,
                            ReminderLog.sent_date == day.isoformat()).all()}
    school_name = _school_name(db, school)
    rows = []
    for rule in rules:
        target = _rule_target_due(rule, day).isoformat()
        fees = db.query(MonthlyFee).filter(
            MonthlyFee.school_id == school,
            MonthlyFee.due_date == target).all()
        for fee in fees:
            balance = _money(float(fee.total_due or 0)
                             - float(fee.paid_amount or 0))
            if balance < max(float(rule.min_balance or 0), 0.01):
                continue
            already = (rule.id, fee.id) in sent
            if already and not include_sent:
                continue
            student = db.query(Student).filter(
                Student.id == fee.student_id,
                Student.school_id == school).first()
            if not student or student.status != "Active":
                continue
            template = rule.message_template or DEFAULT_REMINDER_TEMPLATE
            try:
                message = template.format(
                    school_name=school_name,
                    student_name=_student_name(student),
                    father_name=student.father_name or "",
                    class_name=fee.class_name,
                    billing_period=fee.billing_period,
                    balance=f"{balance:,.0f}", due_date=fee.due_date or "")
            except (KeyError, IndexError, ValueError):
                message = DEFAULT_REMINDER_TEMPLATE.format(
                    school_name=school_name,
                    student_name=_student_name(student),
                    class_name=fee.class_name,
                    billing_period=fee.billing_period,
                    balance=f"{balance:,.0f}", due_date=fee.due_date or "")
            link, phone_ok = None, False
            try:
                number = normalize_phone_number(student.guardian_phone)
                link = build_whatsapp_message_url(number, message)
                phone_ok = True
            except Exception:
                pass
            rows.append({
                "rule_id": rule.id, "rule_name": rule.name,
                "trigger_type": rule.trigger_type,
                "monthly_fee_id": fee.id, "student_id": student.id,
                "student_code": student.student_id,
                "student_name": _student_name(student),
                "class_name": fee.class_name, "section": student.section,
                "guardian_phone": student.guardian_phone,
                "phone_valid": phone_ok,
                "billing_period": fee.billing_period,
                "due_date": fee.due_date, "balance": balance,
                "message": message, "whatsapp_url": link,
                "already_sent_today": already})
    rows.sort(key=lambda r: (r["due_date"], r["class_name"],
                             r["student_name"]))
    return {"date": day.isoformat(), "rules_applied": len(rules),
            "count": len(rows),
            "total_balance": _money(sum(r["balance"] for r in rows)),
            "reminders": rows}


class MarkSentIn(BaseModel):
    rule_id: Optional[int] = None
    monthly_fee_id: int
    sent_date: Optional[str] = Field(None, pattern=DATE_PATTERN)


@reminders_router.post("/mark-sent", status_code=201)
def mark_reminder_sent(payload: MarkSentIn, db: Session = Depends(get_db),
                       user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    fee = _get(db, MonthlyFee, payload.monthly_fee_id, school, "Fee voucher")
    if payload.rule_id:
        _get(db, ReminderRule, payload.rule_id, school, "Reminder rule")
    sent_date = payload.sent_date or _today().isoformat()
    existing = db.query(ReminderLog).filter(
        ReminderLog.school_id == school, ReminderLog.rule_id == payload.rule_id,
        ReminderLog.monthly_fee_id == fee.id,
        ReminderLog.sent_date == sent_date).first()
    if existing:
        return {"already_logged": True, "id": existing.id}
    row = ReminderLog(school_id=school, rule_id=payload.rule_id,
                      monthly_fee_id=fee.id, student_id=fee.student_id,
                      sent_date=sent_date, sent_by_user_id=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return {"already_logged": False, "id": row.id, "sent_date": sent_date}


@reminders_router.get("/log")
def reminder_log(date_from: Optional[str] = Query(None, pattern=DATE_PATTERN),
                 date_to: Optional[str] = Query(None, pattern=DATE_PATTERN),
                 limit: int = Query(200, ge=1, le=500),
                 db: Session = Depends(get_db),
                 user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(ReminderLog).filter(ReminderLog.school_id == school)
    if date_from:
        q = q.filter(ReminderLog.sent_date >= date_from)
    if date_to:
        q = q.filter(ReminderLog.sent_date <= date_to)
    rows = q.order_by(ReminderLog.sent_date.desc(),
                      ReminderLog.id.desc()).limit(limit).all()
    out = []
    for r in rows:
        student = db.query(Student).filter(
            Student.id == r.student_id, Student.school_id == school).first()
        d = _dump(r, ["id", "rule_id", "monthly_fee_id", "student_id",
                      "channel", "sent_date"])
        d["student_name"] = _student_name(student)
        out.append(d)
    return out


# ================= EXCEL EXPORTS =================
def _sheet_safe(value):
    """Neutralise spreadsheet formula injection in exported cells
    (a student named '=2+5+cmd...' must stay text in Excel/CSV)."""
    if isinstance(value, str):
        stripped = value.lstrip(" \t\r\n")
        if stripped[:1] in ("=", "+", "-", "@"):
            return "'" + value
    return value


def _xlsx_response(filename_base, sheet_title, headers, rows):
    rows = [[_sheet_safe(v) for v in row] for row in rows]
    """Real .xlsx via openpyxl (in requirements). If it is ever missing,
    fall back honestly to CSV with a .csv name - never fake an xlsx."""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        from openpyxl.utils import get_column_letter
        wb = Workbook()
        ws = wb.active
        ws.title = sheet_title[:31]
        ws.append(headers)
        for cell in ws[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="1F4E79")
        for row in rows:
            ws.append(row)
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        for idx, header in enumerate(headers, 1):
            width = max(len(str(header)) + 2, 12)
            for row in rows[:200]:
                width = max(width, min(len(str(row[idx - 1])) + 2, 42))
            ws.column_dimensions[get_column_letter(idx)].width = width
        buf = io.BytesIO()
        wb.save(buf)
        return Response(
            content=buf.getvalue(),
            media_type=("application/vnd.openxmlformats-officedocument."
                        "spreadsheetml.sheet"),
            headers={"Content-Disposition":
                     f'attachment; filename="{filename_base}.xlsx"',
                     "X-Export-Format": "xlsx"})
    except ImportError:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(headers)
        writer.writerows(rows)
        return Response(
            content=buf.getvalue().encode("utf-8-sig"), media_type="text/csv",
            headers={"Content-Disposition":
                     f'attachment; filename="{filename_base}.csv"',
                     "X-Export-Format": "csv-openpyxl-missing"})


@exports_router.get("/students.xlsx")
def export_students(class_name: Optional[str] = None,
                    status: Optional[str] = None,
                    db: Session = Depends(get_db),
                    user: User = Depends(require_admin)):
    school = _school(db, user)
    q = db.query(Student).filter(Student.school_id == school)
    if class_name:
        q = q.filter(Student.class_name == class_name)
    if status:
        q = q.filter(Student.status == status)
    students = q.order_by(Student.class_name, Student.first_name).all()
    cats = {}
    for member, cat in db.query(StudentCategoryMember, StudentCategory).join(
            StudentCategory,
            StudentCategory.id == StudentCategoryMember.category_id).filter(
            StudentCategoryMember.school_id == school).all():
        cats.setdefault(member.student_id, []).append(cat.name)
    headers = ["Student ID", "Name", "Father Name", "Class", "Section",
               "Guardian Phone", "Emergency Contact", "Gender", "Date of Birth",
               "Admission Date", "Monthly Fee", "Discount", "Status",
               "Categories", "Address"]
    rows = [[s.student_id, _student_name(s), s.father_name, s.class_name,
             s.section or "", s.guardian_phone, s.emergency_contact or "",
             s.gender or "", s.date_of_birth or "", s.admission_date,
             _money(s.monthly_fee), _money(s.discount), s.status,
             ", ".join(cats.get(s.id, [])), s.address or ""]
            for s in students]
    return _xlsx_response(f"students-{_today().isoformat()}", "Students",
                          headers, rows)


@exports_router.get("/fees.xlsx")
def export_fees(billing_year: Optional[int] = None,
                billing_month: Optional[int] = Query(None, ge=1, le=12),
                class_name: Optional[str] = None,
                status: Optional[str] = None,
                db: Session = Depends(get_db),
                user: User = Depends(require_admin)):
    school = _school(db, user)
    q = db.query(MonthlyFee).filter(MonthlyFee.school_id == school)
    if billing_year:
        q = q.filter(MonthlyFee.billing_year == billing_year)
    if billing_month:
        q = q.filter(MonthlyFee.billing_month == billing_month)
    if class_name:
        q = q.filter(MonthlyFee.class_name == class_name)
    if status:
        q = q.filter(MonthlyFee.status == status)
    fees = q.order_by(MonthlyFee.billing_year.desc(),
                      MonthlyFee.billing_month.desc(),
                      MonthlyFee.class_name).all()
    students = {s.id: s for s in db.query(Student).filter(
        Student.school_id == school).all()}
    headers = ["Voucher ID", "Student ID", "Student Name", "Class",
               "Billing Period", "Due Date", "Current Amount",
               "Previous Arrears", "Late Fee", "Total Due", "Paid",
               "Balance", "Status"]
    rows = []
    for f in fees:
        s = students.get(f.student_id)
        rows.append([f.id, s.student_id if s else "", _student_name(s),
                     f.class_name, f.billing_period, f.due_date or "",
                     _money(f.current_amount), _money(f.previous_arrears),
                     _money(f.late_fee), _money(f.total_due),
                     _money(f.paid_amount),
                     _money(float(f.total_due or 0) - float(f.paid_amount or 0)),
                     f.status])
    return _xlsx_response(f"fees-{_today().isoformat()}", "Fees", headers, rows)


@exports_router.get("/payments.xlsx")
def export_payments(date_from: Optional[str] = Query(None, pattern=DATE_PATTERN),
                    date_to: Optional[str] = Query(None, pattern=DATE_PATTERN),
                    payment_method: Optional[str] = None,
                    db: Session = Depends(get_db),
                    user: User = Depends(require_admin)):
    school = _school(db, user)
    q = db.query(Payment).filter(Payment.school_id == school)
    if date_from:
        q = q.filter(Payment.payment_date >= date_from)
    if date_to:
        q = q.filter(Payment.payment_date <= date_to)
    if payment_method:
        q = q.filter(Payment.payment_method == payment_method)
    payments = q.order_by(Payment.payment_date.desc(), Payment.id.desc()).all()
    students = {s.id: s for s in db.query(Student).filter(
        Student.school_id == school).all()}
    headers = ["Receipt Number", "Date", "Student ID", "Student Name", "Class",
               "Amount", "Method", "Reference", "Reversed", "Notes"]
    rows = []
    for p in payments:
        s = students.get(p.student_id)
        rows.append([p.receipt_number, p.payment_date,
                     s.student_id if s else "", _student_name(s),
                     s.class_name if s else "", _money(p.amount),
                     p.payment_method, p.reference_number or "",
                     "Yes" if p.is_reversed else "No", p.notes or ""])
    return _xlsx_response(f"payments-{_today().isoformat()}", "Payments",
                          headers, rows)


# ================= OWNER REPORTS =================
def _period_range(preset, date_from, date_to):
    today = _today()
    if preset == "custom":
        if not date_from or not date_to:
            raise HTTPException(422, "custom period needs date_from and date_to")
        start, end = _parse_date(date_from), _parse_date(date_to)
    elif preset == "today":
        start = end = today
    elif preset == "week":
        start = today - timedelta(days=today.weekday())
        end = start + timedelta(days=6)
    elif preset == "month":
        start = today.replace(day=1)
        end = today.replace(day=monthrange(today.year, today.month)[1])
    elif preset == "last_month":
        end = today.replace(day=1) - timedelta(days=1)
        start = end.replace(day=1)
    elif preset == "year":
        start, end = date(today.year, 1, 1), date(today.year, 12, 31)
    else:
        raise HTTPException(422, f"Unknown period: {preset}")
    if end < start:
        raise HTTPException(422, "date_to must not be before date_from")
    if (end - start).days > 1826:
        raise HTTPException(422, "Period is limited to 5 years")
    return start, end


def _owner_report(db, school, start, end):
    start_s, end_s = start.isoformat(), end.isoformat()
    payments = db.query(Payment).filter(
        Payment.school_id == school, Payment.is_reversed.is_(False),
        Payment.payment_date >= start_s,
        Payment.payment_date <= end_s).all()
    income = _money(sum(float(p.amount or 0) for p in payments))
    expenses = db.query(Expense).filter(
        Expense.school_id == school,
        Expense.expense_date >= start, Expense.expense_date <= end).all()
    expense_total = _money(sum(float(e.amount or 0) for e in expenses))
    # Billed = vouchers whose due date falls in the period (fallback: the
    # billing month, when a voucher has no due date).
    fees = db.query(MonthlyFee).filter(
        MonthlyFee.school_id == school,
        MonthlyFee.status != "Cancelled").all()
    billed_fees = []
    for f in fees:
        if f.due_date:
            if start_s <= f.due_date <= end_s:
                billed_fees.append(f)
        elif start <= date(f.billing_year, f.billing_month, 1) <= end:
            billed_fees.append(f)
    billed = _money(sum(float(f.current_amount or 0) for f in billed_fees))
    # Pool balance per student (total_due re-includes arrears).
    _pool = {}
    for f in sorted(fees, key=lambda x: (x.billing_year, x.billing_month)):
        _pool.setdefault(f.student_id, []).append(f)
    outstanding = overdue = 0.0
    for _sid, _fees in _pool.items():
        _paid_pool = sum(float(f.paid_amount or 0) for f in _fees)
        for f in _fees:
            _charge = float(f.current_amount or 0) + float(f.late_fee or 0)
            _covered = min(_paid_pool, _charge)
            _paid_pool -= _covered
            _short = max(_charge - _covered, 0.0)
            outstanding += _short
            if f.due_date and f.due_date < _today().isoformat():
                overdue += _short
    outstanding, overdue = _money(outstanding), _money(overdue)
    by_method, by_class, by_category = {}, {}, {}
    students = {s.id: s for s in db.query(Student).filter(
        Student.school_id == school).all()}
    for p in payments:
        by_method[p.payment_method] = by_method.get(p.payment_method, 0) \
            + float(p.amount or 0)
        cls = students[p.student_id].class_name if p.student_id in students \
            else "Unknown"
        by_class[cls] = by_class.get(cls, 0) + float(p.amount or 0)
    cat_names = {c.id: c.name for c in db.query(ExpenseCategory).filter(
        ExpenseCategory.school_id == school).all()}
    for e in expenses:
        name = cat_names.get(e.category_id, "Other")
        by_category[name] = by_category.get(name, 0) + float(e.amount or 0)
    # Time series: daily up to 62 days, else monthly.
    daily = (end - start).days <= 61
    buckets = {}
    cur = start
    while cur <= end:
        key = cur.isoformat() if daily else cur.strftime("%Y-%m")
        buckets.setdefault(key, {"period": key, "income": 0.0,
                                 "expense": 0.0})
        cur += timedelta(days=1) if daily else timedelta(
            days=monthrange(cur.year, cur.month)[1] - cur.day + 1)
    for p in payments:
        key = p.payment_date if daily else p.payment_date[:7]
        if key in buckets:
            buckets[key]["income"] += float(p.amount or 0)
    for e in expenses:
        d = e.expense_date.isoformat() if hasattr(e.expense_date, "isoformat") \
            else str(e.expense_date)
        key = d if daily else d[:7]
        if key in buckets:
            buckets[key]["expense"] += float(e.amount or 0)
    series = [{"period": b["period"], "income": _money(b["income"]),
               "expense": _money(b["expense"]),
               "net": _money(b["income"] - b["expense"])}
              for b in buckets.values()]
    active_students = db.query(func.count(Student.id)).filter(
        Student.school_id == school, Student.status == "Active").scalar() or 0
    # Pool-based: total_due re-includes arrears, so a fully-paid
    # student can still have paid_amount < total_due on the newest
    # voucher and must not count as a defaulter.
    _defaulter_ids = set()
    for _sid, _fees in _pool.items():
        _pp = sum(float(f.paid_amount or 0) for f in _fees)
        for f in _fees:
            _ch = float(f.current_amount or 0) + float(f.late_fee or 0)
            _cov = min(_pp, _ch); _pp -= _cov
            if _ch - _cov > 0.01 and f.due_date \
                    and f.due_date < _today().isoformat():
                _defaulter_ids.add(_sid)
    defaulters = len(_defaulter_ids)
    return {
        "date_from": start_s, "date_to": end_s,
        "income": income, "payments_count": len(payments),
        "expense": expense_total, "expenses_count": len(expenses),
        "net": _money(income - expense_total),
        "billed": billed, "collected": income,
        "collection_rate_percent": round(100.0 * income / billed, 1)
        if billed else None,
        "outstanding_total": outstanding, "overdue_total": overdue,
        "active_students": active_students, "defaulter_students": defaulters,
        "income_by_method": [{"method": k, "amount": _money(v)}
                             for k, v in sorted(by_method.items(),
                                                key=lambda x: -x[1])],
        "income_by_class": [{"class_name": k, "amount": _money(v)}
                            for k, v in sorted(by_class.items(),
                                               key=lambda x: -x[1])],
        "expense_by_category": [{"category": k, "amount": _money(v)}
                                for k, v in sorted(by_category.items(),
                                                   key=lambda x: -x[1])],
        "series": series,
        "series_granularity": "day" if daily else "month",
        "notes": ("Income = non-reversed payments received in the period. "
                  "Billed = current amount of vouchers due in the period. "
                  "Outstanding/overdue are as of today, all periods."),
    }


@owner_reports_router.get("/summary")
def owner_summary(period: str = Query(
                      "month",
                      pattern="^(today|week|month|last_month|year|custom)$"),
                  date_from: Optional[str] = Query(None, pattern=DATE_PATTERN),
                  date_to: Optional[str] = Query(None, pattern=DATE_PATTERN),
                  db: Session = Depends(get_db),
                  user: User = Depends(require_admin)):
    start, end = _period_range(period, date_from, date_to)
    report = _owner_report(db, _school(db, user), start, end)
    report["period"] = period
    return report


@owner_reports_router.get("/monthly-trend")
def owner_monthly_trend(months: int = Query(12, ge=1, le=36),
                        db: Session = Depends(get_db),
                        user: User = Depends(require_admin)):
    school = _school(db, user)
    today = _today()
    end = today.replace(day=monthrange(today.year, today.month)[1])
    start = end
    for _ in range(months - 1):
        start = (start.replace(day=1) - timedelta(days=1)).replace(day=1)
    report = _owner_report(db, school, start, end)
    return {"months": months, "date_from": report["date_from"],
            "date_to": report["date_to"], "series": report["series"],
            "income": report["income"], "expense": report["expense"],
            "net": report["net"]}


@owner_reports_router.get("/class-collection")
def owner_class_collection(billing_year: Optional[int] = None,
                           billing_month: Optional[int] = Query(None, ge=1,
                                                                le=12),
                           db: Session = Depends(get_db),
                           user: User = Depends(require_admin)):
    school = _school(db, user)
    q = db.query(MonthlyFee).filter(MonthlyFee.school_id == school)
    if billing_year:
        q = q.filter(MonthlyFee.billing_year == billing_year)
    if billing_month:
        q = q.filter(MonthlyFee.billing_month == billing_month)
    by_class = {}
    for f in q.all():
        row = by_class.setdefault(f.class_name, {
            "class_name": f.class_name, "vouchers": 0, "billed": 0.0,
            "paid": 0.0, "balance": 0.0})
        row["vouchers"] += 1
        row["billed"] += float(f.total_due or 0)
        row["paid"] += float(f.paid_amount or 0)
        row["balance"] += max(float(f.total_due or 0)
                              - float(f.paid_amount or 0), 0)
    out = []
    for row in by_class.values():
        row["balance"] = max(row["balance"], 0.0)
        row = {k: (_money(v) if isinstance(v, float) else v)
               for k, v in row.items()}
        row["collection_rate_percent"] = round(
            100.0 * row["paid"] / row["billed"], 1) if row["billed"] else None
        out.append(row)
    out.sort(key=lambda r: r["class_name"])
    return {"billing_year": billing_year, "billing_month": billing_month,
            "classes": out,
            "totals": {"billed": _money(sum(r["billed"] for r in out)),
                       "paid": _money(sum(r["paid"] for r in out)),
                       "balance": _money(sum(r["balance"] for r in out))}}
