import sys
from pathlib import Path
from datetime import datetime, timezone
import pytest

root_dir = Path(__file__).resolve().parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment, PaymentAllocation

client = TestClient(app)


def test_payment_history_student_filtering_e2e():
    """
    Test all 10 points from requirements:
    1. Student with payments today.
    2. Student with payments earlier this month.
    3. Student with payments earlier this year.
    4. Student with older historical payments.
    5. Student with no payments.
    6. Search by student name.
    7. Search by Student ID.
    8. Switch between all four tabs while keeping the same student selected.
    9. Verify totals for each period.
    10. Verify payment date is used rather than fee month.
    """
    db = SessionLocal()
    try:
        # Create a test student
        student = Student(
            student_id="ST-HIST-TEST-99",
            first_name="Ali",
            last_name="Khan",
            father_name="Tariq Khan",
            guardian_phone="03009998877",
            class_name="Class 8",
            admission_date="2024-01-01",
            monthly_fee=5000.0,
            status="Active",
        )
        db.add(student)
        db.commit()
        db.refresh(student)

        # Create monthly fees for multiple months
        # Fee 1: Aug 2026 (Fee Month = August)
        fee_aug_26 = MonthlyFee(
            student_id=student.id,
            class_name="Class 8",
            billing_year=2026,
            billing_month=8,
            billing_period="August 2026",
            current_amount=5000.0,
            previous_arrears=0.0,
            total_due=5000.0,
            paid_amount=5000.0,
            status="Paid",
        )
        # Fee 2: July 2026
        fee_jul_26 = MonthlyFee(
            student_id=student.id,
            class_name="Class 8",
            billing_year=2026,
            billing_month=7,
            billing_period="July 2026",
            current_amount=5000.0,
            previous_arrears=0.0,
            total_due=5000.0,
            paid_amount=5000.0,
            status="Paid",
        )
        # Fee 3: Jan 2026
        fee_jan_26 = MonthlyFee(
            student_id=student.id,
            class_name="Class 8",
            billing_year=2026,
            billing_month=1,
            billing_period="January 2026",
            current_amount=5000.0,
            previous_arrears=0.0,
            total_due=5000.0,
            paid_amount=5000.0,
            status="Paid",
        )
        # Fee 4: Dec 2025
        fee_dec_25 = MonthlyFee(
            student_id=student.id,
            class_name="Class 8",
            billing_year=2025,
            billing_month=12,
            billing_period="December 2025",
            current_amount=5000.0,
            previous_arrears=0.0,
            total_due=5000.0,
            paid_amount=5000.0,
            status="Paid",
        )
        db.add_all([fee_aug_26, fee_jul_26, fee_jan_26, fee_dec_25])
        db.commit()
        db.refresh(fee_aug_26)
        db.refresh(fee_jul_26)
        db.refresh(fee_jan_26)
        db.refresh(fee_dec_25)

        now = datetime.now(timezone.utc)
        today_str = now.strftime("%Y-%m-%d")
        current_year = now.year
        current_month = now.month

        # Determine earlier this month date
        earlier_this_month = f"{current_year:04d}-{current_month:02d}-01" if now.day > 1 else today_str
        # Determine earlier this year date (March 15 of current year)
        earlier_this_year = f"{current_year:04d}-03-15"
        # Determine historical last year date (Nov 10 of previous year)
        last_year_date = f"{current_year - 1:04d}-11-10"

        # 1. Payment today (e.g. Rs. 5,000 for August 2026 fee)
        p_today = Payment(
            receipt_number=f"REC-HIST-TODAY-{student.id}",
            student_id=student.id,
            payment_date=today_str,
            amount=5000.0,
            payment_method="Cash",
            is_reversed=False,
        )
        db.add(p_today)
        db.flush()
        db.add(PaymentAllocation(payment_id=p_today.id, monthly_fee_id=fee_aug_26.id, allocated_amount=5000.0))

        # 2. Payment earlier this month (e.g. Rs. 2,000)
        p_month = Payment(
            receipt_number=f"REC-HIST-MONTH-{student.id}",
            student_id=student.id,
            payment_date=earlier_this_month,
            amount=2000.0,
            payment_method="Cash",
            is_reversed=False,
        )
        db.add(p_month)
        db.flush()
        db.add(PaymentAllocation(payment_id=p_month.id, monthly_fee_id=fee_jul_26.id, allocated_amount=2000.0))

        # 3. Payment earlier this year (e.g. Rs. 3,000 - Fee Month = December 2025 paid in March 2026! Tests distinction)
        p_year = Payment(
            receipt_number=f"REC-HIST-YEAR-{student.id}",
            student_id=student.id,
            payment_date=earlier_this_year,
            amount=3000.0,
            payment_method="Cash",
            is_reversed=False,
        )
        db.add(p_year)
        db.flush()
        db.add(PaymentAllocation(payment_id=p_year.id, monthly_fee_id=fee_dec_25.id, allocated_amount=3000.0))

        # 4. Older historical payment last year (e.g. Rs. 4,000)
        p_hist = Payment(
            receipt_number=f"REC-HIST-PAST-{student.id}",
            student_id=student.id,
            payment_date=last_year_date,
            amount=4000.0,
            payment_method="Cash",
            is_reversed=False,
        )
        db.add(p_hist)
        db.flush()
        db.add(PaymentAllocation(payment_id=p_hist.id, monthly_fee_id=fee_jan_26.id, allocated_amount=4000.0))

        # 5. Student with NO payments
        student_no_payments = Student(
            student_id="ST-HIST-ZERO-99",
            first_name="Zoya",
            last_name="Noman",
            father_name="Noman Ali",
            guardian_phone="03000000000",
            class_name="Class 5",
            admission_date="2026-01-01",
            monthly_fee=4000.0,
            status="Active",
        )
        db.add(student_no_payments)
        db.commit()

        # TEST 6 & 7: Search by student name and Student ID
        search_by_name = client.get(f"/api/v1/students?search=Ali+Khan")
        assert search_by_name.status_code == 200
        found_names = [s["student_id"] for s in search_by_name.json()["items"]]
        assert "ST-HIST-TEST-99" in found_names

        search_by_id = client.get(f"/api/v1/students?search=ST-HIST-TEST-99")
        assert search_by_id.status_code == 200
        assert search_by_id.json()["items"][0]["student_id"] == "ST-HIST-TEST-99"

        # TEST 1 & 8: Today Filter
        res_today = client.get(
            f"/api/v1/payments?student_id={student.id}&date_from={today_str}&date_to={today_str}"
        )
        assert res_today.status_code == 200
        data_today = res_today.json()
        assert all(p["payment_date"] == today_str for p in data_today["items"])
        if earlier_this_month != today_str:
            assert data_today["total"] == 1
            assert data_today["total_collected"] == 5000.0
        else:
            assert data_today["total"] == 2
            assert data_today["total_collected"] == 7000.0

        # TEST 2 & 8: This Month Filter
        month_start = f"{current_year:04d}-{current_month:02d}-01"
        month_end = f"{current_year:04d}-{current_month:02d}-31"
        res_month = client.get(
            f"/api/v1/payments?student_id={student.id}&date_from={month_start}&date_to={month_end}"
        )
        assert res_month.status_code == 200
        data_month = res_month.json()
        # Today (5000) + earlier this month (2000 if not same day) = 7000.0
        assert data_month["total"] == 2
        assert data_month["total_collected"] == 7000.0

        # TEST 3, 9 & 10: This Year Filter
        # Note: p_year (March 2026, Rs. 3000) was for Dec 2025 fee, but payment_date is 2026.
        # It MUST be included in This Year because filtering is by actual PAYMENT DATE!
        year_start = f"{current_year:04d}-01-01"
        year_end = f"{current_year:04d}-12-31"
        res_year = client.get(
            f"/api/v1/payments?student_id={student.id}&date_from={year_start}&date_to={year_end}"
        )
        assert res_year.status_code == 200
        data_year = res_year.json()
        assert data_year["total"] == 3
        assert data_year["total_collected"] == 10000.0  # 5000 + 2000 + 3000

        # TEST 4 & 9: All Time Filter
        res_all = client.get(f"/api/v1/payments?student_id={student.id}")
        assert res_all.status_code == 200
        data_all = res_all.json()
        assert data_all["total"] == 4
        assert data_all["total_collected"] == 14000.0  # 5000 + 2000 + 3000 + 4000

        # TEST 5: Student with no payments
        res_zero = client.get(f"/api/v1/payments?student_id={student_no_payments.id}")
        assert res_zero.status_code == 200
        data_zero = res_zero.json()
        assert data_zero["total"] == 0
        assert data_zero["total_collected"] == 0.0
        assert data_zero["items"] == []

        print("\nAll 10 test scenarios passed with authoritative database data!")

    finally:
        db.close()


if __name__ == "__main__":
    test_payment_history_student_filtering_e2e()
