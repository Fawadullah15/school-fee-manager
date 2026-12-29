"""Phase 4: parent portal + notices schemas."""
from typing import List, Optional

from pydantic import BaseModel, Field


class ParentAccountCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    phone: str = Field(..., min_length=7, max_length=30)
    # Optional admin-chosen PIN (6-12 digits); generated when omitted.
    pin: Optional[str] = Field(None, min_length=6, max_length=12)
    student_ids: List[int] = Field(default_factory=list)
    # Also link every student in this school whose guardian_phone matches.
    auto_link_by_phone: bool = True
    relationship: Optional[str] = Field(None, max_length=50)


class ParentAccountUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    is_active: Optional[bool] = None


class ParentStudentsUpdate(BaseModel):
    student_ids: List[int] = Field(default_factory=list)
    relationship: Optional[str] = Field(None, max_length=50)


class ParentChildSummary(BaseModel):
    student_id: int
    student_code: str
    name: str
    class_name: str
    section: Optional[str] = None
    status: str
    total_due: float
    total_paid: float
    balance: float


class ParentAccountResponse(BaseModel):
    id: int
    name: str
    phone: str
    is_active: bool
    school_id: int
    children: List[ParentChildSummary] = Field(default_factory=list)
    # Present only on create / PIN reset (shown once to the admin).
    pin: Optional[str] = None


class ParentLoginRequest(BaseModel):
    phone: str = Field(..., min_length=7, max_length=30)
    pin: str = Field(..., min_length=4, max_length=12)  # existing 4-digit PINs still sign in
    # Needed only when the same phone+PIN exists in more than one school.
    school_slug: Optional[str] = Field(None, max_length=80)
    school_code: Optional[str] = Field(None, max_length=80)


class ParentLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    parent_name: str
    school_id: int
    school_name: str
    must_change_pin: bool = False


class ParentFeeRecord(BaseModel):
    billing_period: str
    billing_year: int
    billing_month: int
    class_name: str
    due_date: Optional[str] = None
    current_amount: float
    previous_arrears: float
    late_fee: float
    total_due: float
    paid_amount: float
    balance: float
    status: str


class ParentPaymentRecord(BaseModel):
    receipt_number: str
    payment_date: str
    amount: float
    payment_method: str
    is_reversed: bool


class ParentChildDetail(BaseModel):
    child: ParentChildSummary
    fees: List[ParentFeeRecord] = Field(default_factory=list)
    payments: List[ParentPaymentRecord] = Field(default_factory=list)


class NoticeCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1)
    audience: str = Field("school", pattern="^(school|class)$")
    class_name: Optional[str] = Field(None, max_length=50)
    is_published: bool = True
    expires_at: Optional[str] = None  # ISO datetime


class NoticeUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    body: Optional[str] = Field(None, min_length=1)
    audience: Optional[str] = Field(None, pattern="^(school|class)$")
    class_name: Optional[str] = Field(None, max_length=50)
    is_published: Optional[bool] = None
    expires_at: Optional[str] = None


class NoticeResponse(BaseModel):
    id: int
    title: str
    body: str
    audience: str
    class_name: Optional[str] = None
    section: Optional[str] = None
    is_published: bool
    published_at: Optional[str] = None
    expires_at: Optional[str] = None
    school_id: int
