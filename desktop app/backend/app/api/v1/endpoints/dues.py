from typing import Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user
from backend.app.models.user import User
from backend.app.schemas.dues import (
    DuesSummaryResponse,
    StudentDuesListResponse,
    ClassDuesSummaryResponse,
    StudentDuesDetailResponse,
)
from backend.app.services.dues_service import dues_service

router = APIRouter()


@router.get(
    "/summary",
    response_model=DuesSummaryResponse,
    summary="Get high-level outstanding dues metrics and aging distribution",
    description="Returns total outstanding dues, students with dues count, aging distribution, and reconciliation integrity.",
)
def get_dues_summary(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DuesSummaryResponse:
    return dues_service.get_dues_summary(db=db)


@router.get(
    "/students",
    response_model=StudentDuesListResponse,
    summary="Get paginated list of students with outstanding balances",
    description="Supports search by student name/ID/father/phone, class filter, aging bracket filter, and sorting.",
)
def get_student_dues(
    search: Optional[str] = Query(None, description="Search term for student name, ID, father, phone"),
    class_name: Optional[str] = Query(None, description="Filter by class"),
    aging_bracket: Optional[str] = Query(None, description="Filter by aging bracket: Current, 1–30 Days, 31–60 Days, 61–90 Days, 90+ Days"),
    status: Optional[str] = Query(None, description="Filter by student status: Active, Inactive, All"),
    sort_by: str = Query("highest_outstanding", description="Sort order: highest_outstanding, lowest_outstanding, oldest_due, name"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=200, description="Items per page (max 200)"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentDuesListResponse:
    return dues_service.get_student_dues(
        db=db,
        search=search,
        class_name=class_name,
        aging_bracket=aging_bracket,
        status=status,
        sort_by=sort_by,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/classes",
    response_model=ClassDuesSummaryResponse,
    summary="Get class-by-class aggregated dues and collection report",
    description="Aggregates student count, total charges, total paid, and total outstanding dues per class.",
)
def get_class_dues_summary(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ClassDuesSummaryResponse:
    return dues_service.get_class_dues_summary(db=db)


@router.get(
    "/students/{student_id}",
    response_model=StudentDuesDetailResponse,
    summary="Get detailed itemized unpaid vouchers for a single student",
    description="Returns student profile summary and all unpaid billing periods with overdue aging details.",
)
def get_student_dues_detail(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentDuesDetailResponse:
    return dues_service.get_student_dues_detail(db=db, student_id=student_id)

