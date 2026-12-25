"""Phase 5: homework diary + leave applications business logic.

Isolation rules, on top of the Phase 3 session tenancy filter:
* Staff homework/leave queries run inside the staff member's school
  tenant, so another school's rows are invisible (detail lookups 404).
* Parents only see published homework for a linked child's class (and
  section, when the entry names one), and can only apply for / view /
  cancel leave for their own linked children (unlinked child -> 404).

Approved-leave attendance behaviour: on approval, every date in the
leave range gets an AttendanceRecord with status "Leave" for that
student — created when missing, updated when a row already exists
(approved leave is authoritative over an earlier Present/Absent mark).
The remark records the application id, and the response reports how
many days were marked. Rejecting or cancelling never touches
attendance. Leave ranges are capped at 60 days.
"""
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import AttendanceRecord
from backend.app.models.parent_portal import ParentAccount, ParentStudentLink
from backend.app.models.phase5 import HomeworkEntry, LeaveApplication
from backend.app.models.student import Student
from backend.app.schemas.phase5 import HomeworkResponse, LeaveResponse

MAX_LEAVE_DAYS = 60


def _parse_date(value: str, field: str) -> date:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{field} must be a valid date (YYYY-MM-DD).",
        )


def _linked_students(db: Session, parent: ParentAccount) -> List[Student]:
    links = (
        db.query(ParentStudentLink)
        .filter(ParentStudentLink.parent_account_id == parent.id)
        .all()
    )
    students = []
    for link in links:
        student = db.query(Student).filter(Student.id == link.student_id).first()
        if student is not None:
            students.append(student)
    return students


# ---------------------------------------------------------------------------
# Homework diary (staff)
# ---------------------------------------------------------------------------

def homework_response(
    entry: HomeworkEntry, for_children: Optional[List[str]] = None
) -> HomeworkResponse:
    return HomeworkResponse(
        id=entry.id,
        class_name=entry.class_name,
        section=entry.section,
        subject=entry.subject,
        title=entry.title,
        description=entry.description,
        homework_date=entry.homework_date,
        due_date=entry.due_date,
        is_published=entry.is_published,
        school_id=entry.school_id,
        created_at=entry.created_at.isoformat() if entry.created_at else None,
        updated_at=entry.updated_at.isoformat() if entry.updated_at else None,
        for_children=for_children or [],
    )


def _clean_homework_fields(data: dict) -> dict:
    for field in ("class_name", "subject", "title", "description"):
        if data.get(field) is not None:
            data[field] = data[field].strip()
    if "section" in data:
        data["section"] = (data["section"] or "").strip() or None
    if data.get("title") == "":
        data["title"] = None
    if data.get("homework_date"):
        _parse_date(data["homework_date"], "homework_date")
    if data.get("due_date"):
        _parse_date(data["due_date"], "due_date")
    return data


def create_homework(db: Session, staff, payload) -> HomeworkResponse:
    data = _clean_homework_fields(payload.model_dump())
    if data.get("due_date") and data["due_date"] < data["homework_date"]:
        raise HTTPException(422, "due_date cannot be before homework_date.")
    entry = HomeworkEntry(
        school_id=active_tenant(db) or getattr(staff, "school_id", None) or 1,
        created_by_user_id=getattr(staff, "id", None),
        **data,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return homework_response(entry)


def list_homework_staff(
    db: Session,
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    subject: Optional[str] = None,
    homework_date: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    published_only: bool = False,
    limit: int = 200,
) -> List[HomeworkResponse]:
    query = db.query(HomeworkEntry)
    if class_name:
        query = query.filter(HomeworkEntry.class_name == class_name)
    if section:
        query = query.filter(HomeworkEntry.section == section)
    if subject:
        query = query.filter(HomeworkEntry.subject == subject)
    if homework_date:
        query = query.filter(HomeworkEntry.homework_date == homework_date)
    if date_from:
        query = query.filter(HomeworkEntry.homework_date >= date_from)
    if date_to:
        query = query.filter(HomeworkEntry.homework_date <= date_to)
    if published_only:
        query = query.filter(HomeworkEntry.is_published.is_(True))
    entries = (
        query.order_by(
            HomeworkEntry.homework_date.desc(), HomeworkEntry.id.desc()
        )
        .limit(max(1, min(limit, 500)))
        .all()
    )
    return [homework_response(e) for e in entries]


def _get_homework_or_404(db: Session, entry_id: int) -> HomeworkEntry:
    entry = (
        db.query(HomeworkEntry).filter(HomeworkEntry.id == entry_id).first()
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Homework entry not found in this school.",
        )
    return entry


def update_homework(db: Session, entry_id: int, payload) -> HomeworkResponse:
    entry = _get_homework_or_404(db, entry_id)
    data = _clean_homework_fields(payload.model_dump(exclude_unset=True))
    _hw = data.get("homework_date", entry.homework_date)
    _due = data.get("due_date", entry.due_date)
    if _due and _hw and _due < _hw:
        raise HTTPException(422, "due_date cannot be before homework_date.")
    for field, value in data.items():
        setattr(entry, field, value)
    db.commit()
    db.refresh(entry)
    return homework_response(entry)


def delete_homework(db: Session, entry_id: int) -> dict:
    entry = _get_homework_or_404(db, entry_id)
    db.delete(entry)
    db.commit()
    return {"success": True, "message": "Homework entry deleted."}


def homework_for_parent(
    db: Session,
    parent: ParentAccount,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = 100,
) -> List[HomeworkResponse]:
    """Published homework for the parent's linked children's classes.

    An entry matches a child when the class matches and the entry either
    names no section (all sections) or the child's own section.
    """
    children = _linked_students(db, parent)
    if not children:
        return []
    child_classes = {c.class_name for c in children}
    query = db.query(HomeworkEntry).filter(
        HomeworkEntry.is_published.is_(True),
        HomeworkEntry.class_name.in_(child_classes),
    )
    if date_from:
        query = query.filter(HomeworkEntry.homework_date >= date_from)
    if date_to:
        query = query.filter(HomeworkEntry.homework_date <= date_to)
    entries = (
        query.order_by(
            HomeworkEntry.homework_date.desc(), HomeworkEntry.id.desc()
        )
        .limit(max(1, min(limit, 500)))
        .all()
    )
    visible = []
    for entry in entries:
        matched = [
            c.full_name
            for c in children
            if c.class_name == entry.class_name
            and (entry.section is None or entry.section == c.section)
        ]
        if matched:
            visible.append(homework_response(entry, for_children=matched))
    return visible


# ---------------------------------------------------------------------------
# Leave applications
# ---------------------------------------------------------------------------

def leave_response(
    db: Session,
    application: LeaveApplication,
    attendance_days_marked: Optional[int] = None,
) -> LeaveResponse:
    student = (
        db.query(Student)
        .filter(Student.id == application.student_id)
        .first()
    )
    parent = (
        db.query(ParentAccount)
        .filter(ParentAccount.id == application.parent_account_id)
        .first()
    )
    return LeaveResponse(
        id=application.id,
        student_id=application.student_id,
        student_name=student.full_name if student else "",
        student_code=student.student_id if student else "",
        class_name=student.class_name if student else "",
        section=student.section if student else None,
        parent_account_id=application.parent_account_id,
        parent_name=parent.name if parent else "",
        start_date=application.start_date,
        end_date=application.end_date,
        reason=application.reason,
        status=application.status,
        admin_note=application.admin_note,
        reviewed_at=(
            application.reviewed_at.isoformat()
            if application.reviewed_at
            else None
        ),
        school_id=application.school_id,
        created_at=(
            application.created_at.isoformat()
            if application.created_at
            else None
        ),
        attendance_days_marked=attendance_days_marked,
    )


def apply_leave(db: Session, parent: ParentAccount, payload) -> LeaveResponse:
    linked_ids = {s.id for s in _linked_students(db, parent)}
    if payload.student_id not in linked_ids:
        # Unlinked child (same or other school): reveal nothing.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Child not found for this parent account.",
        )
    start = _parse_date(payload.start_date, "start_date")
    end = _parse_date(payload.end_date, "end_date")
    if end < start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="End date cannot be before the start date.",
        )
    if (end - start).days + 1 > MAX_LEAVE_DAYS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Leave cannot be longer than {MAX_LEAVE_DAYS} days. "
            "Please contact the school office.",
        )
    overlap = (
        db.query(LeaveApplication)
        .filter(LeaveApplication.school_id == parent.school_id,
                LeaveApplication.student_id == payload.student_id,
                LeaveApplication.status.in_(("Pending", "Approved")),
                LeaveApplication.start_date <= end.isoformat(),
                LeaveApplication.end_date >= start.isoformat())
        .first())
    if overlap is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A leave application already covers these dates.")
    reason = (payload.reason or "").strip()
    if not reason:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please write the reason for the leave.",
        )
    application = LeaveApplication(
        school_id=parent.school_id,
        parent_account_id=parent.id,
        student_id=payload.student_id,
        start_date=start.isoformat(),
        end_date=end.isoformat(),
        reason=reason,
        status="Pending",
    )
    db.add(application)
    db.commit()
    db.refresh(application)
    return leave_response(db, application)


def leave_for_parent(
    db: Session, parent: ParentAccount
) -> List[LeaveResponse]:
    applications = (
        db.query(LeaveApplication)
        .filter(LeaveApplication.parent_account_id == parent.id)
        .order_by(LeaveApplication.id.desc())
        .all()
    )
    return [leave_response(db, a) for a in applications]


def cancel_leave(
    db: Session, parent: ParentAccount, application_id: int
) -> LeaveResponse:
    application = (
        db.query(LeaveApplication)
        .filter(
            LeaveApplication.id == application_id,
            LeaveApplication.parent_account_id == parent.id,
        )
        .first()
    )
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Leave application not found for this parent account.",
        )
    if application.status != "Pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only a pending leave application can be cancelled.",
        )
    application.status = "Cancelled"
    db.commit()
    db.refresh(application)
    return leave_response(db, application)


def list_leave_staff(
    db: Session,
    status_filter: Optional[str] = None,
    class_name: Optional[str] = None,
    limit: int = 200,
) -> List[LeaveResponse]:
    query = db.query(LeaveApplication)
    if status_filter:
        query = query.filter(LeaveApplication.status == status_filter)
    applications = (
        query.order_by(LeaveApplication.id.desc())
        .limit(max(1, min(limit, 500)))
        .all()
    )
    responses = [leave_response(db, a) for a in applications]
    if class_name:
        responses = [r for r in responses if r.class_name == class_name]
    return responses


def _mark_attendance_leave(
    db: Session, application: LeaveApplication, reviewed_by: Optional[str]
) -> int:
    """Mark Leave in attendance for every date in the approved range."""
    student = (
        db.query(Student)
        .filter(Student.id == application.student_id)
        .first()
    )
    if student is None:
        return 0
    start = date.fromisoformat(application.start_date)
    end = date.fromisoformat(application.end_date)
    marked = 0
    current = start
    while current <= end:
        day = current.isoformat()
        record = (
            db.query(AttendanceRecord)
            .filter(
                AttendanceRecord.student_id == student.id,
                AttendanceRecord.attendance_date == day,
            )
            .first()
        )
        if record is None:
            record = AttendanceRecord(
                school_id=application.school_id,
                student_id=student.id,
                attendance_date=day,
            )
            db.add(record)
        record.class_name = student.class_name
        record.section = student.section
        record.status = "Leave"
        record.remarks = f"Approved leave (application #{application.id})"
        record.marked_by = reviewed_by
        marked += 1
        current += timedelta(days=1)
    return marked


def decide_leave(
    db: Session, admin, application_id: int, payload
) -> LeaveResponse:
    application = (
        db.query(LeaveApplication)
        .filter(LeaveApplication.id == application_id)
        .first()
    )
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Leave application not found in this school.",
        )
    if application.status != "Pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This leave application is already {application.status}.",
        )
    application.status = payload.decision
    application.admin_note = (payload.admin_note or "").strip() or None
    application.reviewed_by_user_id = getattr(admin, "id", None)
    application.reviewed_at = datetime.now(timezone.utc)
    marked = None
    if payload.decision == "Approved":
        marked = _mark_attendance_leave(
            db, application, getattr(admin, "username", None)
        )
    db.commit()
    db.refresh(application)
    return leave_response(db, application, attendance_days_marked=marked)
