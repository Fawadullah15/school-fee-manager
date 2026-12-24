from typing import List, Optional, Dict
from pydantic import BaseModel, Field, ConfigDict


# ==========================================
# 1. Aging & Summary Schemas
# ==========================================

class AgingBracketItem(BaseModel):
    bracket_key: str  # "current", "1_30", "31_60", "61_90", "90_plus"
    bracket_label: str  # "Current", "1–30 Days", "31–60 Days", "61–90 Days", "90+ Days"
    amount: float
    formatted_amount: str
    student_count: int
    percentage: float


class DuesSummaryResponse(BaseModel):
    total_outstanding: float
    formatted_total_outstanding: str
    students_with_dues_count: int
    current_period_outstanding: float
    formatted_current_period_outstanding: str
    previous_period_arrears: float
    formatted_previous_period_arrears: str
    oldest_overdue_days: int
    aging_breakdown: List[AgingBracketItem]
    is_reconciled: bool = True
    reconciliation_message: str = "All student, class, and aging balances reconcile with total outstanding dues."


# ==========================================
# 2. Student Dues Schemas
# ==========================================

class StudentDuesItem(BaseModel):
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    guardian_phone: str
    status: str
    total_charges: float
    total_paid: float
    outstanding_balance: float
    formatted_total_charges: str
    formatted_total_paid: str
    formatted_total_outstanding: str
    oldest_due_date: Optional[str] = None
    oldest_billing_period: Optional[str] = None
    age_in_days: int = 0
    aging_bracket: str = "Current"


class StudentDuesListResponse(BaseModel):
    items: List[StudentDuesItem]
    total: int
    page: int
    page_size: int
    total_pages: int


# ==========================================
# 3. Class-wise Summary Schemas
# ==========================================

class ClassDuesSummaryItem(BaseModel):
    class_name: str
    total_students: int
    students_with_dues: int
    total_billed: float
    total_paid: float
    total_outstanding: float
    formatted_total_billed: str
    formatted_total_paid: str
    formatted_total_outstanding: str
    current_amount: float
    overdue_amount: float
    formatted_current_amount: str
    formatted_overdue_amount: str


class ClassDuesSummaryResponse(BaseModel):
    items: List[ClassDuesSummaryItem]
    total_classes: int
    overall_outstanding: float
    formatted_overall_outstanding: str


# ==========================================
# 4. Student Itemized Voucher Detail Schemas
# ==========================================

class StudentVoucherDuesDetailItem(BaseModel):
    monthly_fee_id: int
    billing_year: int
    billing_month: int
    billing_period: str
    due_date: Optional[str] = None
    current_amount: float
    previous_arrears: float
    total_due: float
    paid_amount: float
    outstanding_amount: float
    formatted_current_amount: str
    formatted_previous_arrears: str
    formatted_total_due: str
    formatted_paid_amount: str
    formatted_outstanding: str
    age_in_days: int = 0
    aging_bracket: str = "Current"
    status: str


class StudentDuesDetailResponse(BaseModel):
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    guardian_phone: str
    status: str
    total_billed: float
    total_paid: float
    total_outstanding: float
    formatted_total_billed: str
    formatted_total_paid: str
    formatted_total_outstanding: str
    vouchers: List[StudentVoucherDuesDetailItem]
