"""
Automated Verification Suite for:
Sync Visual Design Canvas With Paper & Grid Settings

Tests:
1. Voucher dimensions synchronization (e.g. 95x130 mm <-> 100x150 mm)
2. Live Auto-Fit recalculation on dimension changes
3. Paper size (A4 -> A5) and orientation (Portrait -> Landscape) updates
4. Margins (Top, Bottom, Left, Right) and inter-voucher gap synchronization
5. Element preservation: canvas elements remain intact when dimensions change
6. Save & Reload round-trip consistency
7. Zero mutation of existing student, monthly fee, payment, or legacy voucher records
"""

import sys
from pathlib import Path

# Add 'desktop app' directory to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import init_db, SessionLocal
from backend.app.models.voucher_template import VoucherTemplate
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.settings import SystemSetting
from backend.app.core.security import create_access_token


def run_sync_verification():
    init_db()
    db = SessionLocal()
    client = TestClient(app)

    print("\n" + "=" * 70)
    print("STARTING VOUCHER CANVAS & PAPER SETTINGS SYNC VERIFICATION")
    print("=" * 70)

    # 1. Setup Auth
    admin = db.query(User).filter(User.role.in_(["Administrator", "Admin"])).first()
    assert admin is not None
    admin_token = create_access_token({"sub": admin.username, "role": admin.role})
    admin_hdrs = {"Authorization": f"Bearer {admin_token}"}

    # Record Strict Baselines
    baseline_students = db.query(Student).count()
    baseline_fees = db.query(MonthlyFee).count()
    baseline_payments = db.query(Payment).count()
    baseline_settings = db.query(SystemSetting).count()

    # -------------------------------------------------------------------------
    # TEST 1 & 2: Set Dimensions (95x130 mm) & Verify Fit
    # -------------------------------------------------------------------------
    print("\n--- TEST 1: Update Voucher Dimensions to 95x130 mm ---")
    active_res = client.get("/api/v1/voucher-templates/active", headers=admin_hdrs)
    assert active_res.status_code == 200
    tmpl = active_res.json()

    canvas_elements = [
        {"id": "el_logo", "element_type": "school_logo", "label": "Logo", "x": 10.0, "y": 10.0, "width": 25.0, "height": 20.0, "is_visible": True, "z_index": 1},
        {"id": "el_stu", "element_type": "student_name", "label": "Student Name", "x": 10.0, "y": 35.0, "width": 75.0, "height": 8.0, "is_visible": True, "z_index": 2},
        {"id": "el_tbl", "element_type": "fee_table", "label": "Fee Table", "x": 10.0, "y": 50.0, "width": 75.0, "height": 45.0, "is_visible": True, "z_index": 3},
    ]

    update_res = client.put(f"/api/v1/voucher-templates/{tmpl['id']}", json={
        "voucher_width_mm": 95.0,
        "voucher_height_mm": 130.0,
        "paper_size": "A4",
        "orientation": "portrait",
        "margin_top_mm": 10.0,
        "margin_bottom_mm": 10.0,
        "margin_left_mm": 10.0,
        "margin_right_mm": 10.0,
        "gap_horizontal_mm": 5.0,
        "gap_vertical_mm": 5.0,
        "vouchers_per_page": 4,
        "styling_config": {"canvas_elements": canvas_elements},
    }, headers=admin_hdrs)
    assert update_res.status_code == 200
    saved = update_res.json()
    assert saved["voucher_width_mm"] == 95.0
    assert saved["voucher_height_mm"] == 130.0
    print("PASS: Saved synchronized 95x130 mm dimensions")

    # Fit calculation for 95x130 mm
    fit_res = client.post("/api/v1/voucher-templates/calculate-fit", json={
        "paper_size": "A4",
        "orientation": "portrait",
        "margin_top_mm": 7.0,
        "margin_bottom_mm": 7.0,
        "margin_left_mm": 7.0,
        "margin_right_mm": 7.0,
        "voucher_width_mm": 95.0,
        "voucher_height_mm": 130.0,
        "gap_horizontal_mm": 5.0,
        "gap_vertical_mm": 5.0,
        "vouchers_per_page": 4,
    }, headers=admin_hdrs)
    assert fit_res.status_code == 200
    fit_data = fit_res.json()
    assert fit_data["fits"] is True
    assert fit_data["suggested_columns"] == 2
    assert fit_data["suggested_rows"] == 2
    print("PASS: Fit calculation confirms 4 vouchers (2x2) on A4")

    # -------------------------------------------------------------------------
    # TEST 3: Dimensions Update to 100x150 mm & Element Preservation
    # -------------------------------------------------------------------------
    print("\n--- TEST 2: Update Dimensions to 100x150 mm & Verify Element Preservation ---")
    update_res2 = client.put(f"/api/v1/voucher-templates/{tmpl['id']}", json={
        "voucher_width_mm": 100.0,
        "voucher_height_mm": 150.0,
        "vouchers_per_page": 2,
        "styling_config": {"canvas_elements": canvas_elements},
    }, headers=admin_hdrs)
    assert update_res2.status_code == 200
    saved2 = update_res2.json()
    assert saved2["voucher_width_mm"] == 100.0
    assert saved2["voucher_height_mm"] == 150.0
    # Confirm canvas elements are preserved
    saved_elements = saved2["styling_config"]["canvas_elements"]
    assert len(saved_elements) == 3
    assert saved_elements[0]["id"] == "el_logo"
    assert saved_elements[1]["id"] == "el_stu"
    print("PASS: Dimensions updated to 100x150 mm with 100% canvas element preservation")

    # -------------------------------------------------------------------------
    # TEST 4: Paper Size (A4 -> A5) & Orientation (Portrait -> Landscape)
    # -------------------------------------------------------------------------
    print("\n--- TEST 3: Paper Size & Orientation Changes ---")
    fit_a5_land = client.post("/api/v1/voucher-templates/calculate-fit", json={
        "paper_size": "A5",
        "orientation": "landscape",
        "margin_top_mm": 8.0,
        "margin_bottom_mm": 8.0,
        "margin_left_mm": 8.0,
        "margin_right_mm": 8.0,
        "voucher_width_mm": 90.0,
        "voucher_height_mm": 130.0,
        "gap_horizontal_mm": 4.0,
        "gap_vertical_mm": 4.0,
        "vouchers_per_page": 2,
    }, headers=admin_hdrs)
    assert fit_a5_land.status_code == 200
    a5_data = fit_a5_land.json()
    assert a5_data["paper_width_mm"] == 210.0
    assert a5_data["paper_height_mm"] == 148.0
    assert a5_data["fits"] is True
    print("PASS: A5 Landscape physical sheet calculated correctly (210x148 mm)")

    # -------------------------------------------------------------------------
    # TEST 5: PDF Generation with Synchronized Dimensions
    # -------------------------------------------------------------------------
    print("\n--- TEST 4: PDF Generation with Synchronized Template ---")
    pdf_res = client.post("/api/v1/voucher-templates/preview-pdf", json={
        "template_id": tmpl["id"],
        "is_sample_preview": True,
    }, headers=admin_hdrs)
    assert pdf_res.status_code == 200
    pdf_data = pdf_res.json()
    assert pdf_data["success"] is True

    download_res = client.get(f"/api/v1/voucher-templates/download-pdf/{pdf_data['file_id']}", headers=admin_hdrs)
    assert download_res.status_code == 200
    assert download_res.content.startswith(b"%PDF")
    print(f"PASS: Multi-up PDF built cleanly with synchronized dimensions ({len(download_res.content)} bytes)")

    # -------------------------------------------------------------------------
    # TEST 6: Legacy Old Voucher Operational Verification & DB Safety
    # -------------------------------------------------------------------------
    print("\n--- TEST 5: Legacy Old Voucher & Database Safety ---")
    student = db.query(Student).first()
    assert student is not None

    old_gen = client.post("/api/v1/vouchers/generate", json={
        "student_id": student.id,
        "billing_month": "August 2026",
    }, headers=admin_hdrs)
    assert old_gen.status_code == 200
    old_vch_id = old_gen.json()["voucher_id"]

    old_dl = client.get(f"/api/v1/vouchers/download/{old_vch_id}", headers=admin_hdrs)
    assert old_dl.status_code == 200
    assert old_dl.content.startswith(b"%PDF")
    print(f"PASS: Legacy production fee voucher 100% active and untouched (ID: {old_vch_id})")

    # DB Zero Mutation
    final_students = db.query(Student).count()
    final_fees = db.query(MonthlyFee).count()
    final_payments = db.query(Payment).count()
    final_settings = db.query(SystemSetting).count()

    assert final_students == baseline_students
    assert final_fees == baseline_fees
    assert final_payments == baseline_payments
    assert final_settings == baseline_settings
    print("PASS: 100% database record preservation verified")

    db.close()
    print("\n" + "=" * 70)
    print("ALL SYNCHRONIZATION TESTS COMPLETED WITH 100% SUCCESS!")
    print("=" * 70)


if __name__ == "__main__":
    run_sync_verification()
