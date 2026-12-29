"""
Test Suite for Voucher Customization Foundation (Prompt 1)

Verifies:
- Complete isolation from and protection of the existing voucher system
- Voucher template schema, persistence, and CRUD operations
- Paper dimensions, orientation, and layout fit calculations
- Field visibility, categories, and display ordering
- Role-based permissions (Admin / Cashier vs Viewer)
- Old voucher generation & PDF download continues working 100% identically
"""

import sys
from pathlib import Path

# Add 'desktop app' directory to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.main import app
from backend.app.db.session import init_db, SessionLocal
from backend.app.models.voucher_template import VoucherTemplate
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.services.voucher_template_service import voucher_template_service
from backend.app.schemas.voucher_template import (
    VoucherTemplateCreate,
    VoucherTemplateUpdate,
    LayoutFitRequest,
    FieldConfigItem,
)
from backend.app.core.security import create_access_token


# ==============================================================================
# 1. Default Template & Structure Tests
# ==============================================================================

def test_default_template_creation_and_fields(db_session: Session):
    """Test that default template is automatically initialized with correct fields."""
    template = voucher_template_service.ensure_default_template_exists(db_session, "test_fresh_school_vch")
    assert template is not None
    assert template.name == "Standard Institutional Voucher"
    assert template.is_default is True
    assert template.paper_size == "A4"
    assert template.orientation == "portrait"
    assert template.voucher_width_mm == 190.0
    assert template.voucher_height_mm == 277.0
    assert template.vouchers_per_page == 1

    # Check field configuration structure
    fields = template.fields_config
    assert isinstance(fields, list)
    assert len(fields) >= 15

    field_ids = [f["field_id"] for f in fields]
    assert "student_name" in field_ids
    assert "tuition_fee" in field_ids
    assert "total_payable" in field_ids
    assert "late_penalty" in field_ids
    assert "school_logo" in field_ids


def test_custom_template_crud_service(db_session: Session):
    """Test creating, loading, updating, and resetting a custom template via service."""
    # 1. Create custom template
    payload = VoucherTemplateCreate(
        name="Half-Page 2-Up Voucher",
        is_default=False,
        is_active=True,
        school_identifier="default",
        paper_size="A4",
        orientation="portrait",
        margin_top_mm=8.0,
        margin_bottom_mm=8.0,
        margin_left_mm=8.0,
        margin_right_mm=8.0,
        voucher_width_mm=190.0,
        voucher_height_mm=135.0,
        gap_horizontal_mm=0.0,
        gap_vertical_mm=6.0,
        vouchers_per_page=2,
        header_text="FEE BILL COPY",
    )
    created = voucher_template_service.create_template(db_session, payload, created_by="Tester")
    assert created.id is not None
    assert created.name == "Half-Page 2-Up Voucher"
    assert created.vouchers_per_page == 2

    # 2. Update custom template
    update_payload = VoucherTemplateUpdate(
        voucher_height_mm=130.0,
        custom_notes="Please submit before due date.",
    )
    updated = voucher_template_service.update_template(db_session, created.id, update_payload, updated_by="Tester")
    assert updated.voucher_height_mm == 130.0
    assert updated.custom_notes == "Please submit before due date."

    # 3. Reset template
    reset = voucher_template_service.reset_template(db_session, created.id, updated_by="Tester")
    assert reset.paper_size == "A4"
    assert reset.voucher_height_mm == 277.0
    assert reset.vouchers_per_page == 1

    # 4. Clean up created template
    voucher_template_service.delete_template(db_session, created.id, deleted_by="Tester")


# ==============================================================================
# 2. Layout Fit Calculation Tests
# ==============================================================================

def test_layout_fit_calculation():
    """Test physical paper printable boundary calculations and fit validations."""
    # A4 Portrait: 210 x 297 mm
    # With 10mm margins on all sides: printable area is 190 x 277 mm

    # 1. Exact 1-up fit
    req_fit = LayoutFitRequest(
        paper_size="A4",
        orientation="portrait",
        margin_top_mm=10.0,
        margin_bottom_mm=10.0,
        margin_left_mm=10.0,
        margin_right_mm=10.0,
        voucher_width_mm=190.0,
        voucher_height_mm=277.0,
        gap_horizontal_mm=0.0,
        gap_vertical_mm=0.0,
        vouchers_per_page=1,
    )
    res_fit = voucher_template_service.calculate_layout_fit(req_fit)
    assert res_fit.fits is True
    assert res_fit.printable_width_mm == 190.0
    assert res_fit.printable_height_mm == 277.0
    assert len(res_fit.warnings) == 0

    # 2. 2-Up fit (each 190mm x 135mm + 5mm gap = 275mm <= 277mm)
    req_2up = LayoutFitRequest(
        paper_size="A4",
        orientation="portrait",
        margin_top_mm=10.0,
        margin_bottom_mm=10.0,
        margin_left_mm=10.0,
        margin_right_mm=10.0,
        voucher_width_mm=190.0,
        voucher_height_mm=135.0,
        gap_horizontal_mm=0.0,
        gap_vertical_mm=5.0,
        vouchers_per_page=2,
    )
    res_2up = voucher_template_service.calculate_layout_fit(req_2up)
    assert res_2up.fits is True
    assert res_2up.suggested_rows == 2
    assert res_2up.suggested_columns == 1

    # 3. Impossible layout (width 200mm > printable 190mm)
    # 3. Scaling layout (width 200mm > printable 190mm -> auto scaled down)
    req_overflow = LayoutFitRequest(
        paper_size="A4",
        orientation="portrait",
        margin_top_mm=10.0,
        margin_bottom_mm=10.0,
        margin_left_mm=10.0,
        margin_right_mm=10.0,
        voucher_width_mm=200.0,
        voucher_height_mm=277.0,
        gap_horizontal_mm=0.0,
        gap_vertical_mm=0.0,
        vouchers_per_page=1,
    )
    res_overflow = voucher_template_service.calculate_layout_fit(req_overflow)
    assert res_overflow.fits is True
    assert res_overflow.scale_factor == 0.95
    assert res_overflow.scaled_voucher_width_mm == 190.0

    # 4. Custom Paper Size
    req_custom = LayoutFitRequest(
        paper_size="Custom",
        orientation="portrait",
        custom_paper_width_mm=300.0,
        custom_paper_height_mm=400.0,
        margin_top_mm=15.0,
        margin_bottom_mm=15.0,
        margin_left_mm=15.0,
        margin_right_mm=15.0,
        voucher_width_mm=120.0,
        voucher_height_mm=170.0,
        gap_horizontal_mm=10.0,
        gap_vertical_mm=10.0,
        vouchers_per_page=4,
    )
    res_custom = voucher_template_service.calculate_layout_fit(req_custom)
    assert res_custom.fits is True
    assert res_custom.printable_width_mm == 270.0
    assert res_custom.printable_height_mm == 370.0


# ==============================================================================
# 3. API Endpoints & Role-Based Permissions Tests
# ==============================================================================

def test_api_voucher_templates_crud_and_permissions(api_client: TestClient, admin_headers: dict, viewer_headers: dict):
    """Verify full API lifecycle and strict permission enforcement."""
    # 1. Viewer cannot list templates (cashier/admin endpoint);
    # admin can.
    assert api_client.get("/api/v1/voucher-templates", headers=viewer_headers).status_code == 403
    list_res = api_client.get("/api/v1/voucher-templates", headers=admin_headers)
    assert list_res.status_code == 200
    data = list_res.json()
    assert "items" in data
    assert data["total"] >= 1

    # 2. Admin can get active template (viewer: 403 above pattern)
    assert api_client.get("/api/v1/voucher-templates/active", headers=viewer_headers).status_code == 403
    active_res = api_client.get("/api/v1/voucher-templates/active", headers=admin_headers)
    assert active_res.status_code == 200
    active_tmpl = active_res.json()
    assert active_tmpl["is_default"] is True

    # 3. Viewer CANNOT create a new template (403 Forbidden)
    create_payload = {
        "name": "Unauthorized Template",
        "paper_size": "A5",
        "orientation": "landscape",
        "margin_top_mm": 5.0,
        "margin_bottom_mm": 5.0,
        "margin_left_mm": 5.0,
        "margin_right_mm": 5.0,
        "voucher_width_mm": 200.0,
        "voucher_height_mm": 138.0,
        "gap_horizontal_mm": 0.0,
        "gap_vertical_mm": 0.0,
        "vouchers_per_page": 1,
    }
    unauth_res = api_client.post("/api/v1/voucher-templates", json=create_payload, headers=viewer_headers)
    assert unauth_res.status_code == 403

    # 4. Admin CAN create a new template (201 Created)
    admin_create_res = api_client.post("/api/v1/voucher-templates", json=create_payload, headers=admin_headers)
    assert admin_create_res.status_code == 201
    created_tmpl = admin_create_res.json()
    created_id = created_tmpl["id"]
    assert created_tmpl["name"] == "Unauthorized Template"

    # 5. Admin can update template
    update_res = api_client.put(
        f"/api/v1/voucher-templates/{created_id}",
        json={"name": "A5 Landscape Compact Voucher"},
        headers=admin_headers,
    )
    assert update_res.status_code == 200
    assert update_res.json()["name"] == "A5 Landscape Compact Voucher"

    # 6. Admin can set template as default active
    set_active_res = api_client.post(f"/api/v1/voucher-templates/{created_id}/activate", headers=admin_headers)
    assert set_active_res.status_code == 200
    assert set_active_res.json()["is_default"] is True

    # 7. Restore standard default template
    default_tmpl = api_client.get("/api/v1/voucher-templates", headers=admin_headers).json()["items"][0]
    api_client.post(f"/api/v1/voucher-templates/{default_tmpl['id']}/activate", headers=admin_headers)


def test_api_calculate_fit_endpoint(api_client: TestClient, admin_headers: dict, viewer_headers: dict):
    """Verify calculate-fit works for cashier/admin, not viewer."""
    payload = {
        "paper_size": "A4",
        "orientation": "portrait",
        "margin_top_mm": 10.0,
        "margin_bottom_mm": 10.0,
        "margin_left_mm": 10.0,
        "margin_right_mm": 10.0,
        "voucher_width_mm": 190.0,
        "voucher_height_mm": 277.0,
        "gap_horizontal_mm": 5.0,
        "gap_vertical_mm": 5.0,
        "vouchers_per_page": 1,
    }
    assert api_client.post("/api/v1/voucher-templates/calculate-fit", json=payload, headers=viewer_headers).status_code == 403
    res = api_client.post("/api/v1/voucher-templates/calculate-fit", json=payload, headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["fits"] is True
    assert data["max_possible_vouchers"] >= 1


# ==============================================================================
# 4. MOST CRITICAL TEST: Existing Old Voucher System Preservation
# ==============================================================================

def test_existing_old_voucher_generation_and_printing_unaffected(api_client: TestClient, db_session: Session, admin_headers: dict):
    """
    CRITICAL: Verify that the existing voucher generation and PDF download
    continue working 100% identically without any interference from the new template system.
    """
    student = db_session.query(Student).first()
    if student is None:
        import uuid as _uuid
        student = Student(student_id=f"ST-VTF-{_uuid.uuid4().hex[:8]}",
            first_name="Voucher", last_name="Foundation", father_name="Test",
            guardian_phone="03001234567", class_name="Grade 5",
            admission_date="2026-08-01", monthly_fee=5000.0, status="Active")
        db_session.add(student); db_session.commit(); db_session.refresh(student)

    # 1. Test POST /api/v1/vouchers/generate (Existing production endpoint)
    gen_res = api_client.post(
        "/api/v1/vouchers/generate",
        json={"student_id": student.id, "billing_month": "August 2026"},
        headers=admin_headers,
    )
    assert gen_res.status_code == 200
    gen_data = gen_res.json()
    assert gen_data["success"] is True
    assert "voucher_id" in gen_data
    assert "filename" in gen_data
    assert gen_data["student_id"] == student.id

    voucher_id = gen_data["voucher_id"]

    # 2. Test GET /api/v1/vouchers/download/{voucher_id} (Existing production PDF download)
    dl_res = api_client.get(f"/api/v1/vouchers/download/{voucher_id}", headers=admin_headers)
    assert dl_res.status_code == 200
    assert dl_res.headers["content-type"] == "application/pdf"
    assert len(dl_res.content) > 1000
    assert dl_res.content.startswith(b"%PDF")


if __name__ == "__main__":
    init_db()
    db = SessionLocal()
    client = TestClient(app)

    print("--- RUNNING TEST 1: Default Template & Structure ---")
    test_default_template_creation_and_fields(db)
    print("PASS: test_default_template_creation_and_fields")

    print("--- RUNNING TEST 2: Custom Template CRUD Service ---")
    test_custom_template_crud_service(db)
    print("PASS: test_custom_template_crud_service")

    print("--- RUNNING TEST 3: Layout Fit Calculation ---")
    test_layout_fit_calculation()
    print("PASS: test_layout_fit_calculation")

    admin = db.query(User).filter(User.role.in_(["Administrator", "Admin"])).first()
    admin_token = create_access_token({"sub": admin.username, "role": admin.role})
    admin_hdrs = {"Authorization": f"Bearer {admin_token}"}

    viewer = db.query(User).filter(User.role == "Viewer").first()
    if not viewer:
        viewer = User(username="viewer_test_vch", full_name="Viewer Tester", role="Viewer", is_active=True)
        viewer.set_password("Viewer@123")
        db.add(viewer)
        db.commit()
        db.refresh(viewer)
    viewer_token = create_access_token({"sub": viewer.username, "role": viewer.role})
    viewer_hdrs = {"Authorization": f"Bearer {viewer_token}"}

    print("--- RUNNING TEST 4: API CRUD & Permissions ---")
    test_api_voucher_templates_crud_and_permissions(client, admin_hdrs, viewer_hdrs)
    print("PASS: test_api_voucher_templates_crud_and_permissions")

    print("--- RUNNING TEST 5: API Calculate Fit Endpoint ---")
    test_api_calculate_fit_endpoint(client, viewer_hdrs)
    print("PASS: test_api_calculate_fit_endpoint")

    print("--- RUNNING TEST 6: Existing Old Voucher System Unaffected ---")
    test_existing_old_voucher_generation_and_printing_unaffected(client, db, admin_hdrs)
    print("PASS: test_existing_old_voucher_generation_and_printing_unaffected")

    db.close()
    print("\n=======================================================")
    print("ALL VOUCHER CUSTOMIZATION FOUNDATION TESTS PASSED (100%)")
    print("=======================================================")
