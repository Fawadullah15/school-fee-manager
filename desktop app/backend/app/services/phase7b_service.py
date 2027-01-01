"""Phase 7B service: customization, website CMS, admissions, enquiries.

Tenant rules
------------
* Admin paths resolve the caller's school via ``school_id_for`` and filter
  every query by it explicitly (cross-school rows -> 404).
* Public paths resolve the school by slug only, require it active, and
  expose only published website content. Admission submission is
  slug-scoped, honeypot-guarded and rate-limited (in-process window plus
  a per-phone database count); it never returns other applicants' data.
"""
import io
import json
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.db.tenancy import active_tenant
from backend.app.models.phase7b import (
    DEFAULT_OFF_MODULES, TOGGLEABLE_MODULES, AdmissionApplication,
    CustomFieldDefinition,
    CustomFieldValue, Enquiry, EnquiryFollowUp, ModuleToggle,
    ReportLayoutSetting, ThemeSetting, WebsiteProfile, WebsiteSection,
)
from backend.app.models.school import School
from backend.app.models.student import Student

# Basic public-submit rate limit: N submissions per (slug, ip) per window.
RATE_LIMIT_MAX = 10
RATE_LIMIT_WINDOW_SECONDS = 3600
PHONE_LIMIT_MAX = 5  # per guardian phone per school per window (DB count)
_hits = defaultdict(deque)


def school_id_for(db: Session, user) -> int:
    tenant = active_tenant(db)
    if tenant is not None:
        return int(tenant)
    return int(getattr(user, "school_id", None) or 1)


def _404(what):
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"{what} not found.")


def _422(detail):
    raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=detail)


def _409(detail):
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def _iso(v):
    return v.isoformat() if v else None


def _school(db, school_id) -> Optional[School]:
    return db.query(School).filter(School.id == school_id).first()


# ---------------------------------------------------------------------------
# Theme / report layout / modules (singleton-per-school storage)
# ---------------------------------------------------------------------------

def _singleton(db, model, school_id):
    row = db.query(model).filter(model.school_id == school_id).first()
    if row is None:
        row = model(school_id=school_id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def theme_dict(row):
    result = {k: getattr(row, k) for k in (
        "primary_color", "secondary_color", "accent_color",
        "background_color", "text_color", "font_family", "logo_url",
        "dark_mode_default", "school_id")}
    try:
        tokens = json.loads(row.tokens_json or "{}")
    except (ValueError, TypeError):
        tokens = {}
    result["tokens"] = tokens if isinstance(tokens, dict) else {}
    return result


def get_theme(db, school_id):
    from backend.app.core.cache import cache, school_key
    key = school_key(school_id, "theme")
    cached = cache.get(key)
    if cached is not None:
        return dict(cached)
    result = theme_dict(_singleton(db, ThemeSetting, school_id))
    cache.set(key, dict(result), ttl=60.0)
    return result


def update_theme(db, school_id, data: dict):
    row = _singleton(db, ThemeSetting, school_id)
    for k, v in data.items():
        if v is None:
            continue
        if k == "tokens":
            # Extended whole-site tokens persist in tokens_json; validate
            # so a token can never break out of a CSS custom property.
            if not isinstance(v, dict) or len(v) > 64:
                _422("Theme tokens must be an object of at most 64 entries.")
            for tkey, tval in v.items():
                if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", str(tkey)):
                    _422(f"Invalid theme token name '{tkey}'.")
                if isinstance(tval, bool) or isinstance(tval, (int, float)):
                    continue
                if not isinstance(tval, str) or len(tval) > 100 or \
                        re.search(r"[;{}<>]|url\s*\(|expression\s*\(", tval, re.I):
                    _422(f"Invalid value for theme token '{tkey}'.")
            row.tokens_json = json.dumps(v)
        elif k == "logo_url" and isinstance(v, str) and v.startswith("data:"):
            from backend.app.services.school_profile_service import (
                SchoolProfileService)
            SchoolProfileService._validate_logo(v)
            row.logo_url = v
        else:
            setattr(row, k, v)
    db.commit(); db.refresh(row)
    from backend.app.core.cache import cache, school_key
    cache.invalidate(school_key(school_id, "theme"))
    return theme_dict(row)


def report_layout_dict(row):
    try:
        options = json.loads(row.options_json or "{}")
    except ValueError:
        options = {}
    return {"layout": row.layout, "paper_size": row.paper_size,
            "orientation": row.orientation, "show_logo": row.show_logo,
            "show_school_address": row.show_school_address,
            "show_signature": row.show_signature,
            "header_text": row.header_text, "footer_text": row.footer_text,
            "options": options, "school_id": row.school_id}


def get_report_layout(db, school_id):
    return report_layout_dict(_singleton(db, ReportLayoutSetting, school_id))


def update_report_layout(db, school_id, data: dict):
    row = _singleton(db, ReportLayoutSetting, school_id)
    for k, v in data.items():
        if v is None:
            continue
        if k == "options":
            row.options_json = json.dumps(v)
        else:
            setattr(row, k, v)
    db.commit(); db.refresh(row)
    return report_layout_dict(row)


def get_modules(db, school_id) -> dict:
    rows = db.query(ModuleToggle).filter(
        ModuleToggle.school_id == school_id).all()
    state = {m: m not in DEFAULT_OFF_MODULES for m in TOGGLEABLE_MODULES}
    for r in rows:
        if r.module_key in state:
            state[r.module_key] = bool(r.is_enabled)
    return state


def update_modules(db, school_id, modules: dict) -> dict:
    unknown = [m for m in modules if m not in TOGGLEABLE_MODULES]
    if unknown:
        _422(f"Unknown or non-toggleable module(s): {', '.join(sorted(unknown))}. "
             f"Toggleable: {', '.join(TOGGLEABLE_MODULES)}.")
    for key, enabled in modules.items():
        row = db.query(ModuleToggle).filter(
            ModuleToggle.school_id == school_id,
            ModuleToggle.module_key == key).first()
        if row is None:
            row = ModuleToggle(school_id=school_id, module_key=key)
            db.add(row)
        row.is_enabled = bool(enabled)
    db.commit()
    return get_modules(db, school_id)


def check_module(db, school_id, module: str) -> dict:
    if module not in TOGGLEABLE_MODULES:
        _422(f"Unknown module '{module}'.")
    return {"module": module,
            "enabled": get_modules(db, school_id)[module],
            "school_id": school_id}


def module_enabled(db, school_id, module) -> bool:
    return get_modules(db, school_id).get(module, True)


# ---------------------------------------------------------------------------
# Website CMS (admin) + public page
# ---------------------------------------------------------------------------

def profile_dict(db, row):
    school = _school(db, row.school_id)
    return {"is_published": row.is_published, "tagline": row.tagline,
            "about_text": row.about_text, "contact_email": row.contact_email,
            "contact_phone": row.contact_phone, "address": row.address,
            "admissions_open": row.admissions_open,
            "admissions_note": row.admissions_note,
            "school_id": row.school_id,
            "school_slug": school.slug if school else None}


def get_website_profile(db, school_id):
    return profile_dict(db, _singleton(db, WebsiteProfile, school_id))


def update_website_profile(db, school_id, data: dict):
    row = _singleton(db, WebsiteProfile, school_id)
    for k, v in data.items():
        if v is not None:
            setattr(row, k, v)
    db.commit(); db.refresh(row)
    return profile_dict(db, row)


def section_dict(s):
    return {"id": s.id, "section_type": s.section_type, "title": s.title,
            "subtitle": s.subtitle, "body": s.body, "image_url": s.image_url,
            "sort_order": s.sort_order, "is_published": s.is_published,
            "school_id": s.school_id}


def list_sections(db, school_id):
    rows = (db.query(WebsiteSection)
            .filter(WebsiteSection.school_id == school_id)
            .order_by(WebsiteSection.sort_order, WebsiteSection.id).all())
    return [section_dict(s) for s in rows]


def _get_section(db, school_id, section_id):
    row = db.query(WebsiteSection).filter(
        WebsiteSection.id == section_id,
        WebsiteSection.school_id == school_id).first()
    if row is None:
        _404("Website section")
    return row


def create_section(db, school_id, data: dict):
    row = WebsiteSection(school_id=school_id, **data)
    db.add(row); db.commit(); db.refresh(row)
    return section_dict(row)


def update_section(db, school_id, section_id, data: dict):
    row = _get_section(db, school_id, section_id)
    for k, v in data.items():
        if v is not None:
            setattr(row, k, v)
    db.commit(); db.refresh(row)
    return section_dict(row)


def delete_section(db, school_id, section_id):
    row = _get_section(db, school_id, section_id)
    db.delete(row); db.commit()
    return {"deleted": True, "id": section_id}


def public_school_page(db, slug: str) -> dict:
    """Published-only public page for one school, resolved by slug.

    Unpublished profile, inactive school or unknown slug all 404 the same
    way, so existence of a draft site is not leaked.
    """
    school = db.query(School).filter(School.slug == slug).first()
    if school is None or not school.is_active:
        _404("School page")
    profile = db.query(WebsiteProfile).filter(
        WebsiteProfile.school_id == school.id).first()
    if profile is None or not profile.is_published:
        _404("School page")
    sections = (db.query(WebsiteSection)
                .filter(WebsiteSection.school_id == school.id,
                        WebsiteSection.is_published.is_(True))
                .order_by(WebsiteSection.sort_order, WebsiteSection.id).all())
    return {
        "school": {"name": school.name, "slug": school.slug,
                   "logo_url": school.logo_url,
                   "primary_color": school.primary_color},
        "profile": {k: profile_dict(db, profile)[k] for k in (
            "tagline", "about_text", "contact_email", "contact_phone",
            "address", "admissions_open", "admissions_note")},
        "theme": {k: get_theme(db, school.id)[k] for k in (
            "primary_color", "secondary_color", "accent_color",
            "background_color", "text_color", "font_family", "logo_url")},
        "sections": [{k: section_dict(s)[k] for k in (
            "id", "section_type", "title", "subtitle", "body",
            "image_url", "sort_order")} for s in sections],
    }


# ---------------------------------------------------------------------------
# Custom fields (definitions + values on student)
# ---------------------------------------------------------------------------

def field_dict(f):
    try:
        options = json.loads(f.options_json or "[]")
    except ValueError:
        options = []
    return {"id": f.id, "field_key": f.field_key, "label": f.label,
            "field_type": f.field_type, "options": options,
            "is_required": f.is_required, "is_active": f.is_active,
            "sort_order": f.sort_order, "help_text": f.help_text,
            "school_id": f.school_id}


def list_custom_fields(db, school_id, active_only=False):
    q = db.query(CustomFieldDefinition).filter(
        CustomFieldDefinition.school_id == school_id)
    if active_only:
        q = q.filter(CustomFieldDefinition.is_active.is_(True))
    rows = q.order_by(CustomFieldDefinition.sort_order,
                      CustomFieldDefinition.id).all()
    return [field_dict(f) for f in rows]


def _get_field(db, school_id, field_id):
    row = db.query(CustomFieldDefinition).filter(
        CustomFieldDefinition.id == field_id,
        CustomFieldDefinition.school_id == school_id).first()
    if row is None:
        _404("Custom field")
    return row


def create_custom_field(db, school_id, data: dict):
    options = data.pop("options", []) or []
    if data.get("field_type") == "select" and not options:
        _422("A select field needs at least one option.")
    exists = db.query(CustomFieldDefinition).filter(
        CustomFieldDefinition.school_id == school_id,
        CustomFieldDefinition.field_key == data["field_key"]).first()
    if exists:
        _409(f"A custom field with key '{data['field_key']}' already exists.")
    row = CustomFieldDefinition(school_id=school_id,
                                options_json=json.dumps(options), **data)
    db.add(row); db.commit(); db.refresh(row)
    return field_dict(row)


def update_custom_field(db, school_id, field_id, data: dict):
    row = _get_field(db, school_id, field_id)
    for k, v in data.items():
        if v is None:
            continue
        if k == "options":
            if row.field_type == "select" and not v:
                _422("A select field needs at least one option.")
            row.options_json = json.dumps(v)
        else:
            setattr(row, k, v)
    db.commit(); db.refresh(row)
    return field_dict(row)


def delete_custom_field(db, school_id, field_id):
    row = _get_field(db, school_id, field_id)
    db.query(CustomFieldValue).filter(
        CustomFieldValue.school_id == school_id,
        CustomFieldValue.definition_id == row.id).delete()
    db.delete(row); db.commit()
    return {"deleted": True, "id": field_id}


def _get_student(db, school_id, student_id):
    row = db.query(Student).filter(Student.id == student_id,
                                   Student.school_id == school_id).first()
    if row is None:
        _404("Student")
    return row


def _validate_value(field, value) -> Optional[str]:
    """Return the stored text form, or raise 422. None clears."""
    if value is None or value == "":
        if field.is_required:
            _422(f"'{field.label}' is required.")
        return None
    t = field.field_type
    if t == "number":
        try:
            return str(float(value))
        except (TypeError, ValueError):
            _422(f"'{field.label}' must be a number.")
    if t == "boolean":
        if isinstance(value, bool):
            return "true" if value else "false"
        if str(value).lower() in ("true", "false"):
            return str(value).lower()
        _422(f"'{field.label}' must be true or false.")
    if t == "date":
        try:
            date.fromisoformat(str(value))
        except ValueError:
            _422(f"'{field.label}' must be a date (YYYY-MM-DD).")
        return str(value)
    if t == "select":
        options = json.loads(field.options_json or "[]")
        if str(value) not in options:
            _422(f"'{field.label}' must be one of: {', '.join(options)}.")
        return str(value)
    return str(value)[:5000]


def get_student_custom_values(db, school_id, student_id) -> dict:
    _get_student(db, school_id, student_id)
    fields = db.query(CustomFieldDefinition).filter(
        CustomFieldDefinition.school_id == school_id).all()
    values = {v.definition_id: v.value for v in db.query(CustomFieldValue)
              .filter(CustomFieldValue.school_id == school_id,
                      CustomFieldValue.student_id == student_id).all()}
    return {"student_id": student_id, "school_id": school_id,
            "values": {f.field_key: values.get(f.id) for f in fields},
            "fields": [field_dict(f) for f in fields]}


def set_student_custom_values(db, school_id, student_id, values: dict) -> dict:
    _get_student(db, school_id, student_id)
    fields = {f.field_key: f for f in db.query(CustomFieldDefinition).filter(
        CustomFieldDefinition.school_id == school_id).all()}
    unknown = [k for k in values if k not in fields]
    if unknown:
        _422(f"Unknown custom field(s): {', '.join(sorted(unknown))}.")
    # Validate everything before writing anything.
    prepared = {k: _validate_value(fields[k], v) for k, v in values.items()}
    for key, stored in prepared.items():
        field = fields[key]
        row = db.query(CustomFieldValue).filter(
            CustomFieldValue.school_id == school_id,
            CustomFieldValue.definition_id == field.id,
            CustomFieldValue.student_id == student_id).first()
        if stored is None:
            if row:
                db.delete(row)
        elif row:
            row.value = stored
        else:
            db.add(CustomFieldValue(school_id=school_id,
                                    definition_id=field.id,
                                    student_id=student_id, value=stored))
    db.commit()
    return get_student_custom_values(db, school_id, student_id)


# ---------------------------------------------------------------------------
# Online admissions
# ---------------------------------------------------------------------------

def admission_dict(a):
    return {"id": a.id, "reference_code": a.reference_code,
            "child_first_name": a.child_first_name,
            "child_last_name": a.child_last_name or "",
            "date_of_birth": a.date_of_birth, "gender": a.gender,
            "class_applying_for": a.class_applying_for,
            "previous_school": a.previous_school,
            "guardian_name": a.guardian_name,
            "guardian_phone": a.guardian_phone,
            "guardian_email": a.guardian_email, "address": a.address,
            "message": a.message, "status": a.status,
            "review_note": a.review_note,
            "converted_student_id": a.converted_student_id,
            "enquiry_id": a.enquiry_id, "school_id": a.school_id,
            "created_at": _iso(a.created_at)}


def _rate_limited(slug, ip) -> bool:
    now = time.time()
    bucket = _hits[(slug, ip or "unknown")]
    while bucket and bucket[0] <= now - RATE_LIMIT_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_MAX:
        return True
    bucket.append(now)
    return False


def _new_reference(db, school_id):
    for _ in range(20):
        code = f"ADM-{school_id}-{secrets.token_hex(3).upper()}"
        if not db.query(AdmissionApplication).filter(
                AdmissionApplication.reference_code == code).first():
            return code
    _409("Could not allocate an application reference. Please retry.")


def public_submit_admission(db, slug: str, data: dict, ip=None) -> dict:
    school = db.query(School).filter(School.slug == slug).first()
    if school is None or not school.is_active:
        _404("School")
    profile = db.query(WebsiteProfile).filter(
        WebsiteProfile.school_id == school.id).first()
    if profile is None or not profile.is_published or not profile.admissions_open:
        _409("Online admissions are not open for this school right now.")
    if not module_enabled(db, school.id, "admissions"):
        _409("Online admissions are not open for this school right now.")
    # Honeypot: silently accept-and-drop so bots learn nothing.
    if (data.pop("website", None) or "").strip():
        return {"received": True,
                "message": "Thank you. Your application has been received.",
                "reference_code": None}
    if _rate_limited(slug, ip):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail="Too many applications from this "
                                   "connection. Please try again later.")
    from datetime import timedelta
    since = datetime.now(timezone.utc) - timedelta(
        seconds=RATE_LIMIT_WINDOW_SECONDS)
    recent = db.query(AdmissionApplication).filter(
        AdmissionApplication.school_id == school.id,
        AdmissionApplication.guardian_phone == data["guardian_phone"],
        AdmissionApplication.created_at >= since.replace(tzinfo=None)).count()
    if recent >= PHONE_LIMIT_MAX:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail="Several applications were already "
                                   "received for this phone number. Please "
                                   "contact the school office.")
    row = AdmissionApplication(school_id=school.id,
                               reference_code=_new_reference(db, school.id),
                               status="Submitted", source_ip=ip, **data)
    db.add(row); db.commit(); db.refresh(row)
    from backend.app.services import role_flow_service as _rf
    _rf.safe(_rf.on_public_admission, db, school.id, row)
    return {"received": True,
            "message": "Thank you. Your application has been received. "
                       "Please keep your reference code.",
            "reference_code": row.reference_code, "school_slug": slug}


def list_admissions(db, school_id, status_filter=None, search=None):
    q = db.query(AdmissionApplication).filter(
        AdmissionApplication.school_id == school_id)
    if status_filter:
        q = q.filter(AdmissionApplication.status == status_filter)
    if search:
        like = f"%{search}%"
        q = q.filter(
            (AdmissionApplication.child_first_name.ilike(like)) |
            (AdmissionApplication.guardian_name.ilike(like)) |
            (AdmissionApplication.guardian_phone.ilike(like)) |
            (AdmissionApplication.reference_code.ilike(like)))
    rows = q.order_by(AdmissionApplication.id.desc()).all()
    return [admission_dict(a) for a in rows]


def _get_admission(db, school_id, admission_id):
    row = db.query(AdmissionApplication).filter(
        AdmissionApplication.id == admission_id,
        AdmissionApplication.school_id == school_id).first()
    if row is None:
        _404("Admission application")
    return row


def get_admission(db, school_id, admission_id):
    return admission_dict(_get_admission(db, school_id, admission_id))


def review_admission(db, school_id, admission_id, user, data: dict):
    row = _get_admission(db, school_id, admission_id)
    if row.status == "Converted":
        _409("This application has already been converted to a student.")
    row.status = data["status"]
    if data.get("review_note") is not None:
        row.review_note = data["review_note"]
    row.reviewed_by_user_id = getattr(user, "id", None)
    row.reviewed_at = datetime.now(timezone.utc)
    db.commit(); db.refresh(row)
    return admission_dict(row)


def convert_admission(db, school_id, admission_id, data: dict) -> dict:
    row = _get_admission(db, school_id, admission_id)
    if row.converted_student_id:
        student = db.query(Student).filter(
            Student.id == row.converted_student_id,
            Student.school_id == school_id).first()
        return {"admission": admission_dict(row), "already_converted": True,
                "student_id": student.id if student else None,
                "student_code": student.student_id if student else None}
    if row.status not in ("Approved", "Waitlisted", "UnderReview", "Submitted"):
        _409(f"A {row.status} application cannot be converted.")
    code = f"ADM-{row.id:05d}"
    if db.query(Student).filter(Student.student_id == code).first():
        code = f"ADM-{row.id:05d}-{secrets.token_hex(2).upper()}"
    student = Student(
        school_id=school_id, student_id=code,
        first_name=row.child_first_name, last_name=row.child_last_name or "",
        father_name=row.guardian_name, guardian_phone=row.guardian_phone,
        class_name=row.class_applying_for, section=data.get("section"),
        admission_date=data.get("admission_date") or date.today().isoformat(),
        monthly_fee=float(data.get("monthly_fee") or 0), discount=0,
        status="Active", gender=row.gender,
        date_of_birth=row.date_of_birth, address=row.address,
        remarks=f"Online admission {row.reference_code}")
    db.add(student); db.flush()
    row.status = "Converted"
    row.converted_student_id = student.id
    db.commit(); db.refresh(row); db.refresh(student)
    # Role separation R4: auto credentials + welcome notice + first
    # voucher hook. Best-effort: conversion itself already committed.
    from backend.app.services import role_flow_service as _flow
    chain = _flow.safe(_flow.on_admission_converted, db, school_id,
                       student.id, student.admission_date) or {}
    return {"admission": admission_dict(row), "already_converted": False,
            "student_id": student.id, "student_code": student.student_id,
            **chain}


def admission_letter_pdf(db, school_id, admission_id, lang="en") -> bytes:
    row = _get_admission(db, school_id, admission_id)
    if row.status not in ("Approved", "Converted"):
        _409("An admission letter can only be issued for an approved "
             "application.")
    school = _school(db, school_id)
    school_name = school.name if school else "School"
    child = f"{row.child_first_name} {row.child_last_name or ''}".strip()
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)

    def esc(t):
        return (str(t or "").replace("&", "&amp;").replace("<", "&lt;")
                .replace(">", "&gt;"))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=20 * mm,
                            bottomMargin=20 * mm, leftMargin=20 * mm,
                            rightMargin=20 * mm,
                            title=f"Admission Letter {row.reference_code}")
    styles = getSampleStyleSheet()
    centre = ParagraphStyle("c", parent=styles["Title"], alignment=1)
    body = ParagraphStyle("b", parent=styles["BodyText"], leading=18)
    if lang == "ur":
        # System letter text in Urdu; names/class/school unchanged.
        plain = lambda t: str(t or "").replace("<", "").replace(">", "")
        story = [
            pdf_i18n.paragraph(school_name, centre, lang),
            pdf_i18n.paragraph("Admission Offer Letter", centre, lang),
            Spacer(1, 8 * mm),
            pdf_i18n.paragraph(
                f"{pdf_i18n.translate_label('Reference', lang)}: "
                f"{plain(row.reference_code)} | "
                f"{pdf_i18n.translate_label('Date', lang)}: "
                f"{date.today().isoformat()}", body, lang),
            Spacer(1, 4 * mm),
            pdf_i18n.paragraph(f"محترم {plain(row.guardian_name)}،",
                               body, lang),
            Spacer(1, 3 * mm),
            pdf_i18n.paragraph(
                f"ہمیں خوشی ہے کہ {plain(child)} کو {plain(school_name)} "
                f"میں {plain(row.class_applying_for)} میں داخلے کی "
                f"پیشکش کی جاتی ہے۔ براہ کرم داخلہ مکمل کرنے کے لیے یہ "
                f"خط اور بچے کے دستاویزات لے کر اسکول دفتر تشریف لائیں۔",
                body, lang),
            Spacer(1, 6 * mm),
            pdf_i18n.paragraph("Principal", body, lang),
            pdf_i18n.paragraph(
                school_name,
                ParagraphStyle("br", parent=body, alignment=2), lang,
                align=2)]
        doc.build(story)
        return buf.getvalue()
    school_flow = lambda style: (
        pdf_i18n.paragraph(school_name, style, lang)
        if pdf_i18n.has_arabic(school_name)
        else Paragraph(esc(school_name), style))
    story = [school_flow(centre),
             Paragraph("Admission Offer Letter", centre), Spacer(1, 8 * mm),
             Paragraph(f"Reference: {esc(row.reference_code)} &nbsp;|&nbsp; "
                       f"Date: {date.today().isoformat()}", body),
             Spacer(1, 4 * mm),
             Paragraph(f"Dear {esc(row.guardian_name)},", body),
             Spacer(1, 3 * mm),
             Paragraph(
                 f"We are pleased to offer <b>{esc(child)}</b> a place in "
                 f"<b>{esc(row.class_applying_for)}</b> at "
                 f"{esc(school_name)}. Please visit the school office with "
                 f"this letter and the child's documents to complete "
                 f"enrolment.", body),
             Spacer(1, 6 * mm),
             Paragraph("Principal", body),
             school_flow(body)]
    doc.build(story)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Enquiry CRM
# ---------------------------------------------------------------------------

def enquiry_dict(e):
    return {"id": e.id, "parent_name": e.parent_name, "phone": e.phone,
            "email": e.email, "child_name": e.child_name,
            "class_interested": e.class_interested, "source": e.source,
            "stage": e.stage, "notes": e.notes,
            "next_follow_up_date": e.next_follow_up_date,
            "lost_reason": e.lost_reason,
            "converted_admission_id": e.converted_admission_id,
            "school_id": e.school_id, "created_at": _iso(e.created_at)}


def list_enquiries(db, school_id, stage=None, search=None, due_before=None):
    q = db.query(Enquiry).filter(Enquiry.school_id == school_id)
    if stage:
        q = q.filter(Enquiry.stage == stage)
    if due_before:
        q = q.filter(Enquiry.next_follow_up_date.isnot(None),
                     Enquiry.next_follow_up_date <= due_before)
    if search:
        like = f"%{search}%"
        q = q.filter((Enquiry.parent_name.ilike(like)) |
                     (Enquiry.phone.ilike(like)) |
                     (Enquiry.child_name.ilike(like)))
    return [enquiry_dict(e) for e in q.order_by(Enquiry.id.desc()).all()]


def enquiry_pipeline(db, school_id) -> dict:
    rows = db.query(Enquiry).filter(Enquiry.school_id == school_id).all()
    counts = {}
    for e in rows:
        counts[e.stage] = counts.get(e.stage, 0) + 1
    from backend.app.models.phase7b import ENQUIRY_STAGES
    return {"school_id": school_id, "total": len(rows),
            "stages": [{"stage": s, "count": counts.get(s, 0)}
                       for s in ENQUIRY_STAGES]}


def _get_enquiry(db, school_id, enquiry_id):
    row = db.query(Enquiry).filter(Enquiry.id == enquiry_id,
                                   Enquiry.school_id == school_id).first()
    if row is None:
        _404("Enquiry")
    return row


def create_enquiry(db, school_id, data: dict):
    row = Enquiry(school_id=school_id, **data)
    db.add(row); db.commit(); db.refresh(row)
    from backend.app.services import role_flow_service as _rf
    _rf.safe(_rf.on_enquiry_created, db, school_id, row)
    return enquiry_dict(row)


def get_enquiry(db, school_id, enquiry_id):
    return enquiry_dict(_get_enquiry(db, school_id, enquiry_id))


def update_enquiry(db, school_id, enquiry_id, data: dict):
    row = _get_enquiry(db, school_id, enquiry_id)
    for k, v in data.items():
        if v is not None:
            setattr(row, k, v)
    db.commit(); db.refresh(row)
    return enquiry_dict(row)


def delete_enquiry(db, school_id, enquiry_id):
    row = _get_enquiry(db, school_id, enquiry_id)
    db.query(EnquiryFollowUp).filter(
        EnquiryFollowUp.school_id == school_id,
        EnquiryFollowUp.enquiry_id == row.id).delete()
    db.delete(row); db.commit()
    return {"deleted": True, "id": enquiry_id}


def add_follow_up(db, school_id, enquiry_id, user, data: dict):
    enquiry = _get_enquiry(db, school_id, enquiry_id)
    row = EnquiryFollowUp(school_id=school_id, enquiry_id=enquiry.id,
                          note=data["note"],
                          follow_up_date=data.get("follow_up_date"),
                          created_by_user_id=getattr(user, "id", None))
    db.add(row)
    if data.get("follow_up_date"):
        enquiry.next_follow_up_date = data["follow_up_date"]
    if data.get("stage"):
        enquiry.stage = data["stage"]
    db.commit(); db.refresh(row)
    return {"id": row.id, "enquiry_id": row.enquiry_id, "note": row.note,
            "follow_up_date": row.follow_up_date, "school_id": row.school_id,
            "created_at": _iso(row.created_at)}


def list_follow_ups(db, school_id, enquiry_id):
    _get_enquiry(db, school_id, enquiry_id)
    rows = (db.query(EnquiryFollowUp)
            .filter(EnquiryFollowUp.school_id == school_id,
                    EnquiryFollowUp.enquiry_id == enquiry_id)
            .order_by(EnquiryFollowUp.id.desc()).all())
    return [{"id": r.id, "enquiry_id": r.enquiry_id, "note": r.note,
             "follow_up_date": r.follow_up_date, "school_id": r.school_id,
             "created_at": _iso(r.created_at)} for r in rows]


def convert_enquiry(db, school_id, enquiry_id) -> dict:
    """Convert an enquiry into an admission application (idempotent)."""
    enquiry = _get_enquiry(db, school_id, enquiry_id)
    if enquiry.converted_admission_id:
        existing = db.query(AdmissionApplication).filter(
            AdmissionApplication.id == enquiry.converted_admission_id,
            AdmissionApplication.school_id == school_id).first()
        return {"enquiry": enquiry_dict(enquiry), "already_converted": True,
                "admission": admission_dict(existing) if existing else None}
    if enquiry.stage == "Lost":
        _409("A lost enquiry cannot be converted. Move it back to an "
             "active stage first.")
    child = (enquiry.child_name or "Child").strip().split(" ", 1)
    admission = AdmissionApplication(
        school_id=school_id, reference_code=_new_reference(db, school_id),
        child_first_name=child[0],
        child_last_name=child[1] if len(child) > 1 else "",
        class_applying_for=enquiry.class_interested or "Not specified",
        guardian_name=enquiry.parent_name, guardian_phone=enquiry.phone,
        guardian_email=enquiry.email, message=enquiry.notes,
        status="Submitted", enquiry_id=enquiry.id)
    db.add(admission); db.flush()
    enquiry.converted_admission_id = admission.id
    enquiry.stage = "Applied"
    db.commit(); db.refresh(enquiry); db.refresh(admission)
    return {"enquiry": enquiry_dict(enquiry), "already_converted": False,
            "admission": admission_dict(admission)}
