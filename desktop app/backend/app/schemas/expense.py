from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator


# ── Expense Category Schemas ──

class ExpenseCategoryBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    is_active: bool = True


class ExpenseCategoryCreate(ExpenseCategoryBase):
    pass


class ExpenseCategoryUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    is_active: Optional[bool] = None


class ExpenseCategoryResponse(ExpenseCategoryBase):
    id: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    expense_count: int = 0
    total_amount: float = 0.0
    formatted_total_amount: str = "Rs. 0"

    class Config:
        from_attributes = True


# ── Expense Schemas ──

class ExpenseBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    category_id: int = Field(..., ge=1)
    amount: float = Field(..., gt=0)
    expense_date: date = Field(default_factory=date.today)
    payment_method: str = Field(default="Cash", max_length=50)
    vendor: Optional[str] = Field(None, max_length=255)
    reference_number: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = Field(None, max_length=1000)
    academic_year_id: Optional[int] = None

    @field_validator("amount")
    @classmethod
    def validate_positive_amount(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Expense amount must be a positive number greater than 0.")
        return round(float(v), 2)


class ExpenseCreate(ExpenseBase):
    pass


class ExpenseUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    category_id: Optional[int] = Field(None, ge=1)
    amount: Optional[float] = Field(None, gt=0)
    expense_date: Optional[date] = None
    payment_method: Optional[str] = Field(None, max_length=50)
    vendor: Optional[str] = Field(None, max_length=255)
    reference_number: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = Field(None, max_length=1000)
    academic_year_id: Optional[int] = None

    @field_validator("amount")
    @classmethod
    def validate_positive_amount(cls, v: Optional[float]) -> Optional[float]:
        if v is not None:
            if v <= 0:
                raise ValueError("Expense amount must be a positive number greater than 0.")
            return round(float(v), 2)
        return v


class ExpenseResponse(ExpenseBase):
    id: int
    category_name: str
    formatted_amount: str
    academic_year_name: Optional[str] = None
    created_by_name: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class ExpenseListResponse(BaseModel):
    items: List[ExpenseResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    total_amount: float
    formatted_total_amount: str
    this_month_total: float
    formatted_this_month_total: str
    this_year_total: float
    formatted_this_year_total: str
    total_revenue: float
    formatted_total_revenue: str
    net_revenue: float
    formatted_net_revenue: str


class CategoryBreakdownItem(BaseModel):
    category_id: int
    category_name: str
    expense_count: int
    total_amount: float
    formatted_total_amount: str
    percentage: float


class ExpenseSummaryResponse(BaseModel):
    total_expenses: float
    formatted_total_expenses: str
    this_month_expenses: float
    formatted_this_month_expenses: str
    this_year_expenses: float
    formatted_this_year_expenses: str
    total_revenue: float
    formatted_total_revenue: str
    net_revenue: float
    formatted_net_revenue: str
    category_breakdown: List[CategoryBreakdownItem] = []
