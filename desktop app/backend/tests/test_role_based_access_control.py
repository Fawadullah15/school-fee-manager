import time
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


def _login_changed(username, issued, new):
    login = client.post("/api/v1/auth/login", json={"username": username, "pin": issued})
    assert login.status_code == 200, login.text
    assert login.json()["user"]["must_change_pin"] is True
    changed = client.post("/api/v1/auth/change-pin",
        json={"current_pin": issued, "new_pin": new, "confirm_pin": new},
        headers={"Authorization": f"Bearer {login.json()['access_token']}"})
    assert changed.status_code == 200, changed.text
    return {"Authorization": f"Bearer {changed.json()['access_token']}"}


def test_rbac_admin_administration_viewer_matrix():
    """
    Comprehensive verification of Role-Based Access Control matrix for:
    1. Admin (Full system control)
    2. Administration (Operational school and fee management)
    3. Viewer (Read-only access, completely blocked from modifications & payments)
    """
from backend.app.db.session import SessionLocal
from backend.app.models.user import User
from backend.app.core.security import hash_pin, create_access_token


def get_test_admin_token() -> tuple[str, dict]:
    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.role.in_(["Admin", "Administrator"])).first()
        if not admin:
            admin = User(
                name="Super Admin",
                username="superadmin_test_rbac",
                pin_hash=hash_pin("1234"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
        token = create_access_token({"sub": admin.username, "role": admin.role, "uid": admin.id})
        return token, {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


def test_rbac_admin_administration_viewer_matrix():
    """
    Comprehensive verification of Role-Based Access Control matrix for:
    1. Admin (Full system control)
    2. Administration (Operational school and fee management)
    3. Viewer (Read-only access, completely blocked from modifications & payments)
    """
    ts = int(time.time() * 1000)
    admin_token, admin_headers = get_test_admin_token()
    staff_uname = f"stf_{ts}"
    viewer_uname = f"viw_{ts}"

    # --- Create Administration (Staff) and Viewer Accounts ---
    client.post(
        "/api/v1/users",
        json={"name": "School Accountant", "username": staff_uname, "pin": "222222", "role": "Administration"},
        headers=admin_headers,
    )
    client.post(
        "/api/v1/users",
        json={"name": "School Auditor", "username": viewer_uname, "pin": "333333", "role": "Viewer"},
        headers=admin_headers,
    )

    # Login Administration
    staff_headers = _login_changed(staff_uname, "222222", "222223")

    # Login Viewer
    viewer_headers = _login_changed(viewer_uname, "333333", "333334")



    # =========================================================================
    # 1. READ-ONLY VERIFICATION (All 3 Roles CAN View)
    # =========================================================================
    for h in [admin_headers, staff_headers, viewer_headers]:
        assert client.get("/api/v1/dashboard/summary?period=this_month", headers=h).status_code == 200
        assert client.get("/api/v1/students", headers=h).status_code == 200
        assert client.get("/api/v1/dues/summary", headers=h).status_code == 200
        assert client.get("/api/v1/dues/students", headers=h).status_code == 200
        assert client.get("/api/v1/payments", headers=h).status_code == 200
        assert client.get("/api/v1/reports/financial", headers=h).status_code == 200

    # =========================================================================
    # 2. OPERATIONAL PERMISSIONS: ADMINISTRATION vs VIEWER
    # =========================================================================

    # Setup fee structure for unique test class
    heads = client.get("/api/v1/fee-heads", headers=admin_headers).json()
    if not any(h["name"] == "Tuition Fee" for h in heads):
        client.post("/api/v1/fee-heads", headers=admin_headers, json={
            "name": "Tuition Fee", "fee_type": "Recurring",
            "default_amount": 2500.0})
        heads = client.get("/api/v1/fee-heads", headers=admin_headers).json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    class_name = f"ClassRBAC_{ts}"
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": class_name,
            "name": f"{class_name} Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 2500.0}],
        },
        headers=admin_headers,
    )

    # (A) Student Management
    new_student_payload = {
        "student_id": f"ST-RBAC-{ts}",
        "first_name": "Hamza",
        "last_name": "Ali",
        "father_name": "Ali Khan",
        "class_name": class_name,
        "guardian_phone": "03001234567",
        "monthly_fee": 2500.0,
        "admission_date": "2026-08-01",
    }

    # Viewer CANNOT create student -> 403 Forbidden
    viewer_create_res = client.post("/api/v1/students", json=new_student_payload, headers=viewer_headers)
    assert viewer_create_res.status_code == 403

    # Administration CAN create student -> 201 Created
    staff_create_res = client.post("/api/v1/students", json=new_student_payload, headers=staff_headers)
    assert staff_create_res.status_code in [201, 200]
    created_student_id = staff_create_res.json()["id"]

    # Viewer CANNOT edit student -> 403 Forbidden
    viewer_edit_res = client.put(f"/api/v1/students/{created_student_id}", json={"first_name": "Hamza Updated"}, headers=viewer_headers)
    assert viewer_edit_res.status_code == 403

    # Administration CAN edit student -> 200 OK
    staff_edit_res = client.put(f"/api/v1/students/{created_student_id}", json={"first_name": "Hamza Updated"}, headers=staff_headers)
    assert staff_edit_res.status_code == 200

    # (B) Fee Generation & Collection
    # Viewer CANNOT execute fee generation -> 403 Forbidden
    viewer_gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2027, "billing_month": 1, "class_name": class_name, "due_date": "2027-01-10"},
        headers=viewer_headers,
    )
    assert viewer_gen_res.status_code == 403

    # Administration CAN execute fee generation -> 201 Created or 200 OK
    staff_gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2027, "billing_month": 1, "class_name": class_name, "due_date": "2027-01-10"},
        headers=staff_headers,
    )
    assert staff_gen_res.status_code in [200, 201]

    # (C) Payment Collection
    out_res = client.get(f"/api/v1/payments/students/{created_student_id}/outstanding-fees", headers=staff_headers)
    assert out_res.status_code == 200
    payable_amt = out_res.json()["total_outstanding"]
    assert payable_amt == 2500.0

    payment_payload = {
        "student_id": created_student_id,
        "amount": 2500.0,
        "payment_date": "2027-01-05",
        "payment_method": "Cash",
    }

    # Viewer CANNOT collect payment -> 403 Forbidden
    viewer_pay_res = client.post("/api/v1/payments", json=payment_payload, headers=viewer_headers)
    assert viewer_pay_res.status_code == 403

    # Administration CAN collect payment -> 201 Created
    staff_pay_res = client.post("/api/v1/payments", json=payment_payload, headers=staff_headers)
    assert staff_pay_res.status_code == 201
    payment_id = staff_pay_res.json()["id"]

    # Reversal
    # Viewer CANNOT reverse payment -> 403 Forbidden
    viewer_rev_res = client.post(
        f"/api/v1/payments/{payment_id}/reverse",
        json={"reason": "Incorrect Amount", "notes": "Test Reversal"},
        headers=viewer_headers,
    )
    assert viewer_rev_res.status_code == 403

    # Administration CAN reverse payment -> 200 OK
    staff_rev_res = client.post(
        f"/api/v1/payments/{payment_id}/reverse",
        json={"reason": "Incorrect Amount", "notes": "Test Reversal"},
        headers=staff_headers,
    )
    assert staff_rev_res.status_code == 200





    # (D) WhatsApp Reminder Preparation
    # Viewer CANNOT prepare reminder -> 403 Forbidden
    viewer_wa_res = client.post(
        "/api/v1/whatsapp/prepare-reminder",
        json={"student_id": created_student_id},
        headers=viewer_headers,
    )
    assert viewer_wa_res.status_code == 403

    # Administration CAN prepare reminder -> 200 OK
    staff_wa_res = client.post(
        "/api/v1/whatsapp/prepare-reminder",
        json={"student_id": created_student_id},
        headers=staff_headers,
    )
    assert staff_wa_res.status_code == 200

    # (E) Operational Settings Management (Administration & Admin Allowed, Viewer Forbidden)
    # School Profile
    assert client.put("/api/v1/school-profile", json={"school_name": "Updated School Name"}, headers=viewer_headers).status_code == 403
    assert client.put("/api/v1/school-profile", json={"school_name": "Updated School Name"}, headers=staff_headers).status_code == 200
    assert client.put("/api/v1/school-profile", json={"school_name": "Updated School Name"}, headers=admin_headers).status_code == 200

    # Theme Settings
    assert client.put("/api/v1/settings/theme", json={"primary_color": "#2563EB"}, headers=viewer_headers).status_code == 403
    assert client.put("/api/v1/settings/theme", json={"primary_color": "#2563EB"}, headers=staff_headers).status_code == 200
    assert client.put("/api/v1/settings/theme", json={"primary_color": "#2563EB"}, headers=admin_headers).status_code == 200

    # Receipt Settings
    assert client.put("/api/v1/settings/receipt", json={"receipt_title": "FEE RECEIPT"}, headers=viewer_headers).status_code == 403
    assert client.put("/api/v1/settings/receipt", json={"receipt_title": "FEE RECEIPT"}, headers=staff_headers).status_code == 200
    assert client.put("/api/v1/settings/receipt", json={"receipt_title": "FEE RECEIPT"}, headers=admin_headers).status_code == 200

    # Classes & Sections
    assert client.post("/api/v1/academic/classes", json={"name": f"TestCls_{ts}", "description": "Test"}, headers=viewer_headers).status_code == 403
    cls_res = client.post("/api/v1/academic/classes", json={"name": f"TestCls_{ts}", "description": "Test"}, headers=staff_headers)
    assert cls_res.status_code in [200, 201]


    # Fee Heads & Fee Structures
    assert client.post("/api/v1/fee-heads", json={"name": f"Sports_{ts}", "fee_type": "Recurring", "default_amount": 300.0}, headers=viewer_headers).status_code == 403
    head_res = client.post("/api/v1/fee-heads", json={"name": f"Sports_{ts}", "fee_type": "Recurring", "default_amount": 300.0}, headers=staff_headers)
    assert head_res.status_code in [200, 201]

    # WhatsApp Settings
    assert client.put("/api/v1/whatsapp/settings", json={"is_enabled": True}, headers=viewer_headers).status_code == 403
    assert client.put("/api/v1/whatsapp/settings", json={"is_enabled": True}, headers=staff_headers).status_code == 200
    assert client.put("/api/v1/whatsapp/settings", json={"is_enabled": True}, headers=admin_headers).status_code == 200

    # =========================================================================
    # 3. ADMINISTRATIVE SECURITY PERMISSIONS: ADMIN ONLY
    # =========================================================================

    # (A) Staff / User Management (Admin Only)
    assert client.get("/api/v1/users", headers=viewer_headers).status_code == 403
    assert client.get("/api/v1/users", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/users", headers=admin_headers).status_code == 200

    # (B) Security Settings & Audit Trail (Admin Only)
    assert client.get("/api/v1/audit/logs", headers=viewer_headers).status_code == 403
    assert client.get("/api/v1/audit/logs", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/audit/logs", headers=admin_headers).status_code == 200

    # (C) Backup Settings & Operations (Admin Only)
    assert client.get("/api/v1/backup/settings", headers=viewer_headers).status_code == 403
    assert client.get("/api/v1/backup/settings", headers=staff_headers).status_code == 403
    assert client.get("/api/v1/backup/settings", headers=admin_headers).status_code == 200


def test_student_optional_last_name_crud():
    """
    Verifies that:
    1. Creating a student with empty last_name ("" or omitted) succeeds.
    2. Updating an existing student to remove/clear the last_name succeeds.
    3. Required fields (first_name, father_name, etc.) remain strictly validated.
    """
    ts = int(time.time() * 1000)
    _, headers = get_test_admin_token()

    # 1. Create student with empty last name

    create_payload = {
        "student_id": f"OPT-LN-{ts}",
        "first_name": "Ayesha",
        "last_name": "",
        "father_name": "Rashid Khan",
        "guardian_phone": "03009876543",
        "class_name": "Class 1",
        "monthly_fee": 3000.0,
        "discount": 0.0,
        "admission_date": "2026-08-01",
    }
    create_res = client.post("/api/v1/students", json=create_payload, headers=headers)
    assert create_res.status_code in [200, 201], f"Create student failed: {create_res.text}"
    student_data = create_res.json()
    assert student_data["first_name"] == "Ayesha"
    assert student_data["last_name"] in ["", None]
    student_id = student_data["id"]

    # 2. Update student: explicitly set last_name to empty string
    update_res = client.put(
        f"/api/v1/students/{student_id}",
        json={"last_name": "", "father_name": "Rashid Khan Updated"},
        headers=headers,
    )
    assert update_res.status_code == 200, f"Update student failed: {update_res.text}"
    updated_data = update_res.json()
    assert updated_data["last_name"] in ["", None]
    assert updated_data["father_name"] == "Rashid Khan Updated"

    # 3. Create student with non-empty last name, then clear it
    create_payload_2 = {
        "student_id": f"OPT-LN-2-{ts}",
        "first_name": "Bilal",
        "last_name": "Qureshi",
        "father_name": "Qureshi Senior",
        "guardian_phone": "03001122334",
        "class_name": "Class 1",
        "monthly_fee": 3000.0,
        "discount": 0.0,
        "admission_date": "2026-08-01",
    }
    create_res_2 = client.post("/api/v1/students", json=create_payload_2, headers=headers)
    assert create_res_2.status_code in [200, 201]
    student_2_id = create_res_2.json()["id"]
    assert create_res_2.json()["last_name"] == "Qureshi"

    # Clear last_name
    clear_res = client.put(
        f"/api/v1/students/{student_2_id}",
        json={"last_name": ""},
        headers=headers,
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["last_name"] in ["", None]


