"""Phase 6B: study material, staff attendance, QR attendance, exam reports.

Routers (mount ONE of the two styles in api.py - see report):
* study_material_router   -> /study-material
* staff_attendance_router -> /staff-attendance
* qr_attendance_router    -> /qr-attendance
* exam_reports_router     -> /exam-reports
  (seat plan, exam attendance, tabulation sheet, merit list)
* parent_router           -> /parent-portal  (GET /my-study-material)
* router                  -> aggregator with all prefixes above included

Schemas and logic live in this module on purpose: Phase 6B was built as
new files only (no edits to shared api.py / db/base.py / lib/api.ts), so
nothing here depends on a shared schema/service file being updated.

Auth follows the existing patterns: reads need a signed-in staff user
(get_current_active_user), writes need operational staff
(require_cashier_or_admin, i.e. everyone except Viewer), and the parent
endpoint uses get_current_parent. Every query is additionally scoped by
school_id explicitly, so isolation holds even before the Phase 6B models
are registered in db/base.py (tenant-model cache).
"""
import io
import re
import secrets
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (
    get_current_active_user,
    require_cashier_or_admin,
)
from backend.app.core.parent_auth import get_current_parent
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import (
    AttendanceRecord,
    ExamMark,
    ExamSubject,
    ExamTerm,
)
from backend.app.models.parent_portal import ParentAccount, ParentStudentLink
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase6b import (
    ExamAttendanceRecord,
    ExamSeatAssignment,
    ExamSeatPlan,
    StaffAttendanceRecord,
    StudentQrCode,
    StudyMaterialEntry,
)
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.attendance_exam_service import grade_for

study_material_router = APIRouter()
staff_attendance_router = APIRouter()
qr_attendance_router = APIRouter()
exam_reports_router = APIRouter()
parent_router = APIRouter()

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"
MONTH_PATTERN = r"^\d{4}-\d{2}$"
TIME_PATTERN = r"^([01]\d|2[0-3]):[0-5]\d$"
MATERIAL_TYPES = ("Syllabus", "Notes", "Worksheet", "Video", "Link", "Other")
STAFF_STATUSES = ("Present", "Absent", "Leave", "Late", "Half Day")
QR_PAYLOAD_PREFIX = "SFMQR1:"
# Unambiguous alphabet (no 0/O, 1/I/L) so codes can be typed by hand.
_QR_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def _school_id(db: Session, user) -> int:
    """Effective school for this request (super-admin switcher aware)."""
    return active_tenant(db) or getattr(user, "school_id", None) or 1


def _valid_date(value: str, field: str = "date") -> str:
    try:
        date.fromisoformat(value)
    except (TypeError, ValueError):
        raise HTTPException(422, f"{field} must be a real date (YYYY-MM-DD)")
    return value


def _valid_month(value: str) -> str:
    if not re.match(MONTH_PATTERN, value or ""):
        raise HTTPException(422, "month must be YYYY-MM")
    year, month = int(value[:4]), int(value[5:7])
    if not 1 <= month <= 12:
        raise HTTPException(422, "month must be YYYY-MM")
    return value


def _class_students(db, school_id, class_name, section=None):
    q = db.query(Student).filter(
        Student.school_id == school_id,
        Student.class_name == class_name,
        Student.status == "Active",
    )
    if section:
        q = q.filter(Student.section == section)
    return q.order_by(Student.first_name, Student.last_name, Student.id).all()


def _student_dict(s):
    return {
        "id": s.id,
        "student_id": s.student_id,
        "full_name": s.full_name,
        "father_name": s.father_name,
        "class_name": s.class_name,
        "section": s.section,
    }


def _iso(value):
    return value.isoformat() if value else None


# ---------------------------------------------------------------------------
# Study material / syllabus
# ---------------------------------------------------------------------------

class StudyMaterialCreate(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)  # None = all sections
    subject: str = Field(..., min_length=1, max_length=100)
    chapter: Optional[str] = Field(None, max_length=150)
    title: str = Field(..., min_length=1, max_length=250)
    description: Optional[str] = None
    material_type: str = Field(
        "Notes", pattern="^(Syllabus|Notes|Worksheet|Video|Link|Other)$")
    file_url: Optional[str] = Field(None, max_length=1000)
    is_parent_visible: bool = True
    sort_order: int = 0


class StudyMaterialUpdate(BaseModel):
    class_name: Optional[str] = Field(None, min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: Optional[str] = Field(None, min_length=1, max_length=100)
    chapter: Optional[str] = Field(None, max_length=150)
    title: Optional[str] = Field(None, min_length=1, max_length=250)
    description: Optional[str] = None
    material_type: Optional[str] = Field(
        None, pattern="^(Syllabus|Notes|Worksheet|Video|Link|Other)$")
    file_url: Optional[str] = Field(None, max_length=1000)
    is_parent_visible: Optional[bool] = None
    sort_order: Optional[int] = None


def _clean_file_url(value):
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    # Only web links: this URL is shown to parents/students, so schemes
    # like javascript: or data: must never be stored.
    if not re.match(r"^https?://[^\s]+$", value, re.IGNORECASE):
        raise HTTPException(422, "file_url must be an http:// or https:// link")
    return value


def _material_dict(entry, for_children=None):
    row = {
        "id": entry.id,
        "class_name": entry.class_name,
        "section": entry.section,
        "subject": entry.subject,
        "chapter": entry.chapter,
        "title": entry.title,
        "description": entry.description,
        "material_type": entry.material_type,
        "file_url": entry.file_url,
        "is_parent_visible": bool(entry.is_parent_visible),
        "sort_order": entry.sort_order,
        "school_id": entry.school_id,
        "created_at": _iso(entry.created_at),
        "updated_at": _iso(entry.updated_at),
    }
    if for_children is not None:
        row["for_children"] = for_children
    return row


def _get_material_or_404(db, school_id, entry_id):
    entry = db.query(StudyMaterialEntry).filter(
        StudyMaterialEntry.id == entry_id,
        StudyMaterialEntry.school_id == school_id,
    ).first()
    if entry is None:
        raise HTTPException(404, "Study material entry not found")
    return entry


@study_material_router.post(
    "", status_code=status.HTTP_201_CREATED,
    summary="Add study material / syllabus entry (staff)")
def create_study_material(
    payload: StudyMaterialCreate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    data = payload.model_dump()
    data["file_url"] = _clean_file_url(data.get("file_url"))
    for key in ("class_name", "subject", "title"):
        data[key] = data[key].strip()
        if not data[key]:
            raise HTTPException(422, f"{key} cannot be blank.")
    for key in ("section", "chapter"):
        if data.get(key):
            data[key] = data[key].strip() or None
    entry = StudyMaterialEntry(
        **data, school_id=_school_id(db, staff),
        created_by_user_id=staff.id,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return _material_dict(entry)


@study_material_router.get(
    "", summary="List study material entries (staff)")
def list_study_material(
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    subject: Optional[str] = None,
    chapter: Optional[str] = None,
    visible_only: bool = False,
    search: Optional[str] = None,
    limit: int = Query(300, ge=1, le=500),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    q = db.query(StudyMaterialEntry).filter(
        StudyMaterialEntry.school_id == _school_id(db, staff))
    if class_name:
        q = q.filter(StudyMaterialEntry.class_name == class_name)
    if section:
        q = q.filter(StudyMaterialEntry.section == section)
    if subject:
        q = q.filter(StudyMaterialEntry.subject == subject)
    if chapter:
        q = q.filter(StudyMaterialEntry.chapter == chapter)
    if visible_only:
        q = q.filter(StudyMaterialEntry.is_parent_visible.is_(True))
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            StudyMaterialEntry.title.ilike(like)
            | StudyMaterialEntry.description.ilike(like)
            | StudyMaterialEntry.chapter.ilike(like)
        )
    rows = q.order_by(
        StudyMaterialEntry.class_name, StudyMaterialEntry.subject,
        StudyMaterialEntry.sort_order, StudyMaterialEntry.id,
    ).limit(limit).all()
    return [_material_dict(r) for r in rows]


@study_material_router.put(
    "/{entry_id}", summary="Edit a study material entry (staff)")
def update_study_material(
    entry_id: int,
    payload: StudyMaterialUpdate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    entry = _get_material_or_404(db, _school_id(db, staff), entry_id)
    data = payload.model_dump(exclude_unset=True)
    if "file_url" in data:
        data["file_url"] = _clean_file_url(data["file_url"])
    for key, value in data.items():
        setattr(entry, key, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(entry)
    return _material_dict(entry)


@study_material_router.delete(
    "/{entry_id}", summary="Delete a study material entry (staff)")
def delete_study_material(
    entry_id: int,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    entry = _get_material_or_404(db, _school_id(db, staff), entry_id)
    db.delete(entry)
    db.commit()
    return {"success": True, "deleted_id": entry_id}


@parent_router.get(
    "/my-study-material",
    summary="Study material for my children's classes (parent/student)")
def parent_study_material(
    class_name: Optional[str] = None,
    subject: Optional[str] = None,
    limit: int = Query(300, ge=1, le=500),
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    school_id = parent.school_id
    child_ids = [
        link.student_id
        for link in db.query(ParentStudentLink).filter(
            ParentStudentLink.parent_account_id == parent.id,
            ParentStudentLink.school_id == school_id,
        ).all()
    ]
    children = db.query(Student).filter(
        Student.id.in_(child_ids), Student.school_id == school_id,
    ).all() if child_ids else []
    if not children:
        return []
    q = db.query(StudyMaterialEntry).filter(
        StudyMaterialEntry.school_id == school_id,
        StudyMaterialEntry.is_parent_visible.is_(True),
        StudyMaterialEntry.class_name.in_(
            sorted({c.class_name for c in children})),
    )
    if class_name:
        q = q.filter(StudyMaterialEntry.class_name == class_name)
    if subject:
        q = q.filter(StudyMaterialEntry.subject == subject)
    rows = q.order_by(
        StudyMaterialEntry.class_name, StudyMaterialEntry.subject,
        StudyMaterialEntry.sort_order, StudyMaterialEntry.id,
    ).limit(limit).all()
    result = []
    for entry in rows:
        matched = [
            c.full_name for c in children
            if c.class_name == entry.class_name
            and (entry.section is None or c.section == entry.section)
        ]
        if matched:
            result.append(_material_dict(entry, for_children=matched))
    return result


# ---------------------------------------------------------------------------
# Staff attendance
# ---------------------------------------------------------------------------

class StaffAttendanceEntry(BaseModel):
    staff_id: int
    status: str = Field(
        pattern="^(Present|Absent|Leave|Late|Half Day)$")
    check_in_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    check_out_time: Optional[str] = Field(None, pattern=TIME_PATTERN)
    remarks: Optional[str] = None


class StaffAttendanceMarkRequest(BaseModel):
    attendance_date: str = Field(..., pattern=DATE_PATTERN)
    entries: List[StaffAttendanceEntry] = Field(..., min_length=1)


def _active_staff(db, school_id):
    return db.query(StaffMember).filter(
        StaffMember.school_id == school_id,
        StaffMember.is_active.is_(True),
    ).order_by(StaffMember.name, StaffMember.id).all()


def _staff_day(db, school_id, attendance_date):
    staff_rows = _active_staff(db, school_id)
    records = {
        r.staff_id: r
        for r in db.query(StaffAttendanceRecord).filter(
            StaffAttendanceRecord.school_id == school_id,
            StaffAttendanceRecord.attendance_date == attendance_date,
        ).all()
    }
    counts = {s: 0 for s in STAFF_STATUSES}
    counts["Unmarked"] = 0
    rows = []
    for member in staff_rows:
        rec = records.get(member.id)
        status_value = rec.status if rec else None
        counts[status_value or "Unmarked"] += 1
        rows.append({
            "staff_id": member.id,
            "name": member.name,
            "designation": member.designation,
            "phone": member.phone,
            "status": status_value,
            "check_in_time": rec.check_in_time if rec else None,
            "check_out_time": rec.check_out_time if rec else None,
            "remarks": rec.remarks if rec else None,
            "marked_by": rec.marked_by if rec else None,
        })
    return {
        "attendance_date": attendance_date,
        "counts": counts,
        "staff": rows,
    }


@staff_attendance_router.get(
    "/day", summary="Staff roster with attendance for a date")
def staff_attendance_day(
    attendance_date: str = Query(..., pattern=DATE_PATTERN),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _valid_date(attendance_date, "attendance_date")
    return _staff_day(db, _school_id(db, staff), attendance_date)


@staff_attendance_router.post(
    "/mark", summary="Mark daily staff attendance (bulk upsert)")
def mark_staff_attendance(
    payload: StaffAttendanceMarkRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    _valid_date(payload.attendance_date, "attendance_date")
    school_id = _school_id(db, staff)
    members = {m.id: m for m in _active_staff(db, school_id)}
    # Validate everything before writing anything.
    for entry in payload.entries:
        if entry.staff_id not in members:
            raise HTTPException(
                404, f"Staff member {entry.staff_id} not found")
    saved = 0
    for entry in payload.entries:
        rec = db.query(StaffAttendanceRecord).filter(
            StaffAttendanceRecord.school_id == school_id,
            StaffAttendanceRecord.staff_id == entry.staff_id,
            StaffAttendanceRecord.attendance_date == payload.attendance_date,
        ).first()
        if rec is None:
            rec = StaffAttendanceRecord(
                school_id=school_id, staff_id=entry.staff_id,
                attendance_date=payload.attendance_date)
            db.add(rec)
        rec.status = entry.status
        rec.check_in_time = entry.check_in_time
        rec.check_out_time = entry.check_out_time
        rec.remarks = entry.remarks
        rec.marked_by = staff.username
        saved += 1
    db.commit()
    return {"saved": saved, **_staff_day(db, school_id, payload.attendance_date)}


@staff_attendance_router.get(
    "/monthly-summary", summary="Monthly staff attendance summary")
def staff_attendance_monthly(
    month: str = Query(..., pattern=MONTH_PATTERN),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _valid_month(month)
    school_id = _school_id(db, staff)
    members = _active_staff(db, school_id)
    records = db.query(StaffAttendanceRecord).filter(
        StaffAttendanceRecord.school_id == school_id,
        StaffAttendanceRecord.attendance_date.like(f"{month}-%"),
    ).all()
    by_staff = defaultdict(lambda: {s: 0 for s in STAFF_STATUSES})
    marked_dates = set()
    for rec in records:
        if rec.status in by_staff[rec.staff_id]:
            by_staff[rec.staff_id][rec.status] += 1
        marked_dates.add(rec.attendance_date)
    rows = []
    for member in members:
        c = by_staff[member.id]
        marked = sum(c.values())
        # Late still attended; Half Day counts as half a day.
        attended = c["Present"] + c["Late"] + 0.5 * c["Half Day"]
        rows.append({
            "staff_id": member.id,
            "name": member.name,
            "designation": member.designation,
            "present": c["Present"],
            "absent": c["Absent"],
            "leave": c["Leave"],
            "late": c["Late"],
            "half_day": c["Half Day"],
            "marked_days": marked,
            "attendance_percentage": (
                round(100.0 * attended / marked, 1) if marked else None),
        })
    return {"month": month, "marked_days": len(marked_dates), "staff": rows}


# ---------------------------------------------------------------------------
# QR attendance
# ---------------------------------------------------------------------------

class QrGenerateRequest(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)


class QrScanRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=200)
    # Defaults to today; explicit date allows correcting a missed day.
    attendance_date: Optional[str] = Field(None, pattern=DATE_PATTERN)


def _new_qr_code(db) -> str:
    for _ in range(20):
        code = "".join(secrets.choice(_QR_ALPHABET) for _ in range(12))
        exists = db.query(StudentQrCode).filter(
            StudentQrCode.code == code).first()
        if exists is None:
            return code
    raise HTTPException(500, "Could not generate a unique QR code")


def _ensure_qr_code(db, school_id, student) -> StudentQrCode:
    row = db.query(StudentQrCode).filter(
        StudentQrCode.school_id == school_id,
        StudentQrCode.student_id == student.id,
    ).first()
    if row is None:
        row = StudentQrCode(
            school_id=school_id, student_id=student.id,
            code=_new_qr_code(db), is_active=True)
        db.add(row)
        db.flush()
    return row


def _qr_dict(student, row):
    return {
        **_student_dict(student),
        "qr_code_id": row.id,
        "code": row.code,
        "display_code": "-".join(
            row.code[i:i + 4] for i in range(0, len(row.code), 4)),
        "payload": row.payload,
        "is_active": bool(row.is_active),
        "issued_at": _iso(row.issued_at),
        "last_scanned_at": _iso(row.last_scanned_at),
        "qr_svg_url": f"/qr-attendance/students/{student.id}/qr.svg",
    }


def _qr_list(db, school_id, class_name, section, create_missing):
    students = _class_students(db, school_id, class_name, section)
    rows = []
    for student in students:
        if create_missing:
            row = _ensure_qr_code(db, school_id, student)
        else:
            row = db.query(StudentQrCode).filter(
                StudentQrCode.school_id == school_id,
                StudentQrCode.student_id == student.id,
            ).first()
            if row is None:
                continue
        rows.append(_qr_dict(student, row))
    if create_missing:
        db.commit()
    return {
        "class_name": class_name,
        "section": section,
        "count": len(rows),
        "students": rows,
    }


@qr_attendance_router.post(
    "/codes/generate",
    summary="Generate (idempotently) QR codes for a class - printable list")
def generate_qr_codes(
    payload: QrGenerateRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    return _qr_list(
        db, _school_id(db, staff), payload.class_name.strip(),
        payload.section, create_missing=True)


@qr_attendance_router.get(
    "/codes", summary="Printable QR list data for a class (existing codes)")
def list_qr_codes(
    class_name: str,
    section: Optional[str] = None,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return _qr_list(
        db, _school_id(db, staff), class_name, section,
        create_missing=False)


@qr_attendance_router.post(
    "/codes/{student_id}/rotate",
    summary="Issue a new QR code for a student (old card stops working)")
def rotate_qr_code(
    student_id: int,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    student = db.query(Student).filter(
        Student.id == student_id, Student.school_id == school_id).first()
    if student is None:
        raise HTTPException(404, "Student not found")
    row = _ensure_qr_code(db, school_id, student)
    row.code = _new_qr_code(db)
    row.is_active = True
    row.issued_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return _qr_dict(student, row)


@qr_attendance_router.get(
    "/students/{student_id}/qr.svg",
    summary="Printable QR code image (SVG) for one student")
def student_qr_svg(
    student_id: int,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    student = db.query(Student).filter(
        Student.id == student_id, Student.school_id == school_id).first()
    if student is None:
        raise HTTPException(404, "Student not found")
    row = db.query(StudentQrCode).filter(
        StudentQrCode.school_id == school_id,
        StudentQrCode.student_id == student.id,
    ).first()
    if row is None:
        raise HTTPException(
            404, "No QR code generated for this student yet")
    try:
        import segno
    except ImportError:
        raise HTTPException(500, "QR generation is not available on this server")
    out = io.BytesIO()
    segno.make(row.payload, error="m").save(
        out, kind="svg", scale=6, border=2)
    return Response(content=out.getvalue(), media_type="image/svg+xml")


def _normalize_scanned_code(raw: str) -> str:
    value = (raw or "").strip()
    if value.upper().startswith(QR_PAYLOAD_PREFIX):
        value = value[len(QR_PAYLOAD_PREFIX):]
    # Manual entry may include the printed grouping dashes / spaces.
    return re.sub(r"[\s\-]+", "", value).upper()


@qr_attendance_router.post(
    "/scan",
    summary="Scan a student QR code -> mark Present today (duplicate-safe)")
def scan_qr_code(
    payload: QrScanRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    attendance_date = payload.attendance_date or date.today().isoformat()
    _valid_date(attendance_date, "attendance_date")
    code = _normalize_scanned_code(payload.code)
    row = db.query(StudentQrCode).filter(
        StudentQrCode.school_id == school_id,
        StudentQrCode.code == code,
    ).first()
    if row is None or not row.is_active:
        raise HTTPException(404, "QR code not recognised for this school")
    student = db.query(Student).filter(
        Student.id == row.student_id,
        Student.school_id == school_id,
    ).first()
    if student is None:
        raise HTTPException(404, "QR code not recognised for this school")
    if student.status != "Active":
        raise HTTPException(
            422, f"{student.full_name} is not an active student")

    rec = db.query(AttendanceRecord).filter(
        AttendanceRecord.school_id == school_id,
        AttendanceRecord.student_id == student.id,
        AttendanceRecord.attendance_date == attendance_date,
    ).first()
    previous_status = rec.status if rec else None
    already_marked = previous_status == "Present"
    if rec is None:
        rec = AttendanceRecord(
            school_id=school_id, student_id=student.id,
            attendance_date=attendance_date)
        db.add(rec)
    if not already_marked:
        rec.class_name = student.class_name
        rec.section = student.section
        rec.status = "Present"
        rec.remarks = "QR scan"
        rec.marked_by = staff.username
    row.last_scanned_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "success": True,
        "already_marked": already_marked,
        "previous_status": previous_status,
        "status": "Present",
        "attendance_date": attendance_date,
        "student": _student_dict(student),
        "message": (
            f"{student.full_name} was already marked Present"
            if already_marked
            else f"{student.full_name} marked Present"),
    }


# ---------------------------------------------------------------------------
# Exam reports: seat plan, exam attendance, tabulation, merit list
# ---------------------------------------------------------------------------

class SeatRoom(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    rows: int = Field(..., ge=1, le=100)
    seats_per_row: int = Field(..., ge=1, le=100)


class SeatPlanCreate(BaseModel):
    exam_term_id: Optional[int] = None
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    exam_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    title: Optional[str] = Field(None, max_length=200)
    rooms: List[SeatRoom] = Field(..., min_length=1, max_length=50)
    # name = alphabetical (default), student_code = admission number order
    order: str = Field("name", pattern="^(name|student_code)$")


def _seat_plan_dict(db, school_id, plan, include_assignments=True):
    row = {
        "id": plan.id,
        "exam_term_id": plan.exam_term_id,
        "class_name": plan.class_name,
        "section": plan.section,
        "exam_date": plan.exam_date,
        "title": plan.title,
        "total_students": plan.total_students,
        "total_capacity": plan.total_capacity,
        "school_id": plan.school_id,
        "created_at": _iso(plan.created_at),
    }
    if include_assignments:
        assignments = db.query(ExamSeatAssignment).filter(
            ExamSeatAssignment.school_id == school_id,
            ExamSeatAssignment.seat_plan_id == plan.id,
        ).order_by(
            ExamSeatAssignment.room_name,
            ExamSeatAssignment.row_number,
            ExamSeatAssignment.seat_number,
        ).all()
        students = {
            s.id: s for s in db.query(Student).filter(
                Student.school_id == school_id,
                Student.id.in_([a.student_id for a in assignments]),
            ).all()
        } if assignments else {}
        rooms = {}
        flat = []
        for a in assignments:
            student = students.get(a.student_id)
            item = {
                "student_id": a.student_id,
                "student_code": student.student_id if student else None,
                "full_name": student.full_name if student else None,
                "class_name": student.class_name if student else plan.class_name,
                "section": student.section if student else plan.section,
                "room_name": a.room_name,
                "row_number": a.row_number,
                "seat_number": a.seat_number,
                "seat_label": f"{a.room_name} R{a.row_number} S{a.seat_number}",
            }
            flat.append(item)
            rooms.setdefault(a.room_name, []).append(item)
        row["assignments"] = flat
        row["rooms"] = [
            {"room_name": name, "students": items}
            for name, items in rooms.items()
        ]
    return row


@exam_reports_router.post(
    "/seat-plans", status_code=status.HTTP_201_CREATED,
    summary="Generate an exam seat plan from class students (rooms/rows)")
def create_seat_plan(
    payload: SeatPlanCreate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    if payload.exam_date:
        _valid_date(payload.exam_date, "exam_date")
    if payload.exam_term_id is not None:
        term = db.query(ExamTerm).filter(
            ExamTerm.id == payload.exam_term_id,
            ExamTerm.school_id == school_id,
        ).first()
        if term is None:
            raise HTTPException(404, "Exam term not found")
    room_names = [r.name.strip() for r in payload.rooms]
    if len(set(room_names)) != len(room_names):
        raise HTTPException(422, "Room names must be unique in a seat plan")
    students = _class_students(
        db, school_id, payload.class_name.strip(), payload.section)
    if payload.order == "student_code":
        students.sort(key=lambda s: (s.student_id or "", s.id))
    if not students:
        raise HTTPException(
            422, "No active students found for this class/section")
    capacity = sum(r.rows * r.seats_per_row for r in payload.rooms)
    if capacity < len(students):
        raise HTTPException(
            422,
            f"Not enough seats: {len(students)} students but rooms "
            f"hold only {capacity}. Add a room or more rows/seats.")

    plan = ExamSeatPlan(
        school_id=school_id,
        exam_term_id=payload.exam_term_id,
        class_name=payload.class_name.strip(),
        section=payload.section,
        exam_date=payload.exam_date,
        title=(payload.title or "").strip() or None,
        total_students=len(students),
        total_capacity=capacity,
        created_by_user_id=staff.id,
    )
    db.add(plan)
    db.flush()
    # Fill room by room, row by row, seat by seat (deterministic).
    index = 0
    for room in payload.rooms:
        for row_number in range(1, room.rows + 1):
            for seat_number in range(1, room.seats_per_row + 1):
                if index >= len(students):
                    break
                db.add(ExamSeatAssignment(
                    school_id=school_id,
                    seat_plan_id=plan.id,
                    student_id=students[index].id,
                    room_name=room.name.strip(),
                    row_number=row_number,
                    seat_number=seat_number,
                ))
                index += 1
    db.commit()
    db.refresh(plan)
    return _seat_plan_dict(db, school_id, plan)


@exam_reports_router.get(
    "/seat-plans", summary="List exam seat plans")
def list_seat_plans(
    class_name: Optional[str] = None,
    exam_term_id: Optional[int] = None,
    limit: int = Query(100, ge=1, le=500),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    q = db.query(ExamSeatPlan).filter(ExamSeatPlan.school_id == school_id)
    if class_name:
        q = q.filter(ExamSeatPlan.class_name == class_name)
    if exam_term_id is not None:
        q = q.filter(ExamSeatPlan.exam_term_id == exam_term_id)
    plans = q.order_by(ExamSeatPlan.id.desc()).limit(limit).all()
    return [
        _seat_plan_dict(db, school_id, p, include_assignments=False)
        for p in plans
    ]


def _get_seat_plan_or_404(db, school_id, plan_id):
    plan = db.query(ExamSeatPlan).filter(
        ExamSeatPlan.id == plan_id,
        ExamSeatPlan.school_id == school_id,
    ).first()
    if plan is None:
        raise HTTPException(404, "Seat plan not found")
    return plan


@exam_reports_router.get(
    "/seat-plans/{plan_id}", summary="One exam seat plan with assignments")
def get_seat_plan(
    plan_id: int,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    plan = _get_seat_plan_or_404(db, school_id, plan_id)
    return _seat_plan_dict(db, school_id, plan)


@exam_reports_router.delete(
    "/seat-plans/{plan_id}", summary="Delete an exam seat plan")
def delete_seat_plan(
    plan_id: int,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    school_id = _school_id(db, staff)
    plan = _get_seat_plan_or_404(db, school_id, plan_id)
    db.query(ExamSeatAssignment).filter(
        ExamSeatAssignment.school_id == school_id,
        ExamSeatAssignment.seat_plan_id == plan.id,
    ).delete(synchronize_session=False)
    db.delete(plan)
    db.commit()
    return {"success": True, "deleted_id": plan_id}


# --- Exam attendance -------------------------------------------------------

class ExamAttendanceEntry(BaseModel):
    student_id: int
    status: str = Field(pattern="^(Present|Absent)$")
    remarks: Optional[str] = None


class ExamAttendanceMarkRequest(BaseModel):
    exam_term_id: int
    exam_subject_id: Optional[int] = None
    subject_name: Optional[str] = Field(None, max_length=120)
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    exam_date: str = Field(..., pattern=DATE_PATTERN)
    entries: List[ExamAttendanceEntry] = Field(..., min_length=1)


def _resolve_exam_paper(db, school_id, exam_term_id, exam_subject_id,
                        subject_name, class_name):
    """Validate term/subject and return (term, subject_or_None, name)."""
    term = db.query(ExamTerm).filter(
        ExamTerm.id == exam_term_id,
        ExamTerm.school_id == school_id,
    ).first()
    if term is None:
        raise HTTPException(404, "Exam term not found")
    subject = None
    if exam_subject_id is not None:
        subject = db.query(ExamSubject).filter(
            ExamSubject.id == exam_subject_id,
            ExamSubject.school_id == school_id,
            ExamSubject.exam_term_id == exam_term_id,
        ).first()
        if subject is None:
            raise HTTPException(404, "Exam subject not found in this term")
        if class_name and subject.class_name != class_name:
            raise HTTPException(
                422, "Exam subject belongs to a different class")
        subject_name = subject.name
    subject_name = (subject_name or "").strip()
    if not subject_name:
        raise HTTPException(
            422, "subject_name or exam_subject_id is required")
    return term, subject, subject_name


def _exam_attendance_roster(db, school_id, exam_term_id, subject_name,
                            exam_date, class_name, section):
    students = _class_students(db, school_id, class_name, section)
    records = {
        r.student_id: r
        for r in db.query(ExamAttendanceRecord).filter(
            ExamAttendanceRecord.school_id == school_id,
            ExamAttendanceRecord.exam_term_id == exam_term_id,
            ExamAttendanceRecord.subject_name == subject_name,
            ExamAttendanceRecord.exam_date == exam_date,
        ).all()
    }
    counts = {"Present": 0, "Absent": 0, "Unmarked": 0}
    rows = []
    for student in students:
        rec = records.get(student.id)
        status_value = rec.status if rec else None
        counts[status_value or "Unmarked"] += 1
        rows.append({
            **_student_dict(student),
            "status": status_value,
            "remarks": rec.remarks if rec else None,
            "marked_by": rec.marked_by if rec else None,
        })
    return {
        "exam_term_id": exam_term_id,
        "subject_name": subject_name,
        "exam_date": exam_date,
        "class_name": class_name,
        "section": section,
        "counts": counts,
        "students": rows,
    }


@exam_reports_router.get(
    "/exam-attendance",
    summary="Exam attendance roster for a term/subject/date")
def exam_attendance_roster(
    exam_term_id: int,
    exam_date: str = Query(..., pattern=DATE_PATTERN),
    class_name: str = Query(..., min_length=1),
    section: Optional[str] = None,
    exam_subject_id: Optional[int] = None,
    subject_name: Optional[str] = None,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _valid_date(exam_date, "exam_date")
    school_id = _school_id(db, staff)
    _, _, name = _resolve_exam_paper(
        db, school_id, exam_term_id, exam_subject_id, subject_name,
        class_name)
    return _exam_attendance_roster(
        db, school_id, exam_term_id, name, exam_date, class_name, section)


@exam_reports_router.post(
    "/exam-attendance/mark",
    summary="Mark exam attendance per term/subject/date (bulk upsert)")
def mark_exam_attendance(
    payload: ExamAttendanceMarkRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    _valid_date(payload.exam_date, "exam_date")
    school_id = _school_id(db, staff)
    _, subject, subject_name = _resolve_exam_paper(
        db, school_id, payload.exam_term_id, payload.exam_subject_id,
        payload.subject_name, payload.class_name.strip())
    students = {
        s.id: s for s in _class_students(
            db, school_id, payload.class_name.strip(), payload.section)
    }
    for entry in payload.entries:
        if entry.student_id not in students:
            raise HTTPException(
                404,
                f"Student {entry.student_id} not found in this class")
    saved = 0
    for entry in payload.entries:
        student = students[entry.student_id]
        rec = db.query(ExamAttendanceRecord).filter(
            ExamAttendanceRecord.school_id == school_id,
            ExamAttendanceRecord.exam_term_id == payload.exam_term_id,
            ExamAttendanceRecord.subject_name == subject_name,
            ExamAttendanceRecord.exam_date == payload.exam_date,
            ExamAttendanceRecord.student_id == entry.student_id,
        ).first()
        if rec is None:
            rec = ExamAttendanceRecord(
                school_id=school_id,
                exam_term_id=payload.exam_term_id,
                subject_name=subject_name,
                exam_date=payload.exam_date,
                student_id=entry.student_id,
            )
            db.add(rec)
        rec.exam_subject_id = subject.id if subject else None
        rec.class_name = student.class_name
        rec.section = student.section
        rec.status = entry.status
        rec.remarks = entry.remarks
        rec.marked_by = staff.username
        saved += 1
    db.commit()
    return {
        "saved": saved,
        **_exam_attendance_roster(
            db, school_id, payload.exam_term_id, subject_name,
            payload.exam_date, payload.class_name.strip(), payload.section),
    }


# --- Tabulation sheet + merit list -----------------------------------------

def _tabulation(db, school_id, exam_term_id, class_name, section=None):
    """Computed from exam_subjects + exam_marks (Phase 4B models).

    Subjects with no section apply to every section; a section-specific
    subject only counts for that section. Absent / unmarked papers count
    as 0 obtained and fail that subject (same rule as class results).
    """
    term = db.query(ExamTerm).filter(
        ExamTerm.id == exam_term_id,
        ExamTerm.school_id == school_id,
    ).first()
    if term is None:
        raise HTTPException(404, "Exam term not found")
    subjects = [
        s for s in db.query(ExamSubject).filter(
            ExamSubject.school_id == school_id,
            ExamSubject.exam_term_id == exam_term_id,
            ExamSubject.class_name == class_name,
        ).order_by(ExamSubject.id).all()
        if not section or s.section is None or s.section == section
    ]
    students = _class_students(db, school_id, class_name, section)
    marks = {}
    if subjects and students:
        for mark in db.query(ExamMark).filter(
            ExamMark.school_id == school_id,
            ExamMark.exam_subject_id.in_([s.id for s in subjects]),
            ExamMark.student_id.in_([s.id for s in students]),
        ).all():
            marks[(mark.exam_subject_id, mark.student_id)] = mark

    rows = []
    for student in students:
        subject_rows, obtained, total, passed_all = [], 0.0, 0.0, True
        for subject in subjects:
            mark = marks.get((subject.id, student.id))
            got = None if (mark is None or mark.is_absent) \
                else mark.marks_obtained
            passed = bool(got is not None and got >= subject.pass_marks)
            if not passed:
                passed_all = False
            if got is not None:
                obtained += got
            total += subject.total_marks
            subject_rows.append({
                "subject_id": subject.id,
                "subject": subject.name,
                "total_marks": subject.total_marks,
                "pass_marks": subject.pass_marks,
                "marks_obtained": got,
                "is_absent": bool(mark.is_absent) if mark else False,
                "passed": passed,
                "grade": grade_for(100.0 * got / subject.total_marks)
                         if got is not None and subject.total_marks else None,
            })
        percentage = round(100.0 * obtained / total, 2) if total else 0.0
        rows.append({
            **_student_dict(student),
            "subjects": subject_rows,
            "obtained_marks": obtained,
            "total_marks": total,
            "percentage": percentage,
            "grade": grade_for(percentage),
            "result": "Pass" if passed_all and subjects else "Fail",
        })
    # Rank: percentage desc, then obtained desc, then name. Equal
    # percentage shares a position (competition ranking: 1, 1, 3).
    rows.sort(key=lambda r: (-r["percentage"], -r["obtained_marks"],
                             r["full_name"]))
    position, last_pct = 0, None
    for i, row in enumerate(rows, start=1):
        if row["percentage"] != last_pct:
            position, last_pct = i, row["percentage"]
        row["position"] = position

    percentages = [r["percentage"] for r in rows]
    summary = {
        "total_students": len(rows),
        "pass_count": sum(1 for r in rows if r["result"] == "Pass"),
        "fail_count": sum(1 for r in rows if r["result"] != "Pass"),
        "average_percentage": (
            round(sum(percentages) / len(percentages), 2)
            if percentages else None),
        "highest_percentage": max(percentages) if percentages else None,
        "lowest_percentage": min(percentages) if percentages else None,
    }
    return {
        "exam_term": {
            "id": term.id, "name": term.name,
            "academic_year": term.academic_year,
        },
        "class_name": class_name,
        "section": section,
        "subjects": [
            {"id": s.id, "name": s.name, "section": s.section,
             "total_marks": s.total_marks, "pass_marks": s.pass_marks}
            for s in subjects
        ],
        "summary": summary,
        "students": rows,
    }


@exam_reports_router.get(
    "/tabulation",
    summary="Tabulation sheet computed from exam marks")
def tabulation_sheet(
    exam_term_id: int,
    class_name: str = Query(..., min_length=1),
    section: Optional[str] = None,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return _tabulation(
        db, _school_id(db, staff), exam_term_id, class_name, section)


@exam_reports_router.get(
    "/merit-list",
    summary="Merit list (ranked) computed from exam marks")
def merit_list(
    exam_term_id: int,
    class_name: str = Query(..., min_length=1),
    section: Optional[str] = None,
    limit: int = Query(10, ge=1, le=500),
    pass_only: bool = False,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    sheet = _tabulation(
        db, _school_id(db, staff), exam_term_id, class_name, section)
    ranked = sheet["students"]  # already in merit order with positions
    if pass_only:
        ranked = [r for r in ranked if r["result"] == "Pass"]
    return {
        "exam_term": sheet["exam_term"],
        "class_name": class_name,
        "section": section,
        "pass_only": pass_only,
        "total_students": sheet["summary"]["total_students"],
        "merit": ranked[:limit],
    }


# ---------------------------------------------------------------------------
# Aggregator: mount this single router in api.py (prefix /api/v1 comes
# from main.py), OR mount the five sub-routers with their prefixes.
# Do not mount both.
# ---------------------------------------------------------------------------

router = APIRouter()
router.include_router(
    study_material_router, prefix="/study-material",
    tags=["Study Material (Phase 6B)"])
router.include_router(
    staff_attendance_router, prefix="/staff-attendance",
    tags=["Staff Attendance (Phase 6B)"])
router.include_router(
    qr_attendance_router, prefix="/qr-attendance",
    tags=["QR Attendance (Phase 6B)"])
router.include_router(
    exam_reports_router, prefix="/exam-reports",
    tags=["Exam Reports (Phase 6B)"])
router.include_router(
    parent_router, prefix="/parent-portal",
    tags=["Parent Study Material (Phase 6B)"])
