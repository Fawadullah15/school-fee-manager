from typing import Optional
from fastapi import APIRouter, Depends, Query, status, Response
from fastapi.responses import Response
from sqlalchemy.orm import Session
from backend.app.db.session import get_db

from backend.app.schemas.audit import AuditLogListResponse
from backend.app.services.audit_service import audit_service
from backend.app.core.auth_deps import get_current_user_optional
from backend.app.models.user import User

router = APIRouter()


@router.get(
    "/logs",
    response_model=AuditLogListResponse,
    summary="Get paginated append-only security and activity audit logs",
)
def get_audit_logs(
    module: Optional[str] = Query(None, description="Filter by module: STUDENTS, FEES, PAYMENTS, EXPENSES, PROMOTION, VOUCHERS, RECEIPTS, REPORTS, SETTINGS, BACKUP, DATA, AUTH, SYSTEM"),
    action: Optional[str] = Query(None, description="Filter by action name"),
    username: Optional[str] = Query(None, description="Filter by username"),
    status: Optional[str] = Query(None, description="Filter by status: SUCCESS, FAILED, WARNING"),
    student_id: Optional[int] = Query(None, description="Filter by student ID"),
    student_name: Optional[str] = Query(None, description="Filter by student name"),
    class_name: Optional[str] = Query(None, description="Filter by class name"),
    date_range: Optional[str] = Query(None, description="Filter by date range: today, yesterday, this_week, this_month, custom"),
    start_date: Optional[str] = Query(None, description="Custom start date (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="Custom end date (YYYY-MM-DD)"),
    search: Optional[str] = Query(None, description="Search term across users, descriptions, students, IDs"),
    sort_order: str = Query("desc", description="Sort order: desc (newest first) or asc (oldest first)"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
) -> AuditLogListResponse:
    return audit_service.get_logs(
        db=db,
        module=module,
        action=action,
        username=username,
        status=status,
        student_id=student_id,
        student_name=student_name,
        class_name=class_name,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        search=search,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/export/csv",
    summary="Export filtered audit logs to CSV",
)
def export_audit_logs_csv(
    module: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    username: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    student_id: Optional[int] = Query(None),
    student_name: Optional[str] = Query(None),
    class_name: Optional[str] = Query(None),
    date_range: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort_order: str = Query("desc"),
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    csv_data = audit_service.export_logs_csv(
        db=db,
        module=module,
        action=action,
        username=username,
        status=status,
        student_id=student_id,
        student_name=student_name,
        class_name=class_name,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        search=search,
        sort_order=sort_order,
    )
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="activity_log.csv"'},
    )

