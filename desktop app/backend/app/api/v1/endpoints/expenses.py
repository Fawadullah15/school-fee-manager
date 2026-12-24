from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.expense import (
    ExpenseCategoryCreate,
    ExpenseCategoryUpdate,
    ExpenseCategoryResponse,
    ExpenseCreate,
    ExpenseUpdate,
    ExpenseResponse,
    ExpenseListResponse,
    ExpenseSummaryResponse,
)
from backend.app.services.expense_service import expense_service

router = APIRouter()


# ── Expense Categories ──

@router.get(
    "/categories",
    response_model=List[ExpenseCategoryResponse],
    summary="Get Expense Categories",
    description="Returns all configured expense categories with expense counts and totals.",
)
def list_categories(
    active_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[ExpenseCategoryResponse]:
    return expense_service.get_categories(db=db, active_only=active_only)


@router.post(
    "/categories",
    response_model=ExpenseCategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Expense Category",
    description="Adds a new expense category.",
)
def create_category(
    payload: ExpenseCategoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> ExpenseCategoryResponse:
    return expense_service.create_category(db=db, payload=payload)


@router.put(
    "/categories/{category_id}",
    response_model=ExpenseCategoryResponse,
    summary="Update Expense Category",
    description="Updates category name, description, or active status.",
)
def update_category(
    category_id: int,
    payload: ExpenseCategoryUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> ExpenseCategoryResponse:
    return expense_service.update_category(db=db, category_id=category_id, payload=payload)


@router.delete(
    "/categories/{category_id}",
    summary="Delete Expense Category",
    description="Safely deletes category if no recorded expenses exist under it.",
)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
):
    success = expense_service.delete_category(db=db, category_id=category_id)
    return {"success": success, "message": "Expense category deleted successfully."}


# ── Expenses ──

@router.get(
    "",
    response_model=ExpenseListResponse,
    summary="List Expenses",
    description="Returns paginated and filtered list of recorded non-student expenses with financial totals.",
)
def list_expenses(
    search: Optional[str] = None,
    category_id: Optional[int] = None,
    payment_method: Optional[str] = None,
    academic_year_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExpenseListResponse:
    return expense_service.get_expenses(
        db=db,
        search=search,
        category_id=category_id,
        payment_method=payment_method,
        academic_year_id=academic_year_id,
        start_date=start_date,
        end_date=end_date,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/summary",
    response_model=ExpenseSummaryResponse,
    summary="Get Expense & Net Revenue Summary",
    description="Calculates total expenses, revenue, net revenue, and category breakdown.",
)
def get_summary(
    academic_year_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExpenseSummaryResponse:
    return expense_service.get_expense_summary(
        db=db,
        academic_year_id=academic_year_id,
        start_date=start_date,
        end_date=end_date,
    )


@router.get(
    "/{expense_id}",
    response_model=ExpenseResponse,
    summary="Get Expense Detail",
    description="Retrieves a single expense by ID.",
)
def get_expense(
    expense_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExpenseResponse:
    exp = expense_service.get_expense(db=db, expense_id=expense_id)
    if not exp:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense record not found.",
        )
    from backend.app.services.expense_service import map_expense_to_response
    return map_expense_to_response(exp)


@router.post(
    "",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Expense",
    description="Records a new non-student expense entry.",
)
def create_expense(
    payload: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> ExpenseResponse:
    return expense_service.create_expense(db=db, payload=payload, current_user=current_user)


@router.put(
    "/{expense_id}",
    response_model=ExpenseResponse,
    summary="Update Expense",
    description="Modifies an existing expense record.",
)
def update_expense(
    expense_id: int,
    payload: ExpenseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> ExpenseResponse:
    return expense_service.update_expense(db=db, expense_id=expense_id, payload=payload, current_user=current_user)


@router.delete(
    "/{expense_id}",
    summary="Delete Expense",
    description="Deletes an expense record safely.",
)
def delete_expense(
    expense_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
):
    success = expense_service.delete_expense(db=db, expense_id=expense_id, current_user=current_user)
    return {"success": success, "message": "Expense record deleted successfully."}
