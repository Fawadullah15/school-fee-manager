"""Phase 7B schemas: customization, website CMS, admissions, enquiries."""
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

HEX = r"^#[0-9a-fA-F]{6}$"
DATE = r"^\d{4}-\d{2}-\d{2}$"
SLUG_KEY = r"^[a-z][a-z0-9_]{1,59}$"


class ThemeUpdate(BaseModel):
    primary_color: Optional[str] = Field(None, pattern=HEX)
    secondary_color: Optional[str] = Field(None, pattern=HEX)
    accent_color: Optional[str] = Field(None, pattern=HEX)
    background_color: Optional[str] = Field(None, pattern=HEX)
    text_color: Optional[str] = Field(None, pattern=HEX)
    font_family: Optional[str] = Field(
        None, min_length=1, max_length=80,
        pattern=r"^[A-Za-z0-9 ,\-']+$")
    logo_url: Optional[str] = Field(
        None, max_length=500,
        pattern=r"^(https?://[^\s]*|/[^/\s][^\s]*|/)$|^data:image/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$")
    dark_mode_default: Optional[bool] = None
    tokens: Optional[Dict[str, Any]] = None


class ThemeResponse(BaseModel):
    primary_color: str; secondary_color: str; accent_color: str
    background_color: str; text_color: str; font_family: str
    logo_url: Optional[str] = None; dark_mode_default: bool; school_id: int
    tokens: Dict[str, Any] = {}


class ReportLayoutUpdate(BaseModel):
    layout: Optional[str] = Field(None, pattern=r"^(classic|modern|compact)$")
    paper_size: Optional[str] = Field(None, pattern=r"^(A4|A5|Letter|Thermal80|Thermal58)$")
    orientation: Optional[str] = Field(None, pattern=r"^(portrait|landscape)$")
    show_logo: Optional[bool] = None
    show_school_address: Optional[bool] = None
    show_signature: Optional[bool] = None
    header_text: Optional[str] = Field(None, max_length=300)
    footer_text: Optional[str] = Field(None, max_length=300)
    options: Optional[Dict[str, Any]] = None


class ReportLayoutResponse(BaseModel):
    layout: str; paper_size: str; orientation: str
    show_logo: bool; show_school_address: bool; show_signature: bool
    header_text: Optional[str] = None; footer_text: Optional[str] = None
    options: Dict[str, Any] = {}; school_id: int


class ModuleToggleUpdate(BaseModel):
    modules: Dict[str, bool]


class ModuleCheckRequest(BaseModel):
    module: str = Field(..., min_length=1, max_length=50)


class WebsiteProfileUpdate(BaseModel):
    is_published: Optional[bool] = None
    tagline: Optional[str] = Field(None, max_length=300)
    about_text: Optional[str] = Field(None, max_length=10000)
    contact_email: Optional[str] = Field(None, max_length=200)
    contact_phone: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = Field(None, max_length=1000)
    admissions_open: Optional[bool] = None
    admissions_note: Optional[str] = Field(None, max_length=500)


class WebsiteProfileResponse(BaseModel):
    is_published: bool; tagline: Optional[str] = None
    about_text: Optional[str] = None; contact_email: Optional[str] = None
    contact_phone: Optional[str] = None; address: Optional[str] = None
    admissions_open: bool; admissions_note: Optional[str] = None
    school_id: int; school_slug: Optional[str] = None


class SectionCreate(BaseModel):
    section_type: str = Field("custom", pattern=r"^(hero|about|programs|admissions|facilities|gallery|news|contact|custom)$")
    title: str = Field(..., min_length=1, max_length=200)
    subtitle: Optional[str] = Field(None, max_length=300)
    body: Optional[str] = Field(None, max_length=20000)
    image_url: Optional[str] = Field(None, max_length=500, pattern=r"^(https?://[^\s]*|/[^/\s][^\s]*|/)$")
    sort_order: int = 0
    is_published: bool = False


class SectionUpdate(BaseModel):
    section_type: Optional[str] = Field(None, pattern=r"^(hero|about|programs|admissions|facilities|gallery|news|contact|custom)$")
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    subtitle: Optional[str] = Field(None, max_length=300)
    body: Optional[str] = Field(None, max_length=20000)
    image_url: Optional[str] = Field(None, max_length=500, pattern=r"^(https?://[^\s]*|/[^/\s][^\s]*|/)$")
    sort_order: Optional[int] = None
    is_published: Optional[bool] = None


class SectionResponse(BaseModel):
    id: int; section_type: str; title: str
    subtitle: Optional[str] = None; body: Optional[str] = None
    image_url: Optional[str] = None; sort_order: int; is_published: bool
    school_id: int


class CustomFieldCreate(BaseModel):
    field_key: str = Field(..., pattern=SLUG_KEY)
    label: str = Field(..., min_length=1, max_length=150)
    field_type: str = Field("text", pattern=r"^(text|number|date|boolean|select|textarea)$")
    options: List[str] = []
    is_required: bool = False
    is_active: bool = True
    sort_order: int = 0
    help_text: Optional[str] = Field(None, max_length=300)


class CustomFieldUpdate(BaseModel):
    label: Optional[str] = Field(None, min_length=1, max_length=150)
    options: Optional[List[str]] = None
    is_required: Optional[bool] = None
    is_active: Optional[bool] = None
    sort_order: Optional[int] = None
    help_text: Optional[str] = Field(None, max_length=300)


class CustomFieldResponse(BaseModel):
    id: int; field_key: str; label: str; field_type: str
    options: List[str] = []; is_required: bool; is_active: bool
    sort_order: int; help_text: Optional[str] = None; school_id: int


class CustomValuesUpdate(BaseModel):
    # field_key -> value (string/number/bool); null clears a value.
    values: Dict[str, Any]


class AdmissionPublicSubmit(BaseModel):
    child_first_name: str = Field(..., min_length=1, max_length=100)
    child_last_name: Optional[str] = Field("", max_length=100)
    date_of_birth: Optional[str] = Field(None, pattern=DATE)
    gender: Optional[str] = Field(None, max_length=20)
    class_applying_for: str = Field(..., min_length=1, max_length=50)
    previous_school: Optional[str] = Field(None, max_length=200)
    guardian_name: str = Field(..., min_length=1, max_length=150)
    guardian_phone: str = Field(..., min_length=7, max_length=30)
    guardian_email: Optional[str] = Field(None, max_length=200)
    address: Optional[str] = Field(None, max_length=1000)
    message: Optional[str] = Field(None, max_length=2000)
    # Honeypot: real parents never fill this hidden field.
    website: Optional[str] = Field(None, max_length=200)


class AdmissionReview(BaseModel):
    status: str = Field(..., pattern=r"^(UnderReview|Approved|Rejected|Waitlisted)$")
    review_note: Optional[str] = Field(None, max_length=2000)


class AdmissionConvert(BaseModel):
    section: Optional[str] = Field(None, max_length=20)
    monthly_fee: float = Field(0.0, ge=0)
    admission_date: Optional[str] = Field(None, pattern=DATE)


class AdmissionResponse(BaseModel):
    id: int; reference_code: str; child_first_name: str
    child_last_name: Optional[str] = ""; date_of_birth: Optional[str] = None
    gender: Optional[str] = None; class_applying_for: str
    previous_school: Optional[str] = None; guardian_name: str
    guardian_phone: str; guardian_email: Optional[str] = None
    address: Optional[str] = None; message: Optional[str] = None
    status: str; review_note: Optional[str] = None
    converted_student_id: Optional[int] = None
    enquiry_id: Optional[int] = None; school_id: int
    created_at: Optional[str] = None


class EnquiryCreate(BaseModel):
    parent_name: str = Field(..., min_length=1, max_length=150)
    phone: str = Field(..., min_length=7, max_length=30)
    email: Optional[str] = Field(None, max_length=200)
    child_name: Optional[str] = Field(None, max_length=150)
    class_interested: Optional[str] = Field(None, max_length=50)
    source: str = Field("WalkIn", pattern=r"^(WalkIn|Phone|Website|Referral|SocialMedia|Other)$")
    stage: str = Field("New", pattern=r"^(New|Contacted|VisitScheduled|Visited|Applied|Enrolled|Lost)$")
    notes: Optional[str] = Field(None, max_length=5000)
    next_follow_up_date: Optional[str] = Field(None, pattern=DATE)


class EnquiryUpdate(BaseModel):
    parent_name: Optional[str] = Field(None, min_length=1, max_length=150)
    phone: Optional[str] = Field(None, min_length=7, max_length=30)
    email: Optional[str] = Field(None, max_length=200)
    child_name: Optional[str] = Field(None, max_length=150)
    class_interested: Optional[str] = Field(None, max_length=50)
    source: Optional[str] = Field(None, pattern=r"^(WalkIn|Phone|Website|Referral|SocialMedia|Other)$")
    stage: Optional[str] = Field(None, pattern=r"^(New|Contacted|VisitScheduled|Visited|Applied|Enrolled|Lost)$")
    notes: Optional[str] = Field(None, max_length=5000)
    next_follow_up_date: Optional[str] = Field(None, pattern=DATE)
    lost_reason: Optional[str] = Field(None, max_length=300)


class FollowUpCreate(BaseModel):
    note: str = Field(..., min_length=1, max_length=5000)
    follow_up_date: Optional[str] = Field(None, pattern=DATE)
    stage: Optional[str] = Field(None, pattern=r"^(New|Contacted|VisitScheduled|Visited|Applied|Enrolled|Lost)$")


class EnquiryResponse(BaseModel):
    id: int; parent_name: str; phone: str; email: Optional[str] = None
    child_name: Optional[str] = None; class_interested: Optional[str] = None
    source: str; stage: str; notes: Optional[str] = None
    next_follow_up_date: Optional[str] = None
    lost_reason: Optional[str] = None
    converted_admission_id: Optional[int] = None; school_id: int
    created_at: Optional[str] = None


class FollowUpResponse(BaseModel):
    id: int; enquiry_id: int; note: str
    follow_up_date: Optional[str] = None; school_id: int
    created_at: Optional[str] = None
