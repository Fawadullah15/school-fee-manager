"""
Voucher PDF schemas
"""

from typing import Optional
from pydantic import BaseModel, Field


class VoucherGenerateRequest(BaseModel):
    student_id: int = Field(..., description="Student database ID")
    billing_month: Optional[str] = Field(None, description="Optional target billing month/period label")
    lang: str = Field("en", description="PDF label language: en|ur, invalid -> en")


class VoucherGenerateResponse(BaseModel):
    success: bool = True
    voucher_id: str
    voucher_number: str
    filename: str
    student_id: int
    student_name: str
    student_id_code: str
    guardian_name: str
    guardian_phone: Optional[str] = None
    class_name: str
    billing_month: str
    monthly_fee: float = 0.0
    late_penalty: float = 0.0
    previous_due: float = 0.0
    is_penalty_waived: bool = False
    waived_late_fee: float = 0.0
    total_fee: float
    paid_amount: float
    remaining_amount: float
    currency_symbol: str
    file_size_bytes: int
    created_at: str
