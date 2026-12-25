from datetime import datetime, date, timezone, timedelta
from typing import Dict, List, Optional
import calendar
import logging
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy import case, func
from backend.app.schemas.dashboard import (
    MetricCard,
    FeeStatusBreakdown,
    RecentPaymentItem,
    DashboardSummaryResponse,
    FeeCollectionDashboardMetrics,
    FeeCollectionDrilldownItem,
    FeeCollectionDrilldownResponse,
    SearchParentChildItem,
    SearchParentResult,
    SearchStudentResult,
    SearchClassResult,
    SearchPaymentResult,
    SearchFeeResult,
    SearchExpenseResult,
    GlobalSearchResponse,
)


logger = logging.getLogger(__name__)

PERIOD_LABELS: Dict[str, str] = {
    "this_month": "This Month",
    "last_month": "Last Month",
    "this_year": "This Academic Year",
    "all_time": "All Time",
    "today": "Today",
    "this_week": "This Week",
}


def format_pkr(amount: float) -> str:
    """Format numeric amount into standard Pakistani Rupee representation (e.g. Rs. 850,000)"""
    if amount is None or amount == 0:
        return "Rs. 0"
    if amount == int(amount):
        return f"Rs. {int(amount):,}"
    return f"Rs. {amount:,.2f}"


def format_count(count: int) -> str:
    """Format integer count with comma separators"""
    if count is None:
        return "0"
    return f"{count:,}"


class DashboardService:
    @staticmethod
    def get_summary(
        db: Session,
        period: str = "this_month",
        demo: bool = False,
    ) -> DashboardSummaryResponse:
        """
        Calculate authoritative 8 summary cards, fee status distribution,
        and recent payment records from SQLite.
        """
        valid_period = period.lower() if period.lower() in PERIOD_LABELS else "this_month"
        period_display = PERIOD_LABELS[valid_period]

        # Short-TTL per-school cache (30s). Writes through payment /
        # student / fee-generation / expense services invalidate it;
        # TTL bounds staleness from any other write path.
        from backend.app.core.cache import cache as _cache, school_key
        from backend.app.db.tenancy import active_tenant
        _cache_key = school_key(active_tenant(db), "dashboard", "summary",
                                valid_period, bool(demo))
        _cached = _cache.get(_cache_key)
        if _cached is not None:
            return _cached.model_copy(deep=True)

        from backend.app.models.student import Student
        from backend.app.models.monthly_fee import MonthlyFee
        from backend.app.models.payment import Payment
        from backend.app.models.expense import Expense
        from backend.app.services.payment_service import normalize_payment_method_name

        now = datetime.now()
        cur_y, cur_m = now.year, now.month

        # Determine period date boundaries and fee filter clauses
        if valid_period == "this_month":
            y, m = cur_y, cur_m
            month_name = calendar.month_name[m]
            period_subtitle = f"{month_name} {y}"
            _, last_day = calendar.monthrange(y, m)
            start_date_str = f"{y:04d}-{m:02d}-01"
            end_date_str = f"{y:04d}-{m:02d}-{last_day:02d}"
            fee_filter_clause = [MonthlyFee.billing_year == y, MonthlyFee.billing_month == m]
        elif valid_period == "last_month":
            if cur_m == 1:
                y, m = cur_y - 1, 12
            else:
                y, m = cur_y, cur_m - 1
            month_name = calendar.month_name[m]
            period_subtitle = f"{month_name} {y}"
            _, last_day = calendar.monthrange(y, m)
            start_date_str = f"{y:04d}-{m:02d}-01"
            end_date_str = f"{y:04d}-{m:02d}-{last_day:02d}"
            fee_filter_clause = [MonthlyFee.billing_year == y, MonthlyFee.billing_month == m]
        elif valid_period == "this_year":
            y = cur_y
            period_subtitle = f"Academic Year {y}"
            start_date_str = f"{y:04d}-01-01"
            end_date_str = f"{y:04d}-12-31"
            fee_filter_clause = [MonthlyFee.billing_year == y]
        elif valid_period == "today":
            y, m = cur_y, cur_m
            today_iso = now.strftime("%Y-%m-%d")
            period_subtitle = now.strftime("%d %b %Y")
            start_date_str = today_iso
            end_date_str = today_iso
            fee_filter_clause = [MonthlyFee.billing_year == y, MonthlyFee.billing_month == m]
        elif valid_period == "this_week":
            y, m = cur_y, cur_m
            start_of_week = now.date() - timedelta(days=now.weekday())
            end_of_week = start_of_week + timedelta(days=6)
            period_subtitle = f"{start_of_week.strftime('%d %b')} – {end_of_week.strftime('%d %b %Y')}"
            start_date_str = start_of_week.strftime("%Y-%m-%d")
            end_date_str = end_of_week.strftime("%Y-%m-%d")
            fee_filter_clause = [MonthlyFee.billing_year == y, MonthlyFee.billing_month == m]
        else:  # all_time
            period_subtitle = "All Time"
            start_date_str = "1970-01-01"
            end_date_str = "2099-12-31"
            fee_filter_clause = []

        # ── 1. Total Active Students ──
        try:
            active_students_count = (
                db.query(func.count(Student.id))
                .filter(func.lower(Student.status) == "active")
                .scalar()
                or 0
            )
        except Exception:
            active_students_count = 0

        # ── 2. Expected Fees, Penalties, Concessions, Remaining ──
        # Bulk aggregates in SQL (was: load every fee + item row into
        # Python and sum there -- unbounded transfer on Neon).
        try:
            from backend.app.models.monthly_fee import MonthlyFeeItem
            fee_query = (
                db.query(MonthlyFee)
                .join(Student, MonthlyFee.student_id == Student.id)
                .filter(func.lower(Student.status) == "active")
            )
            if fee_filter_clause:
                fee_query = fee_query.filter(*fee_filter_clause)

            expected_fees_amount, penalties_amount, remaining_amount = (
                fee_query.with_entities(
                    func.coalesce(func.sum(MonthlyFee.total_due), 0.0),
                    func.coalesce(func.sum(MonthlyFee.late_fee), 0.0),
                    func.coalesce(func.sum(case(
                        (MonthlyFee.status.in_(
                            ["Unpaid", "Partial", "Partially Paid"])
                         & ((MonthlyFee.current_amount + MonthlyFee.late_fee) > MonthlyFee.paid_amount),
                         (MonthlyFee.current_amount + MonthlyFee.late_fee - MonthlyFee.paid_amount)),
                        else_=0.0)), 0.0),
                ).one())
            expected_fees_amount = float(expected_fees_amount or 0.0)
            penalties_amount = float(penalties_amount or 0.0)
            remaining_amount = float(remaining_amount or 0.0)

            concession_query = (
                db.query(func.coalesce(
                    func.sum(MonthlyFeeItem.concession_amount), 0.0))
                .join(MonthlyFee,
                      MonthlyFeeItem.monthly_fee_id == MonthlyFee.id)
                .join(Student, MonthlyFee.student_id == Student.id)
                .filter(func.lower(Student.status) == "active")
            )
            if fee_filter_clause:
                concession_query = concession_query.filter(*fee_filter_clause)
            concessions_amount = float(concession_query.scalar() or 0.0)
        except Exception:
            expected_fees_amount = 0.0
            penalties_amount = 0.0
            concessions_amount = 0.0
            remaining_amount = 0.0

        # ── 3. Payments Collected in Period ──
        try:
            collected_amount = float(db.query(
                func.coalesce(func.sum(Payment.amount), 0.0)).filter(
                Payment.is_reversed == False,
                Payment.payment_date >= start_date_str,
                Payment.payment_date <= end_date_str,
            ).scalar() or 0.0)
        except Exception:
            collected_amount = 0.0

        # ── 4. Expenses in Period ──
        try:
            exp_start_d = datetime.strptime(start_date_str, "%Y-%m-%d").date()
            exp_end_d = datetime.strptime(end_date_str, "%Y-%m-%d").date()
            expenses_amount = float(db.query(
                func.coalesce(func.sum(Expense.amount), 0.0)).filter(
                Expense.expense_date >= exp_start_d,
                Expense.expense_date <= exp_end_d,
            ).scalar() or 0.0)
        except Exception:
            expenses_amount = 0.0

        # ── 5. Net Revenue = Collected - Expenses ──
        net_revenue_amount = round(collected_amount - expenses_amount, 2)

        # ── 6. Fee Status Distribution Breakdown (Overall cycle status) ──
        try:
            # One GROUP BY instead of loading every fee row.
            by_status = {
                status: (int(count or 0), float(total or 0.0),
                         float(paid or 0.0), float(current or 0.0))
                for status, count, total, paid, current in db.query(
                    MonthlyFee.status,
                    func.count(MonthlyFee.id),
                    func.coalesce(func.sum(MonthlyFee.total_due), 0.0),
                    func.coalesce(func.sum(MonthlyFee.paid_amount), 0.0),
                    func.coalesce(func.sum(MonthlyFee.current_amount), 0.0),
                ).group_by(MonthlyFee.status).all()
            }
            total_billed = sum(v[1] for v in by_status.values())
            paid_count, _, paid_amount, _ = by_status.get(
                "Paid", (0, 0.0, 0.0, 0.0))
            partial_count = sum(by_status.get(s, (0,))[0]
                                for s in ("Partial", "Partially Paid"))
            partial_amount = sum(by_status.get(s, (0, 0, 0.0))[2]
                                 for s in ("Partial", "Partially Paid"))
            unpaid_count, _, _, unpaid_amount = by_status.get(
                "Unpaid", (0, 0.0, 0.0, 0.0))

            paid_pct = round((paid_amount / total_billed * 100), 1) if total_billed > 0 else 0.0
            partial_pct = round((partial_amount / total_billed * 100), 1) if total_billed > 0 else 0.0
            unpaid_pct = round((unpaid_amount / total_billed * 100), 1) if total_billed > 0 else 0.0

            fee_status = FeeStatusBreakdown(
                paid_amount=paid_amount,
                paid_percentage=paid_pct,
                paid_count=paid_count,
                partial_amount=partial_amount,
                partial_percentage=partial_pct,
                partial_count=partial_count,
                unpaid_amount=unpaid_amount,
                unpaid_percentage=unpaid_pct,
                unpaid_count=unpaid_count,
                total_billed_amount=total_billed,
                formatted_total_billed=format_pkr(total_billed),
            )
        except Exception:
            fee_status = FeeStatusBreakdown(
                paid_amount=0.0,
                paid_percentage=0.0,
                paid_count=0,
                partial_amount=0.0,
                partial_percentage=0.0,
                partial_count=0,
                unpaid_amount=0.0,
                unpaid_percentage=0.0,
                unpaid_count=0,
                total_billed_amount=0.0,
                formatted_total_billed="Rs. 0",
            )

        # ── 7. Recent Payments (Latest 5 Records) ──
        recent_payments: List[RecentPaymentItem] = []
        try:
            payments = (
                db.query(Payment)
                .options(joinedload(Payment.student))
                .order_by(Payment.payment_date.desc(), Payment.id.desc())
                .limit(5)
                .all()
            )
            for p in payments:
                student_name = p.student.full_name if p.student else "Student"
                admission_no = p.student.student_id if p.student else "—"
                student_class = p.student.class_name if p.student else "—"
                fmt_date = p.payment_date
                try:
                    fmt_date = datetime.strptime(p.payment_date, "%Y-%m-%d").strftime("%d %b %Y")
                except Exception:
                    pass

                recent_payments.append(
                    RecentPaymentItem(
                        id=p.receipt_number,
                        student_name=student_name,
                        admission_no=admission_no,
                        student_class=student_class,
                        date=p.payment_date,
                        formatted_date=fmt_date,
                        amount=p.amount,
                        formatted_amount=format_pkr(p.amount),
                        payment_method=normalize_payment_method_name(p.payment_method),
                        status="Reversed" if p.is_reversed else "Paid",
                    )
                )
        except Exception:
            recent_payments = []

        is_empty = active_students_count == 0 and collected_amount == 0.0 and len(recent_payments) == 0

        # Construct 8 Cards
        total_students_card = MetricCard(
            label="Total Students",
            value=float(active_students_count),
            formatted_value=format_count(active_students_count),
            period_label="Active Students",
            trend_label=None,
        )
        expected_fees_card = MetricCard(
            label="Expected Fees",
            value=round(expected_fees_amount, 2),
            formatted_value=format_pkr(expected_fees_amount),
            period_label=period_subtitle,
            trend_label=None,
        )
        collected_card = MetricCard(
            label="Collected",
            value=round(collected_amount, 2),
            formatted_value=format_pkr(collected_amount),
            period_label=period_subtitle,
            trend_label=None,
        )
        remaining_card = MetricCard(
            label="Remaining",
            value=round(remaining_amount, 2),
            formatted_value=format_pkr(remaining_amount),
            period_label=period_subtitle,
            trend_label=None,
        )
        penalties_card = MetricCard(
            label="Penalties",
            value=round(penalties_amount, 2),
            formatted_value=format_pkr(penalties_amount),
            period_label=period_subtitle,
            trend_label=None,
        )
        concessions_card = MetricCard(
            label="Concessions",
            value=round(concessions_amount, 2),
            formatted_value=format_pkr(concessions_amount),
            period_label=period_subtitle,
            trend_label=None,
        )
        expenses_card = MetricCard(
            label="Expenses",
            value=round(expenses_amount, 2),
            formatted_value=format_pkr(expenses_amount),
            period_label=period_subtitle,
            trend_label=None,
        )
        net_revenue_card = MetricCard(
            label="Net Revenue",
            value=net_revenue_amount,
            formatted_value=format_pkr(net_revenue_amount),
            period_label=period_subtitle,
            trend_label=None,
        )

        _result = DashboardSummaryResponse(
            period=valid_period,
            period_display_name=period_display,
            # 8 Cards
            total_students=total_students_card,
            expected_fees=expected_fees_card,
            collected=collected_card,
            remaining=remaining_card,
            penalties=penalties_card,
            concessions=concessions_card,
            expenses=expenses_card,
            net_revenue=net_revenue_card,
            # Backward compatibility
            total_collected=collected_card,
            outstanding_dues=remaining_card,
            today_collection=collected_card,
            # Distribution & Recent
            fee_status=fee_status,
            recent_payments=recent_payments,
            is_empty_state=is_empty,
            is_demo_mode=demo,
        )
        _cache.set(_cache_key, _result.model_copy(deep=True), ttl=30.0)
        return _result

    @staticmethod

    def get_fee_collection_dashboard(
        db: Session,
        year: Optional[int] = None,
        month: Optional[int] = None,
        class_name: Optional[str] = "All",
        section: Optional[str] = "All",
    ) -> FeeCollectionDashboardMetrics:
        import calendar
        from backend.app.models.student import Student
        from backend.app.models.monthly_fee import MonthlyFee
        from backend.app.models.payment import Payment
        from backend.app.models.expense import Expense

        now = datetime.now()
        y = year if year and year > 0 else now.year
        m = month if month and 1 <= month <= 12 else now.month

        month_name = (
            calendar.month_name[m] if 1 <= m <= 12 else f"Month {m}"
        )
        period_name = f"{month_name} {y}"

        _, last_day = calendar.monthrange(y, m)
        start_str = f"{y:04d}-{m:02d}-01"
        end_str = f"{y:04d}-{m:02d}-{last_day:02d}"
        start_d = date(y, m, 1)
        end_d = date(y, m, last_day)

        # 1. Total Active Students matching class/section filter
        st_query = db.query(Student).filter(func.lower(Student.status) == "active")
        if class_name and class_name != "All":
            st_query = st_query.filter(Student.class_name == class_name)
        if section and section != "All":
            st_query = st_query.filter(Student.section == section)
        total_students_count = st_query.count()

        # 2. Monthly Fees for this specific billing period (year, month)
        fee_query = (
            db.query(MonthlyFee)
            .join(Student, MonthlyFee.student_id == Student.id)
            .filter(
                MonthlyFee.billing_year == y,
                MonthlyFee.billing_month == m,
                func.lower(Student.status) == "active",
            )
        )
        if class_name and class_name != "All":
            fee_query = fee_query.filter(MonthlyFee.class_name == class_name)
        if section and section != "All":
            fee_query = fee_query.filter(Student.section == section)

        # One aggregate query for totals + status counts (was: load
        # every voucher and item row, sum in Python).
        (total_vouchers, expected_fees, remaining, penalties,
         paid_students, partially_paid_students, unpaid_students) = (
            fee_query.with_entities(
                func.count(MonthlyFee.id),
                func.coalesce(func.sum(MonthlyFee.total_due), 0.0),
                func.coalesce(func.sum(case(
                    (((MonthlyFee.current_amount + MonthlyFee.late_fee)
                      > MonthlyFee.paid_amount),
                     (MonthlyFee.current_amount + MonthlyFee.late_fee - MonthlyFee.paid_amount)),
                    else_=0.0)), 0.0),
                func.coalesce(func.sum(MonthlyFee.late_fee), 0.0),
                func.coalesce(func.sum(case(
                    ((MonthlyFee.status == "Paid")
                     | ((MonthlyFee.total_due > 0)
                        & (MonthlyFee.paid_amount >= MonthlyFee.total_due)),
                     1), else_=0)), 0),
                func.coalesce(func.sum(case(
                    ((MonthlyFee.paid_amount > 0)
                     & ((MonthlyFee.current_amount + MonthlyFee.late_fee) > MonthlyFee.paid_amount),
                     1), else_=0)), 0),
                func.coalesce(func.sum(case(
                    ((MonthlyFee.paid_amount == 0)
                     & (MonthlyFee.total_due > 0), 1), else_=0)), 0),
            ).one())
        total_vouchers = int(total_vouchers or 0)
        expected_fees = float(expected_fees or 0.0)
        remaining = float(remaining or 0.0)
        penalties = float(penalties or 0.0)
        paid_students = int(paid_students or 0)
        partially_paid_students = int(partially_paid_students or 0)
        unpaid_students = int(unpaid_students or 0)

        from backend.app.models.monthly_fee import MonthlyFeeItem
        concession_query = (
            db.query(func.coalesce(
                func.sum(MonthlyFeeItem.concession_amount), 0.0))
            .join(MonthlyFee, MonthlyFeeItem.monthly_fee_id == MonthlyFee.id)
            .join(Student, MonthlyFee.student_id == Student.id)
            .filter(MonthlyFee.billing_year == y,
                    MonthlyFee.billing_month == m,
                    func.lower(Student.status) == "active"))
        if class_name and class_name != "All":
            concession_query = concession_query.filter(
                MonthlyFee.class_name == class_name)
        if section and section != "All":
            concession_query = concession_query.filter(
                Student.section == section)
        concessions = float(concession_query.scalar() or 0.0)
        no_fee_students = max(0, total_students_count - total_vouchers)

        # 3. Payments collected in this month
        p_query = (
            db.query(Payment)
            .join(Student, Payment.student_id == Student.id)
            .filter(
                Payment.is_reversed == False,
                Payment.payment_date >= start_str,
                Payment.payment_date <= end_str,
            )
        )
        if class_name and class_name != "All":
            p_query = p_query.filter(Student.class_name == class_name)
        if section and section != "All":
            p_query = p_query.filter(Student.section == section)

        collected = float(p_query.with_entities(
            func.coalesce(func.sum(Payment.amount), 0.0)).scalar() or 0.0)

        # 4. Expenses for this month
        expenses_total = float(db.query(
            func.coalesce(func.sum(Expense.amount), 0.0)).filter(
            Expense.expense_date >= start_d,
            Expense.expense_date <= end_d,
        ).scalar() or 0.0)

        # 5. Net Revenue = Collected - Expenses
        net_revenue = round(collected - expenses_total, 2)

        return FeeCollectionDashboardMetrics(
            billing_year=y,
            billing_month=m,
            billing_period=period_name,
            class_name=class_name or "All",
            section=section or "All",
            expected_fees=round(expected_fees, 2),
            formatted_expected_fees=format_pkr(expected_fees),
            collected=round(collected, 2),
            formatted_collected=format_pkr(collected),
            remaining=round(remaining, 2),
            formatted_remaining=format_pkr(remaining),
            penalties=round(penalties, 2),
            formatted_penalties=format_pkr(penalties),
            concessions=round(concessions, 2),
            formatted_concessions=format_pkr(concessions),
            expenses=round(expenses_total, 2),
            formatted_expenses=format_pkr(expenses_total),
            net_revenue=net_revenue,
            formatted_net_revenue=format_pkr(net_revenue),
            total_students=total_students_count,
            paid_students=paid_students,
            partially_paid_students=partially_paid_students,
            unpaid_students=unpaid_students,
            no_fee_students=no_fee_students,
            total_vouchers=total_vouchers,
        )

    @staticmethod
    def get_fee_collection_drilldown(
        db: Session,
        drilldown_type: str,
        year: Optional[int] = None,
        month: Optional[int] = None,
        class_name: Optional[str] = "All",
        section: Optional[str] = "All",
        search: Optional[str] = None,
        limit: int = 500,
        offset: int = 0,
    ) -> FeeCollectionDrilldownResponse:
        import calendar
        from backend.app.models.student import Student
        from backend.app.models.monthly_fee import MonthlyFee
        from backend.app.models.payment import Payment
        from backend.app.models.expense import Expense

        now = datetime.now()
        y = year if year and year > 0 else now.year
        m = month if month and 1 <= month <= 12 else now.month

        _, last_day = calendar.monthrange(y, m)
        start_str = f"{y:04d}-{m:02d}-01"
        end_str = f"{y:04d}-{m:02d}-{last_day:02d}"
        start_d = date(y, m, 1)
        end_d = date(y, m, last_day)

        dtype = (drilldown_type or "unpaid").lower().strip()
        search_term = search.lower().strip() if search else ""

        items: List[FeeCollectionDrilldownItem] = []
        title = "Fee Collection Details"
        total_amt = 0.0

        if dtype == "collected":
            title = f"Collected Payments ({calendar.month_name[m]} {y})"
            p_query = (
                db.query(Payment)
                .join(Student, Payment.student_id == Student.id)
                .filter(
                    Payment.is_reversed == False,
                    Payment.payment_date >= start_str,
                    Payment.payment_date <= end_str,
                )
            )
            if class_name and class_name != "All":
                p_query = p_query.filter(Student.class_name == class_name)
            if section and section != "All":
                p_query = p_query.filter(Student.section == section)

            payments = (p_query.options(joinedload(Payment.student))
                        .order_by(Payment.payment_date.desc(), Payment.id.desc()).all())
            for p in payments:
                s = p.student
                s_name = s.full_name if s else "—"
                s_code = s.student_id if s else "—"
                c_name = s.class_name if s else "—"
                sec_name = s.section if s else "—"

                if search_term:
                    if not (
                        search_term in s_name.lower()
                        or search_term in s_code.lower()
                        or search_term in c_name.lower()
                        or search_term in (p.receipt_number or "").lower()
                    ):
                        continue

                amt = float(p.amount or 0.0)
                total_amt += amt
                items.append(
                    FeeCollectionDrilldownItem(
                        id=p.id,
                        student_id=p.student_id,
                        student_name=s_name,
                        student_id_code=s_code,
                        class_name=c_name,
                        section=sec_name,
                        paid_amount=amt,
                        formatted_paid_amount=format_pkr(amt),
                        payment_date=p.payment_date,
                        receipt_number=p.receipt_number,
                        payment_method=p.payment_method,
                        status="Collected",
                    )
                )

        elif dtype == "expenses":
            title = f"School Expenses ({calendar.month_name[m]} {y})"
            exp_query = db.query(Expense).filter(
                Expense.expense_date >= start_d,
                Expense.expense_date <= end_d,
            )
            expenses = (exp_query.options(joinedload(Expense.category))
                        .order_by(Expense.expense_date.desc(), Expense.id.desc()).all())
            for e in expenses:
                cat_name = e.category.name if e.category else "General"
                if search_term:
                    if not (
                        search_term in (e.title or "").lower()
                        or search_term in cat_name.lower()
                        or search_term in (e.description or "").lower()
                    ):
                        continue

                amt = float(e.amount or 0.0)
                total_amt += amt
                items.append(
                    FeeCollectionDrilldownItem(
                        id=e.id,
                        expense_title=e.title,
                        expense_category=cat_name,
                        expense_date=e.expense_date.strftime("%Y-%m-%d") if e.expense_date else "—",
                        expense_amount=amt,
                        formatted_expense_amount=format_pkr(amt),
                        payment_method=e.payment_method,
                        expense_description=e.description,
                        status="Expense",
                    )
                )

        else:
            # Student fee voucher queries
            fee_query = (
                db.query(MonthlyFee)
                .join(Student, MonthlyFee.student_id == Student.id)
                .filter(
                    MonthlyFee.billing_year == y,
                    MonthlyFee.billing_month == m,
                    func.lower(Student.status) == "active",
                )
            )
            if class_name and class_name != "All":
                fee_query = fee_query.filter(MonthlyFee.class_name == class_name)
            if section and section != "All":
                fee_query = fee_query.filter(Student.section == section)

            fees = (fee_query.options(joinedload(MonthlyFee.student),
                                      selectinload(MonthlyFee.items))
                    .order_by(MonthlyFee.class_name.asc(), MonthlyFee.id.asc()).all())

            for f in fees:
                s = f.student
                s_name = s.full_name if s else "—"
                s_code = s.student_id if s else "—"
                father_n = s.father_name if s else "—"
                c_name = f.class_name or (s.class_name if s else "—")
                sec_name = s.section if s else "—"

                tot_f = float(f.total_due or 0.0)
                p_amt = float(f.paid_amount or 0.0)
                r_bal = float(f.remaining_balance or 0.0)
                lat_amt = float(f.late_fee or 0.0)
                conc_amt = sum(float(it.concession_amount or 0.0) for it in (f.items or []))

                is_paid = f.status == "Paid" or (tot_f > 0 and p_amt >= tot_f)
                is_partial = p_amt > 0 and r_bal > 0
                is_unpaid = p_amt == 0 and tot_f > 0

                # Check match by drilldown type
                match = False
                if dtype == "paid" and is_paid:
                    title = f"Paid Students ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += p_amt
                elif dtype == "partially_paid" and is_partial:
                    title = f"Partially Paid Students ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += r_bal
                elif dtype == "unpaid" and is_unpaid:
                    title = f"Unpaid Students ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += r_bal
                elif dtype == "remaining" and r_bal > 0:
                    title = f"Students with Outstanding Balance ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += r_bal
                elif dtype == "penalties" and lat_amt > 0:
                    title = f"Students with Late Penalties ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += lat_amt
                elif dtype == "concessions" and conc_amt > 0:
                    title = f"Students with Concessions ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += conc_amt
                elif dtype in ("total_students", "expected"):
                    title = f"Monthly Fee Vouchers ({calendar.month_name[m]} {y})"
                    match = True
                    total_amt += tot_f

                if not match:
                    continue

                if search_term:
                    if not (
                        search_term in s_name.lower()
                        or search_term in s_code.lower()
                        or search_term in father_n.lower()
                        or search_term in c_name.lower()
                        or search_term in (sec_name or "").lower()
                    ):
                        continue

                items.append(
                    FeeCollectionDrilldownItem(
                        id=f.id,
                        student_id=f.student_id,
                        student_name=s_name,
                        student_id_code=s_code,
                        father_name=father_n,
                        class_name=c_name,
                        section=sec_name,
                        total_fee=tot_f,
                        formatted_total_fee=format_pkr(tot_f),
                        paid_amount=p_amt,
                        formatted_paid_amount=format_pkr(p_amt),
                        remaining_balance=r_bal,
                        formatted_remaining_balance=format_pkr(r_bal),
                        penalty=lat_amt,
                        formatted_penalty=format_pkr(lat_amt),
                        concession=conc_amt,
                        formatted_concession=format_pkr(conc_amt),
                        status=f.status,
                        payment_date=f.due_date,
                    )
                )

        # Bounded response: totals cover every matched row, items are
        # one page (default 500, max 500) of the same list shape.
        from backend.app.core.pagination import clamp_limit, clamp_offset
        _limit = clamp_limit(limit, default=500, maximum=500)
        _offset = clamp_offset(offset)
        return FeeCollectionDrilldownResponse(
            drilldown_type=dtype,
            title=title,
            total_count=len(items),
            total_amount=round(total_amt, 2),
            formatted_total_amount=format_pkr(total_amt),
            items=items[_offset:_offset + _limit],
        )

    @staticmethod
    def global_search(db: Session, query: str) -> GlobalSearchResponse:
        """
        Unified multi-category global search across:
        1. Students (name, ID, roll number, father name, phone, class, section)
        2. Classes (class name, section, enrolled students, financial snapshot)
        3. Payments & Receipts (receipt number, student name, reference, notes, amount, method)
        4. Fee Vouchers (billing period, student name, total due, paid amount, status)
        5. Expenses (title, category, vendor, amount, description)
        6. Parents (father/guardian name, phone, linked enrolled children)
        """
        q = (query or "").strip()
        if not q:
            return GlobalSearchResponse(query="", total_results=0)

        from backend.app.models.student import Student
        from backend.app.models.payment import Payment, PaymentAllocation
        from backend.app.models.monthly_fee import MonthlyFee
        from backend.app.models.expense import Expense, ExpenseCategory
        from backend.app.models.academic import SchoolClass, SchoolSection
        from backend.app.services.payment_service import normalize_payment_method_name
        from sqlalchemy import or_, func

        q_pattern = f"%{q}%"

        is_num = False
        num_val = 0.0
        try:
            clean_num = q.replace(",", "").replace("rs.", "").replace("rs", "").replace("Rs.", "").replace("Rs", "").strip()
            num_val = float(clean_num)
            is_num = True
        except ValueError:
            is_num = False

        # ── 1. STUDENTS ──
        student_filters = [
            Student.first_name.ilike(q_pattern),
            Student.last_name.ilike(q_pattern),
            func.concat(func.coalesce(Student.first_name, ""), " ", func.coalesce(Student.last_name, "")).ilike(q_pattern),
            Student.student_id.ilike(q_pattern),
            Student.father_name.ilike(q_pattern),
            Student.guardian_phone.ilike(q_pattern),
            Student.class_name.ilike(q_pattern),
            Student.section.ilike(q_pattern),
        ]
        if is_num:
            student_filters.append(Student.monthly_fee == num_val)

        students_raw = (
            db.query(Student)
            .filter(or_(*student_filters))
            .limit(20)
            .all()
        )

        # Bulk balance + last-payment for all matched students in 2
        # queries (was 2 queries PER student).
        _sids = [s.id for s in students_raw]
        _fee_agg = {}
        _last_pay = {}
        if _sids:
            _unpaid = MonthlyFee.status.in_(
                ["Unpaid", "Partial", "Partially Paid"])
            for sid_, fee_count, balance, any_paid in db.query(
                    MonthlyFee.student_id,
                    func.count(MonthlyFee.id),
                    func.coalesce(func.sum(case(
                        (_unpaid & ((MonthlyFee.current_amount
                                     + MonthlyFee.late_fee)
                                    > MonthlyFee.paid_amount),
                         (MonthlyFee.current_amount + MonthlyFee.late_fee - MonthlyFee.paid_amount)),
                        else_=0.0)), 0.0),
                    func.coalesce(func.sum(case(
                        (_unpaid & (MonthlyFee.paid_amount > 0), 1),
                        else_=0)), 0),
            ).filter(MonthlyFee.student_id.in_(_sids)).group_by(
                    MonthlyFee.student_id).all():
                _fee_agg[sid_] = (int(fee_count or 0),
                                  float(balance or 0.0), int(any_paid or 0))
            _rn = func.row_number().over(
                partition_by=Payment.student_id,
                order_by=(Payment.payment_date.desc(), Payment.id.desc())
            ).label("rn")
            _ranked = (db.query(Payment.id.label("pid"), _rn)
                       .filter(Payment.student_id.in_(_sids),
                               Payment.is_reversed == False)  # noqa: E712
                       .subquery())
            for pay in (db.query(Payment)
                        .join(_ranked, _ranked.c.pid == Payment.id)
                        .filter(_ranked.c.rn == 1).all()):
                _last_pay[pay.student_id] = pay

        students_res: List[SearchStudentResult] = []
        for s in students_raw:
            fee_count, curr_bal, any_paid = _fee_agg.get(s.id, (0, 0.0, 0))
            if not fee_count:
                f_status = "No Fees"
            elif curr_bal <= 0:
                f_status = "Paid"
            elif any_paid:
                f_status = "Partially Paid"
            else:
                f_status = "Unpaid"
            last_payment = _last_pay.get(s.id)

            students_res.append(
                SearchStudentResult(
                    id=s.id,
                    student_id=s.student_id,
                    full_name=s.full_name,
                    first_name=s.first_name,
                    last_name=s.last_name,
                    father_name=s.father_name,
                    guardian_phone=s.guardian_phone,
                    class_name=s.class_name,
                    section=s.section,
                    status=s.status or "Active",
                    monthly_fee=float(s.monthly_fee or 0.0),
                    formatted_monthly_fee=format_pkr(s.monthly_fee or 0.0),
                    current_balance=round(curr_bal, 2),
                    formatted_current_balance=format_pkr(curr_bal),
                    fee_status=f_status,
                    last_payment_id=last_payment.id if last_payment else None,
                    last_payment_receipt=last_payment.receipt_number if last_payment else None,
                    last_payment_amount=last_payment.amount if last_payment else None,
                    formatted_last_payment_amount=format_pkr(last_payment.amount) if last_payment else None,
                    last_payment_date=last_payment.payment_date if last_payment else None,
                )
            )

        # ── 2. CLASSES ──
        classes_db = (db.query(SchoolClass)
                      .options(selectinload(SchoolClass.sections))
                      .filter(SchoolClass.name.ilike(q_pattern))
                      .limit(20).all())
        class_names = set(c.name for c in classes_db)

        matched_student_classes = (
            db.query(Student.class_name)
            .filter(Student.class_name.ilike(q_pattern))
            .distinct()
            .all()
        )
        for row in matched_student_classes:
            if row[0]:
                class_names.add(row[0])

        # Bulk per-class aggregates in 2 queries (was 2 queries per
        # class, loading every student/fee row).
        _class_names = sorted(class_names)[:20]
        _stu_agg = {}
        _fee_class_agg = {}
        if _class_names:
            for c_name, total_stu, active_stu in db.query(
                    Student.class_name, func.count(Student.id),
                    func.coalesce(func.sum(case(
                        (func.lower(Student.status) == "active", 1),
                        else_=0)), 0),
            ).filter(Student.class_name.in_(_class_names)).group_by(
                    Student.class_name).all():
                _stu_agg[c_name] = (int(total_stu or 0), int(active_stu or 0))
            for c_name, billed, collected, outstanding in db.query(
                    MonthlyFee.class_name,
                    func.coalesce(func.sum(MonthlyFee.total_due), 0.0),
                    func.coalesce(func.sum(MonthlyFee.paid_amount), 0.0),
                    func.coalesce(func.sum(case(
                        (MonthlyFee.status.in_(
                            ["Unpaid", "Partial", "Partially Paid"])
                         & ((MonthlyFee.current_amount + MonthlyFee.late_fee) > MonthlyFee.paid_amount),
                         (MonthlyFee.current_amount + MonthlyFee.late_fee - MonthlyFee.paid_amount)),
                        else_=0.0)), 0.0),
            ).filter(MonthlyFee.class_name.in_(_class_names)).group_by(
                    MonthlyFee.class_name).all():
                _fee_class_agg[c_name] = (float(billed or 0.0),
                                          float(collected or 0.0),
                                          float(outstanding or 0.0))

        classes_res: List[SearchClassResult] = []
        for c_name in _class_names:
            c_obj = next((c for c in classes_db if c.name == c_name), None)
            sections = [sec.name for sec in c_obj.sections] if c_obj else []
            total_stu, active_stu = _stu_agg.get(c_name, (0, 0))
            c_billed, c_collected, c_out = _fee_class_agg.get(
                c_name, (0.0, 0.0, 0.0))
            classes_res.append(
                SearchClassResult(
                    id=c_obj.id if c_obj else None,
                    name=c_name,
                    sections=sections,
                    student_count=total_stu,
                    active_student_count=active_stu,
                    total_billed=round(c_billed, 2),
                    formatted_total_billed=format_pkr(c_billed),
                    total_collected=round(c_collected, 2),
                    formatted_total_collected=format_pkr(c_collected),
                    total_outstanding=round(c_out, 2),
                    formatted_total_outstanding=format_pkr(c_out),
                )
            )

        # ── 3. PAYMENTS & RECEIPTS ──
        payment_filters = [
            Payment.receipt_number.ilike(q_pattern),
            Payment.reference_number.ilike(q_pattern),
            Payment.notes.ilike(q_pattern),
            Student.first_name.ilike(q_pattern),
            Student.last_name.ilike(q_pattern),
            (Student.first_name + " " + Student.last_name).ilike(q_pattern),
            Student.student_id.ilike(q_pattern),
        ]
        if is_num:
            payment_filters.append(Payment.amount == num_val)

        payments_raw = (
            db.query(Payment)
            .options(joinedload(Payment.student),
                     selectinload(Payment.allocations)
                     .joinedload(PaymentAllocation.monthly_fee))
            .join(Student, Payment.student_id == Student.id)
            .filter(or_(*payment_filters))
            .order_by(Payment.payment_date.desc(), Payment.id.desc())
            .limit(20)
            .all()
        )

        payments_res: List[SearchPaymentResult] = []
        for p in payments_raw:
            st = p.student
            periods = [a.monthly_fee.billing_period for a in p.allocations if a.monthly_fee]

            fmt_date = "—"
            if p.payment_date:
                try:
                    fmt_date = datetime.strptime(p.payment_date, "%Y-%m-%d").strftime("%d %b %Y")
                except Exception:
                    fmt_date = p.payment_date

            payments_res.append(
                SearchPaymentResult(
                    id=p.id,
                    receipt_number=p.receipt_number,
                    student_id=p.student_id,
                    student_name=st.full_name if st else "—",
                    student_id_code=st.student_id if st else "—",
                    class_name=st.class_name if st else "—",
                    amount=float(p.amount),
                    formatted_amount=format_pkr(p.amount),
                    payment_date=p.payment_date,
                    formatted_payment_date=fmt_date,
                    payment_method=normalize_payment_method_name(p.payment_method),
                    reference_number=p.reference_number,
                    notes=p.notes,
                    is_reversed=p.is_reversed,
                    billing_periods=periods,
                )
            )

        # ── 4. MONTHLY FEES ──
        fee_filters = [
            MonthlyFee.billing_period.ilike(q_pattern),
            MonthlyFee.class_name.ilike(q_pattern),
            MonthlyFee.status.ilike(q_pattern),
            Student.first_name.ilike(q_pattern),
            Student.last_name.ilike(q_pattern),
            (Student.first_name + " " + Student.last_name).ilike(q_pattern),
            Student.student_id.ilike(q_pattern),
        ]
        if is_num:
            fee_filters.extend([
                MonthlyFee.total_due == num_val,
                MonthlyFee.current_amount == num_val,
                MonthlyFee.paid_amount == num_val,
            ])

        fees_raw = (
            db.query(MonthlyFee)
            .options(joinedload(MonthlyFee.student),
                     selectinload(MonthlyFee.items))
            .join(Student, MonthlyFee.student_id == Student.id)
            .filter(or_(*fee_filters))
            .order_by(MonthlyFee.billing_year.desc(), MonthlyFee.billing_month.desc(), MonthlyFee.id.desc())
            .limit(20)
            .all()
        )

        fees_res: List[SearchFeeResult] = []
        for f in fees_raw:
            st = f.student
            rem = max(0.0, float(f.total_due) - float(f.paid_amount))
            norm_status = "Partially Paid" if f.status == "Partial" else f.status
            conc_val = sum(float(it.concession_amount or 0.0) for it in f.items) if f.items else 0.0
            fees_res.append(
                SearchFeeResult(
                    id=f.id,
                    student_id=f.student_id,
                    student_name=st.full_name if st else "—",
                    student_id_code=st.student_id if st else "—",
                    class_name=f.class_name or (st.class_name if st else "—"),
                    billing_period=f.billing_period,
                    billing_month=f.billing_month,
                    billing_year=f.billing_year,
                    current_amount=float(f.current_amount),
                    formatted_current_amount=format_pkr(f.current_amount),
                    previous_arrears=float(f.previous_arrears or 0.0),
                    formatted_previous_arrears=format_pkr(f.previous_arrears or 0.0),
                    late_fee=float(f.late_fee or 0.0),
                    formatted_late_fee=format_pkr(f.late_fee or 0.0),
                    concession_amount=round(conc_val, 2),
                    formatted_concession_amount=format_pkr(conc_val),
                    total_due=float(f.total_due),
                    formatted_total_due=format_pkr(f.total_due),
                    paid_amount=float(f.paid_amount),
                    formatted_paid_amount=format_pkr(f.paid_amount),
                    remaining_balance=round(rem, 2),
                    formatted_remaining_balance=format_pkr(rem),
                    status=norm_status,
                    due_date=f.due_date,
                )
            )


        # ── 5. EXPENSES ──
        expense_filters = [
            Expense.title.ilike(q_pattern),
            Expense.description.ilike(q_pattern),
            Expense.vendor.ilike(q_pattern),
            Expense.payment_method.ilike(q_pattern),
            ExpenseCategory.name.ilike(q_pattern),
        ]
        if is_num:
            expense_filters.append(Expense.amount == num_val)

        expenses_raw = (
            db.query(Expense)
            .options(joinedload(Expense.category))
            .outerjoin(ExpenseCategory, Expense.category_id == ExpenseCategory.id)
            .filter(or_(*expense_filters))
            .order_by(Expense.expense_date.desc(), Expense.id.desc())
            .limit(20)
            .all()
        )

        expenses_res: List[SearchExpenseResult] = []
        for e in expenses_raw:
            cat_name = e.category.name if e.category else "General"
            date_str = str(e.expense_date) if e.expense_date else ""
            fmt_date = e.expense_date.strftime("%d %b %Y") if hasattr(e.expense_date, "strftime") else date_str
            expenses_res.append(
                SearchExpenseResult(
                    id=e.id,
                    title=e.title,
                    category_name=cat_name,
                    amount=float(e.amount),
                    formatted_amount=format_pkr(e.amount),
                    expense_date=date_str,
                    formatted_date=fmt_date,
                    payment_method=e.payment_method or "Cash",
                    vendor=e.vendor,
                    description=e.description,
                )
            )

        # ── 6. PARENTS ──
        parent_students = (
            db.query(Student)
            .filter(
                or_(
                    Student.father_name.ilike(q_pattern),
                    Student.guardian_phone.ilike(q_pattern),
                )
            )
            .limit(200)
            .all()
        )
        parents_map: Dict[str, List[Student]] = {}
        for st in parent_students:
            f_name = (st.father_name or "").strip()
            if f_name:
                if f_name not in parents_map:
                    parents_map[f_name] = []
                parents_map[f_name].append(st)

        parents_res: List[SearchParentResult] = []
        for f_name, children in list(parents_map.items())[:10]:
            phone = next((c.guardian_phone for c in children if c.guardian_phone), None)
            parents_res.append(
                SearchParentResult(
                    father_name=f_name,
                    guardian_phone=phone,
                    children_count=len(children),
                    children=[
                        SearchParentChildItem(
                            id=c.id,
                            student_id=c.student_id,
                            full_name=c.full_name,
                            class_name=c.class_name,
                            section=c.section,
                            status=c.status or "Active",
                        )
                        for c in children
                    ],
                )
            )

        total_count = (
            len(students_res)
            + len(classes_res)
            + len(payments_res)
            + len(fees_res)
            + len(expenses_res)
            + len(parents_res)
        )

        return GlobalSearchResponse(
            query=q,
            total_results=total_count,
            students=students_res,
            classes=classes_res,
            payments=payments_res,
            fees=fees_res,
            expenses=expenses_res,
            parents=parents_res,
        )


dashboard_service = DashboardService()



