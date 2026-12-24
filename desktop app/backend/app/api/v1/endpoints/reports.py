from typing import Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user
from backend.app.models.user import User
from backend.app.schemas.reports import (
    FinancialReportsResponse,
    StudentPaymentHistoryResponse,
)
from backend.app.services.reports_service import reports_service

router = APIRouter()


@router.get(
    "/financial",
    response_model=FinancialReportsResponse,
    summary="Consolidated Financial & Fee Collection Reports",
    description="Calculate aggregated collection metrics, timeline charts, and class distributions for a specified date range.",
)
def get_financial_reports(
    preset: Optional[str] = Query("this_month", description="Preset: today, this_week, this_month, last_month, this_year, custom"),
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD) for custom range"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD) for custom range"),
    class_name: Optional[str] = Query(None, description="Filter by class name"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FinancialReportsResponse:
    return reports_service.get_financial_reports(
        db=db,
        preset=preset,
        date_from=date_from,
        date_to=date_to,
        class_name=class_name,
    )


@router.get(
    "/student-payments",
    response_model=StudentPaymentHistoryResponse,
    summary="Student Payment History Ledger Report",
    description="Detailed, paginated student payment transaction ledger for auditing and export.",
)
@router.get(
    "/student-history",
    response_model=StudentPaymentHistoryResponse,
    include_in_schema=False,
)
def get_student_payment_history(
    search: Optional[str] = Query(None, description="Search across student name, student ID, or receipt #"),
    class_name: Optional[str] = Query(None, description="Filter by student class"),
    date_from: Optional[str] = Query(None, description="Payment date from (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="Payment date to (YYYY-MM-DD)"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=200, description="Items per page"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentPaymentHistoryResponse:

    return reports_service.get_student_payment_history(
        db=db,
        search=search,
        class_name=class_name,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )



@router.get("/month-comparison", summary="Expected vs collected by billing month")
def get_month_comparison(
    months: int = Query(6, ge=1, le=24),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return reports_service.get_month_comparison(db=db, months=months)


@router.get("/class-collection", summary="Per-class expected vs collected for a month")
def get_class_collection(
    month: Optional[int] = Query(None, ge=1, le=12),
    year: Optional[int] = Query(None, ge=2000, le=2100),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from datetime import date as _date
    today = _date.today()
    return reports_service.get_class_collection(
        db=db, month=month or today.month, year=year or today.year
    )


@router.get("/daily-cash-summary", summary="Daily collection totals by payment method")
def get_daily_cash_summary(
    date: Optional[str] = Query(None, description="YYYY-MM-DD (default today)"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return reports_service.get_daily_cash_summary(db=db, date_str=date)
