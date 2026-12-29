# Money columns: Numeric(12,2) implemented (Phase 3)

Status 2026-12-28 (Phase 3 finalization): **implemented.**
52 pure-money columns across 29 tables are `Numeric(12,2)` via
`app/core/money.py` (`Money` TypeDecorator, Decimal in Python,
quantize half-up to paisa on bind/result, bool/NaN/Inf rejected;
`D()`/`ZERO`/`q2()` helpers). Alembic `021_money_numeric` after
`020_finalize_phase2` (single head): Postgres
`ALTER COLUMN TYPE numeric(12,2) USING round(col::numeric, 2)`,
inspect-first/idempotent; SQLite in-place paisa rounding (affinity
equivalent, avoids FK-risky rebuild of 29 tables), fresh installs
get NUMERIC from the models. Downgrade returns double precision;
rollback moves DB and code together. Startup migration failure is
non-fatal but loud: `/health` degraded + HTTP 503.

Contract unchanged: Pydantic money fields stay `float`, JSON emits
numbers not strings; services do Decimal arithmetic internally
(dues, payments/pool, reports, payroll, store POS, receipts) and
convert at display boundaries. Backup export writes Decimal as
float; restore validates Money columns explicitly (Numeric is not
a Float subclass) and quantizes, rejecting non-numeric/NaN/Inf.

Remaining Float by design (26): `student_concessions.value` and
`students.sibling_concession_value` hold an amount OR a percentage
depending on concession type, so they stay Float and are converted
with `Decimal(str(v))`/`float()` at application sites; plus 24
non-money columns (exam/homework marks, scores, percentages,
negative marking, voucher paper sizes in mm). Late-fee
`penalty_value` in JSON settings stays float, converted at use.

Evidence: `backend/tests/test_money_numeric_phase3.py` (inventory
52/26, helper rejection, Alembic 021 SQLite upgrade drill on an
isolated copy with paisa data and equal totals, paisa payment /
overpay refusal / dues settlement, backup export+restore
round-trip with JSON numbers). No local PostgreSQL exists in the
build environment (`psql`/`initdb` absent, verified), so the
Postgres ALTER path is code-reviewed and inspect-first but was
not drilled against a live Postgres; drill it on a Neon branch
before production deploy (see ONLINE_SAAS_RUNBOOK.md).

The Phase 2 record below is kept for history; its "54 columns"
count included the 2 polymorphic columns now excluded above.

---
## Fixed now (Phase 2)

- **Concurrent payments serialise per student.** `record_payment`
  and `reverse_payment` take a write lock on the student row before
  reading balances (row lock on Postgres, writer lock on SQLite),
  and fee rows are `SELECT ... FOR UPDATE` on Postgres. Two cashiers
  paying the same student at once can no longer both pass the
  outstanding-balance check against the same stale balance; the
  second re-reads the new balance and is refused if it overpays.
- **Idempotency** (already present, verified): `Idempotency-Key`
  header/body key, same key + same payload returns the original
  receipt, same key + different payload is HTTP 409, unique
  constraint per school as the race backstop.
- **Decimal rounding at the payment boundary:** payment and
  allocation amounts, and every `paid_amount` update, are normalised
  to paisa (2dp, half-up) through `Decimal` (`money2` in
  `payment_service.py`), so binary float noise cannot accumulate.
- Reconciliation test: generate -> partial pay -> overpay attempt
  refused -> concurrent duplicate payment (same idempotency key and
  racing full payments) -> totals agree
  (`backend/tests/test_finalize_phase2_backend.py`).

## Why not Numeric in this phase (evidence)

- 54 money columns across 25 tables (inventory below), plus 24
  non-money Float columns (marks, percentages, paper sizes in mm)
  that must stay Float.
- Every service, schema and report assumes Python `float`: Pydantic
  response fields are `float`, arithmetic mixes column values with
  float literals everywhere, JSON/backup export serialises raw
  values. SQLAlchemy `Numeric` returns `Decimal`, which raises
  `TypeError` on `Decimal + float` and is not JSON-serialisable by
  default. Changing the column types without converting every
  boundary would break payments, dues, dashboard, payroll, store,
  accounts and backup restore in ways a test suite of this size
  cannot fully prove in one phase.
- On SQLite (desktop), `Numeric` has the same type affinity as
  Float; the migration only truly bites on Postgres (hosted). A
  half-converted schema (Numeric columns, float code) is worse than
  the current consistent Float + Decimal-boundary-rounding setup.
- Amounts in this product are whole rupees in practice (fee
  structures, cash collection); paisa precision is preserved by the
  boundary rounding above. No known reconciliation drift exists in
  the tested flows.

## Exact later plan (one dedicated phase, before paid multi-client scale)

1. Add a `Money` type alias = `Numeric(12, 2)` and a `money()`
   Decimal helper; convert Pydantic money fields to `Decimal` with
   a JSON encoder that emits numbers (not strings) so the frontend
   contract does not change.
2. Convert services module by module (payments/dues first, then fee
   generation, expenses, payroll, store, accounts, library,
   transport/hostel), replacing float arithmetic with Decimal and
   removing `round(x, 2)` in favour of quantize. Keep the
   per-student lock and idempotency as they are.
3. Alembic migration: for each column below, Postgres
   `ALTER TABLE ... ALTER COLUMN ... TYPE numeric(12,2) USING
   round(col::numeric, 2)`; SQLite table rebuild via batch mode
   (inspect-first, idempotent, like 019/020). `student_concessions
   .value` needs a decision first: it holds a percentage for
   percentage concessions, so it stays Float or splits into
   `value_amount`/`value_percent`.
4. Backup bundle: export Decimal as float (already handled in the
   export cleaner) and accept int/float on restore (already
   validated); add a round-trip test with paisa amounts.
5. Verification gate: full CI suite, money reconciliation test,
   upgrade drill from the previous head on an isolated copy with
   paisa data, and a dues/dashboard/report totals comparison before
   and after on the same data. Ship only with a fresh JSON backup
   and a Neon branch/snapshot (see ONLINE_SAAS_RUNBOOK.md).

## Money column inventory (Phase 2 list; 52 migrated + 2 polymorphic)

```
audit_logs.amount
chart_accounts.opening_balance
expenses.amount
fee_generation_batches.total_current_amount
fee_generation_batches.total_arrears_amount
fee_generation_batches.total_due_amount
fee_heads.default_amount
fee_structure_items.amount
hostel_allocations.monthly_fee
hostel_rooms.monthly_fee
inventory_items.unit_price
inventory_items.sale_price
inventory_movements.unit_price
inventory_movements.total_amount
job_letters.salary
journal_entries.total_amount
journal_lines.debit
journal_lines.credit
library_issues.fine_per_day
library_issues.fine_amount
monthly_fee_items.amount
monthly_fee_items.concession_amount
monthly_fee_items.final_amount
monthly_fees.current_amount
monthly_fees.previous_arrears
monthly_fees.late_fee
monthly_fees.total_due
monthly_fees.paid_amount
monthly_fees.waived_late_fee
payment_allocations.allocated_amount
payments.amount
payroll_runs.total_amount
payslips.basic_salary
payslips.allowances
payslips.deductions
payslips.bonus
payslips.net_pay
reminder_rules.min_balance
staff_members.basic_salary
staff_members.allowances
staff_members.deductions
store_products.price
store_products.cost_price
store_sale_items.unit_price
store_sale_items.line_total
store_sales.total_amount
store_sales.amount_paid
store_sales.change_given
student_concessions.value          (amount OR percentage: see step 3)
student_transport_assignments.monthly_fee_override
students.monthly_fee
students.discount
students.sibling_concession_value
transport_routes.monthly_fee
```

Non-money Float columns that stay Float (24): exam/homework marks,
scores, percentages, negative marking, and voucher paper sizes in
millimetres (`voucher_templates.*_mm`).
