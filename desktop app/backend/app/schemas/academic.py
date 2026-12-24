from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class SchoolSectionBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    capacity: int = Field(default=40, ge=1, le=500)
    display_order: int = Field(default=0, ge=0)
    is_active: bool = True


class SchoolSectionCreate(SchoolSectionBase):
    pass


class SchoolSectionUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    capacity: Optional[int] = Field(None, ge=1, le=500)
    display_order: Optional[int] = Field(None, ge=0)
    is_active: Optional[bool] = None


class SchoolSectionResponse(SchoolSectionBase):
    id: int
    class_id: int

    class Config:
        from_attributes = True


class SchoolClassBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    display_order: int = Field(default=0, ge=0)
    is_active: bool = True


class SchoolClassCreate(SchoolClassBase):
    pass


class SchoolClassUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    display_order: Optional[int] = Field(None, ge=0)
    is_active: Optional[bool] = None


class SchoolClassResponse(SchoolClassBase):
    id: int
    sections: List[SchoolSectionResponse] = []

    class Config:
        from_attributes = True


# ── Academic Year Schemas ──

class AcademicYearBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)  # e.g. "2025-26"
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_current: bool = False
    is_active: bool = True
    description: Optional[str] = Field(None, max_length=255)


class AcademicYearCreate(AcademicYearBase):
    pass


class AcademicYearUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=50)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_current: Optional[bool] = None
    is_active: Optional[bool] = None
    description: Optional[str] = Field(None, max_length=255)


class AcademicYearResponse(AcademicYearBase):
    id: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    student_count: Optional[int] = 0

    class Config:
        from_attributes = True


# ── Student Enrollment Schemas ──

class StudentEnrollmentResponse(BaseModel):
    id: int
    student_id: int
    academic_year_id: int
    academic_year_name: str
    class_name: str
    section: Optional[str] = None
    roll_number: Optional[str] = None
    status: str  # 'Active', 'Promoted', 'Repeated', 'Left', 'Graduated'
    promoted_from_enrollment_id: Optional[int] = None
    promoted_to_enrollment_id: Optional[int] = None
    promotion_date: Optional[date] = None
    remarks: Optional[str] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class StudentEnrollmentHistoryItem(BaseModel):
    enrollment_id: int
    academic_year_id: int
    academic_year_name: str
    is_current_year: bool
    class_name: str
    section: Optional[str] = None
    status: str
    promotion_date: Optional[date] = None
    promoted_to_class: Optional[str] = None


class EnrolledStudentItem(BaseModel):
    id: int  # student id
    student_id: str
    full_name: str
    father_name: str
    guardian_phone: str
    class_name: str
    section: Optional[str] = None
    enrollment_status: str
    is_already_promoted: bool = False
    target_enrollment_class: Optional[str] = None


class FactoryResetRequest(BaseModel):
    admin_pin: str = Field(..., min_length=4, max_length=10)
    confirmation_phrase: str = Field(...)  # Must match "RESET"


class ClassPromotionRequest(BaseModel):
    source_academic_year_id: Optional[int] = None
    source_class: str = Field(..., min_length=1, max_length=100)
    source_section: Optional[str] = Field(None, max_length=50)
    target_academic_year_id: Optional[int] = None
    target_class: str = Field(..., min_length=1, max_length=100)
    target_section: Optional[str] = Field(None, max_length=50)
    student_ids: List[int] = Field(..., min_items=1)
    action: str = Field(default="promote")  # 'promote' or 'repeat'


class ClassPromotionResponse(BaseModel):
    success: bool
    promoted_count: int
    already_promoted_count: int = 0
    message: str
    promoted_student_ids: List[int]
    target_academic_year_name: Optional[str] = None
    target_class: str
    target_section: Optional[str] = None

