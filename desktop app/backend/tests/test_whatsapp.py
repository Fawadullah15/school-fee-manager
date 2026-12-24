import pytest
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from backend.app.core.whatsapp_utils import (
    normalize_phone_number,
    validate_whatsapp_number,
    build_whatsapp_chat_url,
    build_whatsapp_message_url,
    WhatsAppNumberError,
)
from backend.app.services.whatsapp_service import whatsapp_service
from backend.app.schemas.whatsapp import WhatsAppSettingsUpdate
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.core.errors import AppException


def test_phone_normalization_pakistani_local_standard():
    # Standard 11-digit mobile starting with 03
    assert normalize_phone_number("03001234567") == "923001234567"
    assert normalize_phone_number("03219876543") == "923219876543"
    assert normalize_phone_number("0345-1234567") == "923451234567"
    assert normalize_phone_number("0333 123 4567") == "923331234567"


def test_phone_normalization_international_formats():
    # Leading plus sign
    assert normalize_phone_number("+923001234567") == "923001234567"
    assert normalize_phone_number("+92-300-1234567") == "923001234567"
    # Leading double zero
    assert normalize_phone_number("00923001234567") == "923001234567"
    # Already without plus
    assert normalize_phone_number("923001234567") == "923001234567"
    # US number
    assert normalize_phone_number("+1 (555) 234-5678") == "15552345678"


def test_phone_normalization_invalid_and_empty():
    with pytest.raises(WhatsAppNumberError, match="No guardian WhatsApp number is saved"):
        normalize_phone_number(None)

    with pytest.raises(WhatsAppNumberError, match="No guardian WhatsApp number is saved"):
        normalize_phone_number("")

    with pytest.raises(WhatsAppNumberError, match="No guardian WhatsApp number is saved"):
        normalize_phone_number("   ")

    with pytest.raises(WhatsAppNumberError, match="The guardian's phone number is not valid"):
        normalize_phone_number("123")  # Too short

    with pytest.raises(WhatsAppNumberError, match="The guardian's phone number is not valid"):
        normalize_phone_number("abcdefg")  # No digits

    with pytest.raises(WhatsAppNumberError, match="The guardian's phone number is not valid"):
        normalize_phone_number("03001234567890123456")  # Too long (>15 digits)


def test_validate_whatsapp_number_helper():
    valid, norm, err = validate_whatsapp_number("03001234567")
    assert valid is True
    assert norm == "923001234567"
    assert err is None

    valid, norm, err = validate_whatsapp_number(None)
    assert valid is False
    assert norm is None
    assert "No guardian WhatsApp number" in err


def test_build_whatsapp_chat_url():
    url = build_whatsapp_chat_url("923001234567")
    assert url == "https://wa.me/923001234567"


def test_build_whatsapp_message_url_encoding():
    phone = "923001234567"
    msg = "Dear Parent,\nFee reminder for Ali Khan: Rs. 5,000.\nThank you!"
    url = build_whatsapp_message_url(phone, msg)

    assert url.startswith("https://wa.me/923001234567?text=")
    # Newlines should be %0A
    assert "%0A" in url
    # Spaces encoded
    assert "%20" in url or "+" not in url
    # Special characters handled
    assert "Ali%20Khan" in url or "Ali Khan" not in url


def test_render_fee_reminder_template():
    tmpl = "Dear {guardian_name},\nFee for {student_name} ({class_name}) for {billing_month}: Rs. {remaining_amount}."
    rendered = whatsapp_service.render_fee_reminder_template(
        template_text=tmpl,
        student_name="Zainab Noor",
        guardian_name="Tariq Noor",
        class_name="Grade 5",
        billing_month="September 2026",
        total_fee=6000.0,
        paid_amount=2000.0,
        remaining_amount=4000.0,
        school_name="Iqbal Academy",
    )
    assert "Dear Tariq Noor" in rendered
    assert "Zainab Noor (Grade 5)" in rendered
    assert "September 2026" in rendered
    assert "Rs. 4,000" in rendered


from backend.app.db.session import SessionLocal

def test_whatsapp_settings_crud():
    db = SessionLocal()
    try:
        # Load and update template and school number
        updated = whatsapp_service.update_settings(
            db,
            WhatsAppSettingsUpdate(
                is_enabled=True,
                school_whatsapp_number="03001234567",
                fee_reminder_template="Custom fee reminder for {student_name}: Rs. {remaining_amount}",
            ),
        )
        assert updated.is_enabled is True
        assert updated.school_whatsapp_number in ["03001234567", "923001234567"]
        assert updated.fee_reminder_template == "Custom fee reminder for {student_name}: Rs. {remaining_amount}"

        # Verify persistence
        reloaded = whatsapp_service.get_settings(db)
        assert reloaded.is_enabled is True
        assert reloaded.school_whatsapp_number in ["03001234567", "923001234567"]
        assert reloaded.fee_reminder_template == "Custom fee reminder for {student_name}: Rs. {remaining_amount}"
    finally:
        db.close()



def test_prepare_fee_reminder_success():
    import time
    ts = int(time.time() * 1000)
    db = SessionLocal()
    try:
        # Create student
        student = Student(
            student_id=f"WA-TEST-01-{ts}",
            first_name="Bilal",
            last_name="Ahmed",
            father_name="Ahmed Khan",
            guardian_phone="03009988776",
            class_name="Grade 7",
            admission_date="2026-01-01",
            monthly_fee=5000.0,
            discount=0.0,
            status="Active",
        )
        db.add(student)
        db.commit()

        # Create monthly fee
        fee = MonthlyFee(
            student_id=student.id,
            billing_year=2026,
            billing_month=9,
            billing_period="September 2026",
            class_name="Grade 7",
            current_amount=5000.0,
            previous_arrears=0.0,
            total_due=5000.0,
            paid_amount=1500.0,
            status="Partially Paid",
        )
        db.add(fee)

        # Create payment
        payment = Payment(
            receipt_number=f"PAY-WA-{ts}",
            student_id=student.id,
            payment_date="2026-09-05",
            amount=1500.0,
            payment_method="Cash",
        )
        db.add(payment)
        db.commit()

        # Prepare reminder
        reminder = whatsapp_service.prepare_fee_reminder(db, student_id=student.id)
        assert reminder.success is True
        assert reminder.student_name == "Bilal Ahmed"
        assert reminder.guardian_name == "Ahmed Khan"
        assert reminder.normalized_phone == "923009988776"
        assert reminder.total_fee == 5000.0
        assert reminder.paid_amount == 1500.0
        assert reminder.remaining_amount == 3500.0
        assert "923009988776" in reminder.whatsapp_url
        assert "https://wa.me/923009988776" in reminder.whatsapp_url
    finally:
        db.close()


def test_prepare_fee_reminder_missing_phone_error():
    import time
    ts = int(time.time() * 1000)
    db = SessionLocal()
    try:
        student = Student(
            student_id=f"WA-TEST-02-{ts}",
            first_name="Sana",
            last_name="Ali",
            father_name="Ali Raza",
            guardian_phone="",
            class_name="Grade 3",
            admission_date="2026-01-01",
            monthly_fee=4000.0,
            discount=0.0,
            status="Active",
        )
        db.add(student)
        db.commit()

        with pytest.raises(AppException) as exc_info:
            whatsapp_service.prepare_fee_reminder(db, student_id=student.id)

        assert "No guardian WhatsApp number is saved" in exc_info.value.message
        assert exc_info.value.status_code == 400
    finally:
        db.close()



def test_prepare_fee_reminder_invalid_student_id():
    db = SessionLocal()
    try:
        with pytest.raises(AppException) as exc_info:
            whatsapp_service.prepare_fee_reminder(db, student_id=999999)

        assert "Student record not found" in exc_info.value.message
        assert exc_info.value.status_code == 404
    finally:
        db.close()


def test_api_get_and_update_whatsapp_settings():
    from fastapi.testclient import TestClient
    from backend.app.main import app

    client = TestClient(app)

    # 1. GET settings
    get_res = client.get("/api/v1/whatsapp/settings")
    assert get_res.status_code == 200
    data = get_res.json()
    assert "is_enabled" in data
    assert "fee_reminder_template" in data

    # 2. PUT valid settings
    payload = {
        "is_enabled": False,
        "school_whatsapp_number": "+92 300 9876543",
        "fee_reminder_template": "Dear {guardian_name}, Fee due: Rs. {remaining_amount}. Regards {school_name}",
    }
    put_res = client.put("/api/v1/whatsapp/settings", json=payload)
    assert put_res.status_code == 200
    updated_data = put_res.json()
    assert updated_data["is_enabled"] is False
    assert updated_data["school_whatsapp_number"] == "+92 300 9876543"
    assert "{remaining_amount}" in updated_data["fee_reminder_template"]

    # 3. Verify persistence
    verify_res = client.get("/api/v1/whatsapp/settings")
    assert verify_res.status_code == 200
    persisted = verify_res.json()
    assert persisted["is_enabled"] is False
    assert persisted["school_whatsapp_number"] == "+92 300 9876543"


def test_api_reject_invalid_whatsapp_number():
    from fastapi.testclient import TestClient
    from backend.app.main import app

    client = TestClient(app)

    # Short/invalid number
    payload = {
        "school_whatsapp_number": "12345",
    }
    put_res = client.put("/api/v1/whatsapp/settings", json=payload)
    assert put_res.status_code == 422
    assert "detail" in put_res.json()

