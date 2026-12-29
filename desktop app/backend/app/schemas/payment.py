from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator, ConfigDict


# ==========================================
# 1. Payment & Allocation Schemas
# ==========================================

class PaymentAllocationCreate(BaseModel):
    monthly_fee_id: int = Field(..., description="Target MonthlyFee voucher ID")
    amount: float = Field(..., gt=0.0, description="Amount allocated to this voucher")


class PaymentAllocationResponse(BaseModel):
    id: int
    monthly_fee_id: int
    billing_period: str
    allocated_amount: float
    formatted_allocated_amount: str

    model_config = ConfigDict(from_attributes=True)


VALID_PAYMENT_METHODS = ["Cash", "Bank", "Easypaisa", "Other"]


class PaymentCreate(BaseModel):
    student_id: int = Field(..., description="Student database ID")
    amount: float = Field(..., gt=0.0, description="Total payment amount collected in PKR")
    payment_method: str = Field(default="Cash", description="Payment method: Cash, Bank, Easypaisa, Other")
    payment_date: str = Field(..., description="Payment date in ISO format YYYY-MM-DD")
    reference_number: Optional[str] = Field(None, description="Optional payment reference / receipt notes")
    notes: Optional[str] = Field(None, description="Optional payment remarks")
    idempotency_key: Optional[str] = Field(None, max_length=100, description="Optional unique client idempotency token")
    allocations: Optional[List[PaymentAllocationCreate]] = Field(
        None,
        description="Optional explicit voucher allocations. If omitted, auto-allocates to oldest unpaid vouchers.",
    )

    @field_validator("payment_method")
    @classmethod
    def validate_method(cls, v: str) -> str:
        if not v:
            return "Cash"
        cleaned = v.strip().title()
        if cleaned in ["Easypaisa", "Easy Paisa", "Easy-Paisa", "Jazzcash", "Jazz Cash"]:
            return "Easypaisa"
        if cleaned in ["Bank", "Bank Transfer", "Online Bank"]:
            return "Bank"
        if cleaned in ["Cash"]:
            return "Cash"
        if cleaned in ["Other", "Cheque", "Online Transfer"]:
            return "Other"
        if cleaned not in VALID_PAYMENT_METHODS:
            raise ValueError(f"Invalid payment method '{v}'. Allowed methods: {', '.join(VALID_PAYMENT_METHODS)}.")
        return cleaned


class PaymentUpdate(BaseModel):
    payment_method: Optional[str] = Field(None, description="Updated payment method: Cash, Bank, Easypaisa, Other")
    reference_number: Optional[str] = Field(None, description="Optional updated reference / slip number")
    notes: Optional[str] = Field(None, description="Optional updated cashier remarks / notes")

    @field_validator("payment_method")
    @classmethod
    def validate_update_method(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            if not v.strip():
                return "Cash"
            cleaned = v.strip().title()
            if cleaned in ["Easypaisa", "Easy Paisa", "Easy-Paisa", "Jazzcash", "Jazz Cash"]:
                return "Easypaisa"
            if cleaned in ["Bank", "Bank Transfer", "Online Bank"]:
                return "Bank"
            if cleaned in ["Cash"]:
                return "Cash"
            if cleaned in ["Other", "Cheque", "Online Transfer"]:
                return "Other"
            if cleaned not in VALID_PAYMENT_METHODS:
                raise ValueError(f"Invalid payment method '{v}'. Allowed methods: {', '.join(VALID_PAYMENT_METHODS)}.")
            return cleaned
        return v



class PaymentResponse(BaseModel):
    id: int
    receipt_number: str
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    payment_date: str
    amount: float
    formatted_amount: str
    payment_method: str
    reference_number: Optional[str]
    notes: Optional[str]
    is_reversed: bool
    reversed_at: Optional[datetime]
    reversal_reason: Optional[str]
    allocations: List[PaymentAllocationResponse]
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PaymentListResponse(BaseModel):
    items: List[PaymentResponse]
    total: int
    total_collected: float = 0.0
    page: int
    page_size: int
    total_pages: int



class PaymentReversalRequest(BaseModel):
    reason: str = Field(..., min_length=3, description="Audit justification for reversing the payment")


# ==========================================
# 2. Outstanding Fees Schemas
# ==========================================

class StudentOutstandingFeeResponse(BaseModel):
    monthly_fee_id: int
    billing_year: int
    billing_month: int
    billing_period: str
    due_date: Optional[str]
    current_amount: float
    previous_arrears: float
    late_fee: float = 0.0
    total_due: float
    paid_amount: float
    outstanding_amount: float
    formatted_current_amount: str = "Rs. 0"
    formatted_previous_arrears: str = "Rs. 0"
    formatted_late_fee: str = "Rs. 0"
    formatted_total_due: str
    formatted_paid_amount: str
    formatted_outstanding: str
    is_penalty_waived: bool = False
    status: str


class StudentOutstandingSummaryResponse(BaseModel):
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    guardian_phone: str
    total_outstanding: float
    formatted_total_outstanding: str
    unpaid_vouchers: List[StudentOutstandingFeeResponse]


# ==========================================
# 3. Student Ledger Schemas
# ==========================================

class StudentLedgerEntry(BaseModel):
    date: str
    description: str
    reference: str
    debit: Optional[float] = None
    credit: Optional[float] = None
    formatted_debit: str = "—"
    formatted_credit: str = "—"
    running_balance: float
    formatted_balance: str
    is_reversed: bool = False
    voucher_id: Optional[int] = None
    payment_id: Optional[int] = None


class StudentLedgerResponse(BaseModel):
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    total_billed: float
    total_paid: float
    current_balance: float
    formatted_total_billed: str
    formatted_total_paid: str
    formatted_current_balance: str
    entries: List[StudentLedgerEntry]


# ==========================================
# 4. Printable Payment Receipt Schemas
# ==========================================

class ReceiptAllocationItem(BaseModel):
    monthly_fee_id: int
    billing_period: str
    current_amount: float
    previous_arrears: float
    late_fee: float = 0.0
    total_due: float
    allocated_amount: float
    voucher_remaining_balance: float
    formatted_current_amount: str
    formatted_previous_arrears: str
    formatted_late_fee: str = "Rs. 0"
    formatted_total_due: str
    formatted_allocated_amount: str
    formatted_voucher_remaining_balance: str
    voucher_status: str


class PaymentReceiptResponse(BaseModel):
    # School Branding
    school_name: str
    school_address: str
    school_phone: str
    school_email: Optional[str]
    school_website: Optional[str]
    logo_data_url: Optional[str]
    receipt_footer: str
    thermal_width: str

    # Transaction Info
    payment_id: int
    receipt_number: str
    payment_date: str
    payment_method: str
    reference_number: Optional[str]
    notes: Optional[str]
    is_reversed: bool

    # Student Info
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    section: Optional[str] = "—"
    guardian_phone: str

    # Financials
    amount_paid: float
    formatted_amount_paid: str
    previous_balance: float = 0.0
    formatted_previous_balance: str = "Rs. 0"
    allocations: List[ReceiptAllocationItem]
    student_total_outstanding_remaining: float
    formatted_total_outstanding_remaining: str


# ==========================================
# 5. Bulk Payment Receipts Schemas
# ==========================================

class BulkReceiptsRequest(BaseModel):
    payment_ids: Optional[List[int]] = Field(None, description="Specific payment IDs to include in bulk receipt")
    student_ids: Optional[List[int]] = Field(None, description="Filter payments by selected student IDs")
    class_name: Optional[str] = Field(None, description="Filter by class name")
    section: Optional[str] = Field(None, description="Filter by section")
    date_from: Optional[str] = Field(None, description="Start date (YYYY-MM-DD)")
    date_to: Optional[str] = Field(None, description="End date (YYYY-MM-DD)")
    preset: Optional[str] = Field(None, description="Date preset: today, this_week, this_month, all")
    search: Optional[str] = Field(None, description="Search term for student name, ID, or receipt number")
    sort_by: Optional[str] = Field("date_desc", description="Sort by: date_desc, date_asc, student_name, receipt_number, class")
    lang: str = Field("en", description="PDF label language: en|ur, invalid -> en")


class BulkPaymentReceiptsResponse(BaseModel):
    total_receipts: int
    total_amount_collected: float
    formatted_total_amount: str
    selected_students_count: Optional[int] = None
    students_with_payments_count: int
    students_without_payments_count: int
    receipts: List[PaymentReceiptResponse]


class BulkReceiptPDFResponse(BaseModel):
    file_id: str
    file_name: str
    total_receipts: int
    download_url: str


# ==========================================
# 6. Student Financial History Schemas
# ==========================================

class StudentFinancialHeaderInfo(BaseModel):
    id: int
    student_id: str
    full_name: str
    father_name: str
    class_name: str
    section: Optional[str] = "—"
    guardian_phone: Optional[str] = "—"
    status: str

    model_config = ConfigDict(from_attributes=True)


class StudentFeeHeadItem(BaseModel):
    head_name: str
    fee_type: str
    amount: float
    concession_amount: float = 0.0
    final_amount: float
    formatted_amount: str
    formatted_concession: str = "Rs. 0"
    formatted_final_amount: str

    model_config = ConfigDict(from_attributes=True)


class StudentFeePaymentAllocationItem(BaseModel):
    payment_id: int
    receipt_number: str
    allocated_amount: float
    formatted_allocated_amount: str
    total_payment_amount: float
    formatted_total_payment_amount: str
    payment_date: str
    payment_method: str
    reference_number: Optional[str] = None
    notes: Optional[str] = None
    is_reversed: bool = False

    model_config = ConfigDict(from_attributes=True)


class StudentMonthlyFeeHistoryItem(BaseModel):
    monthly_fee_id: int
    billing_year: int
    billing_month: int
    billing_period: str
    class_name: str
    due_date: Optional[str] = None
    current_amount: float
    previous_arrears: float
    late_fee: float = 0.0
    is_penalty_waived: bool = False
    waived_late_fee: float = 0.0
    penalty_waived_reason: Optional[str] = None
    concession_amount: float = 0.0
    total_due: float
    paid_amount: float
    remaining_balance: float
    status: str
    formatted_current_amount: str
    formatted_previous_arrears: str
    formatted_late_fee: str
    formatted_concession_amount: str
    formatted_total_due: str
    formatted_paid_amount: str
    formatted_remaining_balance: str
    fee_heads: List[StudentFeeHeadItem] = []
    payments: List[StudentFeePaymentAllocationItem] = []

    model_config = ConfigDict(from_attributes=True)


class StudentFinancialSummary(BaseModel):
    total_fees_billed: float
    total_amount_paid: float
    current_outstanding_balance: float
    total_penalties: float
    total_concessions: float
    total_vouchers_count: int
    unpaid_vouchers_count: int
    paid_vouchers_count: int
    formatted_total_fees_billed: str
    formatted_total_amount_paid: str
    formatted_current_balance: str
    formatted_total_penalties: str
    formatted_total_concessions: str


class StudentFinancialHistoryResponse(BaseModel):
    student: StudentFinancialHeaderInfo
    summary: StudentFinancialSummary
    monthly_records: List[StudentMonthlyFeeHistoryItem]
    all_payments: List[PaymentResponse]
    ledger_entries: List[StudentLedgerEntry]

    model_config = ConfigDict(from_attributes=True)


