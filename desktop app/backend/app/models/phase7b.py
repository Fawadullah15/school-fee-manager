"""Phase 7B: themes, custom fields, report layouts, module toggles,
school website CMS, online admissions + letters, enquiry CRM.

All tables carry TenantMixin.school_id. Public (unauthenticated) reads are
slug-scoped in the service and only ever expose published website content;
admission/enquiry rows are never public. The service filters every query
by school_id explicitly, so isolation holds even before the coordinator
registers these models in ``backend.app.db.base``.
"""
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String,
    Text, UniqueConstraint,
)

from backend.app.db.session import Base, TenantMixin

SECTION_TYPES = ("hero", "about", "programs", "admissions", "facilities",
                 "gallery", "news", "contact", "custom")
FIELD_TYPES = ("text", "number", "date", "boolean", "select", "textarea")
ADMISSION_STATUSES = ("Submitted", "UnderReview", "Approved", "Rejected",
                      "Waitlisted", "Converted")
ENQUIRY_STAGES = ("New", "Contacted", "VisitScheduled", "Visited",
                  "Applied", "Enrolled", "Lost")
ENQUIRY_SOURCES = ("WalkIn", "Phone", "Website", "Referral", "SocialMedia",
                   "Other")
# Module keys a school may switch on/off for its own workspace. Core
# modules (students/fees/payments) are deliberately not toggleable.
TOGGLEABLE_MODULES = (
    "attendance", "exams", "transport", "payroll", "timetable", "library",
    "inventory", "homework", "parent_portal", "website", "admissions",
    "enquiries", "certificates", "id_cards", "sms", "whatsapp",
    "hostel", "behaviour", "online_exams", "store",
)
# Minimal menu: these stay hidden until a school turns them on in
# Customization > Modules. Explicit saved choices are preserved.
DEFAULT_OFF_MODULES = frozenset({
    "library", "inventory", "store", "hostel", "behaviour",
    "online_exams",
})
REPORT_LAYOUTS = ("classic", "modern", "compact")
PAPER_SIZES = ("A4", "A5", "Letter", "Thermal80", "Thermal58")


def _now():
    return datetime.now(timezone.utc)


class _Timestamps:
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class ThemeSetting(TenantMixin, _Timestamps, Base):
    """One row per school: workspace/website colours."""
    __tablename__ = "theme_settings"
    __table_args__ = (UniqueConstraint("school_id", name="uq_theme_school"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    primary_color = Column(String(7), default="#101114", nullable=False)
    secondary_color = Column(String(7), default="#eef0f3", nullable=False)
    accent_color = Column(String(7), default="#93c5fd", nullable=False)
    background_color = Column(String(7), default="#f6f7f9", nullable=False)
    text_color = Column(String(7), default="#141519", nullable=False)
    # JSON object: extended whole-site tokens (sidebar, card, charts,
    # radius, hover). Empty = Mono Pastel reference defaults.
    tokens_json = Column(Text, default="{}", nullable=False)
    font_family = Column(String(80), default="Inter", nullable=False)
    logo_url = Column(String(500), nullable=True)
    dark_mode_default = Column(Boolean, default=False, nullable=False)


class ReportLayoutSetting(TenantMixin, _Timestamps, Base):
    """One row per school: how printed reports/vouchers look."""
    __tablename__ = "report_layout_settings"
    __table_args__ = (UniqueConstraint("school_id", name="uq_report_layout_school"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    layout = Column(String(20), default="classic", nullable=False)
    paper_size = Column(String(20), default="A4", nullable=False)
    orientation = Column(String(10), default="portrait", nullable=False)
    show_logo = Column(Boolean, default=True, nullable=False)
    show_school_address = Column(Boolean, default=True, nullable=False)
    show_signature = Column(Boolean, default=True, nullable=False)
    header_text = Column(String(300), nullable=True)
    footer_text = Column(String(300), nullable=True)
    # JSON object string: extra per-report options, e.g. {"dues":{"aging":true}}
    options_json = Column(Text, default="{}", nullable=False)


class ModuleToggle(TenantMixin, _Timestamps, Base):
    __tablename__ = "module_toggles"
    __table_args__ = (
        UniqueConstraint("school_id", "module_key", name="uq_module_school_key"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    module_key = Column(String(50), nullable=False, index=True)
    is_enabled = Column(Boolean, default=True, nullable=False)


class WebsiteProfile(TenantMixin, _Timestamps, Base):
    """One row per school: public website identity + publish switch."""
    __tablename__ = "website_profiles"
    __table_args__ = (UniqueConstraint("school_id", name="uq_website_profile_school"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    is_published = Column(Boolean, default=False, nullable=False, index=True)
    tagline = Column(String(300), nullable=True)
    about_text = Column(Text, nullable=True)
    contact_email = Column(String(200), nullable=True)
    contact_phone = Column(String(30), nullable=True)
    address = Column(Text, nullable=True)
    admissions_open = Column(Boolean, default=False, nullable=False)
    admissions_note = Column(String(500), nullable=True)


class WebsiteSection(TenantMixin, _Timestamps, Base):
    __tablename__ = "website_sections"
    __table_args__ = (Index("ix_website_section_order", "school_id", "sort_order"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    section_type = Column(String(30), default="custom", nullable=False, index=True)
    title = Column(String(200), nullable=False)
    subtitle = Column(String(300), nullable=True)
    body = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    sort_order = Column(Integer, default=0, nullable=False)
    is_published = Column(Boolean, default=False, nullable=False, index=True)


class CustomFieldDefinition(TenantMixin, _Timestamps, Base):
    __tablename__ = "custom_field_definitions"
    __table_args__ = (
        UniqueConstraint("school_id", "field_key", name="uq_custom_field_school_key"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    field_key = Column(String(60), nullable=False, index=True)  # slug
    label = Column(String(150), nullable=False)
    field_type = Column(String(20), default="text", nullable=False)
    # JSON array string of choices, required for field_type=select.
    options_json = Column(Text, default="[]", nullable=False)
    is_required = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    sort_order = Column(Integer, default=0, nullable=False)
    help_text = Column(String(300), nullable=True)


class CustomFieldValue(TenantMixin, _Timestamps, Base):
    """Value of one custom field on one student (stored as text, typed
    validation happens in the service against the definition)."""
    __tablename__ = "custom_field_values"
    __table_args__ = (
        UniqueConstraint("school_id", "definition_id", "student_id",
                         name="uq_custom_value_school_def_student"),
        Index("ix_custom_value_student", "school_id", "student_id"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    definition_id = Column(Integer, ForeignKey("custom_field_definitions.id",
                                               ondelete="CASCADE"), nullable=False)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    value = Column(Text, nullable=True)


class AdmissionApplication(TenantMixin, _Timestamps, Base):
    __tablename__ = "admission_applications"
    __table_args__ = (
        UniqueConstraint("school_id", "reference_code",
                         name="uq_admission_school_reference"),
        Index("ix_admission_status", "school_id", "status"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    reference_code = Column(String(30), nullable=False, index=True)
    child_first_name = Column(String(100), nullable=False)
    child_last_name = Column(String(100), nullable=True, default="")
    date_of_birth = Column(String(20), nullable=True)
    gender = Column(String(20), nullable=True)
    class_applying_for = Column(String(50), nullable=False)
    previous_school = Column(String(200), nullable=True)
    guardian_name = Column(String(150), nullable=False)
    guardian_phone = Column(String(30), nullable=False, index=True)
    guardian_email = Column(String(200), nullable=True)
    address = Column(Text, nullable=True)
    message = Column(Text, nullable=True)
    status = Column(String(20), default="Submitted", nullable=False, index=True)
    review_note = Column(Text, nullable=True)
    reviewed_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"),
                                 nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    # Set on conversion; conversion is idempotent via this link.
    converted_student_id = Column(Integer, ForeignKey("students.id",
                                                     ondelete="SET NULL"),
                                  nullable=True)
    # Plain integer (no FK): enquiries <-> admissions reference each
    # other, and a circular FK cannot be created in one migration step.
    enquiry_id = Column(Integer, nullable=True, index=True)
    source_ip = Column(String(64), nullable=True)


class Enquiry(TenantMixin, _Timestamps, Base):
    __tablename__ = "enquiries"
    __table_args__ = (Index("ix_enquiry_stage", "school_id", "stage"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    parent_name = Column(String(150), nullable=False)
    phone = Column(String(30), nullable=False, index=True)
    email = Column(String(200), nullable=True)
    child_name = Column(String(150), nullable=True)
    class_interested = Column(String(50), nullable=True)
    source = Column(String(30), default="WalkIn", nullable=False)
    stage = Column(String(30), default="New", nullable=False, index=True)
    notes = Column(Text, nullable=True)
    assigned_to_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"),
                                 nullable=True)
    next_follow_up_date = Column(String(20), nullable=True)  # YYYY-MM-DD
    lost_reason = Column(String(300), nullable=True)
    converted_admission_id = Column(Integer, nullable=True, index=True)


class EnquiryFollowUp(TenantMixin, _Timestamps, Base):
    __tablename__ = "enquiry_follow_ups"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    enquiry_id = Column(Integer, ForeignKey("enquiries.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    note = Column(Text, nullable=False)
    follow_up_date = Column(String(20), nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"),
                                nullable=True)
