"""Phase 4 stream G: dues SQL aggregation equivalence.

The dues summary / class summary / student list used to load every
student, fee and payment into Python (3.2 s / 5.3 s / 2.7 s at
1,500 students per school). They now aggregate in SQL with integer
paisa arithmetic. These tests pin the exact semantics that must not
change: arrears chains (previous_arrears never double-counted),
concessions and one-time heads (already inside current_amount),
partial payments, overpayment, reversed payments, cancelled fees,
paisa thresholds, invalid due dates, inactive students and
second-school isolation -- first with hand-computed values, then
against an independent Python reference over 300 seeded students.

Timing-free on purpose: scale timing is evidenced by the manual
scale script (1,500 students/school), not by a CI clock assertion.
"""
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import create_engine, insert
from sqlalchemy.orm import sessionmaker

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import backend.app.db.base  # noqa: F401  (registers all models)
from backend.app.db.base import Base
from backend.app.db.tenancy import TENANT_INFO_KEY
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.services.dues_service import DuesService

REF = date(2026, 12, 28)
D = Decimal


def _session():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(bind=engine)
    return engine, sessionmaker(bind=engine, autoflush=False)()


def _student(sid, school=1, cls="Grade 5", status="Active", first=None,
             last="Test", father="Father Test", phone="03001112233"):
    return {
        "id": sid, "school_id": school, "student_id": f"ST-{sid:03d}",
        "first_name": first or f"Student{sid}", "last_name": last,
        "father_name": father, "guardian_phone": phone,
        "class_name": cls, "section": "A", "admission_date": "2026-01-05",
        "monthly_fee": D("5000"), "discount": D("0"), "status": status,
    }


_fee_id = 0
_pay_id = 0


def _fee(student_id, year, month, current, school=1, late="0", prev="0",
         due=None, status="Unpaid", cls="Grade 5"):
    global _fee_id
    _fee_id += 1
    current, late, prev = D(current), D(late), D(prev)
    return {
        "id": _fee_id, "school_id": school, "student_id": student_id,
        "billing_year": year, "billing_month": month,
        "billing_period": f"{year}-{month:02d}", "class_name": cls,
        "due_date": due if due is not None else f"{year}-{month:02d}-10",
        "current_amount": current, "previous_arrears": prev,
        "late_fee": late, "total_due": current + late + prev,
        "paid_amount": D("0"), "status": status,
    }


def _pay(student_id, amount, school=1, reversed_=False):
    global _pay_id
    _pay_id += 1
    return {
        "id": _pay_id, "school_id": school, "student_id": student_id,
        "receipt_number": f"PAY-{_pay_id:06d}", "amount": D(amount),
        "payment_method": "Cash", "payment_date": "2026-12-05",
        "is_reversed": reversed_,
    }


@pytest.fixture()
def tricky_db():
    """Hand-computed seed; expectations are worked out in each test."""
    global _fee_id, _pay_id
    _fee_id = _pay_id = 0
    engine, db = _session()
    students = [
        _student(1),                                   # arrears chain
        _student(2),                                   # concession/one-time
        _student(3),                                   # overpaid
        _student(4, cls="Grade 6"),                    # exactly paid
        _student(5, cls="Grade 6"),                    # reversed payment
        _student(6, cls="Grade 6"),                    # cancelled fee
        _student(7, cls="Grade 6"),                    # two 1-paisa vouchers
        _student(8, cls="Grade 6"),                    # net exactly 1 paisa
        _student(9),                                   # invalid due dates
        _student(10),                                  # future due date
        _student(11, status="Left"),                   # inactive
        _student(12, school=2),                        # second school
        _student(13, cls="Grade 7", first="Zainab", last="Tariq",
                 father="Tariq Aziz", phone="03009998877"),
        _student(14, cls="Grade 7", first="Per%cent", last="Sign"),
    ]
    students[12]["student_id"] = "ZZ-SEARCH"
    fees = [
        # S1: previous_arrears carries the chain; charges are
        # current+late only (5000 + 5250 + 5000 = 15250).
        _fee(1, 2026, 8, "5000"),
        _fee(1, 2026, 9, "5000", late="250", prev="5000"),
        _fee(1, 2026, 10, "5000", prev="10250"),
        # S2: Nov current is net of a Rs. 2,000 concession plus a
        # Rs. 500 one-time head on Rs. 6,000 tuition.
        _fee(2, 2026, 11, "4500"),
        _fee(2, 2026, 12, "4000"),
        _fee(3, 2026, 12, "3000"),
        _fee(4, 2026, 12, "2000", cls="Grade 6"),
        _fee(5, 2026, 12, "2000", cls="Grade 6"),
        _fee(6, 2026, 11, "7000", cls="Grade 6", status="Cancelled"),
        _fee(6, 2026, 12, "1000", cls="Grade 6"),
        _fee(7, 2026, 10, "0.01", cls="Grade 6"),
        _fee(7, 2026, 11, "0.01", cls="Grade 6"),
        _fee(8, 2026, 12, "100.01", cls="Grade 6"),
        _fee(9, 2026, 2, "800", due="2026-02-30"),
        _fee(9, 2026, 6, "1200", due="not-a-date"),
        _fee(10, 2026, 12, "2500", due="2027-01-05"),
        _fee(11, 2026, 12, "9000"),
        _fee(12, 2026, 12, "99999", school=2),
        _fee(13, 2026, 12, "1111.11", cls="Grade 7"),
        _fee(14, 2026, 12, "100", cls="Grade 7"),
    ]
    payments = [
        _pay(1, "6000"),          # covers Aug + Rs. 1,000 of Sep
        _pay(2, "2000"),          # partial
        _pay(3, "5000"),          # overpay Rs. 3,000 fee
        _pay(4, "2000"),
        _pay(5, "2000", reversed_=True),
        _pay(5, "500"),
        _pay(8, "100"),
        _pay(13, "111.11"),
    ]
    with engine.begin() as conn:
        conn.execute(insert(School), [
            {"id": 1, "name": "One", "slug": "one", "is_active": True,
             "plan": "Trial"},
            {"id": 2, "name": "Two", "slug": "two", "is_active": True,
             "plan": "Trial"},
        ])
        conn.execute(insert(Student), students)
        conn.execute(insert(MonthlyFee), fees)
        conn.execute(insert(Payment), payments)
    db.info[TENANT_INFO_KEY] = 1
    yield db
    db.close()
    engine.dispose()


def _dec(value):
    return Decimal(str(value))


def test_summary_exact_totals_and_aging(tricky_db):
    s = DuesService.get_dues_summary(tricky_db, ref_date=REF)
    assert s.students_with_dues_count == 9
    assert _dec(s.total_outstanding) == D("23850.02")
    assert _dec(s.current_period_outstanding) == D("10100")
    assert _dec(s.previous_period_arrears) == D("13750")
    assert s.oldest_overdue_days == 321
    aging = {b.bracket_key: b for b in s.aging_breakdown}
    assert _dec(aging["current"].amount) == D("2500")
    assert aging["current"].student_count == 1
    assert _dec(aging["1_30"].amount) == D("7600")
    assert aging["1_30"].student_count == 5
    assert _dec(aging["31_60"].amount) == D("2500")
    assert aging["31_60"].student_count == 1
    assert _dec(aging["61_90"].amount) == D("5000")
    assert aging["61_90"].student_count == 1
    assert _dec(aging["90_plus"].amount) == D("6250")
    assert aging["90_plus"].student_count == 2
    # Aging excludes the two 1-paisa vouchers (S7) by design.
    assert sum(_dec(b.amount) for b in s.aging_breakdown) == D("23850.00")


def test_class_summary_exact_and_reconciles(tricky_db):
    c = DuesService.get_class_dues_summary(tricky_db, ref_date=REF)
    assert c.total_classes == 3
    assert _dec(c.overall_outstanding) == D("23850.02")
    by_name = {i.class_name: i for i in c.items}
    assert [i.class_name for i in c.items] == ["Grade 5", "Grade 6", "Grade 7"]

    g5 = by_name["Grade 5"]  # S1, S2, S3 (overpaid), S9, S10; not Left/S2-school
    assert g5.total_students == 5
    assert g5.students_with_dues == 4
    assert _dec(g5.total_billed) == D("31250")
    assert _dec(g5.total_paid) == D("13000")  # includes S3 overpayment
    assert _dec(g5.total_outstanding) == D("20250")
    assert _dec(g5.current_amount) == D("2500")
    assert _dec(g5.overdue_amount) == D("17750")

    g6 = by_name["Grade 6"]
    assert g6.total_students == 5
    assert g6.students_with_dues == 3
    assert _dec(g6.total_billed) == D("5100.03")   # cancelled fee excluded
    assert _dec(g6.total_paid) == D("2600")        # reversed excluded
    assert _dec(g6.total_outstanding) == D("2500.02")
    assert _dec(g6.current_amount) == D("0")
    assert _dec(g6.overdue_amount) == D("2500")

    g7 = by_name["Grade 7"]
    assert _dec(g7.total_billed) == D("1211.11")
    assert _dec(g7.total_paid) == D("111.11")
    assert _dec(g7.total_outstanding) == D("1100")


def test_student_list_sorting_pagination_filters(tricky_db):
    page = DuesService.get_student_dues(
        tricky_db, page=1, page_size=50, ref_date=REF)
    assert page.total == 9
    assert [i.student_id for i in page.items] == [1, 2, 10, 9, 5, 6, 13, 14, 7]
    s1 = page.items[0]
    assert _dec(s1.total_charges) == D("15250")
    assert _dec(s1.total_paid) == D("6000")
    assert _dec(s1.outstanding_balance) == D("9250")
    assert s1.oldest_billing_period == "2026-09"
    assert s1.oldest_due_date == "2026-09-10"
    assert s1.age_in_days == 109
    assert s1.aging_bracket == "90+ Days"
    s7 = page.items[-1]  # 1-paisa vouchers: in dues, no aging voucher
    assert _dec(s7.outstanding_balance) == D("0.02")
    assert s7.oldest_due_date is None
    assert s7.age_in_days == 0
    assert s7.aging_bracket == "Current"

    page2 = DuesService.get_student_dues(
        tricky_db, page=2, page_size=4, ref_date=REF)
    assert [i.student_id for i in page2.items] == [5, 6, 13, 14]
    assert page2.total == 9 and page2.total_pages == 3
    beyond = DuesService.get_student_dues(
        tricky_db, page=99, page_size=4, ref_date=REF)
    assert beyond.items == [] and beyond.total == 9

    oldest = DuesService.get_student_dues(
        tricky_db, sort_by="oldest_due", page_size=50, ref_date=REF)
    assert [i.student_id for i in oldest.items] == [9, 1, 2, 5, 6, 13, 14, 10, 7]
    lowest = DuesService.get_student_dues(
        tricky_db, sort_by="lowest_outstanding", page_size=50, ref_date=REF)
    assert [i.student_id for i in lowest.items] == [7, 14, 6, 13, 5, 9, 10, 2, 1]
    by_name = DuesService.get_student_dues(
        tricky_db, sort_by="name", page_size=50, ref_date=REF)
    assert by_name.items[0].student_name == "Per%cent Sign"
    assert by_name.items[-1].student_name == "Zainab Tariq"

    assert [i.student_id for i in DuesService.get_student_dues(
        tricky_db, aging_bracket="90+ Days", ref_date=REF).items] == [1, 9]
    assert [i.student_id for i in DuesService.get_student_dues(
        tricky_db, aging_bracket="Current", ref_date=REF).items] == [10, 7]
    assert DuesService.get_student_dues(
        tricky_db, aging_bracket="Bogus", ref_date=REF).total == 0
    assert [i.student_id for i in DuesService.get_student_dues(
        tricky_db, class_name="Grade 6", ref_date=REF).items] == [5, 6, 7]
    # status=All keeps the historical active-only behaviour.
    assert DuesService.get_student_dues(
        tricky_db, status="All", ref_date=REF).total == 9
    left = DuesService.get_student_dues(
        tricky_db, status="Left", ref_date=REF)
    assert [i.student_id for i in left.items] == [11]
    assert _dec(left.items[0].outstanding_balance) == D("9000")


def test_student_list_search(tricky_db):
    for term in ("zainab", "ZZ-SEARCH", "tariq aziz", "9998877"):
        result = DuesService.get_student_dues(
            tricky_db, search=term, ref_date=REF)
        assert [i.student_id for i in result.items] == [13], term
    # LIKE wildcards in the term are literal, not patterns.
    for term in ("%", "per%cent"):
        result = DuesService.get_student_dues(
            tricky_db, search=term, ref_date=REF)
        assert [i.student_id for i in result.items] == [14], term


def test_second_school_isolation(tricky_db):
    tricky_db.info[TENANT_INFO_KEY] = 2
    s = DuesService.get_dues_summary(tricky_db, ref_date=REF)
    assert s.students_with_dues_count == 1
    assert _dec(s.total_outstanding) == D("99999")
    c = DuesService.get_class_dues_summary(tricky_db, ref_date=REF)
    assert c.total_classes == 1
    assert c.items[0].class_name == "Grade 5"  # same name, other school
    assert c.items[0].total_students == 1
    assert _dec(c.items[0].total_outstanding) == D("99999")
    assert DuesService.get_student_dues(
        tricky_db, search="zainab", ref_date=REF).total == 0


def test_detail_matches_fifo_allocation(tricky_db):
    detail = DuesService.get_student_dues_detail(tricky_db, 1, ref_date=REF)
    assert _dec(detail.total_billed) == D("15250")
    assert _dec(detail.total_paid) == D("6000")
    assert _dec(detail.total_outstanding) == D("9250")
    assert [(v.billing_period, _dec(v.outstanding_amount), v.status)
            for v in detail.vouchers] == [
        ("2026-09", D("4250"), "Partially Paid"),
        ("2026-10", D("5000"), "Unpaid"),
    ]
    overpaid = DuesService.get_student_dues_detail(tricky_db, 3, ref_date=REF)
    assert _dec(overpaid.total_outstanding) == D("0")
    assert overpaid.vouchers == []


# ---------------------------------------------------------------------------
# 300-student equivalence against an independent Python reference
# ---------------------------------------------------------------------------

def _reference(students, fees, payments, school, ref):
    """Old in-Python semantics, re-derived from the specification."""
    fees_by, pays_by = {}, {}
    for f in fees:
        if f["school_id"] == school and f["status"] != "Cancelled":
            fees_by.setdefault(f["student_id"], []).append(f)
    for p in payments:
        if p["school_id"] == school and not p["is_reversed"]:
            pays_by.setdefault(p["student_id"], []).append(p)

    def bracket(due):
        diff = (ref - due).days
        if diff <= 0:
            return "current"
        if diff <= 30:
            return "1_30"
        if diff <= 60:
            return "31_60"
        if diff <= 90:
            return "61_90"
        return "90_plus"

    states = {}
    for s in students:
        if s["school_id"] != school:
            continue
        sfees = sorted(fees_by.get(s["id"], []),
                       key=lambda f: (f["billing_year"], f["billing_month"]))
        if not sfees:
            continue
        charges = sum((f["current_amount"] + f["late_fee"] for f in sfees), D(0))
        paid = sum((p["amount"] for p in pays_by.get(s["id"], [])), D(0))
        outstanding = max(D(0), charges - paid)
        if outstanding <= D("0.01"):
            continue
        pool, vouchers = paid, []
        for f in sfees:
            charge = f["current_amount"] + f["late_fee"]
            covered = min(pool, charge)
            pool -= covered
            unpaid = max(D(0), charge - covered)
            if unpaid > D("0.01"):
                try:
                    due = date.fromisoformat((f["due_date"] or "")[:10])
                except ValueError:
                    due = date(f["billing_year"], f["billing_month"], 10)
                vouchers.append({
                    "period": f["billing_period"], "due": due,
                    "unpaid": unpaid, "bracket": bracket(due),
                    "year": f["billing_year"], "month": f["billing_month"],
                })
        states[s["id"]] = {
            "student": s, "charges": charges, "paid": paid,
            "outstanding": outstanding, "vouchers": vouchers,
        }
    return states, fees_by, pays_by


def test_300_student_equivalence_with_reference():
    global _fee_id, _pay_id
    _fee_id = _pay_id = 0
    engine, db = _session()
    students, fees, payments = [], [], []
    for i in range(300):
        sid = i + 1
        school = 2 if i % 3 == 0 else 1
        status = "Left" if i % 17 == 0 else ("active" if i % 23 == 0 else "Active")
        cls = f"Grade {i % 6 + 1}"
        students.append(_student(sid, school=school, cls=cls, status=status))
        arrears = D(0)
        for month in range(1, 13):
            current = D(2000 + (i % 7) * 137) + D("0.31") * (i % 5) \
                + D(month) * D("10.07")
            late = D("25.50") if month % 5 == 0 else D(0)
            due = f"2026-{month:02d}-10"
            if i % 31 == 0 and month == 3:
                due = "garbage"
            if i % 13 == 0 and month == 12:
                due = "2027-01-05"
            fees.append(_fee(
                sid, 2026, month, str(current), school=school,
                late=str(late), prev=str(arrears), due=due, cls=cls,
                status="Cancelled" if (i + month) % 29 == 0 else "Unpaid"))
            arrears += current + late
            if (i + month) % 3 == 0:
                amount = D(1000 + ((i * 7 + month * 13) % 50) * 17) \
                    + D("0.19") * (month % 4)
                payments.append(_pay(
                    sid, str(amount), school=school,
                    reversed_=(i + month) % 19 == 0))
        if i % 41 == 0:
            payments.append(_pay(sid, "99999", school=school))  # overpay
    with engine.begin() as conn:
        conn.execute(insert(School), [
            {"id": 1, "name": "One", "slug": "one", "is_active": True,
             "plan": "Trial"},
            {"id": 2, "name": "Two", "slug": "two", "is_active": True,
             "plan": "Trial"},
        ])
        conn.execute(insert(Student), students)
        conn.execute(insert(MonthlyFee), fees)
        conn.execute(insert(Payment), payments)
    db.info[TENANT_INFO_KEY] = 1

    states, fees_by, pays_by = _reference(students, fees, payments, 1, REF)
    active = {sid: st for sid, st in states.items()
              if st["student"]["status"].lower() == "active"}

    summary = DuesService.get_dues_summary(db, ref_date=REF)
    assert summary.students_with_dues_count == len(active)
    assert _dec(summary.total_outstanding) == sum(
        (st["outstanding"] for st in active.values()), D(0))
    exp_current = sum(
        (v["unpaid"] for st in active.values() for v in st["vouchers"]
         if v["year"] == REF.year and v["month"] == REF.month), D(0))
    exp_voucher_total = sum(
        (v["unpaid"] for st in active.values() for v in st["vouchers"]), D(0))
    assert _dec(summary.current_period_outstanding) == exp_current
    assert _dec(summary.previous_period_arrears) == exp_voucher_total - exp_current
    exp_oldest = max(
        [max(0, (REF - min(v["due"] for v in st["vouchers"])).days)
         for st in active.values() if st["vouchers"]] or [0])
    assert summary.oldest_overdue_days == exp_oldest
    for item in summary.aging_breakdown:
        exp_amount = sum(
            (v["unpaid"] for st in active.values() for v in st["vouchers"]
             if v["bracket"] == item.bracket_key), D(0))
        exp_students = len({
            sid for sid, st in active.items()
            if any(v["bracket"] == item.bracket_key for v in st["vouchers"])})
        assert _dec(item.amount) == exp_amount, item.bracket_key
        assert item.student_count == exp_students, item.bracket_key

    classes = DuesService.get_class_dues_summary(db, ref_date=REF)
    assert _dec(classes.overall_outstanding) == _dec(summary.total_outstanding)
    for item in classes.items:
        members = [s for s in students
                   if s["school_id"] == 1 and s["class_name"] == item.class_name
                   and s["status"].lower() == "active"]
        assert item.total_students == len(members)
        assert _dec(item.total_billed) == sum(
            (f["current_amount"] + f["late_fee"]
             for s in members for f in fees_by.get(s["id"], [])), D(0))
        assert _dec(item.total_paid) == sum(
            (p["amount"] for s in members
             for p in pays_by.get(s["id"], [])), D(0))
        owing = [active[s["id"]] for s in members if s["id"] in active]
        assert item.students_with_dues == len(owing)
        assert _dec(item.total_outstanding) == sum(
            (st["outstanding"] for st in owing), D(0))
        assert _dec(item.current_amount) == sum(
            (v["unpaid"] for st in owing for v in st["vouchers"]
             if v["bracket"] == "current"), D(0))
        assert _dec(item.overdue_amount) == sum(
            (v["unpaid"] for st in owing for v in st["vouchers"]
             if v["bracket"] != "current"), D(0))

    # Every page of the student list, highest-outstanding order.
    seen = []
    page_no = 1
    while True:
        result = DuesService.get_student_dues(
            db, page=page_no, page_size=37, ref_date=REF)
        assert result.total == len(active)
        seen.extend(result.items)
        if page_no >= result.total_pages:
            break
        page_no += 1
    expected_order = sorted(
        active.values(),
        key=lambda st: (-st["outstanding"], st["student"]["id"]))
    assert [i.student_id for i in seen] == [
        st["student"]["id"] for st in expected_order]
    for item, st in zip(seen, expected_order):
        assert _dec(item.total_charges) == st["charges"]
        assert _dec(item.total_paid) == st["paid"]
        assert _dec(item.outstanding_balance) == st["outstanding"]
        if st["vouchers"]:
            first = st["vouchers"][0]
            assert item.oldest_billing_period == first["period"]
            assert item.oldest_due_date == first["due"].isoformat()
            min_due = min(v["due"] for v in st["vouchers"])
            assert item.age_in_days == max(0, (REF - min_due).days)
        else:
            assert item.oldest_due_date is None
            assert item.age_in_days == 0

    db.close()
    engine.dispose()
