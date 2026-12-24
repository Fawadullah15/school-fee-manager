from typing import List, Optional
from pydantic import BaseModel, Field


class MetricCard(BaseModel):
    label: str = Field(..., description="Metric display title")
    value: float = Field(..., description="Numeric value")
    formatted_value: str = Field(..., description="Formatted string display (e.g. Rs. 850,000 or 500)")
    period_label: Optional[str] = Field(None, description="Subtitle period label (e.g. This Month, Today)")
    trend_label: Optional[str] = Field(None, description="Comparative trend indicator if applicable")


class FeeStatusBreakdown(BaseModel):
    paid_amount: float = Field(default=0.0, description="Total fee amount fully received")
    paid_percentage: float = Field(default=0.0, description="Percentage of total billed fee paid (0-100)")
    paid_count: int = Field(default=0, description="Count of paid fee vouchers")

    partial_amount: float = Field(default=0.0, description="Total fee amount partially received")
    partial_percentage: float = Field(default=0.0, description="Percentage of total billed fee partially paid (0-100)")
    partial_count: int = Field(default=0, description="Count of partially paid fee vouchers")

    unpaid_amount: float = Field(default=0.0, description="Total outstanding unpaid fee amount")
    unpaid_percentage: float = Field(default=0.0, description="Percentage of total billed fee unpaid (0-100)")
    unpaid_count: int = Field(default=0, description="Count of unpaid fee vouchers")

    total_billed_amount: float = Field(default=0.0, description="Total amount billed in the cycle")
    formatted_total_billed: str = Field(default="Rs. 0", description="Formatted total billed amount")


class RecentPaymentItem(BaseModel):
    id: str = Field(..., description="Unique receipt/payment identifier")
    student_name: str = Field(..., description="Full name of student")
    admission_no: str = Field(..., description="Student admission/roll number")
    student_class: Optional[str] = Field(None, description="Student grade/class")
    date: str = Field(..., description="Payment date string (YYYY-MM-DD or formatted)")
    formatted_date: str = Field(..., description="Human readable payment date (e.g. 15 Aug 2026)")
    amount: float = Field(..., description="Numeric payment amount")
    formatted_amount: str = Field(..., description="Formatted payment string (e.g. Rs. 5,000)")
    payment_method: str = Field(default="Cash", description="Payment method: Cash")
    status: str = Field(default="Paid", description="Payment status: Paid, Partial, Void")


class DashboardSummaryResponse(BaseModel):
    period: str = Field(..., description="Active filter period: this_month, last_month, this_year, all_time, today, this_week")
    period_display_name: str = Field(..., description="Human readable period label")
    
    # ── 8 Summary Cards ──
    total_students: MetricCard = Field(..., description="Active student count card")
    expected_fees: MetricCard = Field(..., description="Total expected/billed fees for period")
    collected: MetricCard = Field(..., description="Total collected amount for period")
    remaining: MetricCard = Field(..., description="Total outstanding remaining balance for period")
    penalties: MetricCard = Field(..., description="Total penalties / late fees accrued")
    concessions: MetricCard = Field(..., description="Total concessions applied")
    expenses: MetricCard = Field(..., description="Total expenses recorded for period")
    net_revenue: MetricCard = Field(..., description="Net Revenue = Collected - Expenses")

    # Backward compatibility
    total_collected: Optional[MetricCard] = None
    outstanding_dues: Optional[MetricCard] = None
    today_collection: Optional[MetricCard] = None

    fee_status: FeeStatusBreakdown = Field(..., description="Paid vs Partial vs Unpaid status distribution")
    recent_payments: List[RecentPaymentItem] = Field(default_factory=list, description="Recent payment ledger records")
    
    is_empty_state: bool = Field(default=True, description="Indicates whether database has zero financial records yet")
    is_demo_mode: bool = Field(default=False, description="Whether data is simulated preview data")



class FeeCollectionDashboardMetrics(BaseModel):
    billing_year: int
    billing_month: int
    billing_period: str
    class_name: str
    section: str

    # Financial Summary
    expected_fees: float
    formatted_expected_fees: str
    collected: float
    formatted_collected: str
    remaining: float
    formatted_remaining: str
    penalties: float
    formatted_penalties: str
    concessions: float
    formatted_concessions: str
    expenses: float
    formatted_expenses: str
    net_revenue: float
    formatted_net_revenue: str

    # Student Payment Status
    total_students: int
    paid_students: int
    partially_paid_students: int
    unpaid_students: int
    no_fee_students: int
    total_vouchers: int


class FeeCollectionDrilldownItem(BaseModel):
    id: int
    student_id: Optional[int] = None
    student_name: Optional[str] = None
    student_id_code: Optional[str] = None
    father_name: Optional[str] = None
    class_name: Optional[str] = None
    section: Optional[str] = None
    total_fee: Optional[float] = None
    formatted_total_fee: Optional[str] = None
    paid_amount: Optional[float] = None
    formatted_paid_amount: Optional[str] = None
    remaining_balance: Optional[float] = None
    formatted_remaining_balance: Optional[str] = None
    penalty: Optional[float] = None
    formatted_penalty: Optional[str] = None
    concession: Optional[float] = None
    formatted_concession: Optional[str] = None
    status: Optional[str] = None
    payment_date: Optional[str] = None
    receipt_number: Optional[str] = None
    payment_method: Optional[str] = None
    # For expenses
    expense_title: Optional[str] = None
    expense_category: Optional[str] = None
    expense_date: Optional[str] = None
    expense_amount: Optional[float] = None
    formatted_expense_amount: Optional[str] = None
    expense_description: Optional[str] = None


class FeeCollectionDrilldownResponse(BaseModel):
    drilldown_type: str
    title: str
    total_count: int
    total_amount: float
    formatted_total_amount: str
    items: List[FeeCollectionDrilldownItem]


# ── Global Search Schemas ──

class SearchParentChildItem(BaseModel):
    id: int
    student_id: str
    full_name: str
    class_name: str
    section: Optional[str] = None
    status: str


class SearchParentResult(BaseModel):
    father_name: str
    guardian_phone: Optional[str] = None
    children_count: int
    children: List[SearchParentChildItem] = Field(default_factory=list)


class SearchStudentResult(BaseModel):
    id: int
    student_id: str
    full_name: str
    first_name: str
    last_name: Optional[str] = None
    father_name: Optional[str] = None
    guardian_phone: Optional[str] = None
    class_name: str
    section: Optional[str] = None
    status: str
    monthly_fee: float
    formatted_monthly_fee: str
    current_balance: float
    formatted_current_balance: str
    fee_status: str  # Paid, Partially Paid, Unpaid, No Fees
    last_payment_id: Optional[int] = None
    last_payment_receipt: Optional[str] = None
    last_payment_amount: Optional[float] = None
    formatted_last_payment_amount: Optional[str] = None
    last_payment_date: Optional[str] = None


class SearchClassResult(BaseModel):
    id: Optional[int] = None
    name: str
    sections: List[str] = Field(default_factory=list)
    student_count: int
    active_student_count: int
    total_billed: float
    formatted_total_billed: str
    total_collected: float
    formatted_total_collected: str
    total_outstanding: float
    formatted_total_outstanding: str


class SearchPaymentResult(BaseModel):
    id: int
    receipt_number: str
    student_id: int
    student_name: str
    student_id_code: str
    class_name: str
    amount: float
    formatted_amount: str
    payment_date: str
    formatted_payment_date: str
    payment_method: str  # Cash, Bank, Easypaisa, Other
    reference_number: Optional[str] = None
    notes: Optional[str] = None
    is_reversed: bool = False
    billing_periods: List[str] = Field(default_factory=list)


class SearchFeeResult(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_id_code: str
    class_name: str
    billing_period: str
    billing_month: int
    billing_year: int
    current_amount: float
    formatted_current_amount: str
    previous_arrears: float
    formatted_previous_arrears: str
    late_fee: float
    formatted_late_fee: str
    concession_amount: float
    formatted_concession_amount: str
    total_due: float
    formatted_total_due: str
    paid_amount: float
    formatted_paid_amount: str
    remaining_balance: float
    formatted_remaining_balance: str
    status: str  # Paid, Partially Paid, Unpaid
    due_date: Optional[str] = None


class SearchExpenseResult(BaseModel):
    id: int
    title: str
    category_name: str
    amount: float
    formatted_amount: str
    expense_date: str
    formatted_date: str
    payment_method: str
    vendor: Optional[str] = None
    description: Optional[str] = None


class GlobalSearchResponse(BaseModel):
    query: str
    total_results: int
    students: List[SearchStudentResult] = Field(default_factory=list)
    classes: List[SearchClassResult] = Field(default_factory=list)
    payments: List[SearchPaymentResult] = Field(default_factory=list)
    fees: List[SearchFeeResult] = Field(default_factory=list)
    expenses: List[SearchExpenseResult] = Field(default_factory=list)
    parents: List[SearchParentResult] = Field(default_factory=list)

