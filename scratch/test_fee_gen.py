import sys
from pathlib import Path

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir / "desktop app"))

from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.core.security import create_access_token, hash_pin

client = TestClient(app)

print("Starting One-Click Monthly Fee Generation Verification Suite...")

db = SessionLocal()
try:
    # Ensure admin user
    admin = db.query(User).filter(User.username == "admin").first()
    if not admin:
        admin = User(
            username="admin",
            full_name="Administrator",
            hashed_password=hash_pin("1234"),
            role="Administrator",
            is_active=True,
        )
        db.add(admin)
        db.commit()

    token = create_access_token({"sub": "admin", "role": "Administrator"})
    auth_headers = {"Authorization": f"Bearer {token}"}
    client.headers.update(auth_headers)
    # 1. Create 10 test students in Grade 9
    student_ids = []
    for i in range(1, 11):
        s_code = f"STU-T9-{i:03d}"
        existing = db.query(Student).filter(Student.student_id == s_code).first()
        if not existing:
            st = Student(
                student_id=s_code,
                first_name=f"Student{i}",
                last_name="GradeNine",
                father_name=f"Father {i}",
                guardian_phone="03001234567",
                class_name="Grade 9",
                section="A" if i <= 5 else "B",
                admission_date="2026-08-01",
                monthly_fee=5000.0 + (i * 100),
                discount=200.0 if i == 3 else 0.0,
                status="Active",
            )
            db.add(st)
            db.flush()
            student_ids.append(st.id)
        else:
            student_ids.append(existing.id)
    db.commit()

    print(f"[PASS] Created/Verified 10 test students in Grade 9 (IDs: {student_ids})")

    # 2. Test Preview
    prev_res = client.post("/api/v1/fee-generation/preview", json={
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Grade 9",
    })
    assert prev_res.status_code == 200, f"Preview failed: {prev_res.text}"
    prev_data = prev_res.json()
    print(f"[PASS] Preview: Eligible={prev_data['students_eligible']}, ToGenerate={prev_data['to_generate']}, Already={prev_data['already_generated']}")
    assert prev_data["students_eligible"] >= 10
    assert len(prev_data["student_items"]) >= 10

    # 3. Test Execute Generation (August 2026)
    gen_res = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Grade 9",
        "due_date": "2026-08-10",
    })
    assert gen_res.status_code == 201, f"Generate failed: {gen_res.text}"
    gen_data = gen_res.json()
    print(f"[PASS] Generation 1: Generated={gen_data['fees_generated']}, Existed={gen_data['already_existed']}")

    # 4. Test Duplicate Protection (Run August 2026 again)
    gen_res2 = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Grade 9",
        "due_date": "2026-08-10",
    })
    assert gen_res2.status_code == 201
    gen_data2 = gen_res2.json()
    print(f"[PASS] Duplicate Protection: Generated={gen_data2['fees_generated']}, Existed={gen_data2['already_existed']}")
    assert gen_data2["fees_generated"] == 0, "Duplicate protection failed: generated new fees on second run!"
    assert gen_data2["already_existed"] >= 10

    # 5. Test Section Filter (Section A only)
    prev_sec = client.post("/api/v1/fee-generation/preview", json={
        "billing_year": 2026,
        "billing_month": 8,
        "class_name": "Grade 9",
        "section": "A",
    })
    assert prev_sec.status_code == 200
    sec_data = prev_sec.json()
    expected_sec_a = db.query(Student).filter(Student.status == "Active", Student.class_name == "Grade 9", Student.section == "A").count()
    assert sec_data["students_eligible"] == expected_sec_a
    print(f"[PASS] Section Filter (Section A): Eligible={sec_data['students_eligible']}")

    # 6. Test Selected Student IDs Filter
    prev_sel = client.post("/api/v1/fee-generation/preview", json={
        "billing_year": 2026,
        "billing_month": 8,
        "student_ids": student_ids[:3],
    })
    assert prev_sel.status_code == 200
    sel_data = prev_sel.json()
    assert sel_data["students_eligible"] == 3
    print(f"[PASS] Selected Student IDs Filter: Eligible={sel_data['students_eligible']}")

    # 7. Test September 2026 Generation (Carrying forward August dues if unpaid)
    gen_sep = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 9,
        "class_name": "Grade 9",
        "due_date": "2026-09-10",
    })
    assert gen_sep.status_code == 201
    sep_data = gen_sep.json()
    print(f"[PASS] September 2026 Generation: Generated={sep_data['fees_generated']}, Total Arrears={sep_data['formatted_arrears_amount']}")
    assert sep_data["fees_generated"] >= 10
    assert sep_data["total_arrears_amount"] > 0, "Previous dues from August were not carried forward to September!"

    print("\n==================================================")
    print("ALL 7 TEST SUITES PASSED WITH 100% SUCCESS!")
    print("==================================================")
finally:
    db.close()
