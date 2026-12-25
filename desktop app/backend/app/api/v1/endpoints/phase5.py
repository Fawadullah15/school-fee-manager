"""Phase 5: homework diary + leave application endpoints.

Three routers, mounted in api.py:
* homework_router      -> /homework            (staff CRUD)
* leave_router         -> /leave-applications  (staff list + admin decision)
* parent_router        -> /parent-portal       (parent homework + leave)
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (
    get_current_active_user,
    require_admin,
    require_cashier_or_admin,
)
from backend.app.core.parent_auth import get_current_parent
from backend.app.db.session import get_db
from backend.app.models.parent_portal import ParentAccount
from backend.app.models.user import User
from backend.app.schemas.phase5 import (
    HomeworkCreate,
    HomeworkResponse,
    HomeworkUpdate,
    LeaveApplyRequest,
    LeaveDecisionRequest,
    LeaveResponse,
)
from backend.app.services import phase5_service as svc
from backend.app.services import role_flow_service as flow
from backend.app.models.phase5 import HomeworkEntry, LeaveApplication
from backend.app.services.audit_service import audit_service

homework_router = APIRouter()
leave_router = APIRouter()
parent_router = APIRouter()


# ---------------------------------------------------------------------------
# Staff: homework diary CRUD
# ---------------------------------------------------------------------------

@homework_router.post("", response_model=HomeworkResponse,
                      status_code=status.HTTP_201_CREATED,
                      summary="Add a homework diary entry (staff)")
def create_homework(
    payload: HomeworkCreate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.create_homework(db, staff, payload)
    _entry = db.query(HomeworkEntry).filter(HomeworkEntry.id == result.id).first()
    if _entry is not None:
        flow.safe(flow.on_homework_assigned, db, staff.school_id or 1, _entry)
    audit_service.log_event(
        db=db, action="HOMEWORK_CREATE", module="HOMEWORK",
        username=staff.username, user_id=staff.id,
        details=f"Homework added for {result.class_name}"
                f"{' ' + result.section if result.section else ''} "
                f"({result.subject}, {result.homework_date}).",
        entity_type="homework_entry", entity_id=result.id,
    )
    return result


@homework_router.get("", response_model=List[HomeworkResponse],
                     summary="List homework diary entries (staff)")
def list_homework(
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    subject: Optional[str] = None,
    homework_date: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    published_only: bool = False,
    limit: int = Query(200, ge=1, le=500),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.list_homework_staff(
        db, class_name=class_name, section=section, subject=subject,
        homework_date=homework_date, date_from=date_from, date_to=date_to,
        published_only=published_only, limit=limit,
    )


@homework_router.put("/{entry_id}", response_model=HomeworkResponse,
                     summary="Edit a homework diary entry (staff)")
def update_homework(
    entry_id: int,
    payload: HomeworkUpdate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.update_homework(db, entry_id, payload)
    audit_service.log_event(
        db=db, action="HOMEWORK_UPDATE", module="HOMEWORK",
        username=staff.username, user_id=staff.id,
        details=f"Homework entry #{entry_id} updated "
                f"({result.class_name}, {result.subject}).",
        entity_type="homework_entry", entity_id=result.id,
    )
    return result


@homework_router.delete("/{entry_id}",
                        summary="Delete a homework diary entry (staff)")
def delete_homework(
    entry_id: int,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.delete_homework(db, entry_id)
    audit_service.log_event(
        db=db, action="HOMEWORK_DELETE", module="HOMEWORK",
        username=staff.username, user_id=staff.id,
        details=f"Homework entry #{entry_id} deleted.",
        entity_type="homework_entry", entity_id=entry_id,
    )
    return result


# ---------------------------------------------------------------------------
# Staff/admin: leave applications
# ---------------------------------------------------------------------------

@leave_router.get("", response_model=List[LeaveResponse],
                  summary="List leave applications (staff)")
def list_leave(
    status_filter: Optional[str] = Query(None, alias="status"),
    class_name: Optional[str] = None,
    limit: int = Query(200, ge=1, le=500),
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    return svc.list_leave_staff(
        db, status_filter=status_filter, class_name=class_name, limit=limit
    )


@leave_router.post("/{application_id}/decision", response_model=LeaveResponse,
                   summary="Approve or reject a leave application (Administrator)")
def decide_leave(
    application_id: int,
    payload: LeaveDecisionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = svc.decide_leave(db, admin, application_id, payload)
    _app = db.query(LeaveApplication).filter(
        LeaveApplication.id == application_id).first()
    if _app is not None:
        flow.safe(flow.on_leave_decided, db, admin.school_id or 1, _app)
    audit_service.log_event(
        db=db, action=f"LEAVE_{result.status.upper()}", module="LEAVE",
        username=admin.username, user_id=admin.id,
        details=f"Leave application #{application_id} for "
                f"{result.student_name} ({result.start_date} to "
                f"{result.end_date}) {result.status.lower()}"
                + (f"; {result.attendance_days_marked} attendance "
                   "day(s) marked Leave."
                   if result.attendance_days_marked else "."),
        entity_type="leave_application", entity_id=result.id,
    )
    return result


# ---------------------------------------------------------------------------
# Parent side (mounted under /parent-portal)
# ---------------------------------------------------------------------------

@parent_router.get("/my-homework", response_model=List[HomeworkResponse],
                   summary="Homework for my children's classes")
def parent_homework(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    return svc.homework_for_parent(
        db, parent, date_from=date_from, date_to=date_to, limit=limit
    )


@parent_router.post("/leave-applications", response_model=LeaveResponse,
                    status_code=status.HTTP_201_CREATED,
                    summary="Apply for leave for my child")
def parent_apply_leave(
    payload: LeaveApplyRequest,
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    result = svc.apply_leave(db, parent, payload)
    _app = db.query(LeaveApplication).filter(
        LeaveApplication.id == result.id).first()
    if _app is not None:
        flow.safe(flow.on_leave_applied, db, parent.school_id, _app)
    return result


@parent_router.get("/leave-applications", response_model=List[LeaveResponse],
                   summary="My leave applications and their status")
def parent_leave_list(
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    return svc.leave_for_parent(db, parent)


@parent_router.post("/leave-applications/{application_id}/cancel",
                    response_model=LeaveResponse,
                    summary="Cancel my pending leave application")
def parent_cancel_leave(
    application_id: int,
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    return svc.cancel_leave(db, parent, application_id)
