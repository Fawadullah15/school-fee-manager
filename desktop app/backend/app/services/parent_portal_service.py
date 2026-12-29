"""Phase 4: parent portal + notices business logic.

Isolation rules enforced here on top of Phase 3 tenancy:
* A parent only ever sees students explicitly linked to their account
  (child detail for an unlinked student is a 404, never data).
* Staff account/notice management runs inside the admin's school tenant,
  so another school's parents/notices are invisible and uneditable.
* Parent login is phone + PIN with staff-style lockout; no paid SMS.
"""
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.security import (
    create_access_token, hash_pin, pin_version, verify_pin, verify_pin_dummy)
from backend.app.db.tenancy import active_tenant
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import Notice, ParentAccount, ParentStudentLink
from backend.app.models.payment import Payment
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.schemas.parent_portal import (
    NoticeResponse,
    ParentAccountResponse,
    ParentChildDetail,
    ParentChildSummary,
    ParentFeeRecord,
    ParentPaymentRecord,
)

MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


def normalize_phone(phone: str) -> str:
    """Digits only; +92/92 international form folded to local 0 form."""
    digits = re.sub(r"\D", "", phone or "")
    if digits.startswith("92") and len(digits) == 12:
        digits = "0" + digits[2:]
    return digits


def _generate_pin() -> str:
    return f"{secrets.randbelow(900000) + 100000}"  # 6 digits


def _child_summary(db: Session, student: Student) -> ParentChildSummary:
    fees = [f for f in db.query(MonthlyFee)
            .filter(MonthlyFee.student_id == student.id).all()
            if f.status != "Cancelled"]
    total_due = round(sum(f.total_due or 0 for f in fees), 2)
    total_paid = round(sum(f.paid_amount or 0 for f in fees), 2)
    balance = round(
        sum(
            max(0.0, (f.total_due or 0) - (f.paid_amount or 0))
            for f in fees
            if f.status != "Cancelled"
        ),
        2,
    )
    return ParentChildSummary(
        student_id=student.id,
        student_code=student.student_id,
        name=student.full_name,
        class_name=student.class_name,
        section=student.section,
        status=student.status,
        total_due=total_due,
        total_paid=total_paid,
        balance=balance,
    )


def _linked_students(db: Session, parent: ParentAccount) -> List[Student]:
    links = (
        db.query(ParentStudentLink)
        .filter(ParentStudentLink.parent_account_id == parent.id)
        .all()
    )
    students = []
    for link in links:
        student = db.query(Student).filter(Student.id == link.student_id).first()
        if student is not None:
            students.append(student)
    return students


def account_response(
    db: Session, parent: ParentAccount, pin: Optional[str] = None
) -> ParentAccountResponse:
    return ParentAccountResponse(
        id=parent.id,
        name=parent.name,
        phone=parent.phone,
        is_active=parent.is_active,
        school_id=parent.school_id,
        children=[_child_summary(db, s) for s in _linked_students(db, parent)],
        pin=pin,
    )


def _resolve_students(db: Session, student_ids: List[int]) -> List[Student]:
    """Tenant filter makes other schools' students invisible -> 404."""
    students = []
    for sid in dict.fromkeys(student_ids or []):
        student = db.query(Student).filter(Student.id == sid).first()
        if student is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Student {sid} not found in this school.",
            )
        students.append(student)
    return students


def _set_links(
    db: Session,
    parent: ParentAccount,
    students: List[Student],
    relationship: Optional[str],
) -> None:
    db.query(ParentStudentLink).filter(
        ParentStudentLink.parent_account_id == parent.id
    ).delete(synchronize_session=False)
    for student in students:
        db.add(
            ParentStudentLink(
                school_id=parent.school_id,
                parent_account_id=parent.id,
                student_id=student.id,
                relationship=relationship,
            )
        )


def create_account(db: Session, admin, payload) -> ParentAccountResponse:
    school_id = active_tenant(db) or getattr(admin, "school_id", None) or 1
    phone = normalize_phone(payload.phone)
    if len(phone) < 10:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a valid mobile number.",
        )
    existing = (
        db.query(ParentAccount).filter(ParentAccount.phone == phone).first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A parent account with this phone already exists in this school. Reset its PIN instead.",
        )
    students = _resolve_students(db, payload.student_ids)
    if payload.auto_link_by_phone:
        known = {s.id for s in students}
        for student in db.query(Student).all():
            if student.id not in known and normalize_phone(
                student.guardian_phone
            ) == phone:
                students.append(student)
    pin = payload.pin or _generate_pin()
    if not pin.isdigit():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="PIN must contain digits only.",
        )
    parent = ParentAccount(
        school_id=school_id,
        name=payload.name.strip(),
        phone=phone,
        pin_hash=hash_pin(pin),
        must_change_pin=True,
        is_active=True,
    )
    db.add(parent)
    db.flush()
    _set_links(db, parent, students, payload.relationship)
    db.commit()
    db.refresh(parent)
    return account_response(db, parent, pin=pin)


def list_accounts(db: Session) -> List[ParentAccountResponse]:
    parents = db.query(ParentAccount).order_by(ParentAccount.name).all()
    return [account_response(db, p) for p in parents]


def _get_account_or_404(db: Session, account_id: int) -> ParentAccount:
    parent = db.query(ParentAccount).filter(ParentAccount.id == account_id).first()
    if parent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parent account not found in this school.",
        )
    return parent


def update_account(db: Session, account_id: int, payload) -> ParentAccountResponse:
    parent = _get_account_or_404(db, account_id)
    if payload.name is not None:
        parent.name = payload.name.strip()
    if payload.is_active is not None:
        parent.is_active = payload.is_active
    db.commit()
    db.refresh(parent)
    return account_response(db, parent)


def reset_pin(db: Session, account_id: int) -> ParentAccountResponse:
    parent = _get_account_or_404(db, account_id)
    pin = _generate_pin()
    parent.pin_hash = hash_pin(pin)
    parent.must_change_pin = True
    parent.failed_attempts = 0
    parent.locked_until = None
    db.commit()
    db.refresh(parent)
    return account_response(db, parent, pin=pin)


def set_account_students(db: Session, account_id: int, payload) -> ParentAccountResponse:
    parent = _get_account_or_404(db, account_id)
    students = _resolve_students(db, payload.student_ids)
    _set_links(db, parent, students, payload.relationship)
    db.commit()
    db.refresh(parent)
    return account_response(db, parent)


def parent_login(db: Session, payload) -> dict:
    phone = normalize_phone(payload.phone)
    candidates = (
        db.query(ParentAccount).filter(ParentAccount.phone == phone).all()
    )
    slug = payload.school_slug or getattr(payload, 'school_code', None)
    if slug:
        school = (
            db.query(School)
            .filter(School.slug == slug.strip().lower())
            .first()
        )
        candidates = [
            c for c in candidates if school is not None and c.school_id == school.id
        ]
    # Module toggle: anonymous login has no token for the middleware to
    # resolve a school from, so enforce here once candidates are known.
    if candidates:
        from backend.app.models.phase7b import ModuleToggle
        disabled = {
            row.school_id for row in db.query(ModuleToggle).filter(
                ModuleToggle.module_key == "parent_portal",
                ModuleToggle.is_enabled.is_(False)).all()}
        if all(c.school_id in disabled for c in candidates):
            raise HTTPException(
                status_code=403,
                detail="The parent portal module is turned off for this "
                       "school. An administrator can turn it on in "
                       "Customization.")
    now = datetime.now(timezone.utc)
    matched = []
    for candidate in candidates:
        if candidate.locked_until is not None:
            locked_until = candidate.locked_until
            if locked_until.tzinfo is None:
                locked_until = locked_until.replace(tzinfo=timezone.utc)
            if locked_until > now:
                continue
        if verify_pin(payload.pin, candidate.pin_hash):
            matched.append(candidate)
    if len(matched) > 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This phone and PIN match more than one school. Please enter your school code.",
        )
    if not matched:
        if not candidates:
            verify_pin_dummy(payload.pin)  # timing: hide phone existence
        # Only count failures against an unambiguous account. With the
        # same phone in several schools and no school code, incrementing
        # every candidate lets one attacker lock parents out of schools
        # they never tried; IP rate limiting covers that case.
        if len(candidates) == 1:
            candidate = candidates[0]
            locked = (candidate.locked_until is not None and
                      (candidate.locked_until.replace(tzinfo=timezone.utc)
                       if candidate.locked_until.tzinfo is None
                       else candidate.locked_until) > now)
            if not locked:
                candidate.failed_attempts = (candidate.failed_attempts or 0) + 1
                if candidate.failed_attempts >= MAX_FAILED_ATTEMPTS:
                    candidate.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
                    candidate.failed_attempts = 0
                db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phone or PIN is incorrect. Please check and try again, or ask the school office to reset your PIN.",
        )
    parent = matched[0]
    if not parent.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This parent account has been disabled. Please contact the school office.",
        )
    parent.failed_attempts = 0
    parent.locked_until = None
    parent.last_login_at = now
    db.commit()
    school = db.query(School).filter(School.id == parent.school_id).first()
    token = create_access_token(
        {
            "sub": f"parent:{parent.id}",
            "typ": "parent", "role": "Parent",
            "school_id": parent.school_id,
            "pv": pin_version(parent.pin_hash),
        }
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "parent_name": parent.name,
        "school_id": parent.school_id,
        "school_name": school.name if school else "School",
        "must_change_pin": bool(getattr(parent, "must_change_pin", False)),
    }


def children_for_parent(db: Session, parent: ParentAccount) -> List[ParentChildSummary]:
    return [_child_summary(db, s) for s in _linked_students(db, parent)]


def child_detail(db: Session, parent: ParentAccount, student_id: int) -> ParentChildDetail:
    linked_ids = {s.id for s in _linked_students(db, parent)}
    if student_id not in linked_ids:
        # Unlinked child (same or other school): reveal nothing.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Child not found for this parent account.",
        )
    student = db.query(Student).filter(Student.id == student_id).first()
    fees = (
        db.query(MonthlyFee)
        .filter(MonthlyFee.student_id == student_id,
                MonthlyFee.status != "Cancelled")
        .order_by(MonthlyFee.billing_year.desc(), MonthlyFee.billing_month.desc())
        .all()
    )
    payments = (
        db.query(Payment)
        .filter(Payment.student_id == student_id)
        .order_by(Payment.payment_date.desc(), Payment.id.desc())
        .all()
    )
    return ParentChildDetail(
        child=_child_summary(db, student),
        fees=[
            ParentFeeRecord(
                billing_period=f.billing_period,
                billing_year=f.billing_year,
                billing_month=f.billing_month,
                class_name=f.class_name,
                due_date=f.due_date,
                current_amount=f.current_amount or 0,
                previous_arrears=f.previous_arrears or 0,
                late_fee=f.late_fee or 0,
                total_due=f.total_due or 0,
                paid_amount=f.paid_amount or 0,
                balance=round(max(0.0, (f.total_due or 0) - (f.paid_amount or 0)), 2),
                status=f.status,
            )
            for f in fees
        ],
        payments=[
            ParentPaymentRecord(
                receipt_number=p.receipt_number,
                payment_date=p.payment_date,
                amount=p.amount,
                payment_method=p.payment_method,
                is_reversed=bool(p.is_reversed),
            )
            for p in payments
        ],
    )


def _parse_expiry(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="expires_at must be an ISO date/time.",
        )
    return parsed


def notice_response(notice: Notice) -> NoticeResponse:
    return NoticeResponse(
        id=notice.id,
        title=notice.title,
        body=notice.body,
        audience=notice.audience,
        class_name=notice.class_name,
        section=getattr(notice, "section", None),
        is_published=notice.is_published,
        published_at=notice.published_at.isoformat() if notice.published_at else None,
        expires_at=notice.expires_at.isoformat() if notice.expires_at else None,
        school_id=notice.school_id,
    )


def create_notice(db: Session, admin, payload) -> NoticeResponse:
    if payload.audience == "class" and not (payload.class_name or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Class name is required for a class notice.",
        )
    notice = Notice(
        school_id=active_tenant(db) or getattr(admin, "school_id", None) or 1,
        title=payload.title.strip(),
        body=payload.body.strip(),
        audience=payload.audience,
        class_name=(payload.class_name or "").strip() or None
        if payload.audience == "class"
        else None,
        is_published=payload.is_published,
        expires_at=_parse_expiry(payload.expires_at),
        created_by_user_id=getattr(admin, "id", None),
    )
    db.add(notice)
    db.commit()
    db.refresh(notice)
    return notice_response(notice)


def list_notices_staff(db: Session) -> List[NoticeResponse]:
    notices = db.query(Notice).order_by(Notice.published_at.desc()).all()
    return [notice_response(n) for n in notices]


def _get_notice_or_404(db: Session, notice_id: int) -> Notice:
    notice = db.query(Notice).filter(Notice.id == notice_id).first()
    if notice is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notice not found in this school.",
        )
    return notice


def update_notice(db: Session, notice_id: int, payload) -> NoticeResponse:
    notice = _get_notice_or_404(db, notice_id)
    data = payload.model_dump(exclude_unset=True)
    if "expires_at" in data:
        notice.expires_at = _parse_expiry(data.pop("expires_at"))
    for field, value in data.items():
        setattr(notice, field, value)
    if notice.audience == "school":
        notice.class_name = None
    if notice.audience == "class" and not (notice.class_name or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Class name is required for a class notice.",
        )
    db.commit()
    db.refresh(notice)
    return notice_response(notice)


def delete_notice(db: Session, notice_id: int) -> dict:
    notice = _get_notice_or_404(db, notice_id)
    db.delete(notice)
    db.commit()
    return {"success": True, "message": "Notice deleted."}


def notices_for_parent(db: Session, parent: ParentAccount) -> List[NoticeResponse]:
    child_scopes = {(s.class_name, s.section)
                    for s in _linked_students(db, parent)}
    now = datetime.now(timezone.utc)
    visible = []
    for notice in (
        db.query(Notice)
        .filter(Notice.is_published.is_(True))
        .order_by(Notice.published_at.desc())
        .all()
    ):
        if notice.expires_at is not None:
            expires = notice.expires_at
            if expires.tzinfo is None:
                expires = expires.replace(tzinfo=timezone.utc)
            if expires < now:
                continue
        if notice.audience == "school" or any(
                notice.class_name == cls
                and (not getattr(notice, "section", None)
                     or notice.section == sec)
                for cls, sec in child_scopes):
            visible.append(notice_response(notice))
    return visible
