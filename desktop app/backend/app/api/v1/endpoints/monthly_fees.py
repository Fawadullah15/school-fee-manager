from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.monthly_fee import (
    MonthlyFeeResponse,
    MonthlyFeeListResponse,
    WaivePenaltyRequest,
    WaivePenaltyResponse,
)
from backend.app.services.fee_generation_service import fee_generation_service

router = APIRouter()


@router.post(
    "/{fee_id}/waive-penalty",
    response_model=WaivePenaltyResponse,
    summary="Waive penalty on fee voucher",
    description="Authorizes staff to waive the accrued late fee on a specific monthly fee voucher.",
)
def waive_penalty(
    fee_id: int = Path(..., ge=1, description="Monthly fee database ID"),
    payload: Optional[WaivePenaltyRequest] = None,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> WaivePenaltyResponse:
    reason = payload.reason if payload else None
    return fee_generation_service.waive_penalty(
        db=db,
        fee_id=fee_id,
        reason=reason,
        current_user=current_user,
    )


@router.get(
    "",
    response_model=MonthlyFeeListResponse,
    summary="List generated monthly fee vouchers",
    description="Retrieve paginated monthly fee vouchers with filtering by student, class, billing period, status, and search query.",
)
def list_monthly_fees(
    student_id: Optional[int] = Query(None, ge=1, le=2147483647, description="Filter by student ID"),
    class_name: Optional[str] = Query(None, description="Filter by class name"),
    billing_year: Optional[int] = Query(None, ge=2000, le=2100, description="Filter by billing year"),
    billing_month: Optional[int] = Query(None, ge=1, le=12, description="Filter by billing month"),
    status: Optional[str] = Query(None, description="Filter by payment status: Unpaid, Partially Paid, Paid"),
    search: Optional[str] = Query(None, description="Search across student name, roll number, father name, or phone"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=200, description="Items per page"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MonthlyFeeListResponse:
    return fee_generation_service.get_monthly_fees(
        db=db,
        student_id=student_id,
        class_name=class_name,
        billing_year=billing_year,
        billing_month=billing_month,
        status=status,
        search=search,
        page=page,
        page_size=page_size,
    )



@router.get(
    "/billing-periods",
    summary="Billing periods that actually have generated fees, latest first",
)
def billing_periods(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """For Bulk Print: default to the latest month with fees and only
    offer students who have a voucher in the chosen period."""
    from collections import defaultdict
    from backend.app.models.monthly_fee import MonthlyFee
    rows = (db.query(MonthlyFee.billing_year, MonthlyFee.billing_month,
                     MonthlyFee.billing_period, MonthlyFee.student_id)
            .order_by(MonthlyFee.billing_year.desc(),
                      MonthlyFee.billing_month.desc()).all())
    grouped = {}
    for year, month, period, student_id in rows:
        key = (year, month)
        entry = grouped.setdefault(key, {
            "billing_year": year, "billing_month": month,
            "billing_period": period, "student_ids": []})
        if student_id not in entry["student_ids"]:
            entry["student_ids"].append(student_id)
    periods = list(grouped.values())
    for entry in periods:
        entry["fee_count"] = len(entry["student_ids"])
    return {"periods": periods,
            "latest": periods[0]["billing_period"] if periods else None}

@router.get(
    "/{fee_id}",
    response_model=MonthlyFeeResponse,
    summary="Get monthly fee voucher by ID",
    description="Retrieve complete itemized breakdown snapshot for a specific monthly fee voucher.",
)
def get_monthly_fee(
    fee_id: int = Path(..., ge=1, le=2147483647, description="Monthly fee voucher database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MonthlyFeeResponse:
    return fee_generation_service.get_by_id(db=db, fee_id=fee_id)



@router.get(
    "/students/{student_id}",
    response_model=List[MonthlyFeeResponse],
    summary="Get student fee voucher ledger",
    description="Retrieve all historical monthly fee vouchers generated for an individual student.",
)
def get_student_fee_ledger(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    limit: int = Query(200, ge=1, le=500, description="Max vouchers to return"),
    offset: int = Query(0, ge=0, description="Vouchers to skip"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> List[MonthlyFeeResponse]:
    return fee_generation_service.get_student_monthly_fees(
        db=db, student_id=student_id, limit=limit, offset=offset)
