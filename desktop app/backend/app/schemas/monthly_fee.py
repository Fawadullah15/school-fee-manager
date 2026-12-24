from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator, ConfigDict


class FeeGenerationExceptionItem(BaseModel):
    student_id: int
    student_name: str
    student_id_code: str
    class_name: str
    reason: str


class LateFeeSettings(BaseModel):
    is_enabled: bool = False
    penalty_type: str = "Fixed"  # "Fixed" or "Percentage"
    penalty_value: float = Field(default=500.0, ge=0.0)
    frequency: str = "Monthly"   # "Monthly" or "One Time"
    apply_after_days: int = Field(default=0, ge=0)

    @field_validator("penalty_type")
    @classmethod
    def validate_penalty_type(cls, v: str) -> str:
        if v not in ["Fixed", "Percentage"]:
            raise ValueError("Penalty type must be either 'Fixed' or 'Percentage'.")
        return v

    @field_validator("frequency")
    @classmethod
    def validate_frequency(cls, v: str) -> str:
        if v not in ["Monthly", "One Time"]:
            raise ValueError("Frequency must be either 'Monthly' or 'One Time'.")
        return v

    @field_validator("penalty_value")
    @classmethod
    def validate_penalty_value(cls, v: float) -> float:
        if v < 0:
            raise ValueError("Penalty value cannot be negative.")
        return round(float(v), 2)


class LateFeeSettingsUpdate(BaseModel):
    is_enabled: Optional[bool] = None
    penalty_type: Optional[str] = None
    penalty_value: Optional[float] = None
    frequency: Optional[str] = None
    apply_after_days: Optional[int] = None

    @field_validator("penalty_type")
    @classmethod
    def validate_penalty_type(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in ["Fixed", "Percentage"]:
            raise ValueError("Penalty type must be either 'Fixed' or 'Percentage'.")
        return v

    @field_validator("frequency")
    @classmethod
    def validate_frequency(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in ["Monthly", "One Time"]:
            raise ValueError("Frequency must be either 'Monthly' or 'One Time'.")
        return v

    @field_validator("penalty_value")
    @classmethod
    def validate_penalty_value(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v < 0:
            raise ValueError("Penalty value cannot be negative.")
        return round(float(v), 2) if v is not None else None


class WaivePenaltyRequest(BaseModel):
    reason: Optional[str] = Field(None, max_length=255, description="Reason for penalty waiver")


class WaivePenaltyResponse(BaseModel):
    success: bool
    monthly_fee_id: int
    waived_amount: float
    formatted_waived_amount: str
    new_total_due: float
    formatted_new_total_due: str
    message: str


class FeeGenerationStudentPreviewItem(BaseModel):
    student_id: int
    student_id_code: str
    student_name: str
    father_name: str
    class_name: str
    section: Optional[str] = "-"
    monthly_fee: float
    previous_dues: float = 0.0
    penalty: float = 0.0
    concession: float = 0.0
    total: float = 0.0
    already_generated: bool = False
    status: str = "Ready to Generate"  # "Ready to Generate", "Already Generated", "Missing Fee Schedule"


class FeeGenerationPreviewRequest(BaseModel):
    billing_year: int = Field(..., ge=2020, le=2050, description="Billing Year (e.g. 2026)")
    billing_month: int = Field(..., ge=1, le=12, description="Billing Month (1 to 12)")
    class_name: Optional[str] = Field(default="All", description="Target Class or 'All'")
    section: Optional[str] = Field(default="All", description="Target Section or 'All'")
    student_ids: Optional[List[int]] = Field(default=None, description="Explicit student IDs")
    due_date: Optional[str] = Field(None, description="Due date (YYYY-MM-DD)")


class FeeGenerationPreviewResponse(BaseModel):
    billing_year: int
    billing_month: int
    billing_period: str
    target_class: str
    students_eligible: int
    already_generated: int
    to_generate: int
    with_previous_dues: int = 0
    with_penalty: int = 0
    with_concession: int = 0
    estimated_current_amount: float
    formatted_estimated_current: str
    estimated_arrears_amount: float
    formatted_estimated_arrears: str
    estimated_late_fee_amount: float = 0.0
    formatted_estimated_late_fee: str = "Rs. 0"
    estimated_total_due: float
    formatted_estimated_total: str
    student_items: List[FeeGenerationStudentPreviewItem] = []
    exceptions: List[FeeGenerationExceptionItem] = []


class FeeGenerationRequest(BaseModel):
    billing_year: int = Field(..., ge=2020, le=2050, description="Billing Year (e.g. 2026)")
    billing_month: int = Field(..., ge=1, le=12, description="Billing Month (1 to 12)")
    class_name: Optional[str] = Field(default="All", description="Target Class or 'All'")
    section: Optional[str] = Field(default="All", description="Target Section or 'All'")
    student_ids: Optional[List[int]] = Field(default=None, description="Explicit student IDs")
    due_date: Optional[str] = Field(None, description="Due date (YYYY-MM-DD)")
    remarks: Optional[str] = Field(None, description="Administrative note for the generation batch")


class FeeGenerationSummaryResponse(BaseModel):
    batch_id: int
    billing_year: int
    billing_month: int
    billing_period: str
    target_class: str
    students_eligible: int
    fees_generated: int
    already_existed: int
    exceptions_count: int
    total_current_amount: float
    formatted_current_amount: str
    total_arrears_amount: float
    formatted_arrears_amount: str
    total_late_fee_amount: float = 0.0
    formatted_late_fee_amount: str = "Rs. 0"
    total_due_amount: float
    formatted_total_due: str
    status: str
    exceptions: List[FeeGenerationExceptionItem]
    created_at: datetime


class MonthlyFeeItemResponse(BaseModel):
    id: int
    fee_head_id: int
    head_name: str
    fee_type: str
    amount: float
    concession_amount: float
    final_amount: float
    formatted_amount: str
    formatted_concession: str
    formatted_final_amount: str

    model_config = ConfigDict(from_attributes=True)


class MonthlyFeeResponse(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_id_code: str
    father_name: str
    class_name: str
    guardian_phone: str
    billing_year: int
    billing_month: int
    billing_period: str
    due_date: Optional[str]
    current_amount: float
    previous_arrears: float
    late_fee: float = 0.0
    total_due: float
    paid_amount: float
    remaining_balance: float
    formatted_current_amount: str
    formatted_previous_arrears: str
    formatted_late_fee: str = "Rs. 0"
    formatted_total_due: str
    formatted_paid_amount: str
    formatted_remaining_balance: str
    is_penalty_waived: bool = False
    waived_late_fee: float = 0.0
    formatted_waived_late_fee: str = "Rs. 0"
    penalty_waived_reason: Optional[str] = None
    penalty_waived_at: Optional[datetime] = None
    status: str
    items: List[MonthlyFeeItemResponse]
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MonthlyFeeListResponse(BaseModel):
    items: List[MonthlyFeeResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    total_current_amount: float
    formatted_total_current: str
    total_arrears_amount: float
    formatted_total_arrears: str
    total_late_fee_amount: float = 0.0
    formatted_total_late_fee: str = "Rs. 0"
    total_due_amount: float
    formatted_total_due: str


class FeeGenerationBatchResponse(BaseModel):
    id: int
    billing_year: int
    billing_month: int
    billing_period: str
    target_class: str
    students_eligible: int
    fees_generated: int
    already_existed: int
    exceptions_count: int
    total_current_amount: float
    formatted_current_amount: str
    total_arrears_amount: float
    formatted_arrears_amount: str
    total_due_amount: float
    formatted_total_due: str
    status: str
    remarks: Optional[str]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
