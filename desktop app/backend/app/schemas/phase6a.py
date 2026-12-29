"""Phase 6A: certificates + ID/admit card schemas."""
from typing import Dict, List, Optional

from pydantic import BaseModel, Field

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"
CERT_TYPE_PATTERN = r"^(character|bonafide|leaving|merit|custom)$"


# ---------------------------------------------------------------------------
# Certificate templates
# ---------------------------------------------------------------------------

class CertificateTemplateCreate(BaseModel):
    cert_type: str = Field(..., pattern=CERT_TYPE_PATTERN)
    name: str = Field(..., min_length=1, max_length=150)
    title: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=10000)
    signatory_name: Optional[str] = Field(None, max_length=150)
    signatory_title: Optional[str] = Field("Principal", max_length=100)
    is_active: bool = True
    is_default: bool = False


class CertificateTemplateUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    body: Optional[str] = Field(None, min_length=1, max_length=10000)
    signatory_name: Optional[str] = Field(None, max_length=150)
    signatory_title: Optional[str] = Field(None, max_length=100)
    is_active: Optional[bool] = None
    is_default: Optional[bool] = None


class CertificateTemplateResponse(BaseModel):
    id: int
    cert_type: str
    name: str
    title: str
    body: str
    signatory_name: Optional[str] = None
    signatory_title: Optional[str] = None
    is_active: bool
    is_default: bool
    school_id: int
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


# ---------------------------------------------------------------------------
# Issued certificates
# ---------------------------------------------------------------------------

class CertificateIssueRequest(BaseModel):
    student_id: int
    # Pick the template by id, or by cert_type (the default/active
    # template of that type is used). One of the two is required.
    template_id: Optional[int] = None
    cert_type: Optional[str] = Field(None, pattern=CERT_TYPE_PATTERN)
    issue_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    purpose: Optional[str] = Field(None, max_length=300)
    # Extra placeholder values, e.g. {"achievement": "1st position",
    # "academic_year": "2026-27"}. Keys must be known placeholders.
    extra: Dict[str, str] = Field(default_factory=dict)


class CertificateRevokeRequest(BaseModel):
    reason: Optional[str] = Field(None, max_length=1000)


class IssuedCertificateResponse(BaseModel):
    id: int
    template_id: Optional[int] = None
    student_id: int
    student_name: str
    student_code: str
    class_name: str
    section: Optional[str] = None
    cert_type: str
    serial_number: str
    title: str
    rendered_body: str
    purpose: Optional[str] = None
    extra: Dict[str, str] = Field(default_factory=dict)
    issue_date: str
    status: str
    signatory_name: Optional[str] = None
    signatory_title: Optional[str] = None
    revoked_reason: Optional[str] = None
    revoked_at: Optional[str] = None
    school_id: int
    created_at: Optional[str] = None


class CertificateVerifyResponse(BaseModel):
    """Result of verifying a serial number (staff-authenticated)."""

    found: bool
    valid: bool  # found and not revoked
    serial_number: str
    status: Optional[str] = None
    cert_type: Optional[str] = None
    title: Optional[str] = None
    student_name: Optional[str] = None
    student_code: Optional[str] = None
    class_name: Optional[str] = None
    issue_date: Optional[str] = None
    school_name: Optional[str] = None


# ---------------------------------------------------------------------------
# ID cards
# ---------------------------------------------------------------------------

class IdCardUpsertRequest(BaseModel):
    person_type: str = Field(..., pattern=r"^(student|staff)$")
    student_id: Optional[int] = None
    staff_id: Optional[int] = None
    card_number: Optional[str] = Field(None, min_length=1, max_length=50)
    photo_url: Optional[str] = Field(None, max_length=200000)
    blood_group: Optional[str] = Field(None, pattern=r"^(A|B|AB|O)[+-]$")
    emergency_contact: Optional[str] = Field(None, max_length=30)
    valid_from: Optional[str] = Field(None, pattern=DATE_PATTERN)
    valid_until: Optional[str] = Field(None, pattern=DATE_PATTERN)
    status: Optional[str] = Field(None, pattern=r"^(Active|Revoked|Lost)$")


class IdCardUpdateRequest(BaseModel):
    card_number: Optional[str] = Field(None, min_length=1, max_length=50)
    photo_url: Optional[str] = Field(None, max_length=200000)
    blood_group: Optional[str] = Field(None, pattern=r"^(A|B|AB|O)[+-]$")
    emergency_contact: Optional[str] = Field(None, max_length=30)
    valid_from: Optional[str] = Field(None, pattern=DATE_PATTERN)
    valid_until: Optional[str] = Field(None, pattern=DATE_PATTERN)
    status: Optional[str] = Field(None, pattern=r"^(Active|Revoked|Lost)$")


class IdCardResponse(BaseModel):
    id: int
    person_type: str
    student_id: Optional[int] = None
    staff_id: Optional[int] = None
    name: str
    # Student: class/section; staff: designation.
    detail_line: str
    code: str  # student_id code or staff code
    father_name: Optional[str] = None
    phone: Optional[str] = None
    card_number: str
    photo_url: Optional[str] = None
    blood_group: Optional[str] = None
    emergency_contact: Optional[str] = None
    valid_from: Optional[str] = None
    valid_until: Optional[str] = None
    qr_payload: Optional[str] = None
    status: str
    school_id: int
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class IdCardBulkPrintRequest(BaseModel):
    person_type: str = Field("student", pattern=r"^(student|staff)$")
    class_name: Optional[str] = Field(None, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    # Explicit profile ids; when empty, every matching person is printed
    # (profiles are created on demand for people who have none yet).
    ids: List[int] = Field(default_factory=list)
    valid_until: Optional[str] = Field(None, pattern=DATE_PATTERN)
    # PDF label language: "en" (default) or "ur"; invalid -> English.
    lang: str = "en"


# ---------------------------------------------------------------------------
# Admit cards
# ---------------------------------------------------------------------------

class AdmitCardBulkRequest(BaseModel):
    exam_term_id: int
    class_name: str = Field(..., min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    room: Optional[str] = Field(None, max_length=50)
    # Roll numbers: when roll_prefix is given, rolls are
    # "<prefix><start>, <prefix><start+1>, ..." in name order; otherwise
    # each student's own student_id code is used as the roll number.
    roll_prefix: Optional[str] = Field(None, max_length=30)
    roll_start: int = Field(1, ge=1, le=100000)
    # Re-generating refreshes roll/room/photo on existing cards.
    regenerate: bool = True


class AdmitCardResponse(BaseModel):
    id: int
    exam_term_id: int
    exam_term_name: str
    student_id: int
    student_name: str
    student_code: str
    father_name: Optional[str] = None
    class_name: str
    section: Optional[str] = None
    roll_number: str
    room: Optional[str] = None
    seat_number: Optional[str] = None
    photo_url: Optional[str] = None
    qr_payload: Optional[str] = None
    subjects: List[str] = Field(default_factory=list)
    status: str
    school_id: int
    created_at: Optional[str] = None


class AdmitCardBulkResponse(BaseModel):
    exam_term_id: int
    class_name: str
    section: Optional[str] = None
    created: int
    updated: int
    total: int
    cards: List[AdmitCardResponse] = Field(default_factory=list)
