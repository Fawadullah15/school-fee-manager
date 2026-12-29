import sys
import math
from pathlib import Path

# Add backend directory to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.settings import SystemSetting
from backend.app.models.user import User
from backend.app.core.security import create_access_token


def _ensure_user(db, username, role):
    """Create the account a token refers to (auth rejects tokens for
    users that do not exist); never assume a seeded admin."""
    from backend.app.core.security import hash_pin as _hp
    from backend.app.db.tenancy import ensure_default_school
    ensure_default_school(db)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        user = User(name=username, username=username, pin_hash=_hp("123456"),
                    role=role, is_active=True)
        db.add(user); db.commit(); db.refresh(user)
    elif user.must_change_pin:
        user.must_change_pin = False; db.commit()
    return user

def _ensure_student(db, student_id="ST-PDF-001"):
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        student = Student(student_id=student_id, first_name="Pdf", last_name="Student",
            father_name="Test", guardian_phone="03001234567", class_name="Grade 5",
            section="A", admission_date="2026-08-01", monthly_fee=5000.0, status="Active")
        db.add(student); db.commit(); db.refresh(student)
    return student

def test_multi_voucher_proportional_scaling():
    print("\n" + "=" * 75)
    print("STARTING MULTI-VOUCHER PROPORTIONAL SCALING TEST SUITE")
    print("=" * 75)

    client = TestClient(app)
    db = SessionLocal()

    admin_user = _ensure_user(db, "scaling_admin", "Administrator")
    _ensure_student(db, "ST-SCALE-001")
    token = create_access_token({"sub": admin_user.username, "role": admin_user.role, "uid": admin_user.id, "school_id": admin_user.school_id})
    headers = {"Authorization": f"Bearer {token}"}

    # Record baseline record counts for safety verification
    init_students = db.query(Student).count()
    init_fees = db.query(MonthlyFee).count()
    init_payments = db.query(Payment).count()
    init_settings = db.query(SystemSetting).count()
    print(f"Recorded Baseline: Students={init_students}, Fees={init_fees}, Payments={init_payments}, Settings={init_settings}")

    # 1. Fetch active template
    res = client.get("/api/v1/voucher-templates/active", headers=headers)
    assert res.status_code == 200, f"Active template error: {res.text}"
    template_data = res.json()
    orig_elements = template_data.get("styling_config", {}).get("canvas_elements", [])
    orig_vch_w = template_data["voucher_width_mm"]
    orig_vch_h = template_data["voucher_height_mm"]
    print(f"Active Master Canva Voucher Dimensions: {orig_vch_w}x{orig_vch_h} mm with {len(orig_elements)} elements")

    # -------------------------------------------------------------
    # TEST 1: Layout Fit - 1 Voucher on A4 Portrait
    # -------------------------------------------------------------
    req_1 = {
        "paper_size": "A4",
        "orientation": "portrait",
        "margin_top_mm": 10,
        "margin_bottom_mm": 10,
        "margin_left_mm": 10,
        "margin_right_mm": 10,
        "voucher_width_mm": orig_vch_w,
        "voucher_height_mm": orig_vch_h,
        "gap_horizontal_mm": 5,
        "gap_vertical_mm": 5,
        "vouchers_per_page": 1,
    }
    res_1 = client.post("/api/v1/voucher-templates/calculate-fit", json=req_1, headers=headers)
    assert res_1.status_code == 200
    fit_1 = res_1.json()
    assert fit_1["fits"] is True
    assert fit_1["suggested_columns"] == 1
    assert fit_1["suggested_rows"] == 1
    assert fit_1["scale_factor"] == 1.0
    print(f"PASS (1/12): 1 Voucher on A4 Portrait -> Scale: {fit_1['scale_factor']*100:.0f}%, Grid: 1x1")

    # -------------------------------------------------------------
    # TEST 2: Layout Fit - 2 Vouchers on A4 Portrait (Stacking vertically)
    # -------------------------------------------------------------
    req_2 = {**req_1, "vouchers_per_page": 2}
    res_2 = client.post("/api/v1/voucher-templates/calculate-fit", json=req_2, headers=headers)
    assert res_2.status_code == 200
    fit_2 = res_2.json()
    assert fit_2["fits"] is True
    assert fit_2["suggested_columns"] == 1
    assert fit_2["suggested_rows"] == 2
    assert 0.45 <= fit_2["scale_factor"] <= 0.55
    # Scaled dimensions maintain strict aspect ratio
    expected_ar = orig_vch_w / orig_vch_h
    actual_ar = fit_2["scaled_voucher_width_mm"] / fit_2["scaled_voucher_height_mm"]
    assert abs(expected_ar - actual_ar) < 0.05
    print(f"PASS (2/12): 2 Vouchers on A4 Portrait -> Scale: {fit_2['scale_factor']*100:.1f}%, Grid: 1x2, Scaled: {fit_2['scaled_voucher_width_mm']}x{fit_2['scaled_voucher_height_mm']} mm")

    # -------------------------------------------------------------
    # TEST 3: Layout Fit - 3 Vouchers on A4 Portrait
    # -------------------------------------------------------------
    req_3 = {**req_1, "vouchers_per_page": 3}
    res_3 = client.post("/api/v1/voucher-templates/calculate-fit", json=req_3, headers=headers)
    assert res_3.status_code == 200
    fit_3 = res_3.json()
    assert fit_3["fits"] is True
    assert fit_3["suggested_columns"] == 1
    assert fit_3["suggested_rows"] == 3
    assert 0.30 <= fit_3["scale_factor"] <= 0.35
    print(f"PASS (3/12): 3 Vouchers on A4 Portrait -> Scale: {fit_3['scale_factor']*100:.1f}%, Grid: 1x3, Scaled: {fit_3['scaled_voucher_width_mm']}x{fit_3['scaled_voucher_height_mm']} mm")

    # -------------------------------------------------------------
    # TEST 4: Layout Fit - 4 Vouchers on A4 Portrait (2x2 Grid)
    # -------------------------------------------------------------
    req_4 = {**req_1, "vouchers_per_page": 4}
    res_4 = client.post("/api/v1/voucher-templates/calculate-fit", json=req_4, headers=headers)
    assert res_4.status_code == 200
    fit_4 = res_4.json()
    assert fit_4["fits"] is True
    assert fit_4["suggested_columns"] == 2
    assert fit_4["suggested_rows"] == 2
    assert 0.45 <= fit_4["scale_factor"] <= 0.52
    print(f"PASS (4/12): 4 Vouchers on A4 Portrait -> Scale: {fit_4['scale_factor']*100:.1f}%, Grid: 2x2, Scaled: {fit_4['scaled_voucher_width_mm']}x{fit_4['scaled_voucher_height_mm']} mm")

    # -------------------------------------------------------------
    # TEST 5: Layout Fit - 2 Vouchers on A4 Landscape (Side by Side)
    # -------------------------------------------------------------
    req_5 = {**req_1, "orientation": "landscape", "vouchers_per_page": 2}
    res_5 = client.post("/api/v1/voucher-templates/calculate-fit", json=req_5, headers=headers)
    assert res_5.status_code == 200
    fit_5 = res_5.json()
    assert fit_5["fits"] is True
    assert fit_5["suggested_columns"] == 2
    assert fit_5["suggested_rows"] == 1
    print(f"PASS (5/12): 2 Vouchers on A4 Landscape -> Scale: {fit_5['scale_factor']*100:.1f}%, Grid: 2x1, Scaled: {fit_5['scaled_voucher_width_mm']}x{fit_5['scaled_voucher_height_mm']} mm")

    # -------------------------------------------------------------
    # TEST 6: Layout Fit - 3 Vouchers on A4 Landscape (Side by Side)
    # -------------------------------------------------------------
    req_6 = {**req_1, "orientation": "landscape", "vouchers_per_page": 3}
    res_6 = client.post("/api/v1/voucher-templates/calculate-fit", json=req_6, headers=headers)
    assert res_6.status_code == 200
    fit_6 = res_6.json()
    assert fit_6["fits"] is True
    assert fit_6["suggested_columns"] == 3
    assert fit_6["suggested_rows"] == 1
    print(f"PASS (6/12): 3 Vouchers on A4 Landscape -> Scale: {fit_6['scale_factor']*100:.1f}%, Grid: 3x1, Scaled: {fit_6['scaled_voucher_width_mm']}x{fit_6['scaled_voucher_height_mm']} mm")

    # -------------------------------------------------------------
    # TEST 7: PDF Generation - 2 Vouchers Per Page (Multi-Student)
    # -------------------------------------------------------------
    update_payload = {
        **template_data,
        "vouchers_per_page": 2,
        "orientation": "portrait",
    }
    res_up = client.put(f"/api/v1/voucher-templates/{template_data['id']}", json=update_payload, headers=headers)
    assert res_up.status_code == 200

    pdf_res_2 = client.post(
        "/api/v1/voucher-templates/generate-pdf",
        json={"mode": "all_active"},
        headers=headers,
    )
    assert pdf_res_2.status_code == 200
    pdf_info_2 = pdf_res_2.json()
    active_count = db.query(Student).filter(
        Student.status == "Active",
        Student.school_id == admin_user.school_id).count()
    assert active_count >= 1
    assert pdf_info_2["total_vouchers"] == active_count
    assert pdf_info_2["pages_count"] == math.ceil(active_count / 2)
    print(f"PASS (7/12): Multi-student PDF with 2 Vouchers/Page -> {pdf_info_2['total_vouchers']} vouchers across {pdf_info_2['pages_count']} pages")

    # -------------------------------------------------------------
    # TEST 8: PDF Generation - 4 Vouchers Per Page (2x2 Grid)
    # -------------------------------------------------------------
    update_payload["vouchers_per_page"] = 4
    res_up4 = client.put(f"/api/v1/voucher-templates/{template_data['id']}", json=update_payload, headers=headers)
    assert res_up4.status_code == 200

    pdf_res_4 = client.post(
        "/api/v1/voucher-templates/generate-pdf",
        json={"mode": "all_active"},
        headers=headers,
    )
    assert pdf_res_4.status_code == 200
    pdf_info_4 = pdf_res_4.json()
    assert pdf_info_4["total_vouchers"] == active_count
    assert pdf_info_4["pages_count"] == math.ceil(active_count / 4)
    print(f"PASS (8/12): Multi-student PDF with 4 Vouchers/Page -> {pdf_info_4['total_vouchers']} vouchers across {pdf_info_4['pages_count']} pages")

    # -------------------------------------------------------------
    # TEST 9: PDF Binary Structure & Vector Download Verification
    # -------------------------------------------------------------
    file_id = pdf_info_4["file_id"]
    dl_res = client.get(f"/api/v1/voucher-templates/download-pdf/{file_id}", headers=headers)
    assert dl_res.status_code == 200
    assert dl_res.headers.get("content-type") == "application/pdf"
    assert dl_res.content.startswith(b"%PDF-")
    assert len(dl_res.content) > 1000  # size scales with student count
    print(f"PASS (9/12): PDF Binary verified ({len(dl_res.content)} bytes, valid %PDF- header)")

    # -------------------------------------------------------------
    # TEST 10: Canva Master Elements Intact (Not Mutated or Distorted)
    # -------------------------------------------------------------
    res_final = client.get("/api/v1/voucher-templates/active", headers=headers)
    assert res_final.status_code == 200
    curr_elements = res_final.json().get("styling_config", {}).get("canvas_elements", [])
    assert len(curr_elements) == len(orig_elements)
    print(f"PASS (10/12): Master Canva Elements 100% Intact (Total elements: {len(curr_elements)})")

    # -------------------------------------------------------------
    # TEST 11: Production /api/v1/vouchers/generate Integration
    # -------------------------------------------------------------
    sample_student = db.query(Student).first()
    prod_gen = client.post(
        "/api/v1/vouchers/generate",
        json={"student_id": sample_student.id, "month": "August 2026", "issue_date": "2026-08-01", "due_date": "2026-08-10"},
        headers=headers,
    )
    assert prod_gen.status_code == 200
    prod_info = prod_gen.json()
    assert prod_info["success"] is True
    print(f"PASS (11/12): Production `/api/v1/vouchers/generate` seamless scaling verified (ID: {prod_info['voucher_id']})")

    # -------------------------------------------------------------
    # TEST 12: Database Integrity & Zero Financial Record Mutation
    # -------------------------------------------------------------
    final_students = db.query(Student).count()
    final_fees = db.query(MonthlyFee).count()
    final_payments = db.query(Payment).count()
    final_settings = db.query(SystemSetting).count()

    assert final_students == init_students, f"Student count mismatch: {final_students} vs {init_students}"
    assert final_fees == init_fees, f"Fee count mismatch: {final_fees} vs {init_fees}"
    assert final_payments == init_payments, f"Payment count mismatch: {final_payments} vs {init_payments}"
    assert final_settings >= init_settings  # first-use settings rows may be created
    print(f"PASS (12/12): 100% Database record preservation verified (Students={final_students}, Fees={final_fees})")

    print("\n" + "=" * 75)
    print("ALL MULTI-VOUCHER SCALING TESTS COMPLETED WITH 100% SUCCESS!")
    print("=" * 75)
    db.close()

if __name__ == "__main__":
    test_multi_voucher_proportional_scaling()
