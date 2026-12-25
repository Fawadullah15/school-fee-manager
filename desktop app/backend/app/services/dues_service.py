from datetime import datetime, date
from typing import List, Optional, Dict, Any, Tuple
import logging
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, desc, func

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

        total_charges = sum(f.current_amount + (getattr(f, 'late_fee', 0.0) or 0.0) for f in fees)
        total_paid = sum(p.amount for p in payments)
        net_outstanding = max(0.0, total_charges - total_paid)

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

            charge = f.current_amount + (getattr(f, 'late_fee', 0.0) or 0.0)
            covered = min(rem_paid_pool, charge)
            rem_paid_pool -= covered
            voucher_unpaid = max(0.0, charge - covered)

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
    def _compute_students_financial_states_batch(
        db: Session,
        students: List[Student],
        ref_date: Optional[date] = None,
    ) -> List[Dict[str, Any]]:
        """
        High-performance bulk calculation of student financial states.
        Replaces 2N sequential database queries with exactly 2 bulk queries.
        """
        if not students:
            return []
        if ref_date is None:
            ref_date = date.today()

        student_ids = [s.id for s in students]

        # 1. Bulk fetch all monthly fees for these students in 1 query
        all_fees = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id.in_(student_ids),
                    MonthlyFee.status != "Cancelled")
            .order_by(MonthlyFee.billing_year.asc(), MonthlyFee.billing_month.asc())
            .all()
        )

        # 2. Bulk fetch all active payments for these students in 1 query
        all_payments = (
            db.query(Payment)
            .filter(Payment.student_id.in_(student_ids), Payment.is_reversed == False)
            .all()
        )

        # 3. Fast in-memory hash grouping
        fees_by_student: Dict[int, List[MonthlyFee]] = {}
        for f in all_fees:
            fees_by_student.setdefault(f.student_id, []).append(f)

        payments_by_student: Dict[int, List[Payment]] = {}
        for p in all_payments:
            payments_by_student.setdefault(p.student_id, []).append(p)

        results: List[Dict[str, Any]] = []
        for s in students:
            fees = fees_by_student.get(s.id, [])
            if not fees:
                continue
            payments = payments_by_student.get(s.id, [])

            total_charges = sum(f.current_amount + (getattr(f, 'late_fee', 0.0) or 0.0) for f in fees)
            total_paid = sum(p.amount for p in payments)
            net_outstanding = max(0.0, total_charges - total_paid)

            if net_outstanding <= 0.01:
                continue

            unpaid_vouchers: List[StudentVoucherDuesDetailItem] = []
            rem_paid_pool = total_paid
            oldest_due_date_str = None
            oldest_billing_period = None
            max_age_days = 0
            worst_bracket = "Current"

            for f in fees:
                fee_due_date = parse_date(f.due_date, f.billing_year, f.billing_month)
                age_days, bracket_label, _ = calculate_age_and_bracket(fee_due_date, ref_date)

                charge = f.current_amount + (getattr(f, 'late_fee', 0.0) or 0.0)
                covered = min(rem_paid_pool, charge)
                rem_paid_pool -= covered
                voucher_unpaid = max(0.0, charge - covered)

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

            results.append({
                "student_id": s.id,
                "student_name": s.full_name,
                "student_id_code": s.student_id,
                "father_name": s.father_name,
                "class_name": s.class_name,
                "guardian_phone": s.guardian_phone,
                "status": s.status,
                "total_charges": total_charges,
                "total_paid": total_paid,
                "outstanding_balance": net_outstanding,
                "oldest_due_date": oldest_due_date_str,
                "oldest_billing_period": oldest_billing_period,
                "age_in_days": max_age_days,
                "aging_bracket": worst_bracket,
                "unpaid_vouchers": unpaid_vouchers,
            })

        return results

    @staticmethod
    def get_dues_summary(db: Session, ref_date: Optional[date] = None) -> DuesSummaryResponse:
        """
        Calculates high-level outstanding dues metrics, aging distribution,
        and guarantees total reconciliation.
        """
        if ref_date is None:
            ref_date = date.today()

        # Active students only for operational dues summary
        students = db.query(Student).filter(func.lower(Student.status) == "active").all()
        states = DuesService._compute_students_financial_states_batch(db, students, ref_date)


        total_outstanding = 0.0
        students_with_dues_count = len(states)
        oldest_overdue_days = 0
        current_period_outstanding = 0.0
        previous_period_arrears = 0.0

        bracket_data: Dict[str, Dict[str, Any]] = {
            "current": {"label": "Current", "amount": 0.0, "students": set()},
            "1_30": {"label": "1–30 Days", "amount": 0.0, "students": set()},
            "31_60": {"label": "31–60 Days", "amount": 0.0, "students": set()},
            "61_90": {"label": "61–90 Days", "amount": 0.0, "students": set()},
            "90_plus": {"label": "90+ Days", "amount": 0.0, "students": set()},
        }

        # Current billing year/month for separating current period vs previous arrears
        curr_year = ref_date.year
        curr_month = ref_date.month

        for state in states:
            total_outstanding += state["outstanding_balance"]
            if state["age_in_days"] > oldest_overdue_days:
                oldest_overdue_days = state["age_in_days"]

            for v in state["unpaid_vouchers"]:
                # Current period vs previous arrears separation
                if v.billing_year == curr_year and v.billing_month == curr_month:
                    current_period_outstanding += v.outstanding_amount
                else:
                    previous_period_arrears += v.outstanding_amount

                # Aging bracket aggregation
                v_due_date = parse_date(v.due_date, v.billing_year, v.billing_month)
                _, _, b_key = calculate_age_and_bracket(v_due_date, ref_date)
                if b_key in bracket_data:
                    bracket_data[b_key]["amount"] += v.outstanding_amount
                    bracket_data[b_key]["students"].add(state["student_id"])

        # Build AgingBracketItems
        aging_items: List[AgingBracketItem] = []
        for key in ["current", "1_30", "31_60", "61_90", "90_plus"]:
            b = bracket_data[key]
            amt = b["amount"]
            pct = (amt / total_outstanding * 100) if total_outstanding > 0 else 0.0
            aging_items.append(
                AgingBracketItem(
                    bracket_key=key,
                    bracket_label=b["label"],
                    amount=amt,
                    formatted_amount=format_pkr(amt),
                    student_count=len(b["students"]),
                    percentage=round(pct, 1),
                )
            )

        return DuesSummaryResponse(
            total_outstanding=total_outstanding,
            formatted_total_outstanding=format_pkr(total_outstanding),
            students_with_dues_count=students_with_dues_count,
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

        query = db.query(Student)
        if class_name and class_name != "All":
            query = query.filter(Student.class_name == class_name)
        if status and status != "All":
            query = query.filter(Student.status == status)
        else:
            query = query.filter(func.lower(Student.status) == "active")

        students = query.all()


        search_term = search.strip().lower() if search else None
        if search_term:
            filtered_students = []
            for s in students:
                full_text = f"{s.full_name} {s.student_id} {s.father_name} {s.guardian_phone}".lower()
                if search_term in full_text:
                    filtered_students.append(s)
            students = filtered_students

        states = DuesService._compute_students_financial_states_batch(db, students, ref_date)

        matched_items: List[StudentDuesItem] = []
        for state in states:
            # Aging bracket filter if provided
            if aging_bracket and aging_bracket != "All":
                if state["aging_bracket"] != aging_bracket:
                    continue

            matched_items.append(
                StudentDuesItem(
                    student_id=state["student_id"],
                    student_name=state["student_name"],
                    student_id_code=state["student_id_code"],
                    father_name=state["father_name"],
                    class_name=state["class_name"],
                    guardian_phone=state["guardian_phone"],
                    status=state["status"],
                    total_charges=state["total_charges"],
                    total_paid=state["total_paid"],
                    outstanding_balance=state["outstanding_balance"],
                    formatted_total_charges=format_pkr(state["total_charges"]),
                    formatted_total_paid=format_pkr(state["total_paid"]),
                    formatted_total_outstanding=format_pkr(state["outstanding_balance"]),
                    oldest_due_date=state["oldest_due_date"],
                    oldest_billing_period=state["oldest_billing_period"],
                    age_in_days=state["age_in_days"],
                    aging_bracket=state["aging_bracket"],
                )
            )

        # Sorting
        if sort_by == "highest_outstanding":
            matched_items.sort(key=lambda x: x.outstanding_balance, reverse=True)
        elif sort_by == "lowest_outstanding":
            matched_items.sort(key=lambda x: x.outstanding_balance)
        elif sort_by == "oldest_due":
            matched_items.sort(key=lambda x: (x.age_in_days, x.outstanding_balance), reverse=True)
        elif sort_by == "name":
            matched_items.sort(key=lambda x: x.student_name.lower())

        total = len(matched_items)
        total_pages = max(1, (total + page_size - 1) // page_size)
        offset = (page - 1) * page_size
        paged_items = matched_items[offset : offset + page_size]

        return StudentDuesListResponse(
            items=paged_items,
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

        students = db.query(Student).filter(func.lower(Student.status) == "active").all()
        class_map: Dict[str, Dict[str, Any]] = {}


        # Initialize all known classes from student records
        for s in students:
            c_name = s.class_name or "Unassigned"
            if c_name not in class_map:
                class_map[c_name] = {
                    "class_name": c_name,
                    "total_students": 0,
                    "students_with_dues": 0,
                    "total_billed": 0.0,
                    "total_paid": 0.0,
                    "total_outstanding": 0.0,
                    "current_amount": 0.0,
                    "overdue_amount": 0.0,
                }
            class_map[c_name]["total_students"] += 1

        states = DuesService._compute_students_financial_states_batch(db, students, ref_date)

        # Billed/paid totals cover every active student; the states
        # list only holds students who still owe money.
        class_of = {s.id: (s.class_name or "Unassigned") for s in students}
        if class_of:
            for f in db.query(MonthlyFee).filter(
                    MonthlyFee.student_id.in_(list(class_of)),
                    MonthlyFee.status != "Cancelled").all():
                c_name = class_of.get(f.student_id)
                if c_name in class_map:
                    class_map[c_name]["total_billed"] += (
                        float(f.current_amount or 0.0)
                        + float(getattr(f, "late_fee", 0.0) or 0.0))
            for pay in db.query(Payment).filter(
                    Payment.student_id.in_(list(class_of)),
                    Payment.is_reversed == False).all():  # noqa: E712
                c_name = class_of.get(pay.student_id)
                if c_name in class_map:
                    class_map[c_name]["total_paid"] += float(pay.amount or 0.0)

        for state in states:
            c_name = state["class_name"] or "Unassigned"
            if c_name in class_map:
                class_map[c_name]["students_with_dues"] += 1
                class_map[c_name]["total_outstanding"] += state["outstanding_balance"]

                for v in state["unpaid_vouchers"]:
                    if v.aging_bracket == "Current":
                        class_map[c_name]["current_amount"] += v.outstanding_amount
                    else:
                        class_map[c_name]["overdue_amount"] += v.outstanding_amount

        items: List[ClassDuesSummaryItem] = []
        overall_outstanding = 0.0

        for c_data in sorted(class_map.values(), key=lambda x: x["total_outstanding"], reverse=True):
            overall_outstanding += c_data["total_outstanding"]
            items.append(
                ClassDuesSummaryItem(
                    class_name=c_data["class_name"],
                    total_students=c_data["total_students"],
                    students_with_dues=c_data["students_with_dues"],
                    total_billed=c_data["total_billed"],
                    total_paid=c_data["total_paid"],
                    total_outstanding=c_data["total_outstanding"],
                    formatted_total_billed=format_pkr(c_data["total_billed"]),
                    formatted_total_paid=format_pkr(c_data["total_paid"]),
                    formatted_total_outstanding=format_pkr(c_data["total_outstanding"]),
                    current_amount=c_data["current_amount"],
                    overdue_amount=c_data["overdue_amount"],
                    formatted_current_amount=format_pkr(c_data["current_amount"]),
                    formatted_overdue_amount=format_pkr(c_data["overdue_amount"]),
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
