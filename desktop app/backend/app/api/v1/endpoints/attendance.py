from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.attendance_exams import AttendanceMarkRequest
from backend.app.services import attendance_exam_service as svc
from backend.app.services import role_flow_service as flow

router = APIRouter()


@router.get("/day", summary="Class roster with attendance for a date")
def day(class_name: str, attendance_date: str,
        section: Optional[str] = None, db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)):
    return svc.day_roster(db, class_name, attendance_date, section)


@router.post("/mark", summary="Mark daily attendance for a class (bulk upsert)")
def mark(payload: AttendanceMarkRequest, db: Session = Depends(get_db),
         current_user: User = Depends(require_cashier_or_admin)):
    result = svc.mark_attendance(db, payload, marked_by=current_user.username)
    flow.safe(flow.on_attendance_marked, db, current_user.school_id or 1,
              payload.attendance_date,
              [(e.student_id, e.status) for e in payload.entries])
    return result


@router.get("/monthly-summary", summary="Monthly attendance summary per student")
def monthly(class_name: str, month: str = Query(pattern=r"^\d{4}-\d{2}$"),
            section: Optional[str] = None, db: Session = Depends(get_db),
            current_user: User = Depends(get_current_user)):
    return svc.monthly_summary(db, class_name, month, section)


@router.get("/absent", summary="Absent students with WhatsApp follow-up links")
def absent(attendance_date: str, class_name: Optional[str] = None,
           db: Session = Depends(get_db),
           current_user: User = Depends(get_current_user)):
    return svc.absent_list(db, attendance_date, class_name)
