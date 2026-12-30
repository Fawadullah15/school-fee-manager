"""Phase 3: multi-school management + licensing screen data.

- Super-admin manages schools and their admins.
- Normal users only ever see their own school.
- First super-admin is claimed once by an existing Administrator via
  POST /schools/bootstrap-super-admin (no default credentials).
- Plan enforcement stays OFF unless LICENSE_AUTH_ENABLED=true.
"""
import re
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (
    get_current_user,
    require_admin,
    require_super_admin,
)
from backend.app.core.config import settings
from backend.app.core.security import hash_pin
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.school import PLAN_TIERS, School
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.plan_service import PLANS, plan_limits, school_expired

router = APIRouter()


class SchoolCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    slug: Optional[str] = Field(None, max_length=80)
    plan: str = Field("Trial")
    admin_name: Optional[str] = None
    admin_username: Optional[str] = None
    admin_pin: Optional[str] = None


class SchoolUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=200)
    is_active: Optional[bool] = None
    plan: Optional[str] = None
    plan_expires_at: Optional[datetime] = None
    logo_url: Optional[str] = Field(
        None, max_length=500,
        pattern=r"^(https?://[^\s]*|/[^/\s][^\s]*|/)$|^data:image/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$")
    primary_color: Optional[str] = Field(None, pattern=r"^#[0-9a-fA-F]{6}$")
    contact_phone: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = Field(None, max_length=500)


def _slugify(text):
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "school"


def _serialize(db, school):
    students = db.query(Student).filter(Student.school_id == school.id).count()
    users = db.query(User).filter(User.school_id == school.id).count()
    limits = plan_limits(school.plan)
    return {
        "id": school.id,
        "name": school.name,
        "slug": school.slug,
        "is_active": school.is_active,
        "plan": school.plan,
        "plan_expires_at": (
            school.plan_expires_at.isoformat() if school.plan_expires_at else None
        ),
        "expired": school_expired(school),
        "is_demo": bool(getattr(school, "is_demo", False)),
        "demo_expires_at": (
            school.demo_expires_at.isoformat()
            if getattr(school, "demo_expires_at", None) else None
        ),
        "logo_url": school.logo_url,
        "primary_color": school.primary_color,
        "contact_phone": school.contact_phone,
        "address": school.address,
        "usage": {"students": students, "users": users},
        "limits": limits,
        "licensing_enforced": bool(settings.LICENSE_AUTH_ENABLED),
    }


@router.get("/plans", summary="Plan tiers (no prices; pricing is a later decision)")
def list_plans(current_user: User = Depends(get_current_user)):
    return {
        "licensing_enforced": bool(settings.LICENSE_AUTH_ENABLED),
        "plans": [
            {"name": name, **limits} for name, limits in PLANS.items()
        ],
    }


@router.get("", summary="List schools (super-admin: all; others: own school)")
def list_schools(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if getattr(current_user, "is_super_admin", False):
        # Platform view (school management only): usage counts span
        # schools. Core endpoints never get this unfiltered session.
        db.info.pop("tenant_school_id", None)
        schools = db.query(School).order_by(School.id).all()
    else:
        schools = (
            db.query(School)
            .filter(School.id == (current_user.school_id or 1))
            .all()
        )
    return [_serialize(db, s) for s in schools]


@router.get("/current", summary="Current school + plan/usage (licensing screen)")
def current_school(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    school_id = active_tenant(db) or current_user.school_id or 1
    school = db.query(School).filter(School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found.")
    data = _serialize(db, school)
    data["is_super_admin"] = bool(getattr(current_user, "is_super_admin", False))
    data["current_role"] = current_user.role
    return data


@router.post(
    "/bootstrap-super-admin",
    summary="Claim platform super-admin (once, by an Administrator)",
)
def bootstrap_super_admin(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    # Platform view for this check: clear tenant filter on users.
    db.info.pop("tenant_school_id", None)
    # Atomic claim: one UPDATE that only lands while no super-admin
    # exists (the partial unique index in migration 019 is the
    # database-level backstop), so two simultaneous claims cannot
    # both win.
    from sqlalchemy import exists, update
    from sqlalchemy.exc import IntegrityError
    stmt = (update(User)
            .where(User.id == current_user.id,
                   ~exists().where(User.is_super_admin.is_(True)))
            .values(is_super_admin=True))
    try:
        result = db.execute(stmt)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A super administrator already exists.",
        )
    if result.rowcount != 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A super administrator already exists.",
        )
    return {"is_super_admin": True, "username": current_user.username}


@router.post("", status_code=status.HTTP_201_CREATED,
             summary="Create a school (super-admin)")
def create_school(
    payload: SchoolCreate,
    current_user: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    # Platform view: creating a school + its first admin writes rows
    # for the NEW school, outside the super-admin's own tenant.
    db.info.pop("tenant_school_id", None)
    if payload.plan not in PLAN_TIERS:
        raise HTTPException(status_code=422, detail="Unknown plan tier.")
    slug = _slugify(payload.slug or payload.name)
    if db.query(School).filter(School.slug == slug).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A school with this slug already exists.",
        )
    school = School(name=payload.name.strip(), slug=slug, plan=payload.plan)
    db.add(school)
    db.flush()

    admin_created = None
    if payload.admin_username:
        if (not payload.admin_pin or not payload.admin_pin.isdigit()
                or not (6 <= len(payload.admin_pin) <= 12)):
            db.rollback()
            raise HTTPException(
                status_code=422,
                detail="School admin PIN must be 6 to 12 digits.",
            )
        admin_username = payload.admin_username.strip().lower()
        # Usernames are unique per school: only this (new) school's
        # usernames can collide, other schools may reuse the name.
        if db.query(User).filter(
            User.username == admin_username,
            User.school_id == school.id,
        ).first():
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="That username is already taken in this school.",
            )
        admin = User(
            name=payload.admin_name or "School Administrator",
            username=admin_username,
            pin_hash=hash_pin(payload.admin_pin),
            must_change_pin=True,
            role="Administrator",
            is_active=True,
            school_id=school.id,
        )
        db.add(admin)
        admin_created = admin_username
    db.commit()
    db.refresh(school)
    data = _serialize(db, school)
    data["admin_username"] = admin_created
    return data


@router.patch("/{school_id}", summary="Update school / plan / branding")
def update_school(
    school_id: int,
    payload: SchoolUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_super = bool(getattr(current_user, "is_super_admin", False))
    if is_super:
        db.info.pop("tenant_school_id", None)  # platform view, see list
    own = (current_user.school_id or 1) == school_id
    if not is_super and not (own and current_user.role in ("Administrator", "Admin")):
        raise HTTPException(status_code=403, detail="Not allowed for this school.")
    school = db.query(School).filter(School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="School not found.")
    updates = payload.model_dump(exclude_unset=True)
    if not is_super:
        # School admins may edit branding/contact only, never plan/status.
        updates = {
            k: v for k, v in updates.items()
            if k in ("name", "logo_url", "primary_color", "contact_phone", "address")
        }
    if "plan" in updates and updates["plan"] not in PLAN_TIERS:
        raise HTTPException(status_code=422, detail="Unknown plan tier.")
    for key, value in updates.items():
        setattr(school, key, value)
    db.commit()
    db.refresh(school)
    return _serialize(db, school)
