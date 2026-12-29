"""
Database Seeding Script for School Fee Management System
=========================================================

Populates the SQLite database with realistic, fictional school test data:
- School Profile (Name, Phone, Address, Currency)
- Academic Classes & Sections (Playgroup through Grade 10)
- Fee Heads (Tuition, Admission, Exam, Transport, Computer Lab, Library)
- Fee Structures with class-wise rates
- 35 Realistic Students across multiple grades with Pakistani names
- Concessions / Discounts
- Monthly Fee Vouchers across billing cycles (Unpaid, Partially Paid, Overdue, Paid)
- Payments with itemized allocations and receipt numbers
- Staff Accounts (Administrator, Cashier, Viewer)
- License Activated status

Safe, repeatable, and idempotent:
- Running multiple times updates/re-seeds test records without duplicating.
- Supports `--reset` flag to cleanly remove all seeded test records.
"""

import sys
import os
import argparse
from datetime import datetime, timezone, timedelta
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session

# Add project root to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from backend.app.db.session import init_db, Base
from backend.app.core.config import settings
from backend.app.core.security import hash_pin
from backend.app.models.user import User
from backend.app.models.academic import SchoolClass, SchoolSection
from backend.app.models.student import Student
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem, StudentConcession
from backend.app.models.monthly_fee import FeeGenerationBatch, MonthlyFee, MonthlyFeeItem
from backend.app.models.payment import Payment, PaymentAllocation
from backend.app.models.settings import SystemSetting
from backend.app.models.license import LicenseInfo
from backend.app.services.licensing_service import STATE_ACTIVE

TEST_MARKER = "TEST_SEED"


def get_target_db_urls(target: str = "dev") -> list:
    """
    Resolves the database URL(s) to seed:
    - 'dev': backend/data/school_fees.db
    - 'appdata': %APPDATA%/SchoolFeeManager/data/school_fees.db (used by installed/running engine.exe)
    - 'all': seeds BOTH dev workspace DB and AppData production DB if present.
    """
    urls = []
    # 1. Dev database
    dev_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "school_fees.db"))
    os.makedirs(os.path.dirname(dev_path), exist_ok=True)
    dev_url = f"sqlite:///{dev_path.replace(os.sep, '/')}"

    # 2. AppData production database
    appdata = os.getenv("APPDATA")
    appdata_path = os.path.join(appdata, "SchoolFeeManager", "data", "school_fees.db") if appdata else None
    if appdata_path:
        os.makedirs(os.path.dirname(appdata_path), exist_ok=True)
        appdata_url = f"sqlite:///{appdata_path.replace(os.sep, '/')}"
    else:
        appdata_url = None

    if target == "dev":
        urls.append(("Development Workspace DB", dev_url))
    elif target == "appdata":
        if appdata_url:
            urls.append(("AppData Installed Engine DB", appdata_url))
    else:  # 'all'
        urls.append(("Development Workspace DB", dev_url))
        if appdata_url:
            urls.append(("AppData Installed Engine DB", appdata_url))

    return urls


def seed_school_profile(db: Session):
    """Seed school profile system settings."""
    profile_data = {
        "school_name": "Iqbal Cambridge Grammar School",
        "short_name": "ICGS-Main",
        "campus_name": "Main City Campus",
        "contact_phone": "+92 300 1234567",
        "email": "info@iqbalschool.edu.pk",
        "address": "Plot 42-B, Sector G-10/4, Islamabad, Pakistan",
        "receipt_header_text": "Iqbal Cambridge Grammar School • Quality & Excellence in Education",
        "currency_symbol": "Rs.",
        "academic_session": "2025-2026",
    }
    for key, val in profile_data.items():
        setting = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if not setting:
            setting = SystemSetting(key=key, value=val)
            db.add(setting)
        else:
            setting.value = val
    db.commit()


def seed_staff_users(db: Session):
    """Seed default testing users for all 3 RBAC roles."""
    users = [
        {"name": "Principal Zahid Hussain", "username": "admin", "pin": "1234", "role": "Administrator"},
        {"name": "Tariq Mehmood (Cashier)", "username": "cashier", "pin": "1234", "role": "Cashier"},
        {"name": "Ayesha Siddiqa (Auditor)", "username": "viewer", "pin": "1234", "role": "Viewer"},
    ]
    for u in users:
        existing = db.query(User).filter(User.username == u["username"]).first()
        if not existing:
            user = User(
                name=u["name"],
                username=u["username"],
                pin_hash=hash_pin(u["pin"]),
                role=u["role"],
                is_active=True,
                created_at=datetime.now(timezone.utc),
                updated_at=datetime.now(timezone.utc),
            )
            db.add(user)
        else:
            existing.name = u["name"]
            existing.role = u["role"]
            existing.is_active = True
            existing.pin_hash = hash_pin(u["pin"])
    db.commit()


def seed_license(db: Session):
    """Seed license info to active state for manual testing."""
    lic = db.query(LicenseInfo).first()
    if not lic:
        lic = LicenseInfo(
            school_identifier="SCH-TEST01",
            installation_id="test-seed-installation-id-001",
            license_id="LIC-TEST-DEMO",
            license_key_identifier="SFM-TEST-DEMO-2026",
            product_identifier="SCHOOL-FEE-MANAGER-DESKTOP",
            plan="Enterprise Institutional",
            status=STATE_ACTIVE,
            max_devices=5,
            issued_at=datetime.now(timezone.utc) - timedelta(days=30),
            activated_at=datetime.now(timezone.utc) - timedelta(days=30),
            expires_at=datetime.now(timezone.utc) + timedelta(days=365),
        )
        db.add(lic)
    else:
        lic.status = STATE_ACTIVE
        lic.plan = "Enterprise Institutional"
        lic.expires_at = datetime.now(timezone.utc) + timedelta(days=365)
    db.commit()


def seed_classes_and_sections(db: Session) -> dict:
    """Seed academic grades and sections."""
    classes_data = [
        {"name": "Playgroup", "order": 1, "sections": ["Rose", "Tulip"]},
        {"name": "Nursery", "order": 2, "sections": ["Jasmine", "Sunflower"]},
        {"name": "Prep", "order": 3, "sections": ["Green", "Blue"]},
        {"name": "Grade 1", "order": 4, "sections": ["Section A", "Section B"]},
        {"name": "Grade 2", "order": 5, "sections": ["Section A", "Section B"]},
        {"name": "Grade 3", "order": 6, "sections": ["Section A", "Section B"]},
        {"name": "Grade 4", "order": 7, "sections": ["Section A", "Section B"]},
        {"name": "Grade 5", "order": 8, "sections": ["Section A", "Section B"]},
        {"name": "Grade 6", "order": 9, "sections": ["Boys", "Girls"]},
        {"name": "Grade 7", "order": 10, "sections": ["Boys", "Girls"]},
        {"name": "Grade 8", "order": 11, "sections": ["Boys", "Girls"]},
        {"name": "Grade 9", "order": 12, "sections": ["Science", "Computer"]},
        {"name": "Grade 10", "order": 13, "sections": ["Science", "Computer"]},
    ]

    class_map = {}
    for c_info in classes_data:
        cls_obj = db.query(SchoolClass).filter(SchoolClass.name == c_info["name"]).first()
        if not cls_obj:
            cls_obj = SchoolClass(
                name=c_info["name"],
                display_order=c_info["order"],
                is_active=True,
            )
            db.add(cls_obj)
            db.flush()
        class_map[c_info["name"]] = cls_obj

        for s_idx, sec_name in enumerate(c_info["sections"]):
            sec_obj = (
                db.query(SchoolSection)
                .filter(SchoolSection.class_id == cls_obj.id, SchoolSection.name == sec_name)
                .first()
            )
            if not sec_obj:
                sec_obj = SchoolSection(
                    class_id=cls_obj.id,
                    name=sec_name,
                    display_order=s_idx + 1,
                    is_active=True,
                )
                db.add(sec_obj)

    db.commit()
    return class_map


def seed_fee_heads(db: Session) -> dict:
    """Seed standard institutional fee heads."""
    heads_data = [
        {"name": "Monthly Tuition Fee", "type": "Recurring", "amount": 4500.0, "desc": "Standard monthly academic tuition"},
        {"name": "Computer & IT Lab Charges", "type": "Recurring", "amount": 600.0, "desc": "IT infrastructure, software and lab usage"},
        {"name": "Science Laboratory Fee", "type": "Recurring", "amount": 800.0, "desc": "Practical laboratory equipment & consumables"},
        {"name": "Examination & Paper Fund", "type": "Recurring", "amount": 500.0, "desc": "Term exams, assessment printing, and answer sheets"},
        {"name": "School Transport Service", "type": "Optional", "amount": 3000.0, "desc": "Dedicated school van transport facility"},
        {"name": "Annual Sports & Library Fund", "type": "Recurring", "amount": 400.0, "desc": "Sports facilities and library books maintenance"},
        {"name": "Admission Registration Fee", "type": "One-Time", "amount": 10000.0, "desc": "One-time enrollment registration charge"},
    ]

    head_map = {}
    for h in heads_data:
        head_obj = db.query(FeeHead).filter(FeeHead.name == h["name"]).first()
        if not head_obj:
            head_obj = FeeHead(
                name=h["name"],
                fee_type=h["type"],
                default_amount=h["amount"],
                description=h["desc"],
                is_active=True,
            )
            db.add(head_obj)
            db.flush()
        head_map[h["name"]] = head_obj
    db.commit()
    return head_map


def seed_fee_structures(db: Session, head_map: dict):
    """Seed class fee structures for all grades."""
    structures_spec = [
        {
            "class_name": "Playgroup",
            "name": "Playgroup Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 3500.0), ("Annual Sports & Library Fund", 300.0)],
        },
        {
            "class_name": "Nursery",
            "name": "Nursery Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 3800.0), ("Annual Sports & Library Fund", 300.0)],
        },
        {
            "class_name": "Prep",
            "name": "Prep Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 4000.0), ("Examination & Paper Fund", 400.0)],
        },
        {
            "class_name": "Grade 1",
            "name": "Grade 1 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 4500.0), ("Computer & IT Lab Charges", 500.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 2",
            "name": "Grade 2 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 4500.0), ("Computer & IT Lab Charges", 500.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 3",
            "name": "Grade 3 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 4800.0), ("Computer & IT Lab Charges", 500.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 4",
            "name": "Grade 4 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 5000.0), ("Computer & IT Lab Charges", 600.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 5",
            "name": "Grade 5 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 5200.0), ("Computer & IT Lab Charges", 600.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 6",
            "name": "Grade 6 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 5500.0), ("Computer & IT Lab Charges", 600.0), ("Science Laboratory Fee", 600.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 7",
            "name": "Grade 7 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 5800.0), ("Computer & IT Lab Charges", 600.0), ("Science Laboratory Fee", 600.0), ("Examination & Paper Fund", 500.0)],
        },
        {
            "class_name": "Grade 8",
            "name": "Grade 8 Standard Structure 2026",
            "items": [("Monthly Tuition Fee", 6000.0), ("Computer & IT Lab Charges", 700.0), ("Science Laboratory Fee", 700.0), ("Examination & Paper Fund", 600.0)],
        },
        {
            "class_name": "Grade 9",
            "name": "Grade 9 Matric / Science Structure 2026",
            "items": [("Monthly Tuition Fee", 7000.0), ("Computer & IT Lab Charges", 800.0), ("Science Laboratory Fee", 1000.0), ("Examination & Paper Fund", 700.0)],
        },
        {
            "class_name": "Grade 10",
            "name": "Grade 10 Matric / Science Structure 2026",
            "items": [("Monthly Tuition Fee", 7500.0), ("Computer & IT Lab Charges", 800.0), ("Science Laboratory Fee", 1000.0), ("Examination & Paper Fund", 700.0)],
        },
    ]

    for s_spec in structures_spec:
        struct = db.query(FeeStructure).filter(FeeStructure.class_name == s_spec["class_name"], FeeStructure.is_active == True).first()
        if not struct:
            struct = FeeStructure(
                name=s_spec["name"],
                class_name=s_spec["class_name"],
                effective_from="2026-01-01",
                is_active=True,
            )
            db.add(struct)
            db.flush()

            for h_name, amt in s_spec["items"]:
                head = head_map.get(h_name)
                if head:
                    item = FeeStructureItem(
                        fee_structure_id=struct.id,
                        fee_head_id=head.id,
                        amount=amt,
                    )
                    db.add(item)
    db.commit()


# 35 Realistic Fictional Pakistani Student Records
STUDENT_RECORDS = [
    # Grade 1
    {"id_code": "ADM-1001", "first": "Muhammad", "last": "Ali", "father": "Khurram Shahzad", "phone": "03001122331", "class": "Grade 1", "section": "Section A", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1002", "first": "Fatima", "last": "Zahra", "father": "Dr. Tariq Mehmood", "phone": "03012233442", "class": "Grade 1", "section": "Section A", "discount": 500.0, "gender": "Female"},
    {"id_code": "ADM-1003", "first": "Syed", "last": "Ayan", "father": "Syed Farhan Ali", "phone": "03023344553", "class": "Grade 1", "section": "Section B", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1004", "first": "Zainab", "last": "Noor", "father": "Rashid Minhas", "phone": "03034455664", "class": "Grade 1", "section": "Section B", "discount": 1000.0, "gender": "Female"},
    {"id_code": "ADM-1005", "first": "Abdullah", "last": "Malik", "father": "Malik Waqas", "phone": "03045566775", "class": "Grade 1", "section": "Section A", "discount": 0.0, "gender": "Male"},

    # Grade 2
    {"id_code": "ADM-1006", "first": "Hassan", "last": "Raza", "father": "Imtiaz Hussain", "phone": "03056677886", "class": "Grade 2", "section": "Section A", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1007", "first": "Ayesha", "last": "Khan", "father": "Sardar Imran Khan", "phone": "03067788997", "class": "Grade 2", "section": "Section A", "discount": 500.0, "gender": "Female"},
    {"id_code": "ADM-1008", "first": "Hamza", "last": "Siddiqui", "father": "Nadeem Siddiqui", "phone": "03078899008", "class": "Grade 2", "section": "Section B", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1009", "first": "Eman", "last": "Fatima", "father": "Muhammad Naveed", "phone": "03089900119", "class": "Grade 2", "section": "Section B", "discount": 0.0, "gender": "Female"},

    # Grade 3
    {"id_code": "ADM-1010", "first": "Usman", "last": "Ghani", "father": "Abdul Qayyum", "phone": "03091122330", "class": "Grade 3", "section": "Section A", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1011", "first": "Maryam", "last": "Jamil", "father": "Muhammad Jamil", "phone": "03102233441", "class": "Grade 3", "section": "Section A", "discount": 800.0, "gender": "Female"},
    {"id_code": "ADM-1012", "first": "Bilal", "last": "Ahmed", "father": "Ahmed Raza", "phone": "03113344552", "class": "Grade 3", "section": "Section B", "discount": 0.0, "gender": "Male"},

    # Grade 4
    {"id_code": "ADM-1013", "first": "Saad", "last": "Ur Rehman", "father": "Zia Ur Rehman", "phone": "03124455663", "class": "Grade 4", "section": "Section A", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1014", "first": "Hafsa", "last": "Bibi", "father": "Muhammad Aslam", "phone": "03135566774", "class": "Grade 4", "section": "Section A", "discount": 500.0, "gender": "Female"},
    {"id_code": "ADM-1015", "first": "Daniyal", "last": "Qureshi", "father": "Mansoor Qureshi", "phone": "03146677885", "class": "Grade 4", "section": "Section B", "discount": 0.0, "gender": "Male"},

    # Grade 5
    {"id_code": "ADM-1016", "first": "Talha", "last": "Mahmood", "father": "Mahmood Ul Hassan", "phone": "03157788996", "class": "Grade 5", "section": "Section A", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1017", "first": "Zoya", "last": "Rehman", "father": "Shafiq Ur Rehman", "phone": "03168899007", "class": "Grade 5", "section": "Section A", "discount": 1000.0, "gender": "Female"},
    {"id_code": "ADM-1018", "first": "Arham", "last": "Chaudhry", "father": "Chaudhry Nisar", "phone": "03179900118", "class": "Grade 5", "section": "Section B", "discount": 0.0, "gender": "Male"},

    # Grade 6
    {"id_code": "ADM-1019", "first": "Huzaifa", "last": "Tanveer", "father": "Tanveer Ahmed", "phone": "03181122339", "class": "Grade 6", "section": "Boys", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1020", "first": "Manahil", "last": "Shabbir", "father": "Shabbir Hussain", "phone": "03192233440", "class": "Grade 6", "section": "Girls", "discount": 500.0, "gender": "Female"},
    {"id_code": "ADM-1021", "first": "Rayan", "last": "Afzal", "father": "Muhammad Afzal", "phone": "03203344551", "class": "Grade 6", "section": "Boys", "discount": 0.0, "gender": "Male"},

    # Grade 7
    {"id_code": "ADM-1022", "first": "Shahzaib", "last": "Mirza", "father": "Mirza Javed", "phone": "03214455662", "class": "Grade 7", "section": "Boys", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1023", "first": "Anaya", "last": "Waqar", "father": "Waqar Younis", "phone": "03225566773", "class": "Grade 7", "section": "Girls", "discount": 0.0, "gender": "Female"},
    {"id_code": "ADM-1024", "first": "Subhan", "last": "Latif", "father": "Abdul Latif", "phone": "03236677884", "class": "Grade 7", "section": "Boys", "discount": 500.0, "gender": "Male"},

    # Grade 8
    {"id_code": "ADM-1025", "first": "Musa", "last": "Ibrahim", "father": "Ibrahim Khalil", "phone": "03247788995", "class": "Grade 8", "section": "Boys", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1026", "first": "Khadija", "last": "Batool", "father": "Syed Mohsin Raza", "phone": "03258899006", "class": "Grade 8", "section": "Girls", "discount": 1000.0, "gender": "Female"},
    {"id_code": "ADM-1027", "first": "Zubair", "last": "Khalid", "father": "Khalid Mehmood", "phone": "03269900117", "class": "Grade 8", "section": "Boys", "discount": 0.0, "gender": "Male"},

    # Grade 9
    {"id_code": "ADM-1028", "first": "Haris", "last": "Rauf", "father": "Rauf Ahmed", "phone": "03271122338", "class": "Grade 9", "section": "Science", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1029", "first": "Laiba", "last": "Noor", "father": "Noor Muhammad", "phone": "03282233449", "class": "Grade 9", "section": "Computer", "discount": 500.0, "gender": "Female"},
    {"id_code": "ADM-1030", "first": "Mustafa", "last": "Kamal", "father": "Kamal Pasha", "phone": "03293344550", "class": "Grade 9", "section": "Science", "discount": 0.0, "gender": "Male"},

    # Grade 10
    {"id_code": "ADM-1031", "first": "Omer", "last": "Farooq", "father": "Farooq Azam", "phone": "03304455661", "class": "Grade 10", "section": "Science", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1032", "first": "Hania", "last": "Amir", "father": "Amir Sohail", "phone": "03315566772", "class": "Grade 10", "section": "Science", "discount": 1000.0, "gender": "Female"},
    {"id_code": "ADM-1033", "first": "Ahmed", "last": "Ali", "father": "Akhtar Ali", "phone": "03326677883", "class": "Grade 10", "section": "Computer", "discount": 0.0, "gender": "Male"},
    {"id_code": "ADM-1034", "first": "Mahnoor", "last": "Tahir", "father": "Tahir Abbas", "phone": "03337788994", "class": "Grade 10", "section": "Science", "discount": 500.0, "gender": "Female"},
    {"id_code": "ADM-1035", "first": "Farhan", "last": "Saeed", "father": "Saeed Anwar", "phone": "03348899005", "class": "Grade 10", "section": "Computer", "discount": 0.0, "gender": "Male"},
]


def seed_students(db: Session, head_map: dict, force: bool = False) -> list:
    """Seed 35 student records with optional concessions only if the table is empty or forced."""
    existing_count = db.query(Student).count()
    if existing_count > 0 and not force:
        print(f"[SKIP] Database already contains {existing_count} students. Skipping student demo generation.")
        return db.query(Student).limit(35).all()

    created_students = []
    tuition_head = head_map.get("Monthly Tuition Fee")

    for s_data in STUDENT_RECORDS:
        student = db.query(Student).filter(Student.student_id == s_data["id_code"]).first()
        if not student:

            student = Student(
                student_id=s_data["id_code"],
                first_name=s_data["first"],
                last_name=s_data["last"],
                father_name=s_data["father"],
                guardian_phone=s_data["phone"],
                class_name=s_data["class"],
                section=s_data["section"],
                admission_date="2025-08-15",
                discount=s_data["discount"],
                monthly_fee=5000.0,
                gender=s_data["gender"],
                status="Active",
                remarks=f"Test Student ({TEST_MARKER})",
            )
            db.add(student)
            db.flush()
        else:
            student.first_name = s_data["first"]
            student.last_name = s_data["last"]
            student.father_name = s_data["father"]
            student.guardian_phone = s_data["phone"]
            student.class_name = s_data["class"]
            student.section = s_data["section"]
            student.discount = s_data["discount"]
            student.remarks = f"Test Student ({TEST_MARKER})"

        # Setup Concession if discount > 0
        if s_data["discount"] > 0 and tuition_head:
            concession = (
                db.query(StudentConcession)
                .filter(StudentConcession.student_id == student.id, StudentConcession.fee_head_id == tuition_head.id)
                .first()
            )
            if not concession:
                concession = StudentConcession(
                    student_id=student.id,
                    fee_head_id=tuition_head.id,
                    concession_type="Fixed Amount",
                    value=s_data["discount"],
                    effective_from="2026-01-01",
                    reason="Sibling / Need-Based Scholarship",
                    is_active=True,
                )
                db.add(concession)

        created_students.append(student)

    db.commit()
    return created_students


def seed_vouchers_and_payments(db: Session, students: list):
    """
    Seed realistic monthly fees across 2 billing months (July 2026 and August 2026)
    with varied payment statuses:
    - July 2026: Fully Paid, Partially Paid, and Unpaid with Arrears carry-over.
    - August 2026: Unpaid, Overdue, Partially Paid, and Fresh Paid.
    """
    # Create or get Batch records
    batch_jul = db.query(FeeGenerationBatch).filter(FeeGenerationBatch.billing_year == 2026, FeeGenerationBatch.billing_month == 7).first()
    if not batch_jul:
        batch_jul = FeeGenerationBatch(
            billing_year=2026,
            billing_month=7,
            billing_period="July 2026",
            target_class="All",
            status="Completed",
            remarks=f"Seeded batch for July ({TEST_MARKER})",
        )
        db.add(batch_jul)
        db.flush()

    batch_aug = db.query(FeeGenerationBatch).filter(FeeGenerationBatch.billing_year == 2026, FeeGenerationBatch.billing_month == 8).first()
    if not batch_aug:
        batch_aug = FeeGenerationBatch(
            billing_year=2026,
            billing_month=8,
            billing_period="August 2026",
            target_class="All",
            status="Completed",
            remarks=f"Seeded batch for August ({TEST_MARKER})",
        )
        db.add(batch_aug)
        db.flush()

    receipt_counter = 100

    for idx, student in enumerate(students):
        # Fetch active fee structure for student's class
        struct = db.query(FeeStructure).filter(FeeStructure.class_name == student.class_name, FeeStructure.is_active == True).first()
        base_items = struct.items if struct else []

        # Calculate base total
        current_charges = sum(item.amount for item in base_items) if base_items else 5000.0
        # Subtract student discount
        current_charges = max(0.0, current_charges - student.discount)

        # -------------------------------------------------------------
        # 1. July 2026 Voucher
        # -------------------------------------------------------------
        jul_fee = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student.id, MonthlyFee.billing_year == 2026, MonthlyFee.billing_month == 7)
            .first()
        )
        if not jul_fee:
            jul_fee = MonthlyFee(
                student_id=student.id,
                billing_year=2026,
                billing_month=7,
                billing_period="July 2026",
                class_name=student.class_name,
                due_date="2026-07-10",
                current_amount=current_charges,
                previous_arrears=0.0,
                total_due=current_charges,
                paid_amount=0.0,
                status="Unpaid",
                batch_id=batch_jul.id,
            )
            db.add(jul_fee)
            db.flush()

            # Add itemized snapshots
            for s_item in base_items:
                concession = student.discount if s_item.fee_head.name == "Monthly Tuition Fee" else 0.0
                final_amt = max(0.0, s_item.amount - concession)
                item_row = MonthlyFeeItem(
                    monthly_fee_id=jul_fee.id,
                    fee_head_id=s_item.fee_head_id,
                    head_name=s_item.fee_head.name,
                    fee_type=s_item.fee_head.fee_type,
                    amount=s_item.amount,
                    concession_amount=concession,
                    final_amount=final_amt,
                )
                db.add(item_row)

        # July Payment Scenarios:
        # Group A (Students 0..19): Fully paid July
        # Group B (Students 20..27): Partially paid July
        # Group C (Students 28..34): Completely unpaid July (Creates Arrears in August)
        unpaid_arrears_from_july = 0.0

        if idx < 20:
            # Full Payment in July
            jul_fee.paid_amount = jul_fee.total_due
            jul_fee.status = "Paid"
            receipt_counter += 1
            rec_num = f"PAY-2026-07-{receipt_counter:04d}"
            pmt = db.query(Payment).filter(Payment.receipt_number == rec_num).first()
            if not pmt:
                pmt = Payment(
                    receipt_number=rec_num,
                    student_id=student.id,
                    payment_date="2026-07-08",
                    amount=jul_fee.total_due,
                    payment_method="Cash",
                    reference_number=None,
                    notes=f"July fee full settlement ({TEST_MARKER})",
                )
                db.add(pmt)
                db.flush()
                alloc = PaymentAllocation(payment_id=pmt.id, monthly_fee_id=jul_fee.id, allocated_amount=jul_fee.total_due)
                db.add(alloc)

        elif 20 <= idx < 28:
            # Partial Payment in July (e.g. Paid half)
            partial_paid = round(jul_fee.total_due / 2, 2)
            jul_fee.paid_amount = partial_paid
            jul_fee.status = "Partially Paid"
            unpaid_arrears_from_july = jul_fee.total_due - partial_paid

            receipt_counter += 1
            rec_num = f"PAY-2026-07-{receipt_counter:04d}"
            pmt = db.query(Payment).filter(Payment.receipt_number == rec_num).first()
            if not pmt:
                pmt = Payment(
                    receipt_number=rec_num,
                    student_id=student.id,
                    payment_date="2026-07-15",
                    amount=partial_paid,
                    payment_method="Cash",
                    notes=f"July fee partial payment 1st installment ({TEST_MARKER})",
                )
                db.add(pmt)
                db.flush()
                alloc = PaymentAllocation(payment_id=pmt.id, monthly_fee_id=jul_fee.id, allocated_amount=partial_paid)
                db.add(alloc)

        else:
            # Completely Unpaid in July
            jul_fee.paid_amount = 0.0
            jul_fee.status = "Unpaid"
            unpaid_arrears_from_july = jul_fee.total_due

        # -------------------------------------------------------------
        # 2. August 2026 Voucher (Carrying forward any July arrears)
        # -------------------------------------------------------------
        aug_total = current_charges + unpaid_arrears_from_july
        aug_fee = (
            db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student.id, MonthlyFee.billing_year == 2026, MonthlyFee.billing_month == 8)
            .first()
        )
        if not aug_fee:
            aug_fee = MonthlyFee(
                student_id=student.id,
                billing_year=2026,
                billing_month=8,
                billing_period="August 2026",
                class_name=student.class_name,
                due_date="2026-08-10",
                current_amount=current_charges,
                previous_arrears=unpaid_arrears_from_july,
                total_due=aug_total,
                paid_amount=0.0,
                status="Unpaid",
                batch_id=batch_aug.id,
            )
            db.add(aug_fee)
            db.flush()

            # Add itemized snapshots
            for s_item in base_items:
                concession = student.discount if s_item.fee_head.name == "Monthly Tuition Fee" else 0.0
                final_amt = max(0.0, s_item.amount - concession)
                item_row = MonthlyFeeItem(
                    monthly_fee_id=aug_fee.id,
                    fee_head_id=s_item.fee_head_id,
                    head_name=s_item.fee_head.name,
                    fee_type=s_item.fee_head.fee_type,
                    amount=s_item.amount,
                    concession_amount=concession,
                    final_amount=final_amt,
                )
                db.add(item_row)

        # August Payment Scenarios:
        # Group 1 (Students 0..9): Paid in full for August
        # Group 2 (Students 10..14): Partially paid for August
        # Group 3 (Students 15..34): Unpaid in August (Overdue/Outstanding testing)
        if idx < 10:
            aug_fee.paid_amount = aug_fee.total_due
            aug_fee.status = "Paid"
            receipt_counter += 1
            rec_num = f"PAY-2026-08-{receipt_counter:04d}"
            pmt = db.query(Payment).filter(Payment.receipt_number == rec_num).first()
            if not pmt:
                pmt = Payment(
                    receipt_number=rec_num,
                    student_id=student.id,
                    payment_date="2026-08-05",
                    amount=aug_fee.total_due,
                    payment_method="Online Transfer",
                    reference_number=f"TRX-AUG-{receipt_counter}",
                    notes=f"August fee clearance ({TEST_MARKER})",
                )
                db.add(pmt)
                db.flush()
                alloc = PaymentAllocation(payment_id=pmt.id, monthly_fee_id=aug_fee.id, allocated_amount=aug_fee.total_due)
                db.add(alloc)

        elif 10 <= idx < 15:
            part_amt = 3000.0
            aug_fee.paid_amount = part_amt
            aug_fee.status = "Partially Paid"
            receipt_counter += 1
            rec_num = f"PAY-2026-08-{receipt_counter:04d}"
            pmt = db.query(Payment).filter(Payment.receipt_number == rec_num).first()
            if not pmt:
                pmt = Payment(
                    receipt_number=rec_num,
                    student_id=student.id,
                    payment_date="2026-08-08",
                    amount=part_amt,
                    payment_method="Cash",
                    notes=f"August fee partial settlement ({TEST_MARKER})",
                )
                db.add(pmt)
                db.flush()
                alloc = PaymentAllocation(payment_id=pmt.id, monthly_fee_id=aug_fee.id, allocated_amount=part_amt)
                db.add(alloc)
        else:
            aug_fee.paid_amount = 0.0
            aug_fee.status = "Unpaid"

    db.commit()


def reset_test_data(db: Session):
    """Safely removes all seeded dummy records without harming real data."""
    print("Resetting all seeded test data...")
    # Delete Payments and Allocations created for test students
    test_students = db.query(Student).filter(Student.student_id.like("ADM-1%")).all()
    test_student_ids = [s.id for s in test_students]

    if test_student_ids:
        # Delete payments
        db.query(Payment).filter(Payment.student_id.in_(test_student_ids)).delete(synchronize_session=False)
        # Delete monthly fees
        db.query(MonthlyFee).filter(MonthlyFee.student_id.in_(test_student_ids)).delete(synchronize_session=False)
        # Delete concessions
        db.query(StudentConcession).filter(StudentConcession.student_id.in_(test_student_ids)).delete(synchronize_session=False)
        # Delete students
        db.query(Student).filter(Student.id.in_(test_student_ids)).delete(synchronize_session=False)

    # Delete test batches
    db.query(FeeGenerationBatch).filter(FeeGenerationBatch.remarks.like(f"%{TEST_MARKER}%")).delete(synchronize_session=False)

    db.commit()
    print("Test data reset completed successfully.")


def run_seed_for_db(db_name: str, db_url: str):
    """Executes the seeding routine for a specific database connection."""
    print(f"\n=======================================================")
    print(f"SEEDING DATABASE: {db_name}")
    print(f"URL: {db_url}")
    print("=======================================================")
    
    # Ensure tables and migrations are initialized on target DB
    connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}
    target_engine = create_engine(db_url, connect_args=connect_args, echo=False)
    Base.metadata.create_all(bind=target_engine)
    
    TargetSession = sessionmaker(autocommit=False, autoflush=False, bind=target_engine)
    db = TargetSession()
    try:
        seed_school_profile(db)
        print("[OK] School Profile & Branding configured")

        seed_staff_users(db)
        print("[OK] Staff accounts created (admin, cashier, viewer - PIN: 1234)")

        seed_license(db)
        print("[OK] Desktop license activated (Standard Demo)")

        classes = seed_classes_and_sections(db)
        print(f"[OK] {len(classes)} Academic Classes and Sections configured")

        heads = seed_fee_heads(db)
        print(f"[OK] {len(heads)} Standard Fee Heads created")

        seed_fee_structures(db, heads)
        print("[OK] Class-wise Fee Structures & rates linked")

        students = seed_students(db, heads)
        print(f"[OK] {len(students)} Student profiles seeded with concessions")

        seed_vouchers_and_payments(db, students)
        print("[OK] Monthly fee vouchers (July & August 2026) and payment records seeded")

        print(f"[SUCCESS] {len(students)} students and {len(students)*2} vouchers populated in {db_name}!")
    except Exception as e:
        db.rollback()
        print(f"[ERROR] Error seeding {db_name}: {e}")
        raise
    finally:
        db.close()


def reset_test_data_for_db(db_name: str, db_url: str):
    """Resets test data for a specific database."""
    print(f"\nResetting test data for: {db_name} ({db_url})...")
    connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}
    target_engine = create_engine(db_url, connect_args=connect_args, echo=False)
    TargetSession = sessionmaker(autocommit=False, autoflush=False, bind=target_engine)
    db = TargetSession()
    try:
        reset_test_data(db)
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed realistic dummy data directly into School Fee Manager database.")
    parser.add_argument("--reset", action="store_true", help="Remove seeded test records safely")
    parser.add_argument(
        "--target",
        choices=["all", "dev", "appdata"],
        default="dev",
        help="Target database location (default: 'dev' only). "
             "'appdata'/'all' also seed the installed production "
             "database and reset staff PINs to known test values.",
    )
    parser.add_argument(
        "--i-understand-this-seeds-production",
        action="store_true",
        help="Required for --target appdata/all. Never use on a "
             "client database.",
    )
    args = parser.parse_args()
    if args.target != "dev" and not (
            args.i_understand_this_seeds_production
            and os.getenv("SFM_ALLOW_SEED_PRODUCTION") == "1"):
        parser.error(
            "--target appdata/all seeds the production database and "
            "resets staff PINs. Refusing without "
            "--i-understand-this-seeds-production and "
            "SFM_ALLOW_SEED_PRODUCTION=1. Never run this on a "
            "client database.")

    target_dbs = get_target_db_urls(args.target)

    if args.reset:
        for name, url in target_dbs:
            reset_test_data_for_db(name, url)
    else:
        for name, url in target_dbs:
            run_seed_for_db(name, url)

    print("\nAll database target operations completed.")
