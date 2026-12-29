"""Phase 6A: certificates + ID cards + admit cards business logic.

Isolation: every query is filtered by the active school explicitly
(``active_tenant(db)`` from the auth dependency, falling back to the
user's own school), on top of the Phase 3 session tenancy filter. A
record from another school is invisible here: lists omit it and detail
lookups raise 404. New rows are stamped with the active school_id.

Certificates snapshot the rendered title/body at issue time; revoking
keeps the record so serial verification can report it as revoked.
ID/admit card QR payloads are plain text (``SFM|...``) encoded with
segno at print time; remote photo URLs are never fetched server-side
(only ``data:image/...;base64`` photos are embedded in PDFs).
"""
import base64
import html as html_lib
import io
import json
import re
import string
from datetime import date, datetime, timezone
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import ExamSubject, ExamTerm
from backend.app.models.phase4c import StaffMember
from backend.app.models.phase6a import (
    AdmitCard,
    CertificateTemplate,
    IdCardProfile,
    IssuedCertificate,
)
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.services import pdf_i18n
from backend.app.schemas.phase6a import (
    AdmitCardBulkResponse,
    AdmitCardResponse,
    CertificateTemplateResponse,
    CertificateVerifyResponse,
    IdCardResponse,
    IssuedCertificateResponse,
)

MAX_BULK_CARDS = 1000

# Placeholders usable in a certificate template body/title. ``extra``
# values supplied at issue time may fill any of these too (achievement,
# position, academic_year are normally supplied that way).
PLACEHOLDERS: Dict[str, str] = {
    "student_name": "Student's full name",
    "father_name": "Father / guardian name",
    "student_code": "Admission / student ID code",
    "class_name": "Class",
    "section": "Section (blank if none)",
    "admission_date": "Admission date",
    "date_of_birth": "Date of birth (blank if not recorded)",
    "gender": "Gender (blank if not recorded)",
    "status": "Student status (Active / Left / Graduated)",
    "school_name": "School name",
    "issue_date": "Certificate issue date",
    "serial_number": "Certificate serial number",
    "purpose": "Purpose given at issue time",
    "achievement": "Achievement (merit certificates, supplied at issue)",
    "position": "Position (merit certificates, supplied at issue)",
    "academic_year": "Academic year (supplied at issue)",
    "remarks": "Remarks (supplied at issue)",
}

DEFAULT_TEMPLATES = [
    {
        "cert_type": "character",
        "name": "Character Certificate (default)",
        "title": "Character Certificate",
        "body": (
            "This is to certify that {student_name}, son/daughter of "
            "{father_name}, is a student of class {class_name} "
            "{section} at {school_name} (Admission No. {student_code}).\n\n"
            "During his/her stay at this school, his/her conduct and "
            "character have been found good. He/She bears a good moral "
            "character and has taken part in school activities with "
            "discipline and regularity.\n\n"
            "This certificate is issued on {issue_date} for the purpose "
            "of {purpose}."
        ),
    },
    {
        "cert_type": "bonafide",
        "name": "Bonafide Certificate (default)",
        "title": "Bonafide Certificate",
        "body": (
            "This is to certify that {student_name}, son/daughter of "
            "{father_name}, is a bonafide student of {school_name}. "
            "He/She is studying in class {class_name} {section} "
            "(Admission No. {student_code}) and was admitted on "
            "{admission_date}.\n\n"
            "This certificate is issued on {issue_date} for the purpose "
            "of {purpose}."
        ),
    },
    {
        "cert_type": "leaving",
        "name": "School Leaving Certificate (default)",
        "title": "School Leaving Certificate",
        "body": (
            "This is to certify that {student_name}, son/daughter of "
            "{father_name}, was a student of {school_name} in class "
            "{class_name} {section} (Admission No. {student_code}). "
            "He/She was admitted on {admission_date} and has left the "
            "school. His/Her date of birth as per school record is "
            "{date_of_birth}.\n\n"
            "All dues against the student have been cleared. "
            "{remarks}\n\n"
            "This certificate is issued on {issue_date}."
        ),
    },
    {
        "cert_type": "merit",
        "name": "Merit Certificate (default)",
        "title": "Certificate of Merit",
        "body": (
            "This certificate is proudly presented to {student_name} of "
            "class {class_name} {section}, {school_name}, in recognition "
            "of {achievement}.\n\n"
            "He/She secured {position} during the academic year "
            "{academic_year}. We congratulate him/her on this "
            "achievement and wish him/her continued success."
        ),
    },
]


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def school_id_for(db: Session, user) -> int:
    """Active school for this request (never unfiltered)."""
    tenant = active_tenant(db)
    if tenant is not None:
        return int(tenant)
    return int(getattr(user, "school_id", None) or 1)


def _school(db: Session, school_id: int) -> Optional[School]:
    return db.query(School).filter(School.id == school_id).first()


def _school_name(db: Session, school_id: int) -> str:
    school = _school(db, school_id)
    return school.name if school else "School"


def _not_found(what: str):
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail=f"{what} not found."
    )


def _bad_request(detail: str):
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail
    )


def _iso(value) -> Optional[str]:
    return value.isoformat() if value else None


def _get_student(db: Session, school_id: int, student_id: int) -> Student:
    student = (
        db.query(Student)
        .filter(Student.id == student_id, Student.school_id == school_id)
        .first()
    )
    if student is None:
        _not_found("Student")
    return student


def _get_staff(db: Session, school_id: int, staff_id: int) -> StaffMember:
    staff = (
        db.query(StaffMember)
        .filter(StaffMember.id == staff_id,
                StaffMember.school_id == school_id)
        .first()
    )
    if staff is None:
        _not_found("Staff member")
    return staff


def _qr_png_bytes(payload: str, scale: int = 6) -> Optional[bytes]:
    try:
        import segno

        buf = io.BytesIO()
        segno.make(payload, error="m").save(
            buf, kind="png", scale=scale, border=2
        )
        return buf.getvalue()
    except Exception:
        return None


def _qr_data_uri(payload: str) -> Optional[str]:
    png = _qr_png_bytes(payload, scale=4)
    if not png:
        return None
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


def _photo_image_flowable(photo_url: Optional[str], width_mm: float,
                          height_mm: float):
    """ReportLab Image for a data-URL photo, else None (never fetches)."""
    if not photo_url or not photo_url.startswith("data:image/"):
        return None
    try:
        from reportlab.lib.units import mm
        from reportlab.platypus import Image as RLImage

        _, encoded = photo_url.split(",", 1)
        raw = base64.b64decode(encoded)
        return RLImage(io.BytesIO(raw), width=width_mm * mm,
                       height=height_mm * mm)
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Certificate templates
# ---------------------------------------------------------------------------

def _validate_placeholders(text: str, field: str) -> None:
    try:
        fields = [
            name for _, name, _, _ in string.Formatter().parse(text)
            if name
        ]
    except ValueError:
        _bad_request(
            f"{field} has unbalanced braces. Use placeholders like "
            "{student_name}."
        )
    unknown = sorted({f.split(".")[0].split("[")[0] for f in fields}
                     - set(PLACEHOLDERS))
    if unknown:
        _bad_request(
            f"Unknown placeholder(s) in {field}: "
            + ", ".join("{%s}" % u for u in unknown)
            + ". Allowed: "
            + ", ".join("{%s}" % p for p in sorted(PLACEHOLDERS))
        )


def template_response(t: CertificateTemplate) -> CertificateTemplateResponse:
    return CertificateTemplateResponse(
        id=t.id, cert_type=t.cert_type, name=t.name, title=t.title,
        body=t.body, signatory_name=t.signatory_name,
        signatory_title=t.signatory_title, is_active=t.is_active,
        is_default=t.is_default, school_id=t.school_id,
        created_at=_iso(t.created_at), updated_at=_iso(t.updated_at),
    )


def ensure_default_templates(db: Session, school_id: int) -> None:
    """Seed the four standard templates once per school (idempotent)."""
    existing = (
        db.query(CertificateTemplate.cert_type)
        .filter(CertificateTemplate.school_id == school_id)
        .distinct()
        .all()
    )
    have = {row[0] for row in existing}
    added = False
    for spec in DEFAULT_TEMPLATES:
        if spec["cert_type"] in have:
            continue
        db.add(CertificateTemplate(
            school_id=school_id, is_active=True, is_default=True,
            signatory_title="Principal", **spec,
        ))
        added = True
    if added:
        db.commit()


def list_templates(db: Session, user, cert_type: Optional[str] = None,
                   active_only: bool = False
                   ) -> List[CertificateTemplateResponse]:
    school_id = school_id_for(db, user)
    ensure_default_templates(db, school_id)
    query = db.query(CertificateTemplate).filter(
        CertificateTemplate.school_id == school_id
    )
    if cert_type:
        query = query.filter(CertificateTemplate.cert_type == cert_type)
    if active_only:
        query = query.filter(CertificateTemplate.is_active.is_(True))
    rows = query.order_by(
        CertificateTemplate.cert_type, CertificateTemplate.name
    ).all()
    return [template_response(r) for r in rows]


def _get_template(db: Session, school_id: int,
                  template_id: int) -> CertificateTemplate:
    row = (
        db.query(CertificateTemplate)
        .filter(CertificateTemplate.id == template_id,
                CertificateTemplate.school_id == school_id)
        .first()
    )
    if row is None:
        _not_found("Certificate template")
    return row


def _clear_other_defaults(db: Session, school_id: int, cert_type: str,
                          keep_id: Optional[int]) -> None:
    query = db.query(CertificateTemplate).filter(
        CertificateTemplate.school_id == school_id,
        CertificateTemplate.cert_type == cert_type,
        CertificateTemplate.is_default.is_(True),
    )
    if keep_id is not None:
        query = query.filter(CertificateTemplate.id != keep_id)
    for row in query.all():
        row.is_default = False


def create_template(db: Session, user, payload) -> CertificateTemplateResponse:
    school_id = school_id_for(db, user)
    _validate_placeholders(payload.title, "title")
    _validate_placeholders(payload.body, "body")
    row = CertificateTemplate(
        school_id=school_id,
        cert_type=payload.cert_type,
        name=payload.name.strip(),
        title=payload.title.strip(),
        body=payload.body.strip(),
        signatory_name=(payload.signatory_name or "").strip() or None,
        signatory_title=(payload.signatory_title or "").strip() or None,
        is_active=payload.is_active,
        is_default=payload.is_default,
        created_by_user_id=getattr(user, "id", None),
    )
    db.add(row)
    try:
        db.flush()
        if row.is_default:
            _clear_other_defaults(db, school_id, row.cert_type, row.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A template with this name already exists for this "
                   "certificate type.",
        )
    db.refresh(row)
    return template_response(row)


def update_template(db: Session, user, template_id: int, payload
                    ) -> CertificateTemplateResponse:
    school_id = school_id_for(db, user)
    row = _get_template(db, school_id, template_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("title"):
        _validate_placeholders(data["title"], "title")
    if data.get("body"):
        _validate_placeholders(data["body"], "body")
    for field in ("name", "title", "body", "signatory_name",
                  "signatory_title"):
        if field in data and isinstance(data[field], str):
            data[field] = data[field].strip() or None
    if data.get("name") is None and "name" in data:
        _bad_request("Template name cannot be empty.")
    if data.get("title") is None and "title" in data:
        _bad_request("Template title cannot be empty.")
    if data.get("body") is None and "body" in data:
        _bad_request("Template body cannot be empty.")
    for field, value in data.items():
        setattr(row, field, value)
    try:
        if row.is_default:
            _clear_other_defaults(db, school_id, row.cert_type, row.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A template with this name already exists for this "
                   "certificate type.",
        )
    db.refresh(row)
    return template_response(row)


def delete_template(db: Session, user, template_id: int) -> dict:
    school_id = school_id_for(db, user)
    row = _get_template(db, school_id, template_id)
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": template_id}


# ---------------------------------------------------------------------------
# Issuing / listing / revoking / verifying certificates
# ---------------------------------------------------------------------------

def _placeholder_values(db, school_id, student, serial, issue_date,
                        purpose, extra):
    values = {
        "student_name": student.full_name,
        "father_name": student.father_name or "",
        "student_code": student.student_id or "",
        "class_name": student.class_name or "",
        "section": student.section or "",
        "admission_date": student.admission_date or "",
        "date_of_birth": student.date_of_birth or "",
        "gender": student.gender or "",
        "status": student.status or "",
        "school_name": _school_name(db, school_id),
        "issue_date": issue_date,
        "serial_number": serial,
        "purpose": purpose or "official use",
        "achievement": "", "position": "", "academic_year": "",
        "remarks": "",
    }
    for key, value in (extra or {}).items():
        if key not in PLACEHOLDERS:
            _bad_request(
                f"Unknown placeholder {{{key}}} in extra. Allowed: "
                + ", ".join("{%s}" % p for p in sorted(PLACEHOLDERS)))
        # Core identity values always come from the record, never extra.
        if key in ("student_name", "student_code", "school_name",
                   "serial_number", "issue_date"):
            continue
        values[key] = str(value)
    return values


def _render(text, values):
    rendered = text
    for key, value in values.items():
        rendered = rendered.replace("{%s}" % key, value)
    rendered = re.sub(r"[ \t]{2,}", " ", rendered)
    rendered = re.sub(r" +\n", "\n", rendered)
    return rendered.strip()


def _next_serial(db, school_id, year):
    prefix = f"CERT-{school_id}-{year}-"
    rows = (db.query(IssuedCertificate.serial_number)
            .filter(IssuedCertificate.school_id == school_id,
                    IssuedCertificate.serial_number.like(prefix + "%"))
            .all())
    highest = 0
    for (serial,) in rows:
        tail = serial[len(prefix):]
        if tail.isdigit():
            highest = max(highest, int(tail))
    return f"{prefix}{highest + 1:05d}"


def certificate_response(db, cert):
    student = cert.student
    try:
        extra = json.loads(cert.extra_data) if cert.extra_data else {}
    except (TypeError, ValueError):
        extra = {}
    return IssuedCertificateResponse(
        id=cert.id, template_id=cert.template_id,
        student_id=cert.student_id,
        student_name=student.full_name if student else "",
        student_code=student.student_id if student else "",
        class_name=student.class_name if student else "",
        section=student.section if student else None,
        cert_type=cert.cert_type, serial_number=cert.serial_number,
        title=cert.title, rendered_body=cert.rendered_body,
        purpose=cert.purpose, extra=extra, issue_date=cert.issue_date,
        status=cert.status, signatory_name=cert.signatory_name,
        signatory_title=cert.signatory_title,
        revoked_reason=cert.revoked_reason,
        revoked_at=_iso(cert.revoked_at), school_id=cert.school_id,
        created_at=_iso(cert.created_at))


def issue_certificate(db, user, payload):
    school_id = school_id_for(db, user)
    student = _get_student(db, school_id, payload.student_id)
    ensure_default_templates(db, school_id)
    if payload.template_id is not None:
        template = _get_template(db, school_id, payload.template_id)
    elif payload.cert_type:
        template = (db.query(CertificateTemplate)
                    .filter(CertificateTemplate.school_id == school_id,
                            CertificateTemplate.cert_type == payload.cert_type,
                            CertificateTemplate.is_active.is_(True))
                    .order_by(CertificateTemplate.is_default.desc(),
                              CertificateTemplate.id)
                    .first())
        if template is None:
            _bad_request(f"No active '{payload.cert_type}' template. "
                         "Create one first, or pass template_id.")
    else:
        _bad_request("Pass template_id or cert_type.")
    if not template.is_active:
        _bad_request("This template is inactive. Activate it first.")
    issue_date = payload.issue_date or date.today().isoformat()
    try:
        year = date.fromisoformat(issue_date).year
    except ValueError:
        _bad_request("issue_date must be a valid date (YYYY-MM-DD).")
    # Serial allocation with retry: the unique constraint is the real
    # guard against two simultaneous issues picking the same serial.
    last_error = None
    for _attempt in range(5):
        serial = _next_serial(db, school_id, year)
        values = _placeholder_values(db, school_id, student, serial,
                                     issue_date, payload.purpose,
                                     payload.extra or {})
        cert = IssuedCertificate(
            school_id=school_id, template_id=template.id,
            student_id=student.id, cert_type=template.cert_type,
            serial_number=serial,
            title=_render(template.title, values),
            rendered_body=_render(template.body, values),
            purpose=(payload.purpose or "").strip() or None,
            extra_data=json.dumps(payload.extra or {}),
            issue_date=issue_date, status="Issued",
            signatory_name=template.signatory_name,
            signatory_title=template.signatory_title,
            issued_by_user_id=getattr(user, "id", None))
        db.add(cert)
        try:
            db.commit()
            db.refresh(cert)
            return certificate_response(db, cert)
        except IntegrityError as exc:
            db.rollback()
            last_error = exc
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Could not allocate a certificate serial number. "
               "Please try again.") from last_error


def list_certificates(db, user, student_id=None, cert_type=None,
                      status_filter=None, search=None, limit=200):
    school_id = school_id_for(db, user)
    query = (db.query(IssuedCertificate)
             .join(Student, Student.id == IssuedCertificate.student_id)
             .filter(IssuedCertificate.school_id == school_id,
                     Student.school_id == school_id))
    if student_id is not None:
        query = query.filter(IssuedCertificate.student_id == student_id)
    if cert_type:
        query = query.filter(IssuedCertificate.cert_type == cert_type)
    if status_filter:
        query = query.filter(IssuedCertificate.status == status_filter)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(
            IssuedCertificate.serial_number.ilike(like)
            | Student.first_name.ilike(like)
            | Student.last_name.ilike(like)
            | Student.student_id.ilike(like))
    rows = (query.order_by(IssuedCertificate.id.desc())
            .limit(max(1, min(limit, 500))).all())
    return [certificate_response(db, r) for r in rows]


def _get_certificate(db, school_id, cert_id):
    row = (db.query(IssuedCertificate)
           .filter(IssuedCertificate.id == cert_id,
                   IssuedCertificate.school_id == school_id).first())
    if row is None:
        _not_found("Certificate")
    return row


def get_certificate(db, user, cert_id):
    return certificate_response(
        db, _get_certificate(db, school_id_for(db, user), cert_id))


def revoke_certificate(db, user, cert_id, reason):
    cert = _get_certificate(db, school_id_for(db, user), cert_id)
    if cert.status == "Revoked":
        _bad_request("This certificate is already revoked.")
    cert.status = "Revoked"
    cert.revoked_reason = (reason or "").strip() or None
    cert.revoked_by_user_id = getattr(user, "id", None)
    cert.revoked_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cert)
    return certificate_response(db, cert)


def verify_certificate(db, user, serial):
    """Verify a serial inside the caller's school (staff-authenticated).

    A serial from another school reports found=False, so verification
    never leaks another school's records.
    """
    school_id = school_id_for(db, user)
    serial = (serial or "").strip().upper()
    cert = (db.query(IssuedCertificate)
            .filter(IssuedCertificate.school_id == school_id,
                    IssuedCertificate.serial_number == serial).first())
    if cert is None:
        return CertificateVerifyResponse(found=False, valid=False,
                                         serial_number=serial)
    student = cert.student
    return CertificateVerifyResponse(
        found=True, valid=cert.status == "Issued",
        serial_number=cert.serial_number, status=cert.status,
        cert_type=cert.cert_type, title=cert.title,
        student_name=student.full_name if student else None,
        student_code=student.student_id if student else None,
        class_name=student.class_name if student else None,
        issue_date=cert.issue_date,
        school_name=_school_name(db, school_id))


def certificate_pdf(db, user, cert_id, lang="en"):
    """Landscape A4 certificate PDF (reportlab, like the result card)."""
    school_id = school_id_for(db, user)
    cert = _get_certificate(db, school_id, cert_id)
    school = _school(db, school_id)
    student = cert.student

    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import (
        HRFlowable, Image as RLImage, Paragraph, SimpleDocTemplate,
        Spacer, Table, TableStyle,
    )

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=landscape(A4),
        topMargin=18 * mm, bottomMargin=16 * mm,
        leftMargin=22 * mm, rightMargin=22 * mm,
        title=f"{cert.title} {cert.serial_number}")
    styles = getSampleStyleSheet()
    navy = colors.HexColor("#1e3a5f")
    school_style = ParagraphStyle(
        "certSchool", parent=styles["Title"], fontSize=24, leading=28,
        textColor=navy)
    title_style = ParagraphStyle(
        "certTitle", parent=styles["Heading1"], alignment=TA_CENTER,
        fontSize=20, leading=24, textColor=navy)
    body_style = ParagraphStyle(
        "certBody", parent=styles["Normal"], alignment=TA_JUSTIFY,
        fontSize=13, leading=20)
    small_style = ParagraphStyle(
        "certSmall", parent=styles["Normal"], fontSize=10, leading=13)
    center_small = ParagraphStyle(
        "certCenterSmall", parent=small_style, alignment=TA_CENTER)

    def esc(text):
        return html_lib.escape(str(text or ""))

    story = [Paragraph(esc(school.name if school else "School"),
                       school_style)]
    contact_bits = [b for b in [getattr(school, "address", None),
                                getattr(school, "contact_phone", None)]
                    if b]
    if contact_bits:
        story.append(Paragraph(esc("  |  ".join(contact_bits)),
                               center_small))
    story += [Spacer(1, 4 * mm),
              HRFlowable(width="100%", thickness=1.2, color=navy),
              Spacer(1, 6 * mm),
              # Known/default titles translate; a school's own Urdu
              # title/body shapes correctly via pdf_i18n. The issued
              # body is a snapshot of the school template and is
              # never machine-translated.
              pdf_i18n.paragraph(cert.title, title_style, lang),
              Spacer(1, 6 * mm)]
    if cert.status == "Revoked":
        revoked_style = ParagraphStyle(
            "certRevoked", parent=title_style,
            textColor=colors.HexColor("#b91c1c"), fontSize=16)
        story += [pdf_i18n.paragraph("REVOKED", revoked_style, lang), Spacer(1, 4 * mm)]
    for paragraph in cert.rendered_body.split("\n"):
        paragraph = paragraph.strip()
        if paragraph:
            story.append(pdf_i18n.paragraph(
                paragraph, body_style, lang)
                if pdf_i18n.has_arabic(paragraph)
                else Paragraph(esc(paragraph), body_style))
            story.append(Spacer(1, 3 * mm))

    qr_payload = (f"SFM|CERT|school={school_id}"
                  f"|serial={cert.serial_number}"
                  f"|student={student.student_id if student else ''}")
    qr_png = _qr_png_bytes(qr_payload)
    qr_cell = (RLImage(io.BytesIO(qr_png), width=24 * mm, height=24 * mm)
               if qr_png else Paragraph("", small_style))
    footer = Table(
        [[[pdf_i18n.paragraph(
            f"Serial No: {cert.serial_number}", small_style, lang),
           pdf_i18n.paragraph(
            f"Date of issue: {cert.issue_date}", small_style, lang)],
          qr_cell,
          [Paragraph(
            "___________________________<br/>"
            f"<b>{esc(cert.signatory_name or '')}</b>", small_style),
           pdf_i18n.paragraph(
            cert.signatory_title or "Principal", small_style, lang,
            align=0)]]],  # TA_LEFT: under the signatory name
        colWidths=[70 * mm, 40 * mm, 70 * mm])
    footer.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
        ("ALIGN", (1, 0), (1, 0), "CENTER"),
        ("ALIGN", (2, 0), (2, 0), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    story += [Spacer(1, 8 * mm), footer]
    doc.build(story)
    return buf.getvalue(), cert


# ---------------------------------------------------------------------------
# ID cards (students + staff)
# ---------------------------------------------------------------------------

def _id_qr_payload(school_id, profile, name, code):
    return (f"SFM|IDCARD|school={school_id}|card={profile.card_number}"
            f"|type={profile.person_type}|code={code}|name={name}")


def _person_fields(db, school_id, profile):
    """(name, detail_line, code, father_name, phone) for a profile."""
    if profile.person_type == "student" and profile.student is not None:
        s = profile.student
        detail = s.class_name + (f" - {s.section}" if s.section else "")
        return s.full_name, detail, s.student_id, s.father_name, \
            s.guardian_phone
    if profile.person_type == "staff" and profile.staff is not None:
        m = profile.staff
        return m.name, m.designation or "Staff", f"STF-{m.id}", None, \
            m.phone
    return "", "", "", None, None


def id_card_response(db, school_id, profile):
    name, detail, code, father, phone = _person_fields(
        db, school_id, profile)
    return IdCardResponse(
        id=profile.id, person_type=profile.person_type,
        student_id=profile.student_id, staff_id=profile.staff_id,
        name=name, detail_line=detail, code=code, father_name=father,
        phone=phone, card_number=profile.card_number,
        photo_url=profile.photo_url, blood_group=profile.blood_group,
        emergency_contact=profile.emergency_contact,
        valid_from=profile.valid_from, valid_until=profile.valid_until,
        qr_payload=profile.qr_payload, status=profile.status,
        school_id=profile.school_id,
        created_at=_iso(profile.created_at),
        updated_at=_iso(profile.updated_at))


def _default_card_number(school_id, person_type, person):
    if person_type == "student":
        return f"ID-{school_id}-{person.student_id}"
    return f"ID-{school_id}-STF-{person.id}"


def _find_profile(db, school_id, person_type, student_id, staff_id):
    query = db.query(IdCardProfile).filter(
        IdCardProfile.school_id == school_id,
        IdCardProfile.person_type == person_type)
    if person_type == "student":
        query = query.filter(IdCardProfile.student_id == student_id)
    else:
        query = query.filter(IdCardProfile.staff_id == staff_id)
    return query.first()


def _refresh_qr(db, school_id, profile):
    name, _detail, code, _father, _phone = _person_fields(
        db, school_id, profile)
    profile.qr_payload = _id_qr_payload(school_id, profile, name, code)


def upsert_id_card(db, user, payload):
    """Create or update the ID-card profile for one student/staff member."""
    school_id = school_id_for(db, user)
    if payload.person_type == "student":
        if not payload.student_id:
            _bad_request("student_id is required for a student ID card.")
        person = _get_student(db, school_id, payload.student_id)
        profile = _find_profile(db, school_id, "student",
                                payload.student_id, None)
    else:
        if not payload.staff_id:
            _bad_request("staff_id is required for a staff ID card.")
        person = _get_staff(db, school_id, payload.staff_id)
        profile = _find_profile(db, school_id, "staff",
                                None, payload.staff_id)
    created = profile is None
    if created:
        profile = IdCardProfile(
            school_id=school_id, person_type=payload.person_type,
            student_id=payload.student_id if
            payload.person_type == "student" else None,
            staff_id=payload.staff_id if
            payload.person_type == "staff" else None,
            card_number=(payload.card_number or "").strip()
            or _default_card_number(school_id, payload.person_type, person),
            status=payload.status or "Active",
            issued_by_user_id=getattr(user, "id", None))
        db.add(profile)
    data = payload.model_dump(exclude_unset=True)
    for field in ("card_number", "photo_url", "blood_group",
                  "emergency_contact", "valid_from", "valid_until",
                  "status"):
        if field in data and data[field] is not None:
            value = data[field]
            if isinstance(value, str):
                value = value.strip() or None
            if field == "card_number" and not value:
                _bad_request("card_number cannot be empty.")
            if field == "photo_url" and value:
                # Data-URI photos -> WebP when Pillow is available;
                # remote URLs and SVG are kept as-is (never fetched).
                from backend.app.core.images import convert_data_uri_to_webp
                value = convert_data_uri_to_webp(value, max_dimension=512)
            setattr(profile, field, value)
    if profile.valid_from and profile.valid_until and \
            profile.valid_until < profile.valid_from:
        db.rollback()
        _bad_request("valid_until cannot be before valid_from.")
    if profile.valid_until and profile.valid_until < date.today().isoformat():
        db.rollback()
        _bad_request("valid_until cannot be in the past.")
    try:
        db.flush()
        _refresh_qr(db, school_id, profile)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That card number is already used in this school.")
    db.refresh(profile)
    return id_card_response(db, school_id, profile), created


def list_id_cards(db, user, person_type=None, class_name=None,
                  section=None, status_filter=None, search=None,
                  limit=500):
    school_id = school_id_for(db, user)
    query = db.query(IdCardProfile).filter(
        IdCardProfile.school_id == school_id)
    if person_type:
        query = query.filter(IdCardProfile.person_type == person_type)
    if status_filter:
        query = query.filter(IdCardProfile.status == status_filter)
    if class_name or section:
        query = query.join(
            Student, Student.id == IdCardProfile.student_id).filter(
            Student.school_id == school_id)
        if class_name:
            query = query.filter(Student.class_name == class_name)
        if section:
            query = query.filter(Student.section == section)
    rows = query.order_by(IdCardProfile.id).limit(
        max(1, min(limit, MAX_BULK_CARDS))).all()
    responses = [id_card_response(db, school_id, r) for r in rows]
    if search:
        needle = search.strip().lower()
        responses = [r for r in responses
                     if needle in r.name.lower()
                     or needle in r.code.lower()
                     or needle in r.card_number.lower()]
    return responses


def _get_id_card(db, school_id, card_id):
    row = (db.query(IdCardProfile)
           .filter(IdCardProfile.id == card_id,
                   IdCardProfile.school_id == school_id).first())
    if row is None:
        _not_found("ID card")
    return row


def get_id_card(db, user, card_id):
    school_id = school_id_for(db, user)
    return id_card_response(db, school_id,
                            _get_id_card(db, school_id, card_id))


def update_id_card(db, user, card_id, payload):
    school_id = school_id_for(db, user)
    profile = _get_id_card(db, school_id, card_id)
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        if isinstance(value, str):
            value = value.strip() or None
        if field == "card_number" and not value:
            _bad_request("card_number cannot be empty.")
        setattr(profile, field, value)
    if profile.valid_from and profile.valid_until and \
            profile.valid_until < profile.valid_from:
        db.rollback()
        _bad_request("valid_until cannot be before valid_from.")
    if profile.valid_until and profile.valid_until < date.today().isoformat():
        db.rollback()
        _bad_request("valid_until cannot be in the past.")
    try:
        db.flush()
        _refresh_qr(db, school_id, profile)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That card number is already used in this school.")
    db.refresh(profile)
    return id_card_response(db, school_id, profile)


def delete_id_card(db, user, card_id):
    profile = _get_id_card(db, school_id_for(db, user), card_id)
    db.delete(profile)
    db.commit()
    return {"deleted": True, "id": card_id}


def _ensure_profiles(db, user, school_id, payload):
    """Profiles to print; creates missing ones for matching people."""
    if payload.ids:
        profiles = (db.query(IdCardProfile)
                    .filter(IdCardProfile.school_id == school_id,
                            IdCardProfile.id.in_(payload.ids))
                    .order_by(IdCardProfile.id).all())
        if len(profiles) != len(set(payload.ids)):
            _not_found("ID card")
        return profiles
    if payload.person_type == "student":
        query = db.query(Student).filter(
            Student.school_id == school_id,
            Student.status == "Active")
        if payload.class_name:
            query = query.filter(Student.class_name == payload.class_name)
        if payload.section:
            query = query.filter(Student.section == payload.section)
        people = query.order_by(Student.class_name, Student.section,
                                Student.first_name,
                                Student.last_name).all()
    else:
        people = (db.query(StaffMember)
                  .filter(StaffMember.school_id == school_id,
                          StaffMember.is_active.is_(True))
                  .order_by(StaffMember.name).all())
    if not people:
        _bad_request("No matching people to print ID cards for.")
    if len(people) > MAX_BULK_CARDS:
        _bad_request(f"Too many cards ({len(people)}). "
                     f"Print at most {MAX_BULK_CARDS} at a time.")
    profiles = []
    for person in people:
        if payload.person_type == "student":
            profile = _find_profile(db, school_id, "student",
                                    person.id, None)
        else:
            profile = _find_profile(db, school_id, "staff",
                                    None, person.id)
        if profile is None:
            profile = IdCardProfile(
                school_id=school_id, person_type=payload.person_type,
                student_id=person.id if
                payload.person_type == "student" else None,
                staff_id=person.id if
                payload.person_type == "staff" else None,
                card_number=_default_card_number(
                    school_id, payload.person_type, person),
                valid_from=date.today().isoformat(),
                valid_until=payload.valid_until,
                status="Active",
                issued_by_user_id=getattr(user, "id", None))
            db.add(profile)
            db.flush()
            _refresh_qr(db, school_id, profile)
        elif payload.valid_until and not profile.valid_until:
            profile.valid_until = payload.valid_until
        profiles.append(profile)
    db.commit()
    for profile in profiles:
        db.refresh(profile)
    return profiles


# ---------------------------------------------------------------------------
# Printable card sheets (shared by ID cards and admit cards)
# A card is a dict: heading, name, lines=[(label, value)], photo_url,
# qr_payload, footer.
# ---------------------------------------------------------------------------

def _trim(canvas, text, font, size, max_width):
    text = str(text or "")
    if canvas.stringWidth(text, font, size) <= max_width:
        return text
    while text and canvas.stringWidth(text + "...", font, size) > max_width:
        text = text[:-1]
    return text + "..."


def _cards_pdf(school_name, cards, cols, rows, title, lang="en"):
    """Grid of cards on A4 portrait pages (cut along the borders)."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.pdfgen import canvas as pdf_canvas
    from reportlab.lib.utils import ImageReader

    buf = io.BytesIO()
    c = pdf_canvas.Canvas(buf, pagesize=A4)
    c.setTitle(title)
    page_w, page_h = A4
    margin = 10 * mm
    gap = 4 * mm
    card_w = (page_w - 2 * margin - (cols - 1) * gap) / cols
    card_h = (page_h - 2 * margin - (rows - 1) * gap) / rows
    navy = colors.HexColor("#1e3a5f")
    per_page = cols * rows

    for index, card in enumerate(cards):
        slot = index % per_page
        if index and slot == 0:
            c.showPage()
        col, row = slot % cols, slot // cols
        x = margin + col * (card_w + gap)
        y_top = page_h - margin - row * (card_h + gap)
        y = y_top - card_h
        # Card border + header band
        c.setStrokeColor(navy)
        c.setLineWidth(0.8)
        c.roundRect(x, y, card_w, card_h, 3 * mm, stroke=1, fill=0)
        c.setFillColor(navy)
        c.roundRect(x, y_top - 11 * mm, card_w, 11 * mm, 3 * mm,
                    stroke=0, fill=1)
        c.rect(x, y_top - 11 * mm, card_w, 3 * mm, stroke=0, fill=1)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 9)
        c.drawCentredString(
            x + card_w / 2, y_top - 5 * mm,
            _trim(c, school_name, "Helvetica-Bold", 9, card_w - 6 * mm))
        heading = pdf_i18n.translate_label(card.get("heading", ""), lang)
        if pdf_i18n.has_arabic(heading):
            pdf_i18n.draw_text(c, heading, x + card_w / 2,
                               y_top - 9.6 * mm, font_size=6.5,
                               align="center", color=colors.white)
        else:
            c.setFont("Helvetica", 7)
            c.drawCentredString(
                x + card_w / 2, y_top - 8.6 * mm,
                _trim(c, heading, "Helvetica", 7, card_w - 6 * mm))
        # Photo box (data-URL photos embedded; otherwise initials)
        photo_w, photo_h = 20 * mm, 24 * mm
        photo_x, photo_y = x + 3 * mm, y_top - 14 * mm - photo_h
        drew_photo = False
        photo_url = card.get("photo_url")
        if photo_url and photo_url.startswith("data:image/"):
            try:
                raw = base64.b64decode(photo_url.split(",", 1)[1])
                c.drawImage(ImageReader(io.BytesIO(raw)), photo_x, photo_y,
                            width=photo_w, height=photo_h,
                            preserveAspectRatio=True, anchor="c",
                            mask="auto")
                drew_photo = True
            except Exception:
                drew_photo = False
        if not drew_photo:
            c.setStrokeColor(colors.HexColor("#9ca3af"))
            c.rect(photo_x, photo_y, photo_w, photo_h, stroke=1, fill=0)
            initials = "".join(
                part[0] for part in str(card.get("name", "?")).split()[:2]
            ).upper() or "?"
            c.setFillColor(colors.HexColor("#6b7280"))
            c.setFont("Helvetica-Bold", 14)
            c.drawCentredString(photo_x + photo_w / 2,
                                photo_y + photo_h / 2 - 2 * mm, initials)
        # QR code bottom-right of the photo column
        qr_png = _qr_png_bytes(card.get("qr_payload") or "", scale=4)
        if qr_png:
            qr_size = min(17 * mm, card_h - 40 * mm) \
                if card_h > 57 * mm else 15 * mm
            c.drawImage(ImageReader(io.BytesIO(qr_png)),
                        photo_x + (photo_w - qr_size) / 2,
                        y + 3 * mm, width=qr_size, height=qr_size,
                        mask="auto")
        # Text block
        text_x = photo_x + photo_w + 4 * mm
        text_w = x + card_w - 3 * mm - text_x
        cursor = y_top - 17 * mm
        c.setFillColor(colors.black)
        ur = pdf_i18n.normalize_lang(lang) == "ur"
        # Urdu lines are right-aligned in the text block (RTL);
        # English layout is unchanged.
        def _line(text, yy, font, size, bold=False, color=None):
            text = pdf_i18n.translate_label(str(text), lang)
            if pdf_i18n.has_arabic(text):
                pdf_i18n.draw_text(
                    c, text, text_x + text_w, yy, font_size=size,
                    align="right", bold=bold,
                    color=color or colors.black)
            elif ur:
                c.setFont(font, size)
                c.drawRightString(
                    text_x + text_w, yy,
                    _trim(c, text, font, size, text_w))
            else:
                c.setFont(font, size)
                c.drawString(text_x, yy,
                             _trim(c, text, font, size, text_w))
        _line(card.get("name", ""), cursor, "Helvetica-Bold", 11,
              bold=True)
        cursor -= 6 * mm if ur else 5 * mm
        for label, value in card.get("lines", []):
            if cursor < y + 7 * mm:
                break
            line = f"{label}: {value}" if label else str(value)
            _line(line, cursor, "Helvetica", 8.5)
            cursor -= 5.2 * mm if ur else 4.2 * mm
        if card.get("footer"):
            c.setFillColor(colors.HexColor("#374151"))
            _line(card["footer"], y + 3.5 * mm,
                  "Helvetica-Oblique", 7,
                  color=colors.HexColor("#374151"))
    c.showPage()
    c.save()
    return buf.getvalue()


def _cards_html(school_name, cards, title, lang="en"):
    """Printable HTML sheet (browser print / save-as-PDF)."""
    esc = html_lib.escape
    blocks = []
    for card in cards:
        photo = ""
        if card.get("photo_url"):
            src = esc(card["photo_url"], quote=True)
            photo = f'<img class="photo" src="{src}" alt=""/>'
        else:
            initials = "".join(
                part[0] for part in str(card.get("name", "?")).split()[:2]
            ).upper() or "?"
            photo = f'<div class="photo initials">{esc(initials)}</div>'
        qr_uri = _qr_data_uri(card.get("qr_payload") or "")
        qr = f'<img class="qr" src="{qr_uri}" alt="QR"/>' if qr_uri else ""
        lines = "".join(
            f"<div>{esc(pdf_i18n.translate_label(f'{label}: {value}' if label else str(value), lang))}</div>"
            for label, value in card.get("lines", []))
        blocks.append(
            '<section class="card">'
            f'<header><div class="school">{esc(school_name)}</div>'
            f'<div class="heading">{esc(pdf_i18n.translate_label(card.get("heading", ""), lang))}</div>'
            "</header>"
            f'<div class="body"><div class="left">{photo}{qr}</div>'
            f'<div class="text"><h2>{esc(card.get("name", ""))}</h2>'
            f"{lines}"
            f'<div class="footer">{esc(pdf_i18n.translate_label(card.get("footer", ""), lang))}</div>'
            "</div></div></section>")
    ur = pdf_i18n.normalize_lang(lang) == "ur"
    return f"""<!DOCTYPE html>
<html lang="{'ur' if ur else 'en'}" dir="{'rtl' if ur else 'ltr'}"><head><meta charset="utf-8"/>
<title>{esc(title)}</title>
<style>
  body {{ font-family: {'"Noto Nastaliq Urdu", "Noto Naskh Arabic", ' if ur else ''}Arial, Helvetica, sans-serif; margin: 10mm; line-height: {'2' if ur else 'normal'}; }}
  .sheet {{ display: flex; flex-wrap: wrap; gap: 4mm; }}
  .card {{ width: 86mm; min-height: 54mm; border: 0.4mm solid #1e3a5f;
           border-radius: 3mm; overflow: hidden; page-break-inside: avoid; }}
  .card header {{ background: #1e3a5f; color: #fff; text-align: center;
                  padding: 2mm; }}
  .school {{ font-weight: bold; font-size: 11pt; }}
  .heading {{ font-size: 8pt; }}
  .body {{ display: flex; gap: 3mm; padding: 3mm; }}
  .left {{ display: flex; flex-direction: column; align-items: center;
           gap: 2mm; }}
  .photo {{ width: 20mm; height: 24mm; object-fit: cover;
            border: 0.3mm solid #9ca3af; }}
  .initials {{ display: flex; align-items: center; justify-content: center;
               font-size: 16pt; font-weight: bold; color: #6b7280; }}
  .qr {{ width: 16mm; height: 16mm; }}
  .text {{ font-size: 9pt; line-height: 1.45; }}
  .text h2 {{ font-size: 12pt; margin: 0 0 2mm; }}
  .footer {{ margin-top: 2mm; font-style: italic; font-size: 8pt;
             color: #374151; }}
  @media print {{ body {{ margin: 0; }} }}
</style></head><body>
<div class="sheet">{''.join(blocks)}</div>
</body></html>"""


def _id_card_dict(db, school_id, profile):
    name, detail, code, father, phone = _person_fields(
        db, school_id, profile)
    lines = []
    if profile.person_type == "student":
        lines.append(("Class", detail))
        if father:
            lines.append(("Father", father))
        lines.append(("Admission No", code))
    else:
        lines.append(("Designation", detail))
        lines.append(("Staff ID", code))
    if profile.blood_group:
        lines.append(("Blood Group", profile.blood_group))
    contact = profile.emergency_contact or phone
    if contact:
        lines.append(("Contact", contact))
    if profile.valid_until:
        lines.append(("Valid Until", profile.valid_until))
    heading = ("Student Identity Card" if profile.person_type == "student"
               else "Staff Identity Card")
    if profile.status != "Active":
        heading += f" ({profile.status.upper()})"
    return {
        "heading": heading, "name": name, "lines": lines,
        "photo_url": profile.photo_url,
        "qr_payload": profile.qr_payload
        or _id_qr_payload(school_id, profile, name, code),
        "footer": f"Card No: {profile.card_number}",
    }


def id_cards_bulk_pdf(db, user, payload, lang=None):
    school_id = school_id_for(db, user)
    profiles = _ensure_profiles(db, user, school_id, payload)
    cards = [_id_card_dict(db, school_id, p) for p in profiles]
    pdf = _cards_pdf(_school_name(db, school_id), cards, cols=2, rows=4,
                     title="ID Cards",
                     lang=lang or getattr(payload, "lang", "en"))
    return pdf, len(cards)


def id_cards_sheet_html(db, user, person_type="student", class_name=None,
                        section=None, lang="en"):
    school_id = school_id_for(db, user)

    class _Payload:  # reuse _ensure_profiles with query-style filters
        ids = []
        valid_until = None

    payload = _Payload()
    payload.person_type = person_type
    payload.class_name = class_name
    payload.section = section
    profiles = _ensure_profiles(db, user, school_id, payload)
    cards = [_id_card_dict(db, school_id, p) for p in profiles]
    return _cards_html(_school_name(db, school_id), cards, "ID Cards", lang)


# ---------------------------------------------------------------------------
# Admit cards (per exam term, bulk for a class)
# ---------------------------------------------------------------------------

def _get_exam_term(db, school_id, exam_term_id):
    term = (db.query(ExamTerm)
            .filter(ExamTerm.id == exam_term_id,
                    ExamTerm.school_id == school_id).first())
    if term is None:
        _not_found("Exam term")
    return term


def _term_subjects(db, school_id, exam_term_id, class_name, section=None):
    query = (db.query(ExamSubject)
             .filter(ExamSubject.school_id == school_id,
                     ExamSubject.exam_term_id == exam_term_id,
                     ExamSubject.class_name == class_name))
    rows = query.order_by(ExamSubject.id).all()
    # Subjects recorded for the whole class (section NULL) plus this
    # section's own subjects.
    names = []
    for row in rows:
        if row.section and section and row.section != section:
            continue
        if row.name not in names:
            names.append(row.name)
    return names


def admit_card_response(db, school_id, card, subjects=None):
    student = card.student
    term = card.exam_term
    if subjects is None:
        subjects = _term_subjects(db, school_id, card.exam_term_id,
                                  card.class_name, card.section)
    return AdmitCardResponse(
        id=card.id, exam_term_id=card.exam_term_id,
        exam_term_name=term.name if term else "",
        student_id=card.student_id,
        student_name=student.full_name if student else "",
        student_code=student.student_id if student else "",
        father_name=student.father_name if student else None,
        class_name=card.class_name, section=card.section,
        roll_number=card.roll_number, room=card.room,
        seat_number=card.seat_number, photo_url=card.photo_url,
        qr_payload=card.qr_payload, subjects=subjects,
        status=card.status, school_id=card.school_id,
        created_at=_iso(card.created_at))


def bulk_generate_admit_cards(db, user, payload):
    school_id = school_id_for(db, user)
    term = _get_exam_term(db, school_id, payload.exam_term_id)
    query = db.query(Student).filter(
        Student.school_id == school_id,
        Student.class_name == payload.class_name,
        Student.status == "Active")
    if payload.section:
        query = query.filter(Student.section == payload.section)
    students = query.order_by(Student.first_name, Student.last_name,
                              Student.id).all()
    if not students:
        _bad_request("No active students found for this class/section.")
    if len(students) > MAX_BULK_CARDS:
        _bad_request(f"Too many students ({len(students)}). "
                     f"Generate at most {MAX_BULK_CARDS} at a time.")
    subjects = _term_subjects(db, school_id, term.id, payload.class_name,
                              payload.section)
    created = updated = 0
    cards = []
    for index, student in enumerate(students):
        if payload.roll_prefix:
            roll = f"{payload.roll_prefix}{payload.roll_start + index}"
        else:
            roll = student.student_id
        profile = _find_profile(db, school_id, "student", student.id, None)
        photo_url = profile.photo_url if profile else None
        card = (db.query(AdmitCard)
                .filter(AdmitCard.school_id == school_id,
                        AdmitCard.exam_term_id == term.id,
                        AdmitCard.student_id == student.id).first())
        if card is None:
            card = AdmitCard(
                school_id=school_id, exam_term_id=term.id,
                student_id=student.id, class_name=student.class_name,
                section=student.section, roll_number=roll,
                room=payload.room, photo_url=photo_url, status="Issued",
                issued_by_user_id=getattr(user, "id", None))
            db.add(card)
            created += 1
        elif payload.regenerate:
            card.class_name = student.class_name
            card.section = student.section
            card.roll_number = roll
            if payload.room:
                card.room = payload.room
            if photo_url:
                card.photo_url = photo_url
            card.status = "Issued"
            updated += 1
        db.flush()
        card.qr_payload = (
            f"SFM|ADMIT|school={school_id}|term={term.id}"
            f"|roll={card.roll_number}|student={student.student_id}")
        cards.append(card)
    db.commit()
    for card in cards:
        db.refresh(card)
    return AdmitCardBulkResponse(
        exam_term_id=term.id, class_name=payload.class_name,
        section=payload.section, created=created, updated=updated,
        total=len(cards),
        cards=[admit_card_response(db, school_id, c, subjects)
               for c in cards])


def _admit_query(db, school_id, exam_term_id, class_name=None,
                 section=None, status_filter=None):
    query = (db.query(AdmitCard)
             .join(Student, Student.id == AdmitCard.student_id)
             .filter(AdmitCard.school_id == school_id,
                     Student.school_id == school_id,
                     AdmitCard.exam_term_id == exam_term_id))
    if class_name:
        query = query.filter(AdmitCard.class_name == class_name)
    if section:
        query = query.filter(AdmitCard.section == section)
    if status_filter:
        query = query.filter(AdmitCard.status == status_filter)
    return query.order_by(Student.first_name, Student.last_name,
                          AdmitCard.id).all()


def list_admit_cards(db, user, exam_term_id, class_name=None,
                     section=None, status_filter=None):
    school_id = school_id_for(db, user)
    _get_exam_term(db, school_id, exam_term_id)
    cards = _admit_query(db, school_id, exam_term_id, class_name,
                         section, status_filter)
    subjects_cache = {}
    responses = []
    for card in cards:
        key = (card.class_name, card.section)
        if key not in subjects_cache:
            subjects_cache[key] = _term_subjects(
                db, school_id, exam_term_id, card.class_name, card.section)
        responses.append(admit_card_response(
            db, school_id, card, subjects_cache[key]))
    return responses


def _admit_card_dict(db, school_id, card, subjects):
    student = card.student
    term = card.exam_term
    lines = [
        ("Class", card.class_name
         + (f" - {card.section}" if card.section else "")),
        ("Roll No", card.roll_number),
    ]
    if student and student.father_name:
        lines.append(("Father", student.father_name))
    if card.room:
        lines.append(("Room", card.room))
    if card.seat_number:
        lines.append(("Seat", card.seat_number))
    if term and (term.start_date or term.end_date):
        lines.append(("Exam Dates",
                      f"{term.start_date or ''} to {term.end_date or ''}"))
    if subjects:
        lines.append(("Subjects", ", ".join(subjects)))
    heading = f"Admit Card - {term.name if term else 'Exam'}"
    if card.status != "Issued":
        heading += f" ({card.status.upper()})"
    return {
        "heading": heading,
        "name": student.full_name if student else "",
        "lines": lines, "photo_url": card.photo_url,
        "qr_payload": card.qr_payload or "",
        "footer": "Bring this card to every exam. "
                  f"Admission No: {student.student_id if student else ''}",
    }


def _admit_cards_for_print(db, user, exam_term_id, class_name, section):
    school_id = school_id_for(db, user)
    _get_exam_term(db, school_id, exam_term_id)
    cards = _admit_query(db, school_id, exam_term_id, class_name, section)
    if not cards:
        _bad_request("No admit cards found. Generate them first for "
                     "this exam term and class.")
    if len(cards) > MAX_BULK_CARDS:
        _bad_request(f"Too many cards ({len(cards)}). "
                     f"Print at most {MAX_BULK_CARDS} at a time.")
    subjects_cache = {}
    dicts = []
    for card in cards:
        key = (card.class_name, card.section)
        if key not in subjects_cache:
            subjects_cache[key] = _term_subjects(
                db, school_id, exam_term_id, card.class_name, card.section)
        dicts.append(_admit_card_dict(db, school_id, card,
                                      subjects_cache[key]))
    return school_id, dicts


def admit_cards_bulk_pdf(db, user, exam_term_id, class_name=None,
                         section=None, lang="en"):
    school_id, dicts = _admit_cards_for_print(
        db, user, exam_term_id, class_name, section)
    pdf = _cards_pdf(_school_name(db, school_id), dicts, cols=1, rows=3,
                     title="Admit Cards", lang=lang)
    return pdf, len(dicts)


def admit_cards_sheet_html(db, user, exam_term_id, class_name=None,
                           section=None, lang="en"):
    school_id, dicts = _admit_cards_for_print(
        db, user, exam_term_id, class_name, section)
    return _cards_html(_school_name(db, school_id), dicts, "Admit Cards",
                       lang)
