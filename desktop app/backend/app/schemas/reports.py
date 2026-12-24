from typing import List, Optional
from pydantic import BaseModel, Field


# ==========================================
# 1. Summary Metrics Schemas
# ==========================================

class ReportSummaryMetrics(BaseModel):
    total_collected: float
    formatted_total_collected: str
    total_payments_count: int
    average_payment: float
    formatted_average_payment: str
    total_fees_generated: float
    formatted_total_fees_generated: str
    total_outstanding: float
    formatted_total_outstanding: str
    collection_rate_percentage: float
    period_label: str
    date_from: str
    date_to: str


# ==========================================
# 2. Timeline Collection Schemas
# ==========================================

class DailyCollectionItem(BaseModel):
    date: str  # YYYY-MM-DD
    formatted_date: str
    payments_count: int
    total_collected: float
    formatted_total_collected: str


class MonthlyCollectionItem(BaseModel):
    year: int
    month: int
    period_label: str  # e.g. "August 2026"
    payments_count: int
    total_collected: float
    formatted_total_collected: str


# ==========================================
# 3. Class-wise Collection Schemas
# ==========================================

class ClassCollectionItem(BaseModel):
    class_name: str
    student_count: int
    payments_count: int
    total_generated: float
    total_collected: float
    total_outstanding: float
    collection_rate: float
    formatted_total_generated: str
    formatted_total_collected: str
    formatted_total_outstanding: str


# ==========================================
# 4. Payment Method & Fee Status Schemas
# ==========================================

class PaymentMethodSummaryItem(BaseModel):
    method: str  # "Cash", "Bank Transfer", "Online Transfer", "Cheque", "Other"
    payments_count: int
    total_amount: float
    formatted_total_amount: str
    percentage: float


class FeeStatusSummaryItem(BaseModel):
    status: str  # "Paid", "Partially Paid", "Unpaid"
    voucher_count: int
    total_due_amount: float
    paid_amount: float
    outstanding_amount: float
    formatted_total_due: str
    formatted_paid_amount: str
    formatted_outstanding: str
    percentage: float


# ==========================================
# 5. Fee Head Distribution Schemas
# ==========================================

class FeeHeadDistributionItem(BaseModel):
    head_name: str
    fee_type: str
    total_billed: float
    total_concessions: float
    net_billed: float
    estimated_collected: float
    formatted_total_billed: str
    formatted_total_concessions: str
    formatted_net_billed: str
    formatted_estimated_collected: str


# ==========================================
# 6. Consolidated Reports Container
# ==========================================

class FinancialReportsResponse(BaseModel):
    metrics: ReportSummaryMetrics
    daily_collections: List[DailyCollectionItem]
    monthly_collections: List[MonthlyCollectionItem]
    class_collections: List[ClassCollectionItem]
    payment_methods: List[PaymentMethodSummaryItem]
    fee_statuses: List[FeeStatusSummaryItem]
    fee_heads: List[FeeHeadDistributionItem]
    is_reconciled: bool = True
    reconciliation_message: str = "All payment methods, classes, and daily totals reconcile with total collections."


# ==========================================
# 7. Student Payment History Schemas
# ==========================================

class StudentPaymentHistoryItem(BaseModel):
    payment_id: int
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
    reference_number: Optional[str] = None
    notes: Optional[str] = None
    is_reversed: bool = False
    reversed_at: Optional[str] = None


class StudentPaymentHistoryResponse(BaseModel):
    items: List[StudentPaymentHistoryItem]
    total: int
    page: int
    page_size: int
    total_pages: int
    total_amount: float
    formatted_total_amount: str
