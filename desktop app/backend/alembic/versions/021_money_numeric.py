"""Money Float -> Numeric(12,2) (Phase 3).

52 pure-money columns across 29 tables become Numeric(12,2);
Python side is Decimal via app.core.money.Money (quantize half-up
on bind/result). Two polymorphic columns stay Float by design:
student_concessions.value and students.sibling_concession_value
hold an amount OR a percentage depending on concession type, so a
2dp money type would corrupt percentage semantics; they are
converted with Decimal(str(v)) at application sites. 24 non-money
Float columns (marks, percentages, paper sizes in mm) stay Float.

Postgres: ALTER COLUMN TYPE numeric(12,2) USING round(col::numeric,2)
per column, inspect-first (already-numeric columns are skipped, so
re-running is a no-op). SQLite: type affinity makes Float/Numeric
equivalent on disk and a batch rebuild of 29 tables risks FK
damage, so existing values are rounded in place to paisa; fresh
installs get NUMERIC columns from the models via create_all.

Downgrade returns columns to double precision / Float. Rollback
must move DB and code together: old code reading Decimal columns
would break on Decimal+float arithmetic. Ship only with a fresh
JSON backup and a Neon branch/snapshot (ONLINE_SAAS_RUNBOOK.md).
A startup migration failure is non-fatal by design but surfaces
loudly: /health reports degraded + HTTP 503 (migrations_ok=false).
"""
from alembic import op
import sqlalchemy as sa

revision = "021_money_numeric"
down_revision = "020_finalize_phase2"
branch_labels = None
depends_on = None

MONEY_COLUMNS = [
    ("audit_logs", "amount"),
    ("chart_accounts", "opening_balance"),
    ("fee_generation_batches", "total_current_amount"),
    ("fee_generation_batches", "total_arrears_amount"),
    ("fee_generation_batches", "total_due_amount"),
    ("fee_heads", "default_amount"),
    ("reminder_rules", "min_balance"),
    ("staff_members", "basic_salary"),
    ("staff_members", "allowances"),
    ("staff_members", "deductions"),
    ("students", "monthly_fee"),
    ("students", "discount"),
    ("expenses", "amount"),
    ("fee_structure_items", "amount"),
    ("hostel_rooms", "monthly_fee"),
    ("inventory_items", "unit_price"),
    ("inventory_items", "sale_price"),
    ("journal_entries", "total_amount"),
    ("monthly_fees", "current_amount"),
    ("monthly_fees", "previous_arrears"),
    ("monthly_fees", "late_fee"),
    ("monthly_fees", "total_due"),
    ("monthly_fees", "paid_amount"),
    ("monthly_fees", "waived_late_fee"),
    ("payments", "amount"),
    ("store_sales", "total_amount"),
    ("store_sales", "amount_paid"),
    ("store_sales", "change_given"),
    ("transport_routes", "monthly_fee"),
    ("hostel_allocations", "monthly_fee"),
    ("inventory_movements", "unit_price"),
    ("inventory_movements", "total_amount"),
    ("job_letters", "salary"),
    ("journal_lines", "debit"),
    ("journal_lines", "credit"),
    ("library_issues", "fine_per_day"),
    ("library_issues", "fine_amount"),
    ("monthly_fee_items", "amount"),
    ("monthly_fee_items", "concession_amount"),
    ("monthly_fee_items", "final_amount"),
    ("payment_allocations", "allocated_amount"),
    ("payroll_runs", "total_amount"),
    ("store_products", "price"),
    ("store_products", "cost_price"),
    ("student_transport_assignments", "monthly_fee_override"),
    ("payslips", "basic_salary"),
    ("payslips", "allowances"),
    ("payslips", "deductions"),
    ("payslips", "bonus"),
    ("payslips", "net_pay"),
    ("store_sale_items", "unit_price"),
    ("store_sale_items", "line_total"),
]


def _columns(bind):
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())
    for table, column in MONEY_COLUMNS:
        if table not in tables:
            continue
        cols = {c["name"]: c for c in insp.get_columns(table)}
        if column in cols:
            yield table, column, cols[column]["type"]


def upgrade():
    bind = op.get_bind()
    for table, column, col_type in _columns(bind):
        if bind.dialect.name == "postgresql":
            if isinstance(col_type, sa.Numeric) and not isinstance(col_type, sa.Float):
                continue  # already numeric: idempotent
            op.execute(
                f'ALTER TABLE "{table}" ALTER COLUMN "{column}" '
                f'TYPE numeric(12,2) USING round("{column}"::numeric, 2)')
        else:
            # SQLite data-only paisa rounding (see module docstring).
            op.execute(
                f'UPDATE "{table}" SET "{column}" = '
                f'ROUND("{column}", 2) WHERE "{column}" IS NOT NULL')


def downgrade():
    bind = op.get_bind()
    for table, column, col_type in _columns(bind):
        if bind.dialect.name == "postgresql":
            if isinstance(col_type, sa.Float):
                continue
            op.execute(
                f'ALTER TABLE "{table}" ALTER COLUMN "{column}" '
                f'TYPE double precision USING "{column}"::double precision')
        # SQLite: affinity-equivalent; values stay paisa-rounded.
