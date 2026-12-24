import sys
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir / "desktop app"))

import backend.app.db.base
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.db.session import SessionLocal
from backend.app.models.user import User
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem, StudentConcession
from backend.app.core.security import create_access_token, hash_pin

client = TestClient(app)

print("Starting Complete Fee Head Fix & Multi-Head Verification Suite...")

db = SessionLocal()
try:
    # 0. Auth Setup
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
    client.headers.update({"Authorization": f"Bearer {token}"})

    # 1. Test 1: Student without Class Structure (Fallback to Monthly Tuition Fee = 5000, Concession = 1000)
    s_code_1 = "STU-FEEHEAD-001"
    st1 = db.query(Student).filter(Student.student_id == s_code_1).first()
    if not st1:
        st1 = Student(
            student_id=s_code_1,
            first_name="Ahmed",
            last_name="Raza",
            father_name="Raza Ali",
            guardian_phone="03001112233",
            class_name="Special Class X",  # No fee structure for this class
            section="A",
            admission_date="2026-08-01",
            monthly_fee=5000.0,
            discount=1000.0,
            status="Active",
        )
        db.add(st1)
        db.commit()
        db.refresh(st1)

    print(f"[PASS] Created/Verified Student 1: ID={st1.id}, Monthly Fee=5000, Discount=1000")

    # Generate fee for October 2026 for Special Class X
    gen_res1 = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 10,
        "class_name": "Special Class X",
        "due_date": "2026-10-10",
    })
    assert gen_res1.status_code == 201, f"Generation failed: {gen_res1.text}"
    gen_data1 = gen_res1.json()
    print(f"[PASS] Generation for Special Class X: Generated={gen_data1['fees_generated']}, Existed={gen_data1['already_existed']}")

    # Verify the created MonthlyFee and MonthlyFeeItem records in database
    fee_rec = db.query(MonthlyFee).filter(
        MonthlyFee.student_id == st1.id,
        MonthlyFee.billing_year == 2026,
        MonthlyFee.billing_month == 10,
    ).first()
    assert fee_rec is not None, "MonthlyFee record not found in database!"
    assert len(fee_rec.items) == 1, "Expected exactly 1 fee item!"
    item = fee_rec.items[0]

    print(f"[PASS] MonthlyFeeItem: fee_head_id={item.fee_head_id}, head_name='{item.head_name}', amount={item.amount}, concession={item.concession_amount}, final={item.final_amount}")
    assert item.fee_head_id is not None, "FAILED: fee_head_id is None!"
    assert item.fee_head_id > 0, "FAILED: fee_head_id is not a positive ID!"
    assert item.amount == 5000.0, f"Expected amount 5000.0, got {item.amount}"
    assert item.concession_amount == 1000.0, f"Expected concession 1000.0, got {item.concession_amount}"
    assert item.final_amount == 4000.0, f"Expected final amount 4000.0, got {item.final_amount}"

    # Verify fee_head_id exists in fee_heads table
    head = db.query(FeeHead).filter(FeeHead.id == item.fee_head_id).first()
    assert head is not None, f"FAILED: fee_head_id {item.fee_head_id} does not exist in fee_heads table!"
    print(f"[PASS] Verified FeeHead in Database: ID={head.id}, Name='{head.name}'")

    # 2. Test 2: Multiple Fee Heads (Tuition, Transport, Computer, Lab)
    # Ensure all 4 fee heads exist
    head_names = ["Tuition Fee", "Transport Fee", "Computer Fee", "Lab Fee"]
    head_ids = {}
    for hname in head_names:
        h = db.query(FeeHead).filter(FeeHead.name == hname).first()
        if not h:
            h = FeeHead(
                name=hname,
                fee_type="Recurring",
                default_amount=1000.0,
                is_active=True,
            )
            db.add(h)
            db.commit()
            db.refresh(h)
        head_ids[hname] = h.id

    # Create Multi-Head Class Structure for "Science Class 11"
    struct_11 = db.query(FeeStructure).filter(FeeStructure.class_name == "Science Class 11").first()
    if not struct_11:
        struct_11 = FeeStructure(
            class_name="Science Class 11",
            name="Science Class 11 Multi-Head Structure 2026",
            effective_from="2026-01-01",
            is_active=True,
        )
        db.add(struct_11)
        db.flush()

        db.add(FeeStructureItem(fee_structure_id=struct_11.id, fee_head_id=head_ids["Tuition Fee"], amount=6000.0))
        db.add(FeeStructureItem(fee_structure_id=struct_11.id, fee_head_id=head_ids["Transport Fee"], amount=2500.0))
        db.add(FeeStructureItem(fee_structure_id=struct_11.id, fee_head_id=head_ids["Computer Fee"], amount=1500.0))
        db.add(FeeStructureItem(fee_structure_id=struct_11.id, fee_head_id=head_ids["Lab Fee"], amount=1000.0))
        db.commit()

    # Create Student in Science Class 11
    s_code_2 = "STU-FEEHEAD-002"
    st2 = db.query(Student).filter(Student.student_id == s_code_2).first()
    if not st2:
        st2 = Student(
            student_id=s_code_2,
            first_name="Bilal",
            last_name="Khan",
            father_name="Khan Mohammad",
            guardian_phone="03009998877",
            class_name="Science Class 11",
            section="A",
            admission_date="2026-08-01",
            monthly_fee=0.0,
            discount=0.0,
            status="Active",
        )
        db.add(st2)
        db.commit()
        db.refresh(st2)

    # Generate fee for October 2026 for Science Class 11
    gen_res2 = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 10,
        "class_name": "Science Class 11",
        "due_date": "2026-10-10",
    })
    assert gen_res2.status_code == 201
    print("[PASS] Generation for Science Class 11 (Multi-Head) completed successfully")

    fee_rec_2 = db.query(MonthlyFee).filter(
        MonthlyFee.student_id == st2.id,
        MonthlyFee.billing_year == 2026,
        MonthlyFee.billing_month == 10,
    ).first()
    assert fee_rec_2 is not None
    assert len(fee_rec_2.items) == 4, f"Expected 4 fee items, got {len(fee_rec_2.items)}"

    # Check each item has distinct valid fee_head_id matching its head name
    for it in fee_rec_2.items:
        print(f"  -> Fee Item: ID={it.id}, Head='{it.head_name}', fee_head_id={it.fee_head_id}, Amount={it.final_amount}")
        assert it.fee_head_id is not None
        assert it.fee_head_id == head_ids[it.head_name]

    # 3. Test 3: Foreign Key Database-Wide Audit
    orphaned_items = db.query(MonthlyFeeItem).filter(
        ~MonthlyFeeItem.fee_head_id.in_(db.query(FeeHead.id))
    ).count()
    assert orphaned_items == 0, f"FAILED: Found {orphaned_items} orphaned monthly fee items without valid fee_head_id!"
    print(f"[PASS] Foreign Key Database Integrity: 0 orphaned monthly fee items in database.")

    # 4. Test 4: Duplicate Protection Check
    gen_dup = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026,
        "billing_month": 10,
        "class_name": "Science Class 11",
        "due_date": "2026-10-10",
    })
    assert gen_dup.status_code == 201
    dup_data = gen_dup.json()
    assert dup_data["fees_generated"] == 0, "Duplicate protection failed: re-generated fees!"
    assert dup_data["already_existed"] >= 1
    print(f"[PASS] Duplicate Protection Verified: {dup_data['fees_generated']} generated, {dup_data['already_existed']} skipped.")

    print("\n==================================================")
    print("ALL FEE HEAD FIX & DATABASE INTEGRITY TESTS PASSED!")
    print("==================================================")
finally:
    db.close()
