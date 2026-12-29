import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.modules.sms.templates import SMSTemplateEngine
from backend.app.modules.sms.service import sms_service

client = TestClient(app)


def test_pakistani_phone_normalization():
    # Standard 03 format
    assert SMSTemplateEngine.normalize_phone_number("03001234567") == "+923001234567"
    # Formatted with hyphen
    assert SMSTemplateEngine.normalize_phone_number("0300-1234567") == "+923001234567"
    # Formatted with spaces
    assert SMSTemplateEngine.normalize_phone_number("0300 123 4567") == "+923001234567"
    # Starting with 92
    assert SMSTemplateEngine.normalize_phone_number("923001234567") == "+923001234567"
    # Already +92
    assert SMSTemplateEngine.normalize_phone_number("+923001234567") == "+923001234567"
    # Invalid numbers
    assert SMSTemplateEngine.normalize_phone_number("12345") is None
    assert SMSTemplateEngine.normalize_phone_number("invalid-phone") is None
    assert SMSTemplateEngine.normalize_phone_number("") is None


def test_template_rendering_and_character_counter():
    template = "Dear Parent, payment of Rs. {amount} for {student_name} received. Receipt: {receipt_number}. {school_name}"
    context = {
        "amount": "5,000",
        "student_name": "Hamza Ali",
        "receipt_number": "PAY-2026-0001",
        "school_name": "City Grammar School",
    }

    rendered = SMSTemplateEngine.render(template, context)
    assert "Hamza Ali" in rendered
    assert "Rs. 5,000" in rendered
    assert "PAY-2026-0001" in rendered

    # Test character counting & segments
    chars, segs = SMSTemplateEngine.calculate_length_and_segments(rendered)
    assert chars == len(rendered)
    assert segs == 1

    # Test missing placeholder falls back safely without error
    rendered_missing = SMSTemplateEngine.render(template, {"amount": "5000"})
    assert "Rs. 5000" in rendered_missing


def test_hardware_status_and_settings_toggle():
    # 1. Fetch real hardware status (returns is_connected=False when no physical modem is attached)
    res = client.get("/api/v1/sms/status")
    assert res.status_code == 200
    data = res.json()
    assert "is_connected" in data
    assert "port" in data
    # When running in test environments without a physical GSM USB modem attached:
    assert isinstance(data["is_connected"], bool)

    # 2. Update Master Switch & settings persistence
    up_res = client.put("/api/v1/sms/settings", json={"is_enabled": True, "com_port": "COM1"})
    assert up_res.status_code == 200
    assert up_res.json()["is_enabled"] is True
    assert up_res.json()["com_port"] == "COM1"

    # 3. Fetch Settings
    s_res = client.get("/api/v1/sms/settings")
    assert s_res.status_code == 200
    assert s_res.json()["is_enabled"] is True
    assert s_res.json()["com_port"] == "COM1"


def test_send_test_sms():
    test_res = client.post(
        "/api/v1/sms/test",
        json={"recipient": "03001234567", "message": "Test SMS message verification"},
    )
    assert test_res.status_code == 200
    res_data = test_res.json()
    assert "success" in res_data

    # Invalid recipient rejected with 400
    bad_res = client.post("/api/v1/sms/test", json={"recipient": "invalid"})
    assert bad_res.status_code == 400


def test_template_crud_and_preview_endpoint():
    # 1. Fetch templates
    t_res = client.get("/api/v1/sms/templates")
    assert t_res.status_code == 200
    templates = t_res.json()
    assert len(templates) >= 3

    # 2. Preview endpoint
    prev_res = client.post(
        "/api/v1/sms/templates/preview",
        json={
            "template_text": "Hello {student_name}, fee of Rs. {amount} is due.",
            "sample_data": {"student_name": "Ali", "amount": "4,500"},
        },
    )
    assert prev_res.status_code == 200
    assert prev_res.json()["rendered_text"] == "Hello Ali, fee of Rs. 4,500 is due."
    assert prev_res.json()["sms_segments"] == 1


def test_core_independence_with_sms_disabled():
    # 1. Explicitly turn OFF SMS master switch
    client.put("/api/v1/sms/settings", json={"is_enabled": False})

    # 2. Create Student
    s_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-SMS-INDEP-01",
            "first_name": "Usman",
            "last_name": "Tariq",
            "father_name": "Tariq Jamil",
            "guardian_phone": "03007788990",
            "class_name": "Class SMS",
            "admission_date": "2026-08-01",
            "monthly_fee": 7000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    assert s_res.status_code == 201
    student_id = s_res.json()["id"]

    # 3. Create Structure & Generate Fee
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Class SMS",
            "name": "Class SMS Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 7000.0}],
        },
    )
    gen_res = client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 8, "class_name": "Class SMS"},
    )
    assert gen_res.status_code == 201

    # 4. Record Payment (Core payment MUST succeed even though SMS is disabled)
    pay_res = client.post(
        "/api/v1/payments",
        json={
            "student_id": student_id,
            "amount": 7000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-16",
        },
    )
    assert pay_res.status_code == 201
    pay_id = pay_res.json()["id"]

    # 5. Verify Receipt and Reports work
    rec_res = client.get(f"/api/v1/payments/{pay_id}/receipt")
    assert rec_res.status_code == 200

    # all_time: payment is dated Aug 2026, run date varies
    rep_res = client.get("/api/v1/reports/financial?preset=custom&date_from=2026-08-01&date_to=2026-08-31")
    assert rep_res.status_code == 200
    assert rep_res.json()["metrics"]["total_collected"] >= 7000.0


def test_bulk_dispatch_and_queue_processing():
    # 1. Enable SMS
    client.put("/api/v1/sms/settings", json={"is_enabled": True})

    # 2. Bulk Dispatch batch of reminders
    batch = [
        {
            "recipient": "03001112233",
            "message": "Dear Parent, dues for Ali Khan (Class 8): Rs. 3,500.",
            "message_type": "Fee Reminder",
            "related_entity_type": "student",
            "related_entity_id": 101,
            "idempotency_key": f"test_idemp_1_{int(sys.version_info.major)}",
        },
        {
            "recipient": "03004445566",
            "message": "Dear Parent, dues for Bilal Khan (Class 9): Rs. 2,800.",
            "message_type": "Fee Reminder",
            "related_entity_type": "student",
            "related_entity_id": 102,
            "idempotency_key": f"test_idemp_2_{int(sys.version_info.major)}",
        },
        {
            # Invalid recipient format should be skipped gracefully
            "recipient": "invalid_phone",
            "message": "Dear Parent, invalid phone test.",
            "message_type": "Fee Reminder",
        },
    ]

    res = client.post("/api/v1/sms/bulk-dispatch", json={"messages": batch})
    assert res.status_code == 200
    res_data = res.json()
    assert res_data["queued_count"] == 2
    assert res_data["skipped_count"] == 1

    # 3. Query Messages list and verify queued records
    msg_res = client.get("/api/v1/sms/messages?page=1&page_size=10")
    assert msg_res.status_code == 200
    items = msg_res.json()["items"]
    assert len(items) >= 2
    assert any(m["recipient"] == "+923001112233" for m in items)
    assert any(m["recipient"] == "+923004445566" for m in items)


def test_retry_failed_sms_batch():
    # 1. Dispatch a message
    batch = [
        {
            "recipient": "03009998877",
            "message": "Dear Parent, retry test message.",
            "message_type": "Fee Reminder",
        }
    ]
    res = client.post("/api/v1/sms/bulk-dispatch", json={"messages": batch})
    assert res.status_code == 200

    # 2. Get message id
    msg_res = client.get("/api/v1/sms/messages?page=1&page_size=10")
    items = msg_res.json()["items"]
    target_msg = next(m for m in items if m["recipient"] == "+923009998877")

    # 3. Test retry endpoint
    retry_res = client.post(f"/api/v1/sms/messages/{target_msg['id']}/retry")
    assert retry_res.status_code == 200
    assert retry_res.json()["status"] in ["Pending", "Sending", "Sent"]

    # 4. Test bulk retry-failed endpoint
    all_retry_res = client.post("/api/v1/sms/messages/retry-failed")
    assert all_retry_res.status_code == 200
    assert "retried_count" in all_retry_res.json()


def get_admin_headers():
    from backend.app.models.user import User
    from backend.app.core.security import hash_pin, create_access_token
    from backend.app.db.session import get_db
    db = next(get_db())
    try:
        admin = db.query(User).filter(User.username == "sms_admin").first()
        if not admin:
            admin = User(
                name="SMS Admin",
                username="sms_admin",
                pin_hash=hash_pin("1234"),
                role="Administrator",
                is_active=True,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
        token = create_access_token(payload={"sub": admin.username, "role": admin.role})
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


def test_complete_sms_workflow_all_three_modes_and_data_integrity():
    """
    E2E integration test:
    1. Create class & students with dues and without dues.
    2. Test Individual Student reminder dispatch.
    3. Test Specific Class reminder dispatch (defaulters only).
    4. Test All Defaulters reminder dispatch.
    5. Verify fee and student records remain completely untouched.
    """
    headers = get_admin_headers()

    # Enable SMS
    client.put("/api/v1/sms/settings", json={"is_enabled": True})

    # Create Class
    class_res = client.post("/api/v1/academic/classes", json={"name": "Grade 10-SMS"}, headers=headers)
    assert class_res.status_code == 201

    # Create 2 Students in Grade 10-SMS: One with dues, One without dues
    s1_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-SMS-E2E-01",
            "first_name": "Zaid",
            "last_name": "Akram",
            "father_name": "Muhammad Akram",
            "guardian_phone": "03001234560",
            "class_name": "Grade 10-SMS",
            "admission_date": "2026-08-01",
            "monthly_fee": 5000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    assert s1_res.status_code == 201
    s1_id = s1_res.json()["id"]

    s2_res = client.post(
        "/api/v1/students",
        json={
            "student_id": "ST-SMS-E2E-02",
            "first_name": "Bilal",
            "last_name": "Nawaz",
            "father_name": "Nawaz Sharif",
            "guardian_phone": "03009876540",
            "class_name": "Grade 10-SMS",
            "admission_date": "2026-08-01",
            "monthly_fee": 5000.0,
            "discount": 0.0,
            "status": "Active",
        },
    )
    assert s2_res.status_code == 201
    s2_id = s2_res.json()["id"]

    # Create Fee Structure and Generate Fees
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post(
        "/api/v1/fee-structures",
        json={
            "class_name": "Grade 10-SMS",
            "name": "Grade 10 Schedule",
            "effective_from": "2026-08-01",
            "items": [{"fee_head_id": t_head["id"], "amount": 5000.0}],
        },
    )
    client.post(
        "/api/v1/fee-generation/generate",
        json={"billing_year": 2026, "billing_month": 8, "class_name": "Grade 10-SMS"},
    )

    # Student 2 clears fees completely
    client.post(
        "/api/v1/payments",
        json={
            "student_id": s2_id,
            "amount": 5000.0,
            "payment_method": "Cash",
            "payment_date": "2026-08-16",
        },
    )

    # 1. Mode 1: Individual Student Dispatch (Student 1)
    s1_dues = client.get(f"/api/v1/payments/students/{s1_id}/outstanding-fees").json()
    assert s1_dues["total_outstanding"] == 5000.0

    indiv_dispatch = client.post(
        "/api/v1/sms/bulk-dispatch",
        json={
            "messages": [
                {
                    "recipient": "03001234560",
                    "message": f"Dear Parent, fee of Rs. {s1_dues['total_outstanding']} for Zaid is due.",
                    "message_type": "Fee Reminder",
                    "related_entity_type": "student",
                    "related_entity_id": s1_id,
                }
            ]
        },
    )
    assert indiv_dispatch.status_code == 200
    assert indiv_dispatch.json()["queued_count"] == 1

    # 2. Mode 2: Specific Class Dues Query
    class_dues_res = client.get("/api/v1/dues/students?class_name=Grade%2010-SMS")
    assert class_dues_res.status_code == 200
    defaulters = [d for d in class_dues_res.json()["items"] if d["outstanding_balance"] > 0]
    # Only Student 1 should be a defaulter in Grade 10-SMS
    assert len(defaulters) == 1
    assert defaulters[0]["student_id"] == s1_id
    assert defaulters[0]["student_name"] == "Zaid Akram"

    # 3. Mode 3: All Defaulters Dues Query
    all_dues_res = client.get("/api/v1/dues/students")
    assert all_dues_res.status_code == 200
    all_defaulters = [d for d in all_dues_res.json()["items"] if d["outstanding_balance"] > 0]
    assert any(d["student_id"] == s1_id for d in all_defaulters)

    # 4. Verify Financial Data Integrity
    s1_check = client.get(f"/api/v1/payments/students/{s1_id}/outstanding-fees").json()
    assert s1_check["total_outstanding"] == 5000.0  # Balance MUST NOT be modified by SMS sending
    s2_check = client.get(f"/api/v1/payments/students/{s2_id}/outstanding-fees").json()
    assert s2_check["total_outstanding"] == 0.0



