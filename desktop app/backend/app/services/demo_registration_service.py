"""Self-service demo registration (landing page "Try the demo").

A visitor registers with name, email, school name, optional phone and
a PIN they choose themselves. We create a NEW isolated demo school
(tenant) plus its school-admin account (username = email), seed
labelled sample data, and sign them straight in. No approval wait,
no access to any existing school: every seeded row carries the new
school_id and the session tenant filter scopes all reads to it.

Demo expiry (14 days) applies ONLY to is_demo tenants. Real schools
are never locked by this and licence enforcement stays separate/OFF.
Email is not verified (no paid email service); nothing claims a
verification email was sent. The PIN is hashed, never logged.
"""
import re
import secrets
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from backend.app.core.errors import AppException
from backend.app.core.security import create_access_token, hash_pin, pin_version
from backend.app.models.audit import AuditLog
from backend.app.models.school import School
from backend.app.models.user import User
from backend.app.schemas.user import UserResponse
from backend.app.services.audit_service import audit_service

DEMO_DAYS = 14
MAX_PER_IP_PER_HOUR = 5
MAX_PER_DAY = 100

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")


def demo_expired(school) -> bool:
    """True only for a self-registered demo tenant past its expiry."""
    if school is None or not getattr(school, "is_demo", False):
        return False
    expiry = getattr(school, "demo_expires_at", None)
    if not expiry:
        return False
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    return expiry < datetime.now(timezone.utc)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:48]
    return slug or "school"


def _seed_sample_data(db: Session, school) -> None:
    school_id = school.id
    """Labelled sample data so the demo dashboard is alive on arrival:
    2 classes, 6 demo students, tuition structure, this month's fees
    (2 paid, rest due). Every row is stamped with the demo school."""
    from backend.app.models.academic import SchoolClass
    from backend.app.models.fee_structure import (
        FeeHead, FeeStructure, FeeStructureItem)
    from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
    from backend.app.models.student import Student

    today = date.today()
    period = today.strftime("%B %Y")
    for i, name in enumerate(["Grade 1", "Grade 2"]):
        db.add(SchoolClass(name=name, display_order=i + 1,
                           description="Demo class (sample data)",
                           school_id=school_id))
    head = FeeHead(name="Tuition Fee (Demo)",
                   description="Sample tuition fee for the demo",
                   fee_type="Recurring", default_amount=3500,
                   school_id=school_id)
    db.add(head)
    db.flush()
    for class_name in ("Grade 1", "Grade 2"):
        structure = FeeStructure(
            class_name=class_name,
            name=f"{class_name} Monthly (Demo)",
            effective_from=today.replace(day=1).isoformat(),
            remarks="Demo structure (sample data)",
            school_id=school_id)
        db.add(structure)
        db.flush()
        db.add(FeeStructureItem(fee_structure_id=structure.id,
                                fee_head_id=head.id, amount=3500,
                                school_id=school_id))
    students = [
        ("DEMO-001", "Ali", "Demo", "Grade 1", "Male"),
        ("DEMO-002", "Fatima", "Demo", "Grade 1", "Female"),
        ("DEMO-003", "Ahmed", "Sample", "Grade 1", "Male"),
        ("DEMO-004", "Ayesha", "Sample", "Grade 2", "Female"),
        ("DEMO-005", "Bilal", "Example", "Grade 2", "Male"),
        ("DEMO-006", "Zainab", "Example", "Grade 2", "Female"),
    ]
    # Due date must never already be past on arrival: the 10th of the
    # billing month, or a week from today when registering after it.
    tenth = today.replace(day=10)
    due = tenth if tenth > today else today + timedelta(days=7)
    created_students = []
    for idx, (sid, first, last, class_name, gender) in enumerate(students):
        student = Student(
            student_id=sid, first_name=first, last_name=last,
            father_name="Demo Guardian",
            guardian_phone="03000000000",
            class_name=class_name, section="A", gender=gender,
            admission_date=today.isoformat(), monthly_fee=3500,
            status="Active", remarks="Demo student (sample data)",
            school_id=school_id)
        db.add(student)
        db.flush()
        created_students.append(student)
        paid = 3500 if idx < 2 else 0
        fee = MonthlyFee(
            student_id=student.id, billing_year=today.year,
            billing_month=today.month, billing_period=period,
            class_name=class_name,
            due_date=due.isoformat(),
            current_amount=3500, previous_arrears=0, late_fee=0,
            total_due=3500, paid_amount=paid,
            status="Paid" if paid else "Unpaid",
            school_id=school_id)
        db.add(fee)
        db.flush()
        db.add(MonthlyFeeItem(
            monthly_fee_id=fee.id, fee_head_id=head.id,
            head_name=head.name, fee_type="Recurring", amount=3500,
            concession_amount=0, final_amount=3500,
            school_id=school_id))
        if paid:
            from backend.app.models.payment import Payment, PaymentAllocation
            payment = Payment(
                receipt_number=f"DEMO-{school_id}-{idx + 1:03d}",
                student_id=student.id,
                payment_date=today.isoformat(), amount=paid,
                payment_method="Cash",
                notes="Demo payment (sample data)",
                school_id=school_id)
            db.add(payment)
            db.flush()
            db.add(PaymentAllocation(
                payment_id=payment.id, monthly_fee_id=fee.id,
                allocated_amount=paid, school_id=school_id))
    # Richer sample data so main pages look alive on arrival:
    # teachers, attendance, homework, notice, timetable, expenses,
    # exam term with marks. All labelled demo/sample, tenant-scoped.
    from backend.app.models.attendance_exams import (
        AttendanceRecord, ExamMark, ExamSubject, ExamTerm)
    from backend.app.models.expense import Expense, ExpenseCategory
    from backend.app.models.parent_portal import Notice
    from backend.app.models.phase4c import StaffMember, TimetableEntry
    from backend.app.models.phase5 import HomeworkEntry

    for name, designation, salary in (
            ("Miss Amina Demo", "Teacher (Demo)", 45000),
            ("Mr Hassan Sample", "Teacher (Demo)", 48000)):
        db.add(StaffMember(
            name=name, designation=designation,
            phone="03000000000", basic_salary=salary,
            allowances=5000, deductions=0, is_active=True,
            school_id=school_id))
    for idx, student in enumerate(created_students):
        db.add(AttendanceRecord(
            student_id=student.id, class_name=student.class_name,
            section="A", attendance_date=today.isoformat(),
            status="Absent" if idx == 5 else "Present",
            remarks="Demo attendance (sample data)",
            marked_by="Demo", school_id=school_id))
    for class_name, subject, title, desc in (
            ("Grade 1", "Mathematics", "Counting practice (Demo)",
             "Write numbers 1 to 50 in your notebook. Sample homework."),
            ("Grade 2", "English", "Reading practice (Demo)",
             "Read page 12 aloud and write five new words. Sample homework.")):
        db.add(HomeworkEntry(
            class_name=class_name, section="A", subject=subject,
            title=title, description=desc,
            homework_date=today.isoformat(),
            due_date=(today + timedelta(days=1)).isoformat(),
            is_published=True, school_id=school_id))
    db.add(Notice(
        title="Welcome to your demo school (Sample notice)",
        body="This is a sample notice. Publish your own notices for "
             "parents, students and teachers from here.",
        audience="school", is_published=True, school_id=school_id))
    for class_name, teacher in (("Grade 1", "Miss Amina Demo"),
                                ("Grade 2", "Mr Hassan Sample")):
        for period, subject, start, end in (
                (1, "Mathematics", "08:00", "08:45"),
                (2, "English", "08:45", "09:30"),
                (3, "Urdu", "09:45", "10:30")):
            for day in ("Monday", "Tuesday", "Wednesday",
                        "Thursday", "Friday"):
                db.add(TimetableEntry(
                    class_name=class_name, section="A",
                    day_of_week=day, period_number=period,
                    start_time=start, end_time=end, subject=subject,
                    teacher_name=teacher, room="Demo Room",
                    school_id=school_id))
    category = ExpenseCategory(
        name="Office (Demo)", description="Sample expense category",
        is_active=True, school_id=school_id)
    db.add(category)
    db.flush()
    for title, amount in (("Stationery (Demo)", 2500),
                          ("Electricity bill (Demo)", 8000)):
        db.add(Expense(
            title=title, category_id=category.id, amount=amount,
            expense_date=today, payment_method="Cash",
            vendor="Demo vendor",
            description="Sample expense (demo data)",
            school_id=school_id))
    term = ExamTerm(
        name=f"First Term {today.year} (Demo)",
        academic_year=str(today.year),
        start_date=today.isoformat(),
        end_date=(today + timedelta(days=30)).isoformat(),
        is_active=True, school_id=school_id)
    db.add(term)
    db.flush()
    marks_cycle = (85, 92, 78, 95, 88, 90)
    for class_name in ("Grade 1", "Grade 2"):
        for subject_name in ("Mathematics", "English"):
            subject = ExamSubject(
                exam_term_id=term.id, class_name=class_name,
                section="A", name=subject_name, total_marks=100,
                pass_marks=40, school_id=school_id)
            db.add(subject)
            db.flush()
            for idx, student in enumerate(created_students):
                if student.class_name != class_name:
                    continue
                db.add(ExamMark(
                    exam_subject_id=subject.id,
                    student_id=student.id,
                    marks_obtained=marks_cycle[idx],
                    is_absent=False,
                    remarks="Demo marks (sample data)",
                    school_id=school_id))
    db.flush()

    # School profile name so sidebar/receipts show their school.
    import json as _json
    from backend.app.models.settings import SystemSetting
    from backend.app.schemas.school_profile import SchoolProfile
    profile = SchoolProfile(
        school_name=school.name,
        phone=school.contact_phone or "",
        email=school.demo_contact_email or "")
    db.add(SystemSetting(
        key=f"school_profile:{school_id}",
        value=_json.dumps(profile.model_dump())))


def register_demo(db: Session, *, name: str, email: str,
                  school_name: str, phone, pin: str,
                  ip_address=None) -> dict:
    clean_name = (name or "").strip()
    clean_email = (email or "").strip().lower()
    clean_school = (school_name or "").strip()
    clean_phone = (phone or "").strip() or None
    if len(clean_name) < 2:
        raise AppException("Please enter your name.", status_code=422)
    if not _EMAIL_RE.match(clean_email) or len(clean_email) > 120:
        raise AppException(
            "Please enter a valid email address. It will be your "
            "sign-in username.", status_code=422)
    if len(clean_school) < 2:
        raise AppException("Please enter your school name.",
                           status_code=422)
    if clean_phone and not re.fullmatch(r"[+0-9][0-9\s\-]{6,19}",
                                        clean_phone):
        raise AppException("Please enter a valid phone number, or "
                           "leave it empty.", status_code=422)
    if not pin or not pin.isdigit() or not (6 <= len(pin) <= 12):
        raise AppException("Choose a PIN of 6 to 12 digits.",
                           status_code=422)

    # Platform view: registration is unauthenticated, so no tenant
    # filter may hide the duplicate-email / rate-limit checks.
    db.info.pop("tenant_school_id", None)

    now = datetime.now(timezone.utc)
    if ip_address:
        recent = (db.query(AuditLog)
                  .filter(AuditLog.action == "DEMO_REGISTERED",
                          AuditLog.ip_address == ip_address,
                          AuditLog.created_at >= now - timedelta(hours=1))
                  .count())
        if recent >= MAX_PER_IP_PER_HOUR:
            raise AppException(
                "Too many demo registrations from this connection. "
                "Please try again in an hour, or message Quantum AI "
                "on WhatsApp.", status_code=429)
    today_count = (db.query(AuditLog)
                   .filter(AuditLog.action == "DEMO_REGISTERED",
                           AuditLog.created_at >= now - timedelta(days=1))
                   .count())
    if today_count >= MAX_PER_DAY:
        raise AppException(
            "Demo registration is busy right now. Please try again "
            "later, or message Quantum AI on WhatsApp.",
            status_code=429)

    if db.query(User).filter(User.username == clean_email).first():
        raise AppException(
            "This email is already registered. Please sign in with "
            "your email and PIN, or use a different email.",
            status_code=409)

    slug = f"{_slugify(clean_school)}-demo-{secrets.token_hex(3)}"
    expires = now + timedelta(days=DEMO_DAYS)
    school = School(
        name=clean_school, slug=slug, plan="Trial", is_active=True,
        is_demo=True, demo_expires_at=expires,
        demo_contact_name=clean_name, demo_contact_email=clean_email,
        contact_phone=clean_phone)
    db.add(school)
    db.flush()

    admin = User(
        name=clean_name, username=clean_email, pin_hash=hash_pin(pin),
        role="Administrator", is_active=True, must_change_pin=False,
        is_super_admin=False, school_id=school.id,
        last_login_at=now)
    db.add(admin)
    db.flush()

    # Seed inside the new tenant so the session stamper and every
    # insert agree on the demo school.
    db.info["tenant_school_id"] = school.id
    _seed_sample_data(db, school)
    db.commit()
    db.refresh(admin)
    db.refresh(school)

    audit_service.log_event(
        db=db, action="DEMO_REGISTERED", module="AUTH",
        username=clean_email,
        details=(f"Self-service demo registered for school "
                 f"'{clean_school}' (demo tenant, expires "
                 f"{expires.date().isoformat()})."),
        status="SUCCESS", user_id=admin.id, ip_address=ip_address)

    token = create_access_token({
        "sub": admin.username, "typ": "staff", "role": admin.role,
        "uid": admin.id, "school_id": admin.school_id,
        "pv": pin_version(admin.pin_hash)})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": UserResponse.model_validate(admin),
        "must_change_pin": False,
        "is_demo": True,
        "demo_expires_at": expires.isoformat(),
        "demo_days": DEMO_DAYS,
        "school_name": school.name,
        "school_slug": school.slug,
    }
