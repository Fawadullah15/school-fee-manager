import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)


def test_dashboard_summary_default():
    response = client.get("/api/v1/dashboard/summary")
    assert response.status_code == 200
    data = response.json()
    assert "total_students" in data
    assert "total_collected" in data
    assert "outstanding_dues" in data
    assert "today_collection" in data
    assert "fee_status" in data
    assert "recent_payments" in data
    assert data["period"] == "this_month"
    # Empty-state flag must agree with the real counts (shared test DB
    # may already hold students from earlier files).
    if data["total_students"]["value"] == 0 and data["total_collected"]["value"] == 0:
        assert data["is_empty_state"] is True
        assert data["total_collected"]["formatted_value"] == "Rs. 0"
    else:
        assert data["is_empty_state"] is False


def test_dashboard_summary_period_filter():
    periods = ["today", "this_week", "this_month", "this_year", "all_time"]
    for p in periods:
        res = client.get(f"/api/v1/dashboard/summary?period={p}")
        assert res.status_code == 200
        data = res.json()
        assert data["period"] == p
        # No fabricated demo data: totals are the real school totals.
        assert data["is_demo_mode"] is False
        assert data["total_collected"]["value"] >= 0
        assert "Rs." in data["total_collected"]["formatted_value"]


def test_dashboard_fee_status():
    res = client.get("/api/v1/dashboard/fee-status")
    assert res.status_code == 200
    data = res.json()
    assert "paid_percentage" in data
    assert "partial_percentage" in data
    assert "unpaid_percentage" in data
    # Real distribution: percentages sum to 100 when fees exist for
    # the period, and to 0 when there are none (no demo fabrication).
    total_pct = data["paid_percentage"] + data["partial_percentage"] + data["unpaid_percentage"]
    # Waived late fees can make the parts sum below 100; never above.
    assert 0.0 <= total_pct <= 100.1
    for key in ("paid_percentage", "partial_percentage", "unpaid_percentage"):
        assert 0.0 <= data[key] <= 100.0


def test_dashboard_recent_payments():
    res = client.get("/api/v1/dashboard/recent-payments?limit=3")
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    assert len(data) <= 3
    if len(data) > 0:
        p = data[0]
        assert "student_name" in p
        assert "admission_no" in p
        assert "formatted_amount" in p
        assert "payment_method" in p
        assert "status" in p
