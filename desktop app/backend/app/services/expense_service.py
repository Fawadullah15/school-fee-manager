from datetime import date, datetime, timezone
import math
import logging
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, and_
from fastapi import HTTPException, status

from backend.app.models.expense import ExpenseCategory, Expense
from backend.app.core.cache import invalidate_dashboard_cache as _invalidate_dashboard_cache
from backend.app.models.academic import AcademicYear
from backend.app.models.payment import Payment
from backend.app.models.user import User
from backend.app.models.audit import AuditLog
from backend.app.schemas.expense import (
    ExpenseCategoryCreate,
    ExpenseCategoryUpdate,
    ExpenseCategoryResponse,
    ExpenseCreate,
    ExpenseUpdate,
    ExpenseResponse,
    ExpenseListResponse,
    CategoryBreakdownItem,
    ExpenseSummaryResponse,
)
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)


def map_category_to_response(cat: ExpenseCategory, expense_count: int = 0, total_amount: float = 0.0) -> ExpenseCategoryResponse:
    return ExpenseCategoryResponse(
        id=cat.id,
        name=cat.name,
        description=cat.description,
        is_active=cat.is_active,
        created_at=cat.created_at,
        updated_at=cat.updated_at,
        expense_count=expense_count,
        total_amount=round(total_amount, 2),
        formatted_total_amount=format_pkr(total_amount),
    )


def map_expense_to_response(exp: Expense) -> ExpenseResponse:
    category_name = exp.category.name if exp.category else "Uncategorized"
    academic_year_name = exp.academic_year.name if exp.academic_year else None
    created_by_name = exp.creator.username if exp.creator else None

    return ExpenseResponse(
        id=exp.id,
        title=exp.title,
        category_id=exp.category_id,
        category_name=category_name,
        amount=round(float(exp.amount), 2),
        formatted_amount=format_pkr(exp.amount),
        expense_date=exp.expense_date,
        payment_method=exp.payment_method or "Cash",
        vendor=exp.vendor,
        reference_number=exp.reference_number,
        description=exp.description,
        academic_year_id=exp.academic_year_id,
        academic_year_name=academic_year_name,
        created_by_name=created_by_name,
        created_at=exp.created_at,
        updated_at=exp.updated_at,
    )


class ExpenseService:
    """
    Manages school non-student expenses, categories, search/filtering,
    and financial metrics with strict isolation from student records.
    """

    # ── Category Operations ──

    def get_categories(self, db: Session, active_only: bool = False) -> List[ExpenseCategoryResponse]:
        q = db.query(ExpenseCategory)
        if active_only:
            q = q.filter(ExpenseCategory.is_active == True)
        cats = q.order_by(ExpenseCategory.name.asc()).all()

        results: List[ExpenseCategoryResponse] = []
        for c in cats:
            cnt = db.query(func.count(Expense.id)).filter(Expense.category_id == c.id).scalar() or 0
            total = db.query(func.sum(Expense.amount)).filter(Expense.category_id == c.id).scalar() or 0.0
            results.append(map_category_to_response(c, cnt, float(total)))
        return results

    def get_category(self, db: Session, category_id: int) -> Optional[ExpenseCategory]:
        return db.query(ExpenseCategory).filter(ExpenseCategory.id == category_id).first()

    def create_category(self, db: Session, payload: ExpenseCategoryCreate) -> ExpenseCategoryResponse:
        clean_name = payload.name.strip()
        existing = db.query(ExpenseCategory).filter(
            func.lower(ExpenseCategory.name) == clean_name.lower()
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"An expense category named '{clean_name}' already exists.",
            )

        cat = ExpenseCategory(
            name=clean_name,
            description=payload.description.strip() if payload.description else None,
            is_active=payload.is_active,
        )
        db.add(cat)
        db.commit(); _invalidate_dashboard_cache(db)
        db.refresh(cat)
        return map_category_to_response(cat, 0, 0.0)

    def update_category(self, db: Session, category_id: int, payload: ExpenseCategoryUpdate) -> ExpenseCategoryResponse:
        cat = self.get_category(db, category_id)
        if not cat:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense category not found.",
            )

        if payload.name is not None:
            clean_name = payload.name.strip()
            existing = db.query(ExpenseCategory).filter(
                func.lower(ExpenseCategory.name) == clean_name.lower(),
                ExpenseCategory.id != category_id,
            ).first()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"An expense category named '{clean_name}' already exists.",
                )
            cat.name = clean_name

        if payload.description is not None:
            cat.description = payload.description.strip() if payload.description else None
        if payload.is_active is not None:
            cat.is_active = payload.is_active

        db.commit(); _invalidate_dashboard_cache(db)
        db.refresh(cat)

        cnt = db.query(func.count(Expense.id)).filter(Expense.category_id == cat.id).scalar() or 0
        total = db.query(func.sum(Expense.amount)).filter(Expense.category_id == cat.id).scalar() or 0.0
        return map_category_to_response(cat, cnt, float(total))

    def delete_category(self, db: Session, category_id: int) -> bool:
        cat = self.get_category(db, category_id)
        if not cat:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense category not found.",
            )

        # Safety Guard: Check if expenses exist under this category
        expense_count = db.query(func.count(Expense.id)).filter(Expense.category_id == category_id).scalar() or 0
        if expense_count > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot delete category '{cat.name}' because {expense_count} recorded expense(s) belong to it. Deactivate the category instead.",
            )

        db.delete(cat)
        db.commit(); _invalidate_dashboard_cache(db)
        return True

    # ── Expense Operations ──

    def get_expenses(
        self,
        db: Session,
        search: Optional[str] = None,
        category_id: Optional[int] = None,
        payment_method: Optional[str] = None,
        academic_year_id: Optional[int] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        page: int = 1,
        page_size: int = 20,
    ) -> ExpenseListResponse:
        query = db.query(Expense)

        if search and search.strip():
            term = f"%{search.strip().lower()}%"
            query = query.filter(
                or_(
                    func.lower(Expense.title).like(term),
                    func.lower(Expense.vendor).like(term),
                    func.lower(Expense.reference_number).like(term),
                    func.lower(Expense.description).like(term),
                )
            )

        if category_id:
            query = query.filter(Expense.category_id == category_id)

        if payment_method and payment_method.strip() and payment_method.strip().lower() != "all":
            query = query.filter(func.lower(Expense.payment_method) == payment_method.strip().lower())

        if academic_year_id:
            query = query.filter(Expense.academic_year_id == academic_year_id)

        if start_date:
            query = query.filter(Expense.expense_date >= start_date)

        if end_date:
            query = query.filter(Expense.expense_date <= end_date)

        total_count = query.count()
        total_pages = max(1, math.ceil(total_count / page_size)) if total_count > 0 else 1
        safe_page = max(1, min(page, total_pages)) if total_count > 0 else 1
        offset = (safe_page - 1) * page_size

        expenses = query.order_by(Expense.expense_date.desc(), Expense.id.desc()).offset(offset).limit(page_size).all()
        items = [map_expense_to_response(e) for e in expenses]

        # Calculate totals
        # order_by(None): Postgres rejects ORDER BY on an aggregate query
        total_amount = float(query.with_entities(func.sum(Expense.amount)).order_by(None).scalar() or 0.0)

        # This month & this year totals across all expenses
        today = date.today()
        month_start = today.replace(day=1)
        year_start = today.replace(month=1, day=1)

        this_month_total = float(
            db.query(func.sum(Expense.amount))
            .filter(Expense.expense_date >= month_start, Expense.expense_date <= today)
            .scalar() or 0.0
        )
        this_year_total = float(
            db.query(func.sum(Expense.amount))
            .filter(Expense.expense_date >= year_start, Expense.expense_date <= today)
            .scalar() or 0.0
        )

        # Revenue query (non-reversed payments)
        rev_query = db.query(func.sum(Payment.amount)).filter(Payment.is_reversed == False)
        if start_date:
            rev_query = rev_query.filter(Payment.payment_date >= start_date.isoformat())
        if end_date:
            rev_query = rev_query.filter(Payment.payment_date <= end_date.isoformat())

        total_revenue = float(rev_query.scalar() or 0.0)
        net_revenue = total_revenue - total_amount

        return ExpenseListResponse(
            items=items,
            total=total_count,
            page=safe_page,
            page_size=page_size,
            total_pages=total_pages,
            total_amount=round(total_amount, 2),
            formatted_total_amount=format_pkr(total_amount),
            this_month_total=round(this_month_total, 2),
            formatted_this_month_total=format_pkr(this_month_total),
            this_year_total=round(this_year_total, 2),
            formatted_this_year_total=format_pkr(this_year_total),
            total_revenue=round(total_revenue, 2),
            formatted_total_revenue=format_pkr(total_revenue),
            net_revenue=round(net_revenue, 2),
            formatted_net_revenue=format_pkr(net_revenue),
        )

    def get_expense(self, db: Session, expense_id: int) -> Optional[Expense]:
        return db.query(Expense).filter(Expense.id == expense_id).first()

    def create_expense(self, db: Session, payload: ExpenseCreate, current_user: Optional[User]) -> ExpenseResponse:
        # Validate category
        cat = self.get_category(db, payload.category_id)
        if not cat:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Expense category with ID {payload.category_id} not found.",
            )

        # Auto-resolve academic year if not explicitly selected
        ay_id = payload.academic_year_id
        if not ay_id:
            curr_ay = db.query(AcademicYear).filter(AcademicYear.is_current == True).first()
            if not curr_ay:
                curr_ay = db.query(AcademicYear).order_by(AcademicYear.id.desc()).first()
            if curr_ay:
                ay_id = curr_ay.id

        expense = Expense(
            title=payload.title.strip(),
            category_id=payload.category_id,
            amount=payload.amount,
            expense_date=payload.expense_date,
            payment_method=payload.payment_method.strip() if payload.payment_method else "Cash",
            vendor=payload.vendor.strip() if payload.vendor else None,
            reference_number=payload.reference_number.strip() if payload.reference_number else None,
            description=payload.description.strip() if payload.description else None,
            academic_year_id=ay_id,
            created_by=current_user.id if current_user else None,
        )
        db.add(expense)
        db.commit(); _invalidate_dashboard_cache(db)
        db.refresh(expense)

        # Audit Trail
        try:
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db,
                user_id=current_user.id if current_user else None,
                username=current_user.username if current_user else "System",
                action="EXPENSE_ADDED",
                module="EXPENSES",
                details=f"Added expense: '{expense.title}', Amount: {format_pkr(expense.amount)}, Category: '{cat.name}', Method: '{expense.payment_method}'.",
                entity_type="Expense",
                entity_id=expense.id,
                amount=expense.amount,
                new_value={
                    "title": expense.title,
                    "amount": expense.amount,
                    "category": cat.name,
                    "payment_method": expense.payment_method,
                    "expense_date": expense.expense_date,
                    "vendor": expense.vendor,
                },
                status="SUCCESS",
            )
        except Exception as e:
            logger.warning(f"Failed to log expense creation: {e}")

        return map_expense_to_response(expense)

    def update_expense(self, db: Session, expense_id: int, payload: ExpenseUpdate, current_user: Optional[User]) -> ExpenseResponse:
        expense = self.get_expense(db, expense_id)
        if not expense:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense record not found.",
            )

        prev_snapshot = {
            "title": expense.title,
            "amount": expense.amount,
            "category_id": expense.category_id,
            "expense_date": expense.expense_date,
            "payment_method": expense.payment_method,
            "vendor": expense.vendor,
        }

        if payload.category_id is not None:
            cat = self.get_category(db, payload.category_id)
            if not cat:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Expense category with ID {payload.category_id} not found.",
                )
            expense.category_id = payload.category_id

        if payload.title is not None:
            expense.title = payload.title.strip()
        if payload.amount is not None:
            expense.amount = payload.amount
        if payload.expense_date is not None:
            expense.expense_date = payload.expense_date
        if payload.payment_method is not None:
            expense.payment_method = payload.payment_method.strip()
        if payload.vendor is not None:
            expense.vendor = payload.vendor.strip() if payload.vendor else None
        if payload.reference_number is not None:
            expense.reference_number = payload.reference_number.strip() if payload.reference_number else None
        if payload.description is not None:
            expense.description = payload.description.strip() if payload.description else None
        if payload.academic_year_id is not None:
            expense.academic_year_id = payload.academic_year_id

        db.commit(); _invalidate_dashboard_cache(db)
        db.refresh(expense)

        # Audit Trail
        try:
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db,
                user_id=current_user.id if current_user else None,
                username=current_user.username if current_user else "System",
                action="EXPENSE_EDITED",
                module="EXPENSES",
                details=f"Edited expense ID {expense.id}: '{expense.title}', Amount: {format_pkr(expense.amount)}.",
                entity_type="Expense",
                entity_id=expense.id,
                amount=expense.amount,
                previous_value=prev_snapshot,
                new_value={k: getattr(expense, k) for k in prev_snapshot.keys()},
                status="SUCCESS",
            )
        except Exception as e:
            logger.warning(f"Failed to log expense edit: {e}")

        return map_expense_to_response(expense)

    def delete_expense(self, db: Session, expense_id: int, current_user: Optional[User]) -> bool:
        expense = self.get_expense(db, expense_id)
        if not expense:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense record not found.",
            )

        from backend.app.models.phase4c import PayrollRun
        if db.query(PayrollRun).filter(
                PayrollRun.expense_id == expense_id).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This expense is the finalized staff payroll entry and cannot be deleted.")
        saved_title = expense.title
        saved_amount = expense.amount
        saved_cat_id = expense.category_id

        # Audit Trail BEFORE deletion
        try:
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db,
                user_id=current_user.id if current_user else None,
                username=current_user.username if current_user else "System",
                action="EXPENSE_DELETED",
                module="EXPENSES",
                details=f"Deleted expense ID {expense.id}: '{saved_title}', Amount: {format_pkr(saved_amount)}.",
                entity_type="Expense",
                entity_id=expense.id,
                amount=saved_amount,
                previous_value={"title": saved_title, "amount": saved_amount, "category_id": saved_cat_id},
                status="SUCCESS",
            )
        except Exception as e:
            logger.warning(f"Failed to log expense deletion: {e}")

        db.delete(expense)
        db.commit(); _invalidate_dashboard_cache(db)
        return True

    def get_expense_summary(
        self,
        db: Session,
        academic_year_id: Optional[int] = None,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
    ) -> ExpenseSummaryResponse:
        query = db.query(Expense)
        if academic_year_id:
            query = query.filter(Expense.academic_year_id == academic_year_id)
        if start_date:
            query = query.filter(Expense.expense_date >= start_date)
        if end_date:
            query = query.filter(Expense.expense_date <= end_date)

        total_expenses = float(query.with_entities(func.sum(Expense.amount)).scalar() or 0.0)

        today = date.today()
        month_start = today.replace(day=1)
        year_start = today.replace(month=1, day=1)

        this_month_expenses = float(
            db.query(func.sum(Expense.amount))
            .filter(Expense.expense_date >= month_start, Expense.expense_date <= today)
            .scalar() or 0.0
        )
        this_year_expenses = float(
            db.query(func.sum(Expense.amount))
            .filter(Expense.expense_date >= year_start, Expense.expense_date <= today)
            .scalar() or 0.0
        )

        # Revenue
        rev_query = db.query(func.sum(Payment.amount)).filter(Payment.is_reversed == False)
        if start_date:
            rev_query = rev_query.filter(Payment.payment_date >= start_date.isoformat())
        if end_date:
            rev_query = rev_query.filter(Payment.payment_date <= end_date.isoformat())

        total_revenue = float(rev_query.scalar() or 0.0)
        net_revenue = total_revenue - total_expenses

        # Category Breakdown
        categories = db.query(ExpenseCategory).all()  # incl. deactivated: their expenses still count
        breakdown: List[CategoryBreakdownItem] = []
        for c in categories:
            cat_q = query.filter(Expense.category_id == c.id)
            c_cnt = cat_q.count()
            c_sum = float(cat_q.with_entities(func.sum(Expense.amount)).scalar() or 0.0)
            pct = (c_sum / total_expenses * 100.0) if total_expenses > 0 else 0.0
            if c_cnt > 0 or c_sum > 0:
                breakdown.append(
                    CategoryBreakdownItem(
                        category_id=c.id,
                        category_name=c.name,
                        expense_count=c_cnt,
                        total_amount=round(c_sum, 2),
                        formatted_total_amount=format_pkr(c_sum),
                        percentage=round(pct, 1),
                    )
                )

        breakdown.sort(key=lambda x: x.total_amount, reverse=True)

        return ExpenseSummaryResponse(
            total_expenses=round(total_expenses, 2),
            formatted_total_expenses=format_pkr(total_expenses),
            this_month_expenses=round(this_month_expenses, 2),
            formatted_this_month_expenses=format_pkr(this_month_expenses),
            this_year_expenses=round(this_year_expenses, 2),
            formatted_this_year_expenses=format_pkr(this_year_expenses),
            total_revenue=round(total_revenue, 2),
            formatted_total_revenue=format_pkr(total_revenue),
            net_revenue=round(net_revenue, 2),
            formatted_net_revenue=format_pkr(net_revenue),
            category_breakdown=breakdown,
        )


expense_service = ExpenseService()
