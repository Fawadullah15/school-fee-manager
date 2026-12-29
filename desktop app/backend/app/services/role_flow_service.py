"""End-to-end flow wiring (R4) over the shared core.

Every chain step writes an in-app notification (AppNotification, the
existing notifications centre) to the next person, deduped so retries
never spam. Hooks are called from endpoint/service layers AFTER the
core action commits and are best-effort: a notification failure must
never break money/attendance correctness, so ``safe()`` swallows and
rolls back only the notification write.

Admission chain: convert -> parent + student credentials auto-issued
(only when missing; PINs returned once to the converting admin, never
stored in plaintext) -> welcome notice + notification -> first voucher
from the class fee structure when one exists (otherwise an explicit
``pending_fee_structure`` status, no invented amount).
"""
import calendar
import logging
import re
import secrets
from datetime import date
from typing import Optional

from backend.app.core.security import hash_pin
from backend.app.models.monthly_fee import MonthlyFee, MonthlyFeeItem
from backend.app.models.parent_portal import (
    Notice, ParentAccount, ParentStudentLink)
from backend.app.models.phase7a import StudentAccount
from backend.app.models.phase8a import AppNotification
from backend.app.models.student import Student
from backend.app.services.parent_portal_service import normalize_phone

logger = logging.getLogger(__name__)


def safe(fn, *args, **kwargs):
    """Run a flow hook best-effort; never break the core action."""
    db = kwargs.get("db") or (args[0] if args else None)
    try:
        return fn(*args, **kwargs)
    except Exception:
        logger.exception("role flow hook failed: %s", getattr(fn, "__name__", fn))
        if db is not None:
            try:
                db.rollback()
            except Exception:
                pass
        return None


def notify(db, school_id, *, audience, title, body=None, category="general",
           recipient_id=None, class_name=None, section=None, link_url=None,
           related_type=None, related_id=None, dedupe_key=None,
           created_by_user_id=None, commit=True):
    if dedupe_key:
        existing = (db.query(AppNotification)
                    .filter(AppNotification.school_id == school_id,
                            AppNotification.dedupe_key == dedupe_key).first())
        if existing:
            return existing, False
    row = AppNotification(
        school_id=school_id, audience=audience, recipient_id=recipient_id,
        class_name=class_name, section=section, category=category,
        title=title[:300], body=body, link_url=link_url,
        related_type=related_type, related_id=related_id,
        dedupe_key=dedupe_key, created_by_user_id=created_by_user_id)
    db.add(row)
    if commit:
        db.commit()
    else:
        db.flush()
    return row, True


def parents_of(db, school_id, student_id):
    return [link.parent_account_id for link in
            db.query(ParentStudentLink)
            .filter(ParentStudentLink.school_id == school_id,
                    ParentStudentLink.student_id == student_id).all()]


def notify_family(db, school_id, student, *, title, body=None,
                  category="general", dedupe_prefix, link_url=None,
                  related_type=None, related_id=None):
    """Parents of the student; the student directly if none linked.
    Also always notifies the student account audience copy when a
    parent exists? No: parent is the payer/decision maker; student
    home reads the same underlying records."""
    parents = parents_of(db, school_id, student.id)
    created = 0
    if parents:
        for pid in parents:
            _, made = notify(
                db, school_id, audience="parent", recipient_id=pid,
                title=title, body=body, category=category, link_url=link_url,
                related_type=related_type, related_id=related_id,
                dedupe_key=f"{dedupe_prefix}:parent:{pid}")
            created += int(made)
    else:
        _, made = notify(
            db, school_id, audience="student", recipient_id=student.id,
            title=title, body=body, category=category, link_url=link_url,
            related_type=related_type, related_id=related_id,
            dedupe_key=f"{dedupe_prefix}:student:{student.id}")
        created += int(made)
    return created


def notify_staff(db, school_id, *, title, body=None, category="general",
                 dedupe_key=None, link_url=None, related_type=None,
                 related_id=None):
    _, made = notify(db, school_id, audience="staff", title=title, body=body,
                     category=category, dedupe_key=dedupe_key,
                     link_url=link_url, related_type=related_type,
                     related_id=related_id)
    return int(made)


def _student(db, school_id, student_id):
    return (db.query(Student)
            .filter(Student.id == student_id,
                    Student.school_id == school_id).first())


# ---------------------------------------------------------------------------
# Fees
# ---------------------------------------------------------------------------
def on_fees_generated(db, school_id, billing_year, billing_month,
                      class_name=None):
    """Notify each family whose voucher exists for the period (dedupe
    per fee, so regeneration/retry never re-notifies)."""
    q = (db.query(MonthlyFee)
         .filter(MonthlyFee.school_id == school_id,
                 MonthlyFee.billing_year == billing_year,
                 MonthlyFee.billing_month == billing_month,
                 MonthlyFee.status != "Cancelled"))
    if class_name and class_name != "All":
        q = q.filter(MonthlyFee.class_name == class_name)
    created = 0
    for fee in q.all():
        student = _student(db, school_id, fee.student_id)
        if student is None:
            continue
        created += notify_family(
            db, school_id, student,
            title=f"Fee voucher ready: {fee.billing_period}",
            body=(f"{student.full_name} ({fee.class_name}) fee for "
                  f"{fee.billing_period} is Rs {fee.total_due:,.0f}"
                  + (f", due {fee.due_date}." if fee.due_date else ".")
                  + " Please pay at the school office."),
            category="fee", dedupe_prefix=f"fee-generated:{fee.id}",
            link_url="/parent", related_type="monthly_fee",
            related_id=fee.id)
    return created


def on_payment_received(db, school_id, payment_id):
    from backend.app.models.payment import Payment
    payment = (db.query(Payment)
               .filter(Payment.id == payment_id,
                       Payment.school_id == school_id).first())
    if payment is None:
        return 0
    student = _student(db, school_id, payment.student_id)
    if student is None:
        return 0
    notify_staff(
        db, school_id, title=f"Fee payment: {student.full_name}",
        body=(f"Rs {payment.amount:,.0f} received on "
              f"{payment.payment_date} ({payment.payment_method})."),
        category="fee", dedupe_key=f"payment-staff:{payment.id}",
        link_url="/payments", related_type="payment",
        related_id=payment.id)
    return notify_family(
        db, school_id, student,
        title="Payment received",
        body=(f"Rs {payment.amount:,.0f} received for {student.full_name} "
              f"on {payment.payment_date} ({payment.payment_method}). "
              "Shukriya."),
        category="fee", dedupe_prefix=f"payment-received:{payment.id}",
        link_url="/parent", related_type="payment", related_id=payment.id)


# ---------------------------------------------------------------------------
# Attendance / homework / exams / leave / notices
# ---------------------------------------------------------------------------
def on_attendance_marked(db, school_id, attendance_date, entries):
    """entries: iterable of (student_id, status). Absent -> parent;
    a later Present/Leave correction after an absence notice is also
    told to the family (and a re-absence after correction re-notifies)."""
    created = 0
    for student_id, status in entries:
        student = _student(db, school_id, student_id)
        if student is None:
            continue
        base = f"absent:{student.id}:{attendance_date}"
        if status == "Absent":
            corrected = (db.query(AppNotification)
                         .filter(AppNotification.school_id == school_id,
                                 AppNotification.dedupe_key.like(
                                     f"{base}:corrected%")).count())
            prefix = base if not corrected else f"{base}:again:{corrected}"
            when = ("today" if attendance_date == date.today().isoformat()
                    else f"on {attendance_date}")
            created += notify_family(
                db, school_id, student,
                title=f"{student.full_name} was absent {when}",
                body=(f"{student.full_name} ({student.class_name}) was marked "
                      f"absent on {attendance_date}. Please inform the school "
                      "office if there is a reason."),
                category="absence", dedupe_prefix=prefix,
                link_url="/parent", related_type="attendance",
                related_id=student.id)
        elif status in ("Present", "Leave"):
            was_absent = (db.query(AppNotification)
                          .filter(AppNotification.school_id == school_id,
                                  AppNotification.dedupe_key.like(
                                      f"{base}%")).count())
            if was_absent:
                created += notify_family(
                    db, school_id, student,
                    title=f"Attendance corrected: {student.full_name}",
                    body=(f"{student.full_name} ({student.class_name}) is now "
                          f"marked {status.lower()} on {attendance_date}, "
                          "not absent."),
                    category="absence",
                    dedupe_prefix=f"{base}:corrected:{was_absent}",
                    link_url="/parent", related_type="attendance",
                    related_id=student.id)
    absent_names = []
    for student_id, status in entries:
        if status == "Absent":
            st = _student(db, school_id, student_id)
            if st is not None:
                absent_names.append(st.full_name)
    if absent_names:
        import hashlib
        digest = hashlib.sha1(
            ",".join(sorted(absent_names)).encode()).hexdigest()[:12]
        created += notify_staff(
            db, school_id,
            title=f"{len(absent_names)} student(s) absent on {attendance_date}",
            body=", ".join(absent_names[:20]),
            category="absence",
            dedupe_key=f"absence-staff:{attendance_date}:{digest}",
            link_url="/attendance", related_type="attendance",
            related_id=None)
    return created

def on_homework_assigned(db, school_id, entry):
    if not entry.is_published:
        return 0
    created = 0
    for audience in ("parent", "student"):
        _, made = notify(
            db, school_id, audience=audience, class_name=entry.class_name,
            section=entry.section,
            title=f"Homework: {entry.subject} ({entry.class_name})",
            body=entry.title or entry.description,
            category="homework",
            dedupe_key=f"homework-assigned:{entry.id}:{audience}",
            link_url="/parent" if audience == "parent" else "/student",
            related_type="homework", related_id=entry.id)
        created += int(made)
    return created


def on_homework_submitted(db, school_id, submission):
    student = _student(db, school_id, submission.student_id)
    name = student.full_name if student else "A student"
    return notify_staff(
        db, school_id, title=f"Homework submitted: {name}",
        body="A homework submission is waiting to be checked.",
        category="homework",
        dedupe_key=(f"homework-submitted:{submission.id}:"
                    f"{submission.attempt_count}"),
        link_url="/homework", related_type="homework_submission",
        related_id=submission.id)


def on_homework_evaluated(db, school_id, submission):
    student = _student(db, school_id, submission.student_id)
    if student is None:
        return 0
    if submission.status == "returned":
        title, body = ("Homework returned for correction",
                       submission.remarks or "Please correct and resubmit.")
    else:
        title = "Homework checked"
        body = submission.remarks or "Your homework has been checked."
        if submission.marks_obtained is not None:
            body += (f" Marks: {submission.marks_obtained:g}"
                     + (f"/{submission.total_marks:g}"
                        if submission.total_marks else ""))
    return notify_family(
        db, school_id, student, title=title, body=body, category="homework",
        dedupe_prefix=(f"homework-evaluated:{submission.id}:"
                       f"{submission.attempt_count}:{submission.status}"),
        link_url="/parent", related_type="homework_submission",
        related_id=submission.id)


def on_leave_applied(db, school_id, application):
    student = _student(db, school_id, application.student_id)
    name = student.full_name if student else "A student"
    return notify_staff(
        db, school_id, title=f"Leave application: {name}",
        body=(f"{application.start_date} to {application.end_date}: "
              f"{application.reason}"),
        category="leave", dedupe_key=f"leave-applied:{application.id}",
        link_url="/leave", related_type="leave_application",
        related_id=application.id)


def on_leave_decided(db, school_id, application):
    student = _student(db, school_id, application.student_id)
    if student is None:
        return 0
    return notify_family(
        db, school_id, student,
        title=f"Leave {application.status.lower()}: {student.full_name}",
        body=(f"{application.start_date} to {application.end_date} — "
              f"{application.status}."
              + (f" Note: {application.admin_note}"
                 if application.admin_note else "")),
        category="leave",
        dedupe_prefix=f"leave-decided:{application.id}:{application.status}",
        link_url="/parent", related_type="leave_application",
        related_id=application.id)


def on_marks_saved(db, school_id, exam_subject_id, entries):
    """entries: iterable of (student_id, marks). Result visibility:
    family is told the subject result is available (marks themselves
    are read in the portal, not pushed in the notification body)."""
    from backend.app.models.attendance_exams import ExamSubject
    subject = (db.query(ExamSubject)
               .filter(ExamSubject.id == exam_subject_id,
                       ExamSubject.school_id == school_id).first())
    if subject is None:
        return 0
    created = 0
    for student_id, marks in entries:
        if marks is None:
            continue
        student = _student(db, school_id, student_id)
        if student is None:
            continue
        created += notify_family(
            db, school_id, student,
            title=f"Result available: {subject.name}",
            body=(f"{student.full_name}'s {subject.name} result is now "
                  "available in the portal."),
            category="exam",
            dedupe_prefix=f"marks:{exam_subject_id}:{student.id}:{marks}",
            link_url="/parent", related_type="exam_subject",
            related_id=exam_subject_id)
    return created


def on_notice_published(db, school_id, notice):
    if not notice.is_published:
        return 0
    created = 0
    for audience in ("parent", "student", "teacher"):
        _, made = notify(
            db, school_id, audience=audience,
            class_name=notice.class_name if notice.audience == "class" else None,
            section=(getattr(notice, "section", None)
                     if notice.audience == "class" else None),
            title=f"Notice: {notice.title}", body=notice.body,
            category="notice",
            dedupe_key=f"notice:{notice.id}:{audience}",
            link_url=f"/{audience}", related_type="notice",
            related_id=notice.id)
        created += int(made)
    return created


# ---------------------------------------------------------------------------
# Admission chain
# ---------------------------------------------------------------------------
def _pin():
    return f"{secrets.randbelow(900000) + 100000}"


def _slug(raw, prefix):
    slug = re.sub(r"[^a-z0-9]+", "-", (raw or "").strip().lower()).strip("-")
    return f"{prefix}-{slug}"[:80] if slug else f"{prefix}-{secrets.token_hex(3)}"


def _unique_student_username(db, school_id, base):
    candidate, n = base, 2
    while db.query(StudentAccount).filter(
            StudentAccount.school_id == school_id,
            StudentAccount.username == candidate).first():
        candidate = f"{base}-{n}"[:80]
        n += 1
    return candidate


def issue_credentials_if_missing(db, school_id, student):
    """Auto-issue parent + student logins. Existing accounts are left
    untouched (no silent PIN reset); returned PINs are shown once."""
    result = {}
    phone = normalize_phone(student.guardian_phone or "")
    if len(phone) >= 10:
        parent = (db.query(ParentAccount)
                  .filter(ParentAccount.school_id == school_id,
                          ParentAccount.phone == phone).first())
        created = False
        pin = None
        if parent is None:
            pin = _pin()
            parent = ParentAccount(
                school_id=school_id, name=student.father_name or "Parent",
                phone=phone, pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
            db.add(parent)
            db.flush()
            created = True
        link = (db.query(ParentStudentLink)
                .filter(ParentStudentLink.parent_account_id == parent.id,
                        ParentStudentLink.student_id == student.id).first())
        if link is None:
            db.add(ParentStudentLink(school_id=school_id,
                                     parent_account_id=parent.id,
                                     student_id=student.id))
        result["parent"] = {
            "account_id": parent.id, "username": parent.phone,
            "pin": pin, "created": created, "login_path": "/parent",
            "is_active": bool(parent.is_active),
            **({} if parent.is_active else
               {"reason": "existing_parent_account_disabled"})}
    else:
        result["parent"] = {"created": False, "pin": None,
                            "reason": "no_valid_guardian_phone"}
    account = (db.query(StudentAccount)
               .filter(StudentAccount.school_id == school_id,
                       StudentAccount.student_id == student.id).first())
    if account is None:
        pin = _pin()
        account = StudentAccount(
            school_id=school_id, student_id=student.id,
            username=_unique_student_username(
                db, school_id, _slug(student.student_id, "s")),
            pin_hash=hash_pin(pin), must_change_pin=True, is_active=True)
        db.add(account)
        db.flush()
        result["student"] = {
            "account_id": account.id, "username": account.username,
            "pin": pin, "created": True, "login_path": "/student"}
    else:
        result["student"] = {
            "account_id": account.id, "username": account.username,
            "pin": None, "created": False, "login_path": "/student",
            "is_active": bool(account.is_active),
            **({} if account.is_active else
               {"reason": "existing_student_account_disabled"})}
    db.commit()
    return result


def first_voucher(db, school_id, student, admission_date=None):
    """First monthly voucher from the class fee structure, if any.
    Idempotent per student+month (unique constraint + existence check).
    No structure -> explicit pending status, never an invented amount."""
    from backend.app.models.fee_structure import FeeHead, FeeStructure
    when = admission_date or date.today()
    if isinstance(when, str):
        try:
            when = date.fromisoformat(when)
        except ValueError:
            when = date.today()
    existing = (db.query(MonthlyFee)
                .filter(MonthlyFee.student_id == student.id,
                        MonthlyFee.billing_year == when.year,
                        MonthlyFee.billing_month == when.month).first())
    if existing is not None:
        return {"status": "already_exists", "fee_id": existing.id,
                "total_due": existing.total_due,
                "billing_period": existing.billing_period}
    structure = (db.query(FeeStructure)
                 .filter(FeeStructure.school_id == school_id,
                         FeeStructure.class_name == student.class_name,
                         FeeStructure.is_active.is_(True),
                         FeeStructure.effective_from <= when.isoformat())
                 .order_by(FeeStructure.id.desc()).first())
    if structure is None or not structure.items:
        return {"status": "pending_fee_structure", "fee_id": None,
                "reason": f"No active fee structure for {student.class_name} yet; "
                          "generate fees after setting one up."}
    period = f"{calendar.month_name[when.month]} {when.year}"
    fee = MonthlyFee(
        school_id=school_id, student_id=student.id,
        billing_year=when.year, billing_month=when.month,
        billing_period=period, class_name=student.class_name,
        due_date=date(when.year, when.month, 10).isoformat(),
        current_amount=0.0, previous_arrears=0.0, late_fee=0.0,
        total_due=0.0, paid_amount=0.0, status="Unpaid")
    db.add(fee)
    db.flush()
    total = 0.0
    _charged_one_time = {
        row[0] for row in db.query(MonthlyFeeItem.fee_head_id)
        .join(MonthlyFee, MonthlyFeeItem.monthly_fee_id == MonthlyFee.id)
        .filter(MonthlyFee.student_id == student.id,
                MonthlyFeeItem.fee_type == "One-Time").all()}
    for item in structure.items:
        head = db.query(FeeHead).filter(FeeHead.id == item.fee_head_id).first()
        if head and head.fee_type == "One-Time" \
                and item.fee_head_id in _charged_one_time:
            continue
        amount = float(item.amount or 0)
        total += amount
        db.add(MonthlyFeeItem(
            school_id=school_id, monthly_fee_id=fee.id,
            fee_head_id=item.fee_head_id,
            head_name=head.name if head else "Fee",
            fee_type=head.fee_type if head else "Recurring",
            amount=amount, concession_amount=0.0, final_amount=amount))
    fee.current_amount = round(total, 2)
    fee.total_due = round(total, 2)
    db.commit()
    db.refresh(fee)
    return {"status": "created", "fee_id": fee.id,
            "total_due": fee.total_due, "billing_period": period}


def on_admission_converted(db, school_id, student_id, admission_date=None):
    """Full chain; returns additive info for the convert response."""
    student = _student(db, school_id, student_id)
    if student is None:
        return {}
    credentials = issue_credentials_if_missing(db, school_id, student)
    voucher = first_voucher(db, school_id, student, admission_date)
    # Welcome notice (class audience) + family notification, deduped.
    notice = (db.query(Notice)
              .filter(Notice.school_id == school_id,
                      Notice.title == f"Welcome {student.full_name}",
                      Notice.class_name == student.class_name,
                      Notice.section == student.section).first())
    if notice is None:
        notice = Notice(
            school_id=school_id,
            title=f"Welcome {student.full_name}",
            body=(f"Assalam o Alaikum, welcome to the school. "
                  f"{student.full_name} is admitted in {student.class_name}"
                  + (f" ({student.section})" if student.section else "")
                  + ". Parent login is your phone number; student login "
                    "details are available from the school office."),
            audience="class", class_name=student.class_name,
            section=student.section, is_published=True)
        db.add(notice)
        db.commit()
        db.refresh(notice)
    notify_family(
        db, school_id, student, title="Welcome to the school",
        body=(f"{student.full_name} is admitted in {student.class_name}. "
              + (f"First fee voucher ({voucher['billing_period']}) is "
                 f"Rs {voucher['total_due']:,.0f}, payable at the office."
                 if voucher.get("fee_id") else
                 "Fee voucher will be shared by the school office.")),
        category="notice", dedupe_prefix=f"admission-welcome:{student.id}",
        link_url="/parent", related_type="student", related_id=student.id)
    notify_staff(
        db, school_id, title=f"New admission: {student.full_name}",
        body=f"Admitted in {student.class_name}"
             + (f" ({student.section})" if student.section else "") + ".",
        category="admission", dedupe_key=f"admission-staff:{student.id}",
        link_url="/students", related_type="student",
        related_id=student.id)
    return {"credentials": credentials, "first_voucher": voucher,
            "welcome_notice_id": notice.id}


def on_public_admission(db, school_id, application):
    name = (getattr(application, "child_first_name", None)
            or getattr(application, "student_name", None) or "A student")
    return notify_staff(
        db, school_id, title=f"Online admission application: {name}",
        body="A new online admission application is waiting for review.",
        category="admission",
        dedupe_key=f"online-admission:{application.id}",
        link_url="/admissions", related_type="admission_application",
        related_id=application.id)


def on_enquiry_created(db, school_id, enquiry):
    name = (getattr(enquiry, "parent_name", None)
            or getattr(enquiry, "student_name", None) or "A parent")
    return notify_staff(
        db, school_id, title=f"New enquiry: {name}",
        body="A new admission enquiry was added.",
        category="enquiry", dedupe_key=f"enquiry:{enquiry.id}",
        link_url="/enquiries", related_type="enquiry",
        related_id=enquiry.id)
