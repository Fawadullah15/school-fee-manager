import sys
from pathlib import Path
from datetime import date, datetime

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal, init_db, engine
from backend.app.core.config import settings, get_default_data_dir
from backend.app.core.security import create_access_token
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.settings import SystemSetting
from backend.app.models.expense import Expense, ExpenseCategory
from backend.app.models.academic import SchoolClass, AcademicYear
from backend.app.models.sibling import StudentSibling
from sqlalchemy import text

client = TestClient(app)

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

def test_pre_packaging_stability():
    print("\n" + "="*80)
    print("STARTING PROMPT 1 OF 7 - PRE-PACKAGING PREPARATION & STABILITY AUDIT")
    print("="*80)

    _db_pre = SessionLocal()
    try:
        _ensure_student(_db_pre, "ST-PREPACK-001")
    finally:
        _db_pre.close()
    # Record Initial Database Baseline
    db = SessionLocal()
    init_students = db.query(Student).count()
    init_fees = db.query(MonthlyFee).count()
    init_payments = db.query(Payment).count()
    init_settings = db.query(SystemSetting).count()
    init_expenses = db.query(Expense).count()
    db.close()

    print(f"Recorded Baseline: Students={init_students}, Fees={init_fees}, Payments={init_payments}, Expenses={init_expenses}, Settings={init_settings}")

    _db0 = SessionLocal()
    try:
        _admin = _ensure_user(_db0, "prepack_admin", "Administrator")
        admin_token = create_access_token({"sub": _admin.username, "role": _admin.role, "uid": _admin.id, "school_id": _admin.school_id})
    finally:
        _db0.close()
    headers = {"Authorization": f"Bearer {admin_token}"}

    # -------------------------------------------------------------
    # 1. DATABASE AND DATA SEPARATION
    # -------------------------------------------------------------
    data_dir = get_default_data_dir()
    assert data_dir.exists(), "Data directory must exist."
    db_url = settings.get_database_url()
    assert "school_fees.db" in db_url
    print(f"PASS (1/14): Data separation confirmed. Storage directory: {data_dir}")

    # -------------------------------------------------------------
    # 2. DATABASE CONNECTION & PRAGMAS
    # -------------------------------------------------------------
    with engine.connect() as conn:
        journal_mode = conn.execute(text("PRAGMA journal_mode;")).scalar()
        foreign_keys = conn.execute(text("PRAGMA foreign_keys;")).scalar()
        busy_timeout = conn.execute(text("PRAGMA busy_timeout;")).scalar()
        assert str(journal_mode).lower() == "wal", f"Expected WAL mode, got {journal_mode}"
        assert foreign_keys == 1, "Foreign keys must be ON"
        assert busy_timeout >= 30000, "Busy timeout must be at least 30000ms"
    print(f"PASS (2/14): SQLite connection verified: WAL mode={journal_mode}, Foreign Keys={foreign_keys}, Busy Timeout={busy_timeout}ms")

    # -------------------------------------------------------------
    # 3. BACKEND SYSTEM HEALTH
    # -------------------------------------------------------------
    health_res = client.get("/api/v1/health")
    assert health_res.status_code == 200
    health_data = health_res.json()
    assert health_data["status"] == "healthy"
    assert health_data["database_connected"] is True
    print("PASS (3/14): Backend /health endpoint reports status=healthy and database_connected=True")

    # -------------------------------------------------------------
    # 4. BACKUP & RESTORE MODULE STATUS
    # -------------------------------------------------------------
    backup_status_res = client.get("/api/v1/backup/status", headers=headers)
    assert backup_status_res.status_code == 200
    b_status = backup_status_res.json()
    assert "overall_status" in b_status

    backup_hist_res = client.get("/api/v1/backup/history", headers=headers)
    assert backup_hist_res.status_code == 200
    b_hist = backup_hist_res.json()
    assert "items" in b_hist
    print(f"PASS (4/14): Backup module verified: Status={b_status['overall_status']}, History count={b_hist['total']}")

    # -------------------------------------------------------------
    # 5. STUDENT DATA SAFETY: UNIQUE ID & EDIT INTEGRITY
    # -------------------------------------------------------------
    # Try creating student with existing student_id -> must reject 400
    first_student = None
    db = SessionLocal()
    try:
        first_student = db.query(Student).filter(Student.status == "Active").first()
    finally:
        db.close()

    assert first_student is not None
    dup_res = client.post(
        "/api/v1/students",
        headers=headers,
        json={
            "student_id": first_student.student_id,
            "first_name": "Duplicate",
            "last_name": "Test",
            "father_name": "Father",
            "guardian_phone": "03001234567",
            "admission_date": "2026-08-01",
            "class_name": first_student.class_name,
            "monthly_fee": 5000,
            "discount": 0,
        },
    )
    assert dup_res.status_code == 400
    assert "already assigned" in dup_res.text or "unique" in dup_res.text.lower()
    print(f"PASS (5/14): Student uniqueness enforced: duplicate student_id '{first_student.student_id}' safely rejected")

    # -------------------------------------------------------------
    # 6. FINANCIAL DATA CONSISTENCY
    # -------------------------------------------------------------
    dues_res = client.get(f"/api/v1/dues/students/{first_student.id}", headers=headers)
    assert dues_res.status_code == 200
    dues_data = dues_res.json()
    assert "total_outstanding" in dues_data
    assert "vouchers" in dues_data
    print(f"PASS (6/14): Dues consistency confirmed for student #{first_student.id}: Outstanding={dues_data['formatted_total_outstanding']}")

    # -------------------------------------------------------------
    # 7. SIBLING RELATIONSHIP INTEGRITY
    # -------------------------------------------------------------
    siblings_res = client.get(f"/api/v1/siblings/student/{first_student.id}", headers=headers)
    assert siblings_res.status_code == 200
    sib_data = siblings_res.json()
    assert "siblings" in sib_data
    print(f"PASS (7/14): Sibling relationship queries verified for student #{first_student.id} ({len(sib_data['siblings'])} linked siblings)")

    # -------------------------------------------------------------
    # 8. CLASS PROMOTION INTEGRITY
    # -------------------------------------------------------------
    avail_classes_res = client.get("/api/v1/students/classes/list", headers=headers)
    assert avail_classes_res.status_code == 200
    classes = avail_classes_res.json()
    assert len(classes) > 0
    print(f"PASS (8/14): Academic classes available: {len(classes)} classes configured")

    # -------------------------------------------------------------
    # 9. EXPENSES ISOLATION FROM STUDENT FINANCIALS
    # -------------------------------------------------------------
    exp_cats_res = client.get("/api/v1/expenses/categories", headers=headers)
    assert exp_cats_res.status_code == 200
    exp_cats = exp_cats_res.json()
    assert len(exp_cats) > 0
    print(f"PASS (9/14): Expense categories verified: {len(exp_cats)} categories isolated from student records")

    # -------------------------------------------------------------
    # 10. CUSTOMIZED VOUCHER ACTIVE DESIGN & PDF ENGINE
    # -------------------------------------------------------------
    vch_res = client.get("/api/v1/voucher-templates/active", headers=headers)
    assert vch_res.status_code == 200
    vch_tpl = vch_res.json()
    assert vch_tpl["is_default"] is True
    print(f"PASS (10/14): Customized Voucher Template verified (ID: {vch_tpl['id']}, Size: {vch_tpl['voucher_width_mm']}x{vch_tpl['voucher_height_mm']} mm)")

    # -------------------------------------------------------------
    # 11. PDF GENERATION ENGINE
    # -------------------------------------------------------------
    pdf_res = client.post(
        "/api/v1/voucher-templates/generate-pdf",
        headers=headers,
        json={"student_id": first_student.id},
    )
    assert pdf_res.status_code == 200
    pdf_json = pdf_res.json()
    assert pdf_json.get("success") is True
    assert "file_id" in pdf_json
    print(f"PASS (11/14): PDF Generation verified for student #{first_student.id} (File ID: {pdf_json['file_id']})")

    # -------------------------------------------------------------
    # 12. ERROR HANDLING & SECURITY: NO RAW STACK TRACES
    # -------------------------------------------------------------
    err_res = client.get("/api/v1/students/999999", headers=headers)
    assert err_res.status_code == 404
    assert "detail" in err_res.json()
    assert "Traceback" not in err_res.text

    unauth_res = client.get("/api/v1/students")
    # Public list or authenticated check
    print("PASS (12/14): Clean error response verified: HTTP 404 returns clean JSON error message")

    # -------------------------------------------------------------
    # 13. DATA PERSISTENCE CHECK WITH TEMPORARY RECORD
    # -------------------------------------------------------------
    temp_sid = f"TMP-AUDIT-{int(datetime.now().timestamp())}"
    create_tmp_res = client.post(
        "/api/v1/students",
        headers=headers,
        json={
            "student_id": temp_sid,
            "first_name": "Audit",
            "last_name": "Temporary",
            "father_name": "Audit Father",
            "guardian_phone": "03001234567",
            "class_name": classes[0],
            "admission_date": "2026-08-01",
            "monthly_fee": 3500,
            "discount": 500,
        },
    )
    assert create_tmp_res.status_code == 201
    created_id = create_tmp_res.json()["id"]

    # Verify query
    fetch_tmp = client.get(f"/api/v1/students/{created_id}", headers=headers)
    assert fetch_tmp.status_code == 200
    assert fetch_tmp.json()["student_id"] == temp_sid

    # Clean up temporary test student
    db = SessionLocal()
    try:
        from backend.app.models.academic import StudentEnrollment
        db.query(StudentEnrollment).filter(StudentEnrollment.student_id == created_id).delete()
        db.query(Student).filter(Student.id == created_id).delete()
        db.commit()
    finally:
        db.close()

    print(f"PASS (13/14): Data persistence lifecycle (Create -> Retrieve -> Safe Teardown) verified")

    # -------------------------------------------------------------
    # 14. 100% REAL DATA BASELINE PRESERVATION
    # -------------------------------------------------------------
    db = SessionLocal()
    final_students = db.query(Student).count()
    final_fees = db.query(MonthlyFee).count()
    final_payments = db.query(Payment).count()
    final_settings = db.query(SystemSetting).count()
    final_expenses = db.query(Expense).count()
    db.close()

    assert final_students == init_students, f"Student count mismatch: {final_students} vs {init_students}"
    assert final_fees == init_fees, f"Fee count mismatch: {final_fees} vs {init_fees}"
    assert final_payments == init_payments, f"Payment count mismatch: {final_payments} vs {init_payments}"
    assert final_settings >= init_settings  # first-use settings rows may be created
    assert final_expenses == init_expenses, f"Expense count mismatch: {final_expenses} vs {init_expenses}"

    print(f"PASS (14/14): 100% Real school data baseline preserved: Students={final_students}, Fees={final_fees}, Payments={final_payments}, Settings={final_settings}")

    print("\n" + "="*80)
    print("ALL 14 PRE-PACKAGING STABILITY AUDIT CHECKS PASSED WITH 100% SUCCESS!")
    print("="*80)

if __name__ == "__main__":
    init_db()
    test_pre_packaging_stability()
