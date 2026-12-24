from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict


# ==========================================
# 1. Fee Head Schemas
# ==========================================

class FeeHeadBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Fee Head name (e.g. Tuition Fee, Exam Fee)")
    description: Optional[str] = Field(None, description="Optional description or note")
    fee_type: str = Field(default="Recurring", description="Fee Type: 'Recurring', 'One-Time', or 'Optional'")
    default_amount: float = Field(default=0.0, ge=0.0, description="Default standard amount in PKR")
    is_active: bool = Field(default=True, description="Whether fee head is active for new structures")

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("Fee Head name cannot be blank.")
        return trimmed

    @field_validator("fee_type")
    @classmethod
    def validate_fee_type(cls, v: str) -> str:
        if not v:
            return "Recurring"
        cleaned = v.strip().title()
        if cleaned in ["Monthly", "Recurring"]:
            return "Recurring"
        if cleaned in ["Annual", "One-Time", "Onetime"]:
            return "One-Time"
        if cleaned in ["Optional"]:
            return "Optional"
        return "Recurring"


class FeeHeadCreate(FeeHeadBase):
    pass


class FeeHeadUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = None
    fee_type: Optional[str] = None
    default_amount: Optional[float] = Field(None, ge=0.0)
    is_active: Optional[bool] = None

    @field_validator("fee_type")
    @classmethod
    def validate_fee_type(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            cleaned = v.strip().title()
            if cleaned in ["Monthly", "Recurring"]:
                return "Recurring"
            if cleaned in ["Annual", "One-Time", "Onetime"]:
                return "One-Time"
            if cleaned in ["Optional"]:
                return "Optional"
            return "Recurring"
        return v



class FeeHeadResponse(FeeHeadBase):
    id: int
    formatted_default_amount: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 2. Fee Structure Item Schemas
# ==========================================

class FeeStructureItemBase(BaseModel):
    fee_head_id: int = Field(..., description="Referenced Fee Head database ID")
    amount: float = Field(..., ge=0.0, description="Specific fee amount assigned for this class")


class FeeStructureItemCreate(FeeStructureItemBase):
    pass


class FeeStructureItemResponse(BaseModel):
    id: int
    fee_head_id: int
    fee_head_name: str
    fee_type: str
    amount: float
    formatted_amount: str

    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 3. Fee Structure Schemas
# ==========================================

class FeeStructureBase(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50, description="Grade level / Class name")
    name: str = Field(..., min_length=1, max_length=150, description="Structure title (e.g. Standard Fee 2026-2027)")
    effective_from: str = Field(..., description="Effective start date (YYYY-MM-DD)")
    effective_to: Optional[str] = Field(None, description="Effective end date (YYYY-MM-DD)")
    is_active: bool = Field(default=True, description="Whether this structure is actively applied")
    remarks: Optional[str] = Field(None, description="Administrative notes")


class FeeStructureCreate(FeeStructureBase):
    items: List[FeeStructureItemCreate] = Field(..., min_length=1, description="List of fee head item amounts")


class FeeStructureUpdate(BaseModel):
    class_name: Optional[str] = Field(None, min_length=1, max_length=50)
    name: Optional[str] = Field(None, min_length=1, max_length=150)
    effective_from: Optional[str] = None
    effective_to: Optional[str] = None
    is_active: Optional[bool] = None
    remarks: Optional[str] = None
    items: Optional[List[FeeStructureItemCreate]] = None


class FeeStructureResponse(FeeStructureBase):
    id: int
    items: List[FeeStructureItemResponse]
    total_recurring_amount: float
    formatted_total_recurring: str
    total_structure_amount: float
    formatted_total_structure: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ==========================================
# 4. Student Concession Schemas
# ==========================================

class StudentConcessionBase(BaseModel):
    student_id: int = Field(..., description="Referenced Student database ID")
    fee_head_id: int = Field(..., description="Target Fee Head database ID (e.g. Tuition Fee)")
    concession_type: str = Field(default="Percentage", description="'Fixed Amount' or 'Percentage'")
    value: float = Field(..., gt=0.0, description="Concession amount in PKR or discount percentage")
    effective_from: str = Field(..., description="Effective start date (YYYY-MM-DD)")
    effective_to: Optional[str] = Field(None, description="Effective end date (YYYY-MM-DD)")
    reason: Optional[str] = Field(None, description="Concession justification (e.g. Sibling discount, Scholarship)")
    is_active: bool = Field(default=True, description="Active status")

    @field_validator("concession_type")
    @classmethod
    def validate_type(cls, v: str) -> str:
        valid_types = ["Fixed Amount", "Percentage"]
        if v not in valid_types:
            raise ValueError("Concession type must be 'Fixed Amount' or 'Percentage'.")
        return v

    @model_validator(mode="after")
    def validate_percentage_bound(self):
        if self.concession_type == "Percentage" and self.value > 100.0:
            raise ValueError("Percentage concession cannot exceed 100%.")
        return self


class StudentConcessionCreate(StudentConcessionBase):
    pass


class StudentConcessionUpdate(BaseModel):
    fee_head_id: Optional[int] = None
    concession_type: Optional[str] = None
    value: Optional[float] = Field(None, gt=0.0)
    effective_from: Optional[str] = None
    effective_to: Optional[str] = None
    reason: Optional[str] = None
    is_active: Optional[bool] = None

    @model_validator(mode="after")
    def validate_percentage_bound(self):
        if self.concession_type == "Percentage" and self.value is not None and self.value > 100.0:
            raise ValueError("Percentage concession cannot exceed 100%.")
        return self


class StudentConcessionResponse(StudentConcessionBase):
    id: int
    student_name: str
    student_id_code: str
    student_class: str
    fee_head_name: str
    formatted_value: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
