import sys
from datetime import date, timedelta
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.services.reports_service import resolve_date_range

client = TestClient(app)


def test_date_range_preset_resolver():
    ref = date(2026, 8, 16)

    # 1. Today
    s, e, lbl = resolve_date_range("today", ref_date=ref)
    assert s == ref
    assert e == ref

    # 2. This Week
    s, e, lbl = resolve_date_range("this_week", ref_date=ref)
    assert s <= ref <= e
    assert (e - s).days == 6

    # 3. This Month
    s, e, lbl = resolve_date_range("this_month", ref_date=ref)
    assert s == date(2026, 8, 1)
    assert e == date(2026, 8, 31)
    assert lbl == "August 2026"

    # 4. Last Month
    s, e, lbl = resolve_date_range("last_month", ref_date=ref)
    assert s == date(2026, 7, 1)
    assert e == date(2026, 7, 31)

    # 5. Custom Range
    s, e, lbl = resolve_date_range("custom", date_from="2026-08-05", date_to="2026-08-12", ref_date=ref)
    assert s == date(2026, 8, 5)
    assert e == date(2026, 8, 12)


def test_financial_reports_reconciliation_and_aggregations():
    # 1. Setup Student 1 (Class RepA) & Student 2 (Class RepB)
    s1_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-REP-01",
            "first_name": "Tariq",
            "last_name": "Mahmood",
            "father_name": "Mahmood Ahmed",
            "guardian_phone": "03009988771",
            "class_name": "Class RepA",
            "admission_date": "2026-08-01",
            "monthly_fee": 10000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    s1_id = s1_res.json()["id"]

    s2_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-REP-02",
            "first_name": "Sana",
            "last_name": "Iqbal",
            "father_name": "Iqbal Hussain",
            "guardian_phone": "03009988772",
            "class_name": "Class RepB",
            "admission_date": "2026-08-01",
            "monthly_fee": 12000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    s2_id = s2_res.json()["id"]

    # 2. Setup Fee Structures
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    e_head = next(h for h in heads if h["name"] == "Exam Fee")

    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class RepA",
            "name": "Class RepA Schedule",
            "effective_from": "2026-08-01",
            "items": [
                {"fee_head_id": t_head["id"], "amount": 8000.0},
                {"fee_head_id": e_head["id"], "amount": 2000.0},
            ],
        },
    )
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class RepB",
            "name": "Class RepB Schedule",
            "effective_from": "2026-08-01",
            "items": [
                {"fee_head_id": t_head["id"], "amount": 10000.0},
                {"fee_head_id": e_head["id"], "amount": 2000.0},
            ],
        },
    )

    # 3. Generate Fees for August 2026
    client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 8, "class_name": "Class RepA"})
    client.post("/api/v1/fee-generation/generate", json={"billing_year": 2026, "billing_month": 8, "class_name": "Class RepB"})

    # 4. Record Payments on different dates
    # Payment 1: S1 pays Rs. 6,000 Cash on 2026-08-05
    client.post(
        "/api/v1/payments",
        json={
            "student_id": s1_id,
            "amount": 6000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-05",
        },
    )

    # Payment 2: S1 pays Rs. 4,000 Cash on 2026-08-10
    client.post(
        "/api/v1/payments",
        json={
            "student_id": s1_id,
            "amount": 4000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-10",
        },
    )

    # Payment 3: S2 pays Rs. 5,000 Cash on 2026-08-10
    client.post(
        "/api/v1/payments",
        json={
            "student_id": s2_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-10",
        },
    )

    # Total August Collection for these two = 6000 + 4000 + 5000 = 15,000

    # 5. Fetch Custom Range Financial Report (2026-08-01 to 2026-08-31)
    rep_res = client.get("/api/v1/reports/financial?preset=custom&date_from=2026-08-01&date_to=2026-08-31")
    assert rep_res.status_code == 200
    report = rep_res.json()

    metrics = report["metrics"]
    assert metrics["total_collected"] >= 15000.0
    assert metrics["total_payments_count"] >= 3
    assert report["is_reconciled"] is True

    # 6. Verify Daily Collections Sum == Total Collected
    sum_daily = sum(d["total_collected"] for d in report["daily_collections"])
    assert round(sum_daily, 2) == round(metrics["total_collected"], 2)

    # 7. Verify Payment Methods Sum == Total Collected
    sum_methods = sum(m["total_amount"] for m in report["payment_methods"])
    assert round(sum_methods, 2) == round(metrics["total_collected"], 2)

    # 8. Verify Class Collections Sum == Total Collected
    sum_classes = sum(c["total_collected"] for c in report["class_collections"])
    assert round(sum_classes, 2) == round(metrics["total_collected"], 2)

    # 9. Verify Specific Class Filter
    class_rep_res = client.get("/api/v1/reports/financial?preset=custom&date_from=2026-08-01&date_to=2026-08-31&class_name=Class RepA")
    assert class_rep_res.status_code == 200
    c_data = class_rep_res.json()
    assert c_data["metrics"]["total_collected"] == 10000.0
    assert c_data["metrics"]["total_payments_count"] == 2


def test_student_payment_history_report():
    # 1. Search student payment history by student code
    hist_res = client.get("/api/v1/reports/student-payments?search=ST-REP-01")
    assert hist_res.status_code == 200
    hist = hist_res.json()
    assert hist["total"] == 2
    assert len(hist["items"]) == 2
    assert hist["total_amount"] == 10000.0
    assert hist["items"][0]["student_name"] == "Tariq Mahmood"
    assert hist["items"][0]["payment_method"] == "Cash"


def test_empty_financial_report_graceful_handling():
    # Query future date with zero payments
    future_res = client.get("/api/v1/reports/financial?preset=custom&date_from=2099-01-01&date_to=2099-01-31")
    assert future_res.status_code == 200
    f_data = future_res.json()
    assert f_data["metrics"]["total_collected"] == 0.0
    assert f_data["metrics"]["total_payments_count"] == 0
    assert f_data["metrics"]["average_payment"] == 0.0
    assert len(f_data["daily_collections"]) == 0
    assert f_data["is_reconciled"] is True
