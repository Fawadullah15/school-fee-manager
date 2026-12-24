from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator, ConfigDict
from backend.app.schemas.student import StudentCreate


class StudentSiblingSummaryItem(BaseModel):
    id: int
    student_id: str
    first_name: str
    last_name: Optional[str] = ""
    full_name: str
    father_name: str
    guardian_phone: str
    class_name: str
    section: Optional[str] = None
    status: str = "Active"
    monthly_fee: float = 0.0
    discount: float = 0.0
    net_fee: float = 0.0
    sibling_concession_type: str = "None"  # 'None', 'Fixed Amount', 'Percentage'
    sibling_concession_value: float = 0.0
    sibling_count: int = 0
    formatted_monthly_fee: str = "Rs. 0"
    formatted_discount: str = "Rs. 0"
    formatted_net_fee: str = "Rs. 0"
    formatted_concession: str = "None"

    model_config = ConfigDict(from_attributes=True)


class StudentWithSiblingsResponse(BaseModel):
    student: StudentSiblingSummaryItem
    siblings: List[StudentSiblingSummaryItem] = []

    model_config = ConfigDict(from_attributes=True)


class LinkSiblingRequest(BaseModel):
    student_id_1: int = Field(..., description="First student ID")
    student_id_2: int = Field(..., description="Second student ID to link as sibling")

    @field_validator("student_id_2")
    @classmethod
    def validate_different_students(cls, v: int, info) -> int:
        if "student_id_1" in info.data and v == info.data["student_id_1"]:
            raise ValueError("A student cannot be added as a sibling to themselves.")
        return v


class UnlinkSiblingRequest(BaseModel):
    student_id_1: int
    student_id_2: int


class EnrollSiblingRequest(BaseModel):
    anchor_student_id: int = Field(..., description="Existing student to link the newly enrolled student with")
    student_data: StudentCreate = Field(..., description="New student registration data")


class SiblingConcessionRequest(BaseModel):
    student_id: int = Field(..., description="Student ID to update concession for")
    concession_type: str = Field("None", description="Concession type: 'None', 'Fixed Amount', or 'Percentage'")
    concession_value: float = Field(0.0, ge=0.0, description="Numeric value (fixed amount in PKR or percentage %)")

    @field_validator("concession_type")
    @classmethod
    def validate_concession_type(cls, v: str) -> str:
        clean = v.strip()
        if clean not in {"None", "Fixed Amount", "Percentage"}:
            raise ValueError("Concession type must be 'None', 'Fixed Amount', or 'Percentage'.")
        return clean
