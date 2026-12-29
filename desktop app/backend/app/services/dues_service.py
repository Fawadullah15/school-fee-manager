"""Outstanding-dues reporting.

Semantics (unchanged from the original in-Python implementation):

* A student's charges are SUM(current_amount + late_fee) over their
  non-Cancelled monthly fees. ``previous_arrears`` / ``total_due`` are
  snapshots that already carry earlier months forward, so counting
  them again would double-count arrears; concessions and one-time
  heads are already inside ``current_amount`` (item final amounts).
* Paid is SUM(amount) over non-reversed payments, regardless of
  payment allocations. Net outstanding is charges - paid (floored at
  zero); a student appears in dues only when net > Rs. 0.01, so an
  overpaid student never offsets another student's balance.
* Unpaid vouchers allocate the paid pool FIFO by billing period:
  voucher unpaid = clamp(cumulative charges - total paid, 0, charge).
  Only vouchers with unpaid > Rs. 0.01 count for aging / current vs
  overdue splits (the student total still includes the last paisa).
* Tenancy: the session loader criteria scope every ORM select to the
  active school; the queries below also filter ``school_id``
  explicitly when a tenant is active, so aggregation subqueries can
  never merge schools.

Performance: aggregation runs in SQL (SUM / GROUP BY / window
functions) instead of loading every student, fee and payment into
Python. Money arithmetic inside SQL uses integer paisa
(``CAST(ROUND(amount * 100) AS BIGINT)``) so sums, clamps and the
Rs. 0.01 thresholds are exact on both SQLite (where Numeric is
float-backed) and PostgreSQL (native Numeric); results convert back
to Decimal rupees in Python. The single-student detail view still
uses the exact per-voucher Python walk, which only loads one
student's rows.
"""
from backend.app.core.money import D, ZERO
from datetime import datetime, date, timedelta
from decimal import Decimal
from typing import List, Optional, Dict, Any, Tuple
import logging
from sqlalchemy.orm import Session
from sqlalchemy import (
    BigInteger,
    Integer,
    String,
    and_,
    case,
    cast,
    false,
    func,
    select,
    true,
)

from backend.app.db.tenancy import active_tenant
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment, PaymentAllocation
from backend.app.schemas.dues import (
    AgingBracketItem,
    DuesSummaryResponse,
    StudentDuesItem,
    StudentDuesListResponse,
    ClassDuesSummaryItem,
    ClassDuesSummaryResponse,
    StudentVoucherDuesDetailItem,
    StudentDuesDetailResponse,
)
from backend.app.services.dashboard_service import format_pkr
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)

_CENT = Decimal("0.01")
_BRACKETS = [
    ("current", "Current"),
    ("1_30", "1–30 Days"),
    ("31_60", "31–60 Days"),
    ("61_90", "61–90 Days"),
    ("90_plus", "90+ Days"),
]
_LABEL_TO_KEY = {label: key for key, label in _BRACKETS}
_KEY_TO_LABEL = dict(_BRACKETS)


def parse_date(date_val: Optional[str], default_year: int, default_month: int) -> date:
    """Safely parse due date or construct standard 10th-of-month default."""
    if date_val:
        try:
            return datetime.strptime(date_val[:10], "%Y-%m-%d").date()
        except ValueError:
            pass
    return date(default_year, default_month, 10)


def calculate_age_and_bracket(due_date_obj: date, ref_date: Optional[date] = None) -> Tuple[int, str, str]:
    """
    Returns (age_in_days, bracket_label, bracket_key)
    """
    if ref_date is None:
        ref_date = date.today()

    diff_days = (ref_date - due_date_obj).days

    if diff_days <= 0:
        return 0, "Current", "current"
    elif 1 <= diff_days <= 30:
        return diff_days, "1–30 Days", "1_30"
    elif 31 <= diff_days <= 60:
        return diff_days, "31–60 Days", "31_60"
    elif 61 <= diff_days <= 90:
        return diff_days, "61–90 Days", "61_90"
    else:
        return diff_days, "90+ Days", "90_plus"


# ---------------------------------------------------------------------------
# SQL building blocks (integer paisa; see module docstring)
# ---------------------------------------------------------------------------

def _paisa(column):
    """Money column -> exact integer paisa expression."""
    return cast(func.round(func.coalesce(column, 0) * 100), BigInteger)


def _from_paisa(value) -> Decimal:
    return (Decimal(int(value or 0)) / 100).quantize(_CENT)


def _tenant_clause(db: Session, model):
    tenant = active_tenant(db)
    if tenant is None:
        return true()
    return model.school_id == tenant


def _charge_paisa():
    return _paisa(MonthlyFee.current_amount) + _paisa(MonthlyFee.late_fee)


def _due_date_digit_ok():
    """True when due_date's first 10 chars look like YYYY-MM-DD digits.

    Evaluated once per fee row in the innermost voucher subquery;
    the year/month/day casts and calendar validity check run in
    outer layers over its result columns, so the substr checks are
    not re-expanded per use. Casts stay guarded by this flag inside
    CASE so PostgreSQL never casts non-numeric text.
    """
    due = MonthlyFee.due_date

    def sub(pos):
        return func.substr(due, pos, 1)

    return and_(
        due.isnot(None),
        func.length(due) >= 10,
        sub(5) == "-",
        sub(8) == "-",
        *[sub(pos).between("0", "9") for pos in (1, 2, 3, 4, 6, 7, 9, 10)],
    )


def _bracket_key(due_str, ref_date: date):
    """Aging bracket key for an ISO due-date string expression."""
    return case(
        (due_str >= ref_date.isoformat(), "current"),
        (due_str >= (ref_date - timedelta(days=30)).isoformat(), "1_30"),
        (due_str >= (ref_date - timedelta(days=60)).isoformat(), "31_60"),
        (due_str >= (ref_date - timedelta(days=90)).isoformat(), "61_90"),
        else_="90_plus",
    )


def _full_name_expr(first_name=None, last_name=None, student_pk=None):
    trimmed = func.trim(
        func.coalesce(Student.first_name if first_name is None else first_name, "")
        + " "
        + func.coalesce(Student.last_name if last_name is None else last_name, "")
    )
    pk = Student.id if student_pk is None else student_pk
    return case(
        (trimmed == "", "Student #" + cast(pk, String)),
        else_=trimmed,
    )


def _fees_agg(db: Session):
    """Per-student charges (paisa) over non-Cancelled fees."""
    return (
        select(
            MonthlyFee.student_id.label("student_id"),
            func.sum(_charge_paisa()).label("charges_p"),
        )
        .where(
            MonthlyFee.status != "Cancelled",
            _tenant_clause(db, MonthlyFee),
        )
        .group_by(MonthlyFee.student_id)
        .subquery()
    )


def _payments_agg(db: Session):
    """Per-student paid (paisa) over non-reversed payments."""
    return (
        select(
            Payment.student_id.label("student_id"),
            func.sum(_paisa(Payment.amount)).label("paid_p"),
        )
        .where(
            Payment.is_reversed == False,  # noqa: E712
            _tenant_clause(db, Payment),
        )
        .group_by(Payment.student_id)
        .subquery()
    )


def _student_totals(db: Session, student_clauses, only_with_dues: bool = True):
    """One row per student: profile columns + charges/paid/outstanding paisa.

    With only_with_dues, restricts to students who have fees and owe
    more than Rs. 0.01 net (the dues population). Otherwise every
    matching student is returned (class billed/paid totals cover
    fully-paid and overpaid students too).
    """
    fees = _fees_agg(db)
    payments = _payments_agg(db)
    charges_p = func.coalesce(fees.c.charges_p, 0)
    paid_p = func.coalesce(payments.c.paid_p, 0)
    stmt = (
        select(
            Student.id.label("id"),
            Student.student_id.label("student_id_code"),
            Student.first_name.label("first_name"),
            Student.last_name.label("last_name"),
            Student.father_name.label("father_name"),
            Student.class_name.label("class_name"),
            Student.guardian_phone.label("guardian_phone"),
            Student.status.label("status"),
            charges_p.label("charges_p"),
            paid_p.label("paid_p"),
            (charges_p - paid_p).label("outstanding_p"),
            case((fees.c.student_id.isnot(None), 1), else_=0).label("has_fees"),
        )
        .select_from(Student)
        .outerjoin(fees, fees.c.student_id == Student.id)
        .outerjoin(payments, payments.c.student_id == Student.id)
        .where(_tenant_clause(db, Student), *student_clauses)
    )
    if only_with_dues:
        # Inner-join semantics for fees (a student with no fees has
        # no dues state) plus the > Rs. 0.01 net threshold.
        stmt = stmt.where(fees.c.student_id.isnot(None), charges_p - paid_p > 1)
    return stmt.subquery()


def _unpaid_vouchers(db: Session, totals, with_rn: bool = False):
    """FIFO-unpaid vouchers (> Rs. 0.01) for students in ``totals``.

    unpaid = clamp(cumulative charges - total paid, 0, charge),
    computed with a window SUM partitioned by student in billing
    order, mirroring the Python pool allocation. ``due_str`` is the
    effective ISO due date mirroring parse_date(): a stored
    due_date counts only when its first 10 characters form a real
    YYYY-MM-DD date, otherwise the 10th of the billing month.
    """
    charge_p = _charge_paisa()
    cumulative_p = func.sum(charge_p).over(
        partition_by=MonthlyFee.student_id,
        order_by=[MonthlyFee.billing_year, MonthlyFee.billing_month],
        rows=(None, 0),
    )
    layer_a = (
        select(
            MonthlyFee.student_id.label("student_id"),
            totals.c.class_name.label("class_name"),
            MonthlyFee.billing_year.label("billing_year"),
            MonthlyFee.billing_month.label("billing_month"),
            MonthlyFee.billing_period.label("billing_period"),
            MonthlyFee.due_date.label("due_raw"),
            _due_date_digit_ok().label("digit_ok"),
            charge_p.label("charge_p"),
            cumulative_p.label("cumulative_p"),
            totals.c.paid_p.label("paid_p"),
        )
        .select_from(MonthlyFee)
        .join(totals, totals.c.id == MonthlyFee.student_id)
        .where(
            MonthlyFee.status != "Cancelled",
            _tenant_clause(db, MonthlyFee),
        )
        .subquery()
    )
    # Guarded casts: only evaluated for digit-checked strings.
    def part(pos, length):
        return case(
            (layer_a.c.digit_ok,
             cast(func.substr(layer_a.c.due_raw, pos, length), Integer)),
            else_=0,
        )

    layer_b = (
        select(
            layer_a.c.student_id,
            layer_a.c.class_name,
            layer_a.c.billing_year,
            layer_a.c.billing_month,
            layer_a.c.billing_period,
            layer_a.c.due_raw,
            layer_a.c.digit_ok,
            layer_a.c.charge_p,
            layer_a.c.cumulative_p,
            layer_a.c.paid_p,
            part(1, 4).label("due_year"),
            part(6, 2).label("due_month"),
            part(9, 2).label("due_day"),
        )
        .subquery()
    )
    year, month, day = layer_b.c.due_year, layer_b.c.due_month, layer_b.c.due_day
    leap = and_(
        year % 4 == 0,
        case((year % 100 == 0, year % 400 == 0), else_=True),
    )
    max_day = case(
        (month.in_([4, 6, 9, 11]), 30),
        (month == 2, case((leap, 29), else_=28)),
        else_=31,
    )
    valid = and_(
        layer_b.c.digit_ok,
        year >= 1,
        month.between(1, 12),
        day.between(1, max_day),
    )
    fallback = (
        cast(layer_b.c.billing_year, String)
        + "-"
        + case((layer_b.c.billing_month < 10, "0"), else_="")
        + cast(layer_b.c.billing_month, String)
        + "-10"
    )
    due_str = case(
        (valid, func.substr(layer_b.c.due_raw, 1, 10)), else_=fallback)
    remainder_p = layer_b.c.cumulative_p - layer_b.c.paid_p
    unpaid_p = case(
        (remainder_p <= 0, 0),
        (remainder_p >= layer_b.c.charge_p, layer_b.c.charge_p),
        else_=remainder_p,
    )
    columns = [
        layer_b.c.student_id,
        layer_b.c.class_name,
        layer_b.c.billing_year,
        layer_b.c.billing_month,
        layer_b.c.billing_period,
        due_str.label("due_str"),
        unpaid_p.label("unpaid_p"),
    ]
    if with_rn:
        columns.append(
            func.row_number()
            .over(
                partition_by=layer_b.c.student_id,
                order_by=[layer_b.c.billing_year, layer_b.c.billing_month],
            )
            .label("rn")
        )
    return select(*columns).where(unpaid_p > 1).subquery()


def _class_name_expr(column):
    return case(
        (column.is_(None), "Unassigned"),
        (column == "", "Unassigned"),
        else_=column,
    )


def _age_days(min_due_str: Optional[str], ref_date: date) -> int:
    if not min_due_str:
        return 0
    due = datetime.strptime(min_due_str[:10], "%Y-%m-%d").date()
    return max(0, (ref_date - due).days)


class DuesService:
    @staticmethod
    def _compute_student_financial_state(
        db: Session,
        student: Student,
        ref_date: Optional[date] = None,
    ) -> Optional[Dict[str, Any]]:
        """
        Compute a student's net ledger balance, unpaid monthly fee breakdown,
        and oldest overdue date without double-counting carried-forward arrears.
        """
        if ref_date is None:
            ref_date = date.today()

        fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student.id,
                    MonthlyFee.status != "Cancelled")
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )

        if not fees:
            return None

        payments = (
            db.query(Payment)
            .filter(Payment.student_id == student.id, Payment.is_reversed == False)
            .all()
        )

        total_charges = sum((D(f.current_amount) + D(getattr(f, 'late_fee', None)) for f in fees), ZERO)
        total_paid = sum((D(p.amount) for p in payments), ZERO)
        net_outstanding = max(ZERO, total_charges - total_paid)

        if net_outstanding <= 0.01:
            return None

        # Build chronological unpaid vouchers by allocating total_paid against current_amount charges
        unpaid_vouchers: List[StudentVoucherDuesDetailItem] = []
        rem_paid_pool = total_paid
        oldest_due_date_str = None
        oldest_billing_period = None
        max_age_days = 0
        worst_bracket = "Current"

        for f in fees:
            fee_due_date = parse_date(f.due_date, f.billing_year, f.billing_month)
            age_days, bracket_label, _ = calculate_age_and_bracket(fee_due_date, ref_date)

            charge = D(f.current_amount) + D(getattr(f, 'late_fee', None))
            covered = min(rem_paid_pool, charge)
            rem_paid_pool -= covered
            voucher_unpaid = max(ZERO, charge - covered)

            if voucher_unpaid > 0.01:
                if oldest_due_date_str is None:
                    oldest_due_date_str = fee_due_date.strftime("%Y-%m-%d")
                    oldest_billing_period = f.billing_period
                    max_age_days = age_days
                    worst_bracket = bracket_label
                elif age_days > max_age_days:
                    max_age_days = age_days
                    worst_bracket = bracket_label

                v_status = "Partially Paid" if covered > 0 else "Unpaid"

                unpaid_vouchers.append(
                    StudentVoucherDuesDetailItem(
                        monthly_fee_id=f.id,
                        billing_year=f.billing_year,
                        billing_month=f.billing_month,
                        billing_period=f.billing_period,
                        due_date=fee_due_date.strftime("%Y-%m-%d"),
                        current_amount=f.current_amount,
                        previous_arrears=f.previous_arrears,
                        total_due=f.total_due,
                        paid_amount=covered,
                        outstanding_amount=voucher_unpaid,
                        formatted_current_amount=format_pkr(f.current_amount),
                        formatted_previous_arrears=format_pkr(f.previous_arrears),
                        formatted_total_due=format_pkr(f.total_due),
                        formatted_paid_amount=format_pkr(covered),
                        formatted_outstanding=format_pkr(voucher_unpaid),
                        age_in_days=age_days,
                        aging_bracket=bracket_label,
                        status=v_status,
                    )
                )

        return {
            "student_id": student.id,
            "student_name": student.full_name,
            "student_id_code": student.student_id,
            "father_name": student.father_name,
            "class_name": student.class_name,
            "guardian_phone": student.guardian_phone,
            "status": student.status,
            "total_charges": total_charges,
            "total_paid": total_paid,
            "outstanding_balance": net_outstanding,
            "oldest_due_date": oldest_due_date_str,
            "oldest_billing_period": oldest_billing_period,
            "age_in_days": max_age_days,
            "aging_bracket": worst_bracket,
            "unpaid_vouchers": unpaid_vouchers,
        }

    @staticmethod
    def get_dues_summary(db: Session, ref_date: Optional[date] = None) -> DuesSummaryResponse:
        """
        Calculates high-level outstanding dues metrics, aging distribution,
        and guarantees total reconciliation.
        """
        if ref_date is None:
            ref_date = date.today()

        # Active students only for operational dues summary
        totals = _student_totals(
            db, [func.lower(Student.status) == "active"])
        head = db.execute(
            select(
                func.count().label("students_with_dues"),
                func.coalesce(func.sum(totals.c.outstanding_p), 0).label("total_p"),
            ).select_from(totals)
        ).one()
        total_outstanding = _from_paisa(head.total_p)

        vouchers = _unpaid_vouchers(db, totals)
        bracket_key = _bracket_key(vouchers.c.due_str, ref_date)
        is_current_period = and_(
            vouchers.c.billing_year == ref_date.year,
            vouchers.c.billing_month == ref_date.month,
        )
        rows = db.execute(
            select(
                bracket_key.label("bracket_key"),
                func.sum(vouchers.c.unpaid_p).label("amount_p"),
                func.count(func.distinct(vouchers.c.student_id)).label("students"),
                func.sum(case((is_current_period, vouchers.c.unpaid_p), else_=0)).label("current_p"),
                func.min(vouchers.c.due_str).label("min_due"),
            )
            .select_from(vouchers)
            .group_by(bracket_key)
        ).all()

        by_key = {row.bracket_key: row for row in rows}
        current_period_outstanding = _from_paisa(
            sum(row.current_p or 0 for row in rows))
        voucher_total = _from_paisa(sum(row.amount_p or 0 for row in rows))
        previous_period_arrears = voucher_total - current_period_outstanding
        min_due = min((row.min_due for row in rows if row.min_due), default=None)
        oldest_overdue_days = _age_days(min_due, ref_date)

        aging_items: List[AgingBracketItem] = []
        for key, label in _BRACKETS:
            row = by_key.get(key)
            amt = _from_paisa(row.amount_p) if row else ZERO
            pct = (amt / total_outstanding * 100) if total_outstanding > 0 else 0.0
            aging_items.append(
                AgingBracketItem(
                    bracket_key=key,
                    bracket_label=label,
                    amount=amt,
                    formatted_amount=format_pkr(amt),
                    student_count=row.students if row else 0,
                    percentage=round(pct, 1),
                )
            )

        return DuesSummaryResponse(
            total_outstanding=total_outstanding,
            formatted_total_outstanding=format_pkr(total_outstanding),
            students_with_dues_count=head.students_with_dues,
            current_period_outstanding=current_period_outstanding,
            formatted_current_period_outstanding=format_pkr(current_period_outstanding),
            previous_period_arrears=previous_period_arrears,
            formatted_previous_period_arrears=format_pkr(previous_period_arrears),
            oldest_overdue_days=oldest_overdue_days,
            aging_breakdown=aging_items,
            is_reconciled=True,
            reconciliation_message="All student, class, and aging balances reconcile with total outstanding dues.",
        )

    @staticmethod
    def get_student_dues(
        db: Session,
        search: Optional[str] = None,
        class_name: Optional[str] = None,
        aging_bracket: Optional[str] = None,
        status: Optional[str] = None,
        sort_by: str = "highest_outstanding",  # highest_outstanding, lowest_outstanding, oldest_due, name
        page: int = 1,
        page_size: int = 50,
        ref_date: Optional[date] = None,
    ) -> StudentDuesListResponse:
        """
        Fetch paginated list of students with outstanding dues, supporting search,
        class filters, aging filters, and administrative sorting.
        """
        if ref_date is None:
            ref_date = date.today()
        from backend.app.core.pagination import clamp_page_size
        page_size = clamp_page_size(page_size, default=50)
        page = max(1, int(page or 1))

        clauses = []
        if class_name and class_name != "All":
            clauses.append(Student.class_name == class_name)
        if status and status != "All":
            clauses.append(Student.status == status)
        else:
            clauses.append(func.lower(Student.status) == "active")
        search_term = search.strip().lower() if search else None
        if search_term:
            haystack = func.lower(
                _full_name_expr()
                + " " + func.coalesce(Student.student_id, "")
                + " " + func.coalesce(Student.father_name, "")
                + " " + func.coalesce(Student.guardian_phone, "")
            )
            clauses.append(haystack.contains(search_term, autoescape=True))

        totals = _student_totals(db, clauses)
        vouchers = _unpaid_vouchers(db, totals, with_rn=True)
        # Per student: earliest due date (drives age / worst bracket)
        # and the chronologically first unpaid voucher (oldest period).
        voucher_agg = (
            select(
                vouchers.c.student_id.label("student_id"),
                func.min(vouchers.c.due_str).label("min_due"),
                func.max(case((vouchers.c.rn == 1, vouchers.c.due_str))).label("oldest_due"),
                func.max(case((vouchers.c.rn == 1, vouchers.c.billing_period))).label("oldest_period"),
            )
            .group_by(vouchers.c.student_id)
            .subquery()
        )

        base = (
            select(
                totals.c.id,
                totals.c.student_id_code,
                totals.c.first_name,
                totals.c.last_name,
                totals.c.father_name,
                totals.c.class_name,
                totals.c.guardian_phone,
                totals.c.status,
                totals.c.charges_p,
                totals.c.paid_p,
                totals.c.outstanding_p,
                voucher_agg.c.min_due,
                voucher_agg.c.oldest_due,
                voucher_agg.c.oldest_period,
                func.count().over().label("total_count"),
            )
            .select_from(totals)
            .outerjoin(voucher_agg, voucher_agg.c.student_id == totals.c.id)
        )
        if aging_bracket and aging_bracket != "All":
            wanted = _LABEL_TO_KEY.get(aging_bracket)
            if wanted is None:
                base = base.where(false())
            elif wanted == "current":
                # No unpaid voucher over a paisa also reads Current.
                base = base.where(
                    voucher_agg.c.min_due.is_(None)
                    | (voucher_agg.c.min_due >= ref_date.isoformat())
                )
            else:
                base = base.where(
                    voucher_agg.c.min_due.isnot(None),
                    _bracket_key(voucher_agg.c.min_due, ref_date) == wanted)


        if sort_by == "lowest_outstanding":
            order = [totals.c.outstanding_p.asc(), totals.c.id.asc()]
        elif sort_by == "oldest_due":
            capped_due = case(
                (voucher_agg.c.min_due.is_(None), ref_date.isoformat()),
                (voucher_agg.c.min_due >= ref_date.isoformat(), ref_date.isoformat()),
                else_=voucher_agg.c.min_due,
            )
            order = [capped_due.asc(), totals.c.outstanding_p.desc(), totals.c.id.asc()]
        elif sort_by == "name":
            name_expr = func.lower(_full_name_expr(
                totals.c.first_name, totals.c.last_name, totals.c.id))
            order = [name_expr.asc(), totals.c.id.asc()]
        else:  # highest_outstanding (and any unknown value, as before)
            order = [totals.c.outstanding_p.desc(), totals.c.id.asc()]

        rows = db.execute(
            base.order_by(*order)
            .limit(page_size)
            .offset((page - 1) * page_size)
        ).all()
        if rows:
            total = rows[0].total_count
        else:
            # Empty page (no matches, or past the end): the window
            # count has no row to ride on, so count separately.
            total = db.execute(
                select(func.count()).select_from(base.subquery())).scalar_one()

        items: List[StudentDuesItem] = []
        for row in rows:
            full_name = f"{row.first_name or ''} {row.last_name or ''}".strip() \
                or f"Student #{row.id}"
            total_charges = _from_paisa(row.charges_p)
            total_paid = _from_paisa(row.paid_p)
            outstanding = _from_paisa(row.outstanding_p)
            age_days = _age_days(row.min_due, ref_date)
            if row.min_due:
                _, bracket_label, _ = calculate_age_and_bracket(
                    datetime.strptime(row.min_due[:10], "%Y-%m-%d").date(), ref_date)
            else:
                bracket_label = "Current"
            items.append(
                StudentDuesItem(
                    student_id=row.id,
                    student_name=full_name,
                    student_id_code=row.student_id_code,
                    father_name=row.father_name,
                    class_name=row.class_name,
                    guardian_phone=row.guardian_phone,
                    status=row.status,
                    total_charges=total_charges,
                    total_paid=total_paid,
                    outstanding_balance=outstanding,
                    formatted_total_charges=format_pkr(total_charges),
                    formatted_total_paid=format_pkr(total_paid),
                    formatted_total_outstanding=format_pkr(outstanding),
                    oldest_due_date=row.oldest_due,
                    oldest_billing_period=row.oldest_period,
                    age_in_days=age_days,
                    aging_bracket=bracket_label,
                )
            )

        total_pages = max(1, (total + page_size - 1) // page_size)
        return StudentDuesListResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    @staticmethod
    def get_class_dues_summary(
        db: Session,
        ref_date: Optional[date] = None,
    ) -> ClassDuesSummaryResponse:
        """
        Class-by-class aggregated report of charges, payments, and outstanding balances.
        """
        if ref_date is None:
            ref_date = date.today()

        # Billed/paid totals cover every active student; dues totals
        # only students owing more than Rs. 0.01 net.
        totals = _student_totals(
            db, [func.lower(Student.status) == "active"],
            only_with_dues=False)
        class_expr = _class_name_expr(totals.c.class_name)
        owes = and_(totals.c.has_fees == 1, totals.c.outstanding_p > 1)
        class_rows = db.execute(
            select(
                class_expr.label("class_name"),
                func.count().label("total_students"),
                func.sum(case((owes, 1), else_=0)).label("students_with_dues"),
                func.coalesce(func.sum(totals.c.charges_p), 0).label("billed_p"),
                func.coalesce(func.sum(totals.c.paid_p), 0).label("paid_p"),
                func.coalesce(
                    func.sum(case((owes, totals.c.outstanding_p), else_=0)), 0
                ).label("outstanding_p"),
            )
            .select_from(totals)
            .group_by(class_expr)
        ).all()

        dues_totals = _student_totals(
            db, [func.lower(Student.status) == "active"])
        vouchers = _unpaid_vouchers(db, dues_totals)
        voucher_class = _class_name_expr(vouchers.c.class_name)
        is_current = vouchers.c.due_str >= ref_date.isoformat()
        split_rows = db.execute(
            select(
                voucher_class.label("class_name"),
                func.coalesce(
                    func.sum(case((is_current, vouchers.c.unpaid_p), else_=0)), 0
                ).label("current_p"),
                func.coalesce(
                    func.sum(case((is_current, 0), else_=vouchers.c.unpaid_p)), 0
                ).label("overdue_p"),
            )
            .select_from(vouchers)
            .group_by(voucher_class)
        ).all()
        splits = {row.class_name: row for row in split_rows}

        items: List[ClassDuesSummaryItem] = []
        overall_outstanding = ZERO
        for row in sorted(
                class_rows,
                key=lambda r: (-(r.outstanding_p or 0), r.class_name)):
            split = splits.get(row.class_name)
            total_billed = _from_paisa(row.billed_p)
            total_paid = _from_paisa(row.paid_p)
            total_outstanding = _from_paisa(row.outstanding_p)
            current_amount = _from_paisa(split.current_p) if split else ZERO
            overdue_amount = _from_paisa(split.overdue_p) if split else ZERO
            overall_outstanding += total_outstanding
            items.append(
                ClassDuesSummaryItem(
                    class_name=row.class_name,
                    total_students=row.total_students,
                    students_with_dues=row.students_with_dues or 0,
                    total_billed=total_billed,
                    total_paid=total_paid,
                    total_outstanding=total_outstanding,
                    formatted_total_billed=format_pkr(total_billed),
                    formatted_total_paid=format_pkr(total_paid),
                    formatted_total_outstanding=format_pkr(total_outstanding),
                    current_amount=current_amount,
                    overdue_amount=overdue_amount,
                    formatted_current_amount=format_pkr(current_amount),
                    formatted_overdue_amount=format_pkr(overdue_amount),
                )
            )

        return ClassDuesSummaryResponse(
            items=items,
            total_classes=len(items),
            overall_outstanding=overall_outstanding,
            formatted_overall_outstanding=format_pkr(overall_outstanding),
        )

    @staticmethod
    def get_student_dues_detail(
        db: Session,
        student_id: int,
        ref_date: Optional[date] = None,
    ) -> StudentDuesDetailResponse:
        """
        Detailed breakdown of all unpaid billing periods and overdue aging for a single student.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        state = DuesService._compute_student_financial_state(db, student, ref_date)

        if not state:
            return StudentDuesDetailResponse(
                student_id=student.id,
                student_name=student.full_name,
                student_id_code=student.student_id,
                father_name=student.father_name,
                class_name=student.class_name,
                guardian_phone=student.guardian_phone,
                status=student.status,
                total_billed=0.0,
                total_paid=0.0,
                total_outstanding=0.0,
                formatted_total_billed=format_pkr(0.0),
                formatted_total_paid=format_pkr(0.0),
                formatted_total_outstanding=format_pkr(0.0),
                vouchers=[],
            )

        return StudentDuesDetailResponse(
            student_id=state["student_id"],
            student_name=state["student_name"],
            student_id_code=state["student_id_code"],
            father_name=state["father_name"],
            class_name=state["class_name"],
            guardian_phone=state["guardian_phone"],
            status=state["status"],
            total_billed=state["total_charges"],
            total_paid=state["total_paid"],
            total_outstanding=state["outstanding_balance"],
            formatted_total_billed=format_pkr(state["total_charges"]),
            formatted_total_paid=format_pkr(state["total_paid"]),
            formatted_total_outstanding=format_pkr(state["outstanding_balance"]),
            vouchers=state["unpaid_vouchers"],
        )



dues_service = DuesService()
