"""Regression: expenses list total must not carry ORDER BY into the
SUM aggregate — Postgres rejects that (500 Failed to Load Expenses),
SQLite tolerated it."""
import inspect
from backend.app.services import expense_service

def test_expenses_total_query_drops_order_by():
    src = inspect.getsource(expense_service.ExpenseService.get_expenses)
    assert "with_entities(func.sum(Expense.amount)).order_by(None)" in src
