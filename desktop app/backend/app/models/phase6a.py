"""Phase 6A: certificates + ID cards + admit cards (tenant-scoped).

All four tables carry TenantMixin.school_id. The Phase 3 session tenancy
filter applies once the coordinator imports these models in
``backend.app.db.base`` (so they are registered before the first request
populates the tenant-model cache); the Phase 6A service additionally
filters every query by the active school explicitly, so isolation holds
even if the import is late.

Tables
------
* ``certificate_templates`` - editable wording per certificate type
  (character / bonafide / leaving / merit / custom). The body may contain
  ``{placeholder}`` tokens rendered at issue time (see
  ``phase6a_service.PLACEHOLDERS``).
* ``issued_certificates`` - one row per certificate actually issued, with
  a unique serial number and a snapshot of the rendered title/body, so
  later template edits never change an already-issued certificate.
  Revocation is a status change (the record is kept for verification).
* ``id_card_profiles`` - card data for one student OR one staff member
  (photo_url, validity, QR payload). The person row itself stays in
  ``students`` / ``staff_members``; this table only holds card fields.
* ``admit_cards`` - one row per student per exam term (roll number,
  room/seat), bulk-generated for a class before an exam.
"""
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from backend.app.db.session import Base, TenantMixin

CERTIFICATE_TYPES = ("character", "bonafide", "leaving", "merit", "custom")
CERTIFICATE_STATUSES = ("Issued", "Revoked")
ID_CARD_PERSON_TYPES = ("student", "staff")
ID_CARD_STATUSES = ("Active", "Revoked", "Lost")
ADMIT_CARD_STATUSES = ("Issued", "Revoked")


def _now():
    return datetime.now(timezone.utc)


class CertificateTemplate(TenantMixin, Base):
    __tablename__ = "certificate_templates"
    __table_args__ = (
        UniqueConstraint(
            "school_id", "cert_type", "name",
            name="uq_cert_template_school_type_name",
        ),
        Index("ix_cert_template_type_active", "cert_type", "is_active"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    cert_type = Column(String(30), nullable=False, index=True)
    name = Column(String(150), nullable=False)
    title = Column(String(200), nullable=False)
    # Plain text with {placeholder} tokens; rendered on issue.
    body = Column(Text, nullable=False)
    signatory_name = Column(String(150), nullable=True)
    signatory_title = Column(String(100), nullable=True, default="Principal")
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    # The template picked when a certificate is issued by type only.
    is_default = Column(Boolean, default=False, nullable=False)
    created_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    def __repr__(self):
        return (
            f"<CertificateTemplate id={self.id} type={self.cert_type} "
            f"name='{self.name}' school={self.school_id}>"
        )


class IssuedCertificate(TenantMixin, Base):
    __tablename__ = "issued_certificates"
    __table_args__ = (
        # Serials embed the school id, but uniqueness is enforced per
        # school so a serial can never repeat inside one school.
        UniqueConstraint(
            "school_id", "serial_number", name="uq_issued_cert_serial"
        ),
        Index("ix_issued_cert_student", "student_id", "status"),
        Index("ix_issued_cert_type_date", "cert_type", "issue_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    # SET NULL: deleting a template never deletes issued records.
    template_id = Column(
        Integer,
        ForeignKey("certificate_templates.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    cert_type = Column(String(30), nullable=False, index=True)
    serial_number = Column(String(50), nullable=False, index=True)
    # Snapshots rendered at issue time (template edits do not rewrite
    # certificates that are already in parents' hands).
    title = Column(String(200), nullable=False)
    rendered_body = Column(Text, nullable=False)
    purpose = Column(String(300), nullable=True)
    # JSON object of the extra placeholder values used (achievement,
    # position, academic_year, ...), kept for audit/reprint.
    extra_data = Column(Text, nullable=True)
    issue_date = Column(String(20), nullable=False, index=True)  # YYYY-MM-DD
    status = Column(
        String(20), default="Issued", nullable=False, index=True
    )  # Issued|Revoked
    signatory_name = Column(String(150), nullable=True)
    signatory_title = Column(String(100), nullable=True)
    issued_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    revoked_reason = Column(Text, nullable=True)
    revoked_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    revoked_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    student = relationship("Student")
    template = relationship("CertificateTemplate")

    def __repr__(self):
        return (
            f"<IssuedCertificate id={self.id} serial={self.serial_number} "
            f"type={self.cert_type} status={self.status} "
            f"school={self.school_id}>"
        )


class IdCardProfile(TenantMixin, Base):
    """ID-card data for one student or one staff member.

    Exactly one of ``student_id`` / ``staff_id`` is set (enforced in the
    service layer; the unique constraints below use NULL-distinct
    semantics so one profile per person per school holds).
    """

    __tablename__ = "id_card_profiles"
    __table_args__ = (
        UniqueConstraint(
            "school_id", "card_number", name="uq_id_card_number"
        ),
        UniqueConstraint(
            "school_id", "student_id", name="uq_id_card_student"
        ),
        UniqueConstraint("school_id", "staff_id", name="uq_id_card_staff"),
        Index("ix_id_card_person_status", "person_type", "status"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    person_type = Column(String(10), nullable=False, index=True)  # student|staff
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    staff_id = Column(
        Integer,
        ForeignKey("staff_members.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    card_number = Column(String(50), nullable=False, index=True)
    # A URL or a data:image/...;base64 value. Remote URLs are printed as
    # stored (never fetched server-side); data URLs are embedded in PDFs.
    photo_url = Column(Text, nullable=True)
    blood_group = Column(String(10), nullable=True)
    emergency_contact = Column(String(30), nullable=True)
    valid_from = Column(String(20), nullable=True)  # YYYY-MM-DD
    valid_until = Column(String(20), nullable=True)  # YYYY-MM-DD
    # Text encoded in the printed QR code (regenerated when card data
    # changes; stored so the exact payload is auditable).
    qr_payload = Column(Text, nullable=True)
    status = Column(
        String(20), default="Active", nullable=False, index=True
    )  # Active|Revoked|Lost
    issued_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    student = relationship("Student")
    staff = relationship("StaffMember")

    def __repr__(self):
        return (
            f"<IdCardProfile id={self.id} {self.person_type} "
            f"card={self.card_number} status={self.status} "
            f"school={self.school_id}>"
        )


class AdmitCard(TenantMixin, Base):
    """Exam admit card record: one per student per exam term."""

    __tablename__ = "admit_cards"
    __table_args__ = (
        UniqueConstraint(
            "school_id", "exam_term_id", "student_id",
            name="uq_admit_card_term_student",
        ),
        Index("ix_admit_card_term_class", "exam_term_id", "class_name"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    exam_term_id = Column(
        Integer,
        ForeignKey("exam_terms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Class/section snapshot at generation time.
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), nullable=True)
    roll_number = Column(String(50), nullable=False)
    room = Column(String(50), nullable=True)
    seat_number = Column(String(30), nullable=True)
    # Copied from the student's ID-card profile when one exists.
    photo_url = Column(Text, nullable=True)
    qr_payload = Column(Text, nullable=True)
    status = Column(
        String(20), default="Issued", nullable=False, index=True
    )  # Issued|Revoked
    issued_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

    student = relationship("Student")
    exam_term = relationship("ExamTerm")

    def __repr__(self):
        return (
            f"<AdmitCard id={self.id} term={self.exam_term_id} "
            f"student={self.student_id} roll={self.roll_number} "
            f"school={self.school_id}>"
        )
