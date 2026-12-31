"""Super Admin centre: one platform, one final admin.

Every route requires the platform super-admin. Schools, demo
leads, manual payment ledger, expiry extension, explicit
suspend/reactivate, clean demo conversion, support tickets and
the platform audit log live here. Payment/expiry enforcement
stays OFF (LICENSE_AUTH_ENABLED) until Fawadullah approves it;
only an explicit suspend blocks a school's sign-ins.
"""
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import require_super_admin
from backend.app.core.config import settings
from backend.app.core.security import hash_pin
from backend.app.db.session import get_db
from backend.app.models.audit import AuditLog
from backend.app.models.platform import (
    LEAD_STATUSES, PAYMENT_METHODS, TICKET_PRIORITIES, TICKET_STATUSES,
    PlatformPayment, SupportTicket,
)
from backend.app.models.school import PLAN_TIERS, School
from backend.app.models.settings import SystemSetting
from backend.app.models.parent_portal import ParentAccount
from backend.app.models.phase7a import StudentAccount, TeacherAccount
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.plan_service import plan_limits, school_expired

router = APIRouter()


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _iso(dt):
    return _aware(dt).isoformat() if dt else None


def _platform(db):
    """Platform view: counts/rows span schools (super-admin only)."""
    db.info.pop("tenant_school_id", None)
    return db


def _audit(db, user, action, school, details, amount=None):
    db.add(AuditLog(
        school_id=school.id if school else (user.school_id or 1),
        user_id=user.id, username=user.username, action=action,
        module="PLATFORM", details=details, amount=amount,
        entity_type="school", entity_id=str(school.id) if school else None,
        status="SUCCESS",
    ))


def _backup_status(db, school_id):
    latest = (db.query(AuditLog)
              .filter(AuditLog.action == "BACKUP_EXPORTED",
                      AuditLog.status == "SUCCESS",
                      AuditLog.school_id == school_id)
              .order_by(AuditLog.id.desc()).first())
    drive_connected = False
    drive_last_upload = None
    try:
        from backend.app.modules.backup.google_drive_oauth import public_status
        st = public_status(db, school_id)
        drive_connected = bool(st.get("connected"))
        drive_last_upload = st.get("last_upload_at")
    except Exception:
        pass
    return {
        "last_download_at": _iso(latest.created_at) if latest else None,
        "last_download_by": latest.username if latest else None,
        "drive_connected": drive_connected,
        "drive_last_upload_at": drive_last_upload,
    }


def _school_row(db, school, payments_by_school=None, tickets_by_school=None):
    students = db.query(Student).filter(Student.school_id == school.id).count()
    users = db.query(User).filter(User.school_id == school.id).count()
    admin = (db.query(User)
             .filter(User.school_id == school.id,
                     User.role.in_(("Administrator", "Admin")))
             .order_by(User.id).first())
    # Connected access chain: Super Admin gave this school its
    # admin; that admin gives teacher/student/parent logins.
    def _active(model):
        return (db.query(model)
                .filter(model.school_id == school.id,
                        model.is_active.is_(True)).count())
    access = {
        "school_admin": bool(admin and admin.is_active),
        "admin_last_login_at": _iso(admin.last_login_at) if admin else None,
        "teachers": _active(TeacherAccount),
        "students": _active(StudentAccount),
        "parents": _active(ParentAccount),
    }
    if payments_by_school is None:
        pays = (db.query(PlatformPayment)
                .filter(PlatformPayment.school_id == school.id)
                .order_by(PlatformPayment.id.desc()).all())
    else:
        pays = payments_by_school.get(school.id, [])
    total_paid = sum((Decimal(str(p.amount)) for p in pays), Decimal("0"))
    last_payment = pays[0] if pays else None
    expiry = _aware(school.plan_expires_at)
    demo_expiry = _aware(getattr(school, "demo_expires_at", None))
    now = _now()
    if school.is_demo:
        state = "demo_expired" if demo_expiry and demo_expiry < now else "demo"
    elif not school.is_active:
        state = "suspended"
    elif expiry and expiry < now:
        state = "expired"
    elif total_paid > 0:
        state = "paid"
    else:
        state = "trial"
    return {
        "id": school.id, "name": school.name, "slug": school.slug,
        "is_active": school.is_active, "state": state,
        "plan": school.plan, "plan_expires_at": _iso(school.plan_expires_at),
        "expired": school_expired(school),
        "days_left": (expiry - now).days if expiry else None,
        "is_demo": bool(school.is_demo),
        "demo_expires_at": _iso(getattr(school, "demo_expires_at", None)),
        "demo_contact_name": getattr(school, "demo_contact_name", None),
        "demo_contact_email": getattr(school, "demo_contact_email", None),
        "contact_phone": school.contact_phone, "address": school.address,
        "logo_url": school.logo_url, "primary_color": school.primary_color,
        "lead_status": getattr(school, "lead_status", None) or ("New" if school.is_demo else None),
        "lead_note": getattr(school, "lead_note", None),
        "converted_school_id": getattr(school, "converted_school_id", None),
        "suspended_at": _iso(getattr(school, "suspended_at", None)),
        "suspend_reason": getattr(school, "suspend_reason", None),
        "created_at": _iso(school.created_at),
        "students": students, "users": users,
        "admin_username": admin.username if admin else None,
        "admin_name": admin.name if admin else None,
        "access": access,
        "last_login_at": _iso(admin.last_login_at) if admin else None,
        "total_paid": str(total_paid),
        "payments_count": len(pays),
        "last_payment_at": _iso(last_payment.created_at) if last_payment else None,
        "open_tickets": (tickets_by_school or {}).get(school.id, 0),
        "limits": plan_limits(school.plan),
        "backup": _backup_status(db, school.id),
    }


def _get_school(db, school_id):
    school = db.query(School).filter(School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found.")
    return school


@router.get("/overview", summary="Super Admin dashboard counts")
def overview(current_user: User = Depends(require_super_admin),
             db: Session = Depends(get_db)):
    _platform(db)
    schools = db.query(School).all()
    now = _now()
    soon = now + timedelta(days=30)
    pays = db.query(PlatformPayment).all()
    paid_school_ids = {p.school_id for p in pays}
    real = [s for s in schools if not s.is_demo]
    demos = [s for s in schools if s.is_demo]
    return {
        "licensing_enforced": bool(settings.LICENSE_AUTH_ENABLED),
        "total_schools": len(real),
        "demo_schools": len(demos),
        "paid_schools": len([s for s in real if s.id in paid_school_ids]),
        "trial_schools": len([s for s in real
                              if s.id not in paid_school_ids and s.is_active]),
        "suspended_schools": len([s for s in real if not s.is_active]),
        "expiring_30_days": len([
            s for s in real if s.plan_expires_at
            and now <= _aware(s.plan_expires_at) <= soon]),
        "expired_schools": len([
            s for s in real if s.plan_expires_at
            and _aware(s.plan_expires_at) < now]),
        "demo_leads_new": len([
            s for s in demos
            if (getattr(s, "lead_status", None) or "New") == "New"]),
        "open_tickets": db.query(SupportTicket).filter(
            SupportTicket.status.in_(("Open", "In progress",
                                      "Waiting for school"))).count(),
        "total_students": db.query(Student).count(),
        "total_collected": str(sum(
            (Decimal(str(p.amount)) for p in pays), Decimal("0"))),
        "payments_count": len(pays),
    }


@router.get("/schools", summary="Schools list with search and filter")
def list_schools(search: str = Query("", max_length=120),
                 state: str = Query("all", max_length=30),
                 current_user: User = Depends(require_super_admin),
                 db: Session = Depends(get_db)):
    _platform(db)
    q = db.query(School)
    if search.strip():
        like = f"%{search.strip().lower()}%"
        q = q.filter(func.lower(School.name).like(like)
                     | func.lower(School.slug).like(like)
                     | func.lower(func.coalesce(
                         School.demo_contact_email, "")).like(like))
    schools = q.order_by(School.id.desc()).all()
    pays = {}
    for p in db.query(PlatformPayment).order_by(
            PlatformPayment.id.desc()).all():
        pays.setdefault(p.school_id, []).append(p)
    tickets = {}
    for sid, count in (db.query(SupportTicket.school_id, func.count())
                       .filter(SupportTicket.status.in_(
                           ("Open", "In progress", "Waiting for school")))
                       .group_by(SupportTicket.school_id).all()):
        tickets[sid] = count
    rows = [_school_row(db, s, pays, tickets) for s in schools]
    if state != "all":
        rows = [r for r in rows if r["state"] == state]
    return rows


class CreateSchool(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    plan: str = "Trial"
    admin_name: str = Field(..., min_length=2, max_length=100)
    admin_username: str = Field(..., min_length=3, max_length=120)
    admin_pin: str = Field(..., min_length=6, max_length=12)
    contact_phone: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = Field(None, max_length=500)
    plan_expires_at: Optional[datetime] = None


def _slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "school"


def _create_school_with_admin(db, payload, current_user, action):
    if payload.plan not in PLAN_TIERS:
        raise HTTPException(status_code=422, detail="Unknown plan tier.")
    if not payload.admin_pin.isdigit():
        raise HTTPException(status_code=422,
                            detail="School admin PIN must be 6 to 12 digits.")
    slug = _slugify(payload.name)
    base, n = slug, 2
    while db.query(School).filter(School.slug == slug).first():
        slug = f"{base}-{n}"
        n += 1
    school = School(name=payload.name.strip(), slug=slug, plan=payload.plan,
                    contact_phone=payload.contact_phone,
                    address=payload.address,
                    plan_expires_at=payload.plan_expires_at)
    db.add(school)
    db.flush()
    admin = User(name=payload.admin_name.strip(),
                 username=payload.admin_username.strip().lower(),
                 pin_hash=hash_pin(payload.admin_pin), must_change_pin=True,
                 role="Administrator", is_active=True, school_id=school.id)
    db.add(admin)
    _audit(db, current_user, action, school,
           f"School created with admin {admin.username} on {payload.plan} plan.")
    db.commit()
    db.refresh(school)
    return school


@router.post("/schools", status_code=status.HTTP_201_CREATED,
             summary="Create school and school admin access")
def create_school(payload: CreateSchool,
                  current_user: User = Depends(require_super_admin),
                  db: Session = Depends(get_db)):
    _platform(db)
    school = _create_school_with_admin(
        db, payload, current_user, "PLATFORM_SCHOOL_CREATED")
    return _school_row(db, school)


@router.get("/schools/{school_id}", summary="School detail")
def school_detail(school_id: int,
                  current_user: User = Depends(require_super_admin),
                  db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, school_id)
    row = _school_row(db, school)
    row["payments"] = [_payment_row(p) for p in
                       db.query(PlatformPayment)
                       .filter(PlatformPayment.school_id == school_id)
                       .order_by(PlatformPayment.id.desc()).all()]
    row["tickets"] = [_ticket_row(t, school.name) for t in
                      db.query(SupportTicket)
                      .filter(SupportTicket.school_id == school_id)
                      .order_by(SupportTicket.id.desc()).all()]
    row["audit"] = [_audit_row(a) for a in
                    db.query(AuditLog)
                    .filter(AuditLog.school_id == school_id,
                            AuditLog.module == "PLATFORM")
                    .order_by(AuditLog.id.desc()).limit(30).all()]
    return row


def _payment_row(p):
    return {"id": p.id, "school_id": p.school_id, "amount": str(p.amount),
            "method": p.method, "plan": p.plan,
            "period_start": _iso(p.period_start),
            "period_end": _iso(p.period_end), "reference": p.reference,
            "note": p.note, "recorded_by": p.recorded_by,
            "created_at": _iso(p.created_at)}


class RecordPayment(BaseModel):
    amount: Decimal = Field(..., gt=0)
    method: str = "Cash"
    plan: Optional[str] = None
    period_start: Optional[datetime] = None
    period_end: Optional[datetime] = None
    reference: Optional[str] = Field(None, max_length=120)
    note: Optional[str] = Field(None, max_length=1000)
    extend_expiry_to_period_end: bool = True


@router.post("/schools/{school_id}/payments",
             status_code=status.HTTP_201_CREATED,
             summary="Record a manual platform payment")
def record_payment(school_id: int, payload: RecordPayment,
                   current_user: User = Depends(require_super_admin),
                   db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, school_id)
    if payload.method not in PAYMENT_METHODS:
        raise HTTPException(status_code=422, detail="Unknown payment method.")
    if payload.plan and payload.plan not in PLAN_TIERS:
        raise HTTPException(status_code=422, detail="Unknown plan tier.")
    if (payload.period_start and payload.period_end
            and payload.period_end < payload.period_start):
        raise HTTPException(status_code=422,
                            detail="Period end is before period start.")
    payment = PlatformPayment(
        school_id=school.id, amount=payload.amount, method=payload.method,
        plan=payload.plan or school.plan, period_start=payload.period_start,
        period_end=payload.period_end, reference=payload.reference,
        note=payload.note, recorded_by=current_user.username)
    db.add(payment)
    if payload.plan:
        school.plan = payload.plan
    if payload.extend_expiry_to_period_end and payload.period_end:
        school.plan_expires_at = payload.period_end
    _audit(db, current_user, "PLATFORM_PAYMENT_RECORDED", school,
           f"Payment recorded by {payload.method}.", amount=payload.amount)
    db.commit()
    db.refresh(payment)
    return {"payment": _payment_row(payment), "school": _school_row(db, school)}


class ExtendExpiry(BaseModel):
    days: Optional[int] = Field(None, ge=1, le=3650)
    expires_at: Optional[datetime] = None
    plan: Optional[str] = None


@router.post("/schools/{school_id}/extend",
             summary="Extend school expiry")
def extend_expiry(school_id: int, payload: ExtendExpiry,
                  current_user: User = Depends(require_super_admin),
                  db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, school_id)
    if payload.plan and payload.plan not in PLAN_TIERS:
        raise HTTPException(status_code=422, detail="Unknown plan tier.")
    if payload.expires_at:
        school.plan_expires_at = payload.expires_at
    elif payload.days:
        base = _aware(school.plan_expires_at)
        start = base if base and base > _now() else _now()
        school.plan_expires_at = start + timedelta(days=payload.days)
    else:
        raise HTTPException(status_code=422,
                            detail="Give days or an expiry date.")
    if payload.plan:
        school.plan = payload.plan
    _audit(db, current_user, "PLATFORM_EXPIRY_EXTENDED", school,
           f"Expiry set to {_iso(school.plan_expires_at)}.")
    db.commit()
    return _school_row(db, school)


class SuspendSchool(BaseModel):
    reason: Optional[str] = Field(None, max_length=1000)


@router.post("/schools/{school_id}/suspend",
             summary="Suspend a school (explicit owner action)")
def suspend_school(school_id: int, payload: SuspendSchool,
                   current_user: User = Depends(require_super_admin),
                   db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, school_id)
    if school.id == (current_user.school_id or 1) and not school.is_demo:
        raise HTTPException(
            status_code=422,
            detail="You cannot suspend your own platform school.")
    school.is_active = False
    school.suspended_at = _now()
    school.suspend_reason = payload.reason
    _audit(db, current_user, "PLATFORM_SCHOOL_SUSPENDED", school,
           payload.reason or "Suspended by Super Admin.")
    db.commit()
    return _school_row(db, school)


@router.post("/schools/{school_id}/reactivate",
             summary="Reactivate a suspended school")
def reactivate_school(school_id: int,
                      current_user: User = Depends(require_super_admin),
                      db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, school_id)
    school.is_active = True
    school.suspended_at = None
    school.suspend_reason = None
    _audit(db, current_user, "PLATFORM_SCHOOL_REACTIVATED", school,
           "Reactivated by Super Admin.")
    db.commit()
    return _school_row(db, school)


@router.get("/demo-leads", summary="Demo registrations as leads")
def demo_leads(current_user: User = Depends(require_super_admin),
               db: Session = Depends(get_db)):
    _platform(db)
    demos = (db.query(School).filter(School.is_demo.is_(True))
             .order_by(School.id.desc()).all())
    return [_school_row(db, s) for s in demos]


class LeadUpdate(BaseModel):
    lead_status: str
    lead_note: Optional[str] = Field(None, max_length=1000)


@router.patch("/demo-leads/{school_id}", summary="Update demo lead follow-up")
def update_lead(school_id: int, payload: LeadUpdate,
                current_user: User = Depends(require_super_admin),
                db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, school_id)
    if not school.is_demo:
        raise HTTPException(status_code=422, detail="Not a demo school.")
    if payload.lead_status not in LEAD_STATUSES:
        raise HTTPException(status_code=422, detail="Unknown lead status.")
    school.lead_status = payload.lead_status
    if payload.lead_note is not None:
        school.lead_note = payload.lead_note
    _audit(db, current_user, "PLATFORM_LEAD_UPDATED", school,
           f"Lead status: {payload.lead_status}.")
    db.commit()
    return _school_row(db, school)


class ConvertDemo(CreateSchool):
    pass


@router.post("/demo-leads/{school_id}/convert",
             status_code=status.HTTP_201_CREATED,
             summary="Convert demo lead to a clean real school")
def convert_demo(school_id: int, payload: ConvertDemo,
                 current_user: User = Depends(require_super_admin),
                 db: Session = Depends(get_db)):
    _platform(db)
    demo = _get_school(db, school_id)
    if not demo.is_demo:
        raise HTTPException(status_code=422, detail="Not a demo school.")
    if getattr(demo, "converted_school_id", None):
        raise HTTPException(status_code=409,
                            detail="This demo was already converted.")
    # Plan rule: demo sample data never becomes real data. The real
    # school starts clean; the demo stays separate for reference.
    real = _create_school_with_admin(
        db, payload, current_user, "PLATFORM_DEMO_CONVERTED")
    demo.lead_status = "Converted"
    demo.converted_school_id = real.id
    _audit(db, current_user, "PLATFORM_DEMO_CONVERTED", demo,
           f"Converted to clean real school {real.name} (id {real.id}).")
    db.commit()
    return {"demo": _school_row(db, demo), "school": _school_row(db, real)}


def _ticket_row(t, school_name=None):
    return {"id": t.id, "school_id": t.school_id, "school_name": school_name,
            "title": t.title, "details": t.details, "priority": t.priority,
            "status": t.status, "resolution_note": t.resolution_note,
            "created_by": t.created_by, "created_at": _iso(t.created_at),
            "updated_at": _iso(t.updated_at),
            "resolved_at": _iso(t.resolved_at)}


@router.get("/tickets", summary="Support tickets")
def list_tickets(status_filter: str = Query("all", alias="status"),
                 current_user: User = Depends(require_super_admin),
                 db: Session = Depends(get_db)):
    _platform(db)
    q = db.query(SupportTicket)
    if status_filter != "all":
        q = q.filter(SupportTicket.status == status_filter)
    names = {s.id: s.name for s in db.query(School).all()}
    return [_ticket_row(t, names.get(t.school_id)) for t in
            q.order_by(SupportTicket.id.desc()).limit(200).all()]


class CreateTicket(BaseModel):
    school_id: int
    title: str = Field(..., min_length=3, max_length=200)
    details: Optional[str] = Field(None, max_length=2000)
    priority: str = "Normal"


@router.post("/tickets", status_code=status.HTTP_201_CREATED,
             summary="Create support ticket or note")
def create_ticket(payload: CreateTicket,
                  current_user: User = Depends(require_super_admin),
                  db: Session = Depends(get_db)):
    _platform(db)
    school = _get_school(db, payload.school_id)
    if payload.priority not in TICKET_PRIORITIES:
        raise HTTPException(status_code=422, detail="Unknown priority.")
    ticket = SupportTicket(school_id=school.id, title=payload.title.strip(),
                           details=payload.details,
                           priority=payload.priority,
                           created_by=current_user.username)
    db.add(ticket)
    _audit(db, current_user, "PLATFORM_TICKET_CREATED", school,
           payload.title.strip())
    db.commit()
    db.refresh(ticket)
    return _ticket_row(ticket, school.name)


class UpdateTicket(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    resolution_note: Optional[str] = Field(None, max_length=2000)


@router.patch("/tickets/{ticket_id}", summary="Update support ticket")
def update_ticket(ticket_id: int, payload: UpdateTicket,
                  current_user: User = Depends(require_super_admin),
                  db: Session = Depends(get_db)):
    _platform(db)
    ticket = db.query(SupportTicket).filter(
        SupportTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    if payload.status:
        if payload.status not in TICKET_STATUSES:
            raise HTTPException(status_code=422, detail="Unknown status.")
        ticket.status = payload.status
        ticket.resolved_at = _now() if payload.status in (
            "Resolved", "Closed") else None
    if payload.priority:
        if payload.priority not in TICKET_PRIORITIES:
            raise HTTPException(status_code=422, detail="Unknown priority.")
        ticket.priority = payload.priority
    if payload.resolution_note is not None:
        ticket.resolution_note = payload.resolution_note
    school = _get_school(db, ticket.school_id)
    _audit(db, current_user, "PLATFORM_TICKET_UPDATED", school,
           f"Ticket {ticket.id}: {ticket.status}.")
    db.commit()
    return _ticket_row(ticket, school.name)


def _audit_row(a):
    return {"id": a.id, "school_id": a.school_id, "username": a.username,
            "action": a.action, "details": a.details,
            "amount": str(a.amount) if a.amount is not None else None,
            "created_at": _iso(a.created_at)}


@router.get("/audit", summary="Platform audit log")
def audit_log(limit: int = Query(100, ge=1, le=500),
              current_user: User = Depends(require_super_admin),
              db: Session = Depends(get_db)):
    _platform(db)
    rows = (db.query(AuditLog).filter(AuditLog.module == "PLATFORM")
            .order_by(AuditLog.id.desc()).limit(limit).all())
    names = {s.id: s.name for s in db.query(School).all()}
    out = []
    for a in rows:
        row = _audit_row(a)
        row["school_name"] = names.get(a.school_id)
        out.append(row)
    return out
