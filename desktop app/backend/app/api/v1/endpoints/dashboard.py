from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user
from backend.app.models.user import User
from backend.app.schemas.dashboard import (
    DashboardSummaryResponse,
    FeeStatusBreakdown,
    RecentPaymentItem,
    FeeCollectionDashboardMetrics,
    FeeCollectionDrilldownResponse,
    GlobalSearchResponse,
)


from backend.app.services.dashboard_service import dashboard_service

router = APIRouter()


@router.get(
    "/summary",
    response_model=DashboardSummaryResponse,
    summary="Get Dashboard Summary & Metrics",
    description="Returns high-level metric cards, fee collection summary for the given period, fee status distribution, and recent payments.",
)
def get_dashboard_summary(
    period: str = Query(
        "this_month",
        description="Filter period: today, this_week, this_month, this_year, all_time",
    ),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    return dashboard_service.get_summary(db=db, period=period)


@router.get(
    "/fee-status",
    response_model=FeeStatusBreakdown,
    summary="Get Fee Status Breakdown",
    description="Returns current collection distribution (Paid vs Partial vs Unpaid percentages).",
)
def get_fee_status(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FeeStatusBreakdown:
    summary = dashboard_service.get_summary(db=db)
    return summary.fee_status


@router.get(
    "/recent-payments",
    response_model=List[RecentPaymentItem],
    summary="Get Recent Payments",
    description="Returns the most recent payment transactions recorded in the system.",
)
def get_recent_payments(
    limit: int = Query(5, ge=1, le=50, description="Max payment records to return"),
    demo: bool = Query(False, description="Set to true for preview data"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[RecentPaymentItem]:

    summary = dashboard_service.get_summary(db=db, demo=demo)
    return summary.recent_payments[:limit]


@router.get(
    "/fee-collection",
    response_model=FeeCollectionDashboardMetrics,
    summary="Get Fee Collection Dashboard Metrics",
    description="Returns financial summary (Expected, Collected, Remaining, Penalties, Concessions, Expenses, Net Revenue) and student status counts for Fee Submission page.",
)
def get_fee_collection_metrics(
    year: Optional[int] = Query(None, description="Billing Year (e.g. 2026)"),
    month: Optional[int] = Query(None, description="Billing Month (1-12)"),
    class_name: Optional[str] = Query("All", description="Target Class or 'All'"),
    section: Optional[str] = Query("All", description="Target Section or 'All'"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FeeCollectionDashboardMetrics:
    return dashboard_service.get_fee_collection_dashboard(
        db=db,
        year=year,
        month=month,
        class_name=class_name,
        section=section,
    )


@router.get(
    "/fee-collection/drilldown",
    response_model=FeeCollectionDrilldownResponse,
    summary="Get Fee Collection Dashboard Drilldown",
    description="Returns itemized student, payment, or expense records for clicked summary card.",
)
def get_fee_collection_drilldown(
    drilldown_type: str = Query(..., description="paid, partially_paid, unpaid, remaining, collected, expenses, penalties, concessions"),
    year: Optional[int] = Query(None, description="Billing Year (e.g. 2026)"),
    month: Optional[int] = Query(None, description="Billing Month (1-12)"),
    class_name: Optional[str] = Query("All", description="Target Class or 'All'"),
    section: Optional[str] = Query("All", description="Target Section or 'All'"),
    search: Optional[str] = Query(None, description="Search term for student or expense"),
    limit: int = Query(500, ge=1, le=500, description="Max items to return"),
    offset: int = Query(0, ge=0, description="Items to skip"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FeeCollectionDrilldownResponse:
    return dashboard_service.get_fee_collection_drilldown(
        db=db,
        drilldown_type=drilldown_type,
        year=year,
        month=month,
        class_name=class_name,
        section=section,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/search",
    response_model=GlobalSearchResponse,
    summary="Global Unified Search",
    description="Multi-entity search across Students, Classes, Payments, Receipts, Fee Vouchers, Expenses, and Parents.",
)
def global_search(
    q: str = Query(..., min_length=1, description="Search query string"),
    current_user: Optional[object] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GlobalSearchResponse:
    return dashboard_service.global_search(db=db, query=q)

