from datetime import date as _date, datetime
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict

# Valid student statuses (strictly 3 statuses)
VALID_STATUSES = {"Active", "Left", "Graduated", "ACTIVE", "LEFT", "GRADUATED"}
VALID_ARCHIVE_REASONS = {"Graduated", "Left", "LeftSchool"}


class StudentBase(BaseModel):
    student_id: str = Field(..., min_length=1, max_length=50, description="Admission / Roll number (e.g. ST-001)")
    first_name: str = Field(..., min_length=1, max_length=100, description="Student's first name")
    last_name: Optional[str] = Field(default="", max_length=100, description="Student's last/family name (optional)")
    father_name: str = Field(..., min_length=1, max_length=150, description="Father or guardian's full name")
    guardian_phone: str = Field(..., min_length=5, max_length=30, description="Primary guardian phone number")
    emergency_contact: Optional[str] = Field(None, max_length=30, description="Secondary emergency phone number")
    class_name: str = Field(..., min_length=1, max_length=50, description="Class/Grade (e.g. Class 5, Nursery)")
    section: Optional[str] = Field(None, max_length=20, description="Section (e.g. A, B, Green)")
    admission_date: str = Field(..., description="Date of admission (YYYY-MM-DD)")
    monthly_fee: float = Field(default=0.0, ge=0.0, description="Standard monthly tuition fee in PKR")
    discount: float = Field(default=0.0, ge=0.0, description="Agreed monthly scholarship/concession in PKR")
    status: str = Field(default="Active", description="Enrollment status: 'Active', 'Left', or 'Graduated'")
    gender: Optional[str] = Field(None, max_length=20, description="Gender (e.g. Male, Female, Other)")
    date_of_birth: Optional[str] = Field(None, description="Date of birth (YYYY-MM-DD)")
    address: Optional[str] = Field(None, description="Residential address")
    remarks: Optional[str] = Field(None, description="Administrative notes or scholarship remarks")
    sibling_group_id: Optional[int] = Field(None, description="Associated Sibling/Family group ID")

    @field_validator("first_name", "father_name", "class_name", "guardian_phone")
    @classmethod
    def validate_non_blank(cls, v: str) -> str:
        trimmed = (v or "").strip()
        if not trimmed:
            raise ValueError("This field cannot be blank.")
        return trimmed

    @field_validator("admission_date", "date_of_birth")
    @classmethod
    def validate_iso_date(cls, v):
        if v in (None, ""):
            return v
        try:
            _date.fromisoformat(str(v).strip())
        except ValueError:
            raise ValueError("Date must be a valid YYYY-MM-DD date.")
        return str(v).strip()

    @field_validator("student_id")
    @classmethod
    def validate_student_id(cls, v: str) -> str:
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("Student ID cannot be blank.")
        return trimmed

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        v_title = v.strip().title() if v else "Active"
        if v_title == "Leftschool":
            v_title = "Left"
        if v_title not in {"Active", "Left", "Graduated"}:
            raise ValueError("Status must be 'Active', 'Left', or 'Graduated'.")
        return v_title

    @model_validator(mode="after")
    def validate_discount_not_exceed_fee(self):
        if self.discount > self.monthly_fee:
            raise ValueError("Discount/concession cannot exceed the monthly tuition fee.")
        return self


class StudentCreate(StudentBase):
    pass


class StudentUpdate(BaseModel):
    student_id: Optional[str] = Field(None, min_length=1, max_length=50)
    first_name: Optional[str] = Field(None, min_length=1, max_length=100)
    last_name: Optional[str] = Field(default="", max_length=100)
    father_name: Optional[str] = Field(None, min_length=1, max_length=150)

    guardian_phone: Optional[str] = Field(None, min_length=5, max_length=30)
    emergency_contact: Optional[str] = Field(None, max_length=30)
    class_name: Optional[str] = Field(None, min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    admission_date: Optional[str] = None
    monthly_fee: Optional[float] = Field(None, ge=0.0)
    discount: Optional[float] = Field(None, ge=0.0)
    status: Optional[str] = None
    gender: Optional[str] = None
    date_of_birth: Optional[str] = None
    address: Optional[str] = None
    remarks: Optional[str] = None
    sibling_group_id: Optional[int] = None

    @field_validator("first_name", "father_name", "class_name", "guardian_phone")
    @classmethod
    def validate_non_blank(cls, v):
        if v is None:
            return v
        trimmed = v.strip()
        if not trimmed:
            raise ValueError("This field cannot be blank.")
        return trimmed

    @field_validator("admission_date", "date_of_birth")
    @classmethod
    def validate_iso_date(cls, v):
        if v in (None, ""):
            return v
        try:
            _date.fromisoformat(str(v).strip())
        except ValueError:
            raise ValueError("Date must be a valid YYYY-MM-DD date.")
        return str(v).strip()

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v_title = v.strip().title()
            if v_title == "Leftschool":
                v_title = "Left"
            if v_title not in {"Active", "Left", "Graduated"}:
                raise ValueError("Status must be 'Active', 'Left', or 'Graduated'.")
            return v_title
        return v

    @model_validator(mode="after")
    def validate_discount_and_fee(self):
        if self.monthly_fee is not None and self.discount is not None:
            if self.discount > self.monthly_fee:
                raise ValueError("Discount/concession cannot exceed the monthly tuition fee.")
        return self


class StudentStatusUpdate(BaseModel):
    """Update student lifecycle status: 'Active', 'Left', or 'Graduated'."""
    status: str = Field(..., description="Target status: 'Active', 'Left', or 'Graduated'")

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        v_title = v.strip().title()
        if v_title == "Leftschool":
            v_title = "Left"
        if v_title not in {"Active", "Left", "Graduated"}:
            raise ValueError("Status must be 'Active', 'Left', or 'Graduated'.")
        return v_title


class ArchiveStudentRequest(BaseModel):
    """Request body for archiving a student with a specific reason."""
    reason: str = Field(..., description="Archive reason: 'Graduated' or 'Left'")

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, v: str) -> str:
        v_clean = v.strip().title()
        if v_clean in {"Leftschool", "Left_School", "Left"}:
            return "Left"
        if v_clean == "Graduated":
            return "Graduated"
        raise ValueError("Archive reason must be 'Graduated' or 'Left'.")


class GraduateClassRequest(BaseModel):
    """Request body for graduating an entire class at once."""
    class_name: str = Field(..., min_length=1, description="Class name to graduate entirely")


class StudentResponse(BaseModel):
    id: int
    student_id: str
    first_name: str = ""
    last_name: Optional[str] = ""
    full_name: str = ""
    father_name: str = ""
    guardian_phone: str = ""
    emergency_contact: Optional[str] = None
    class_name: str = "General"
    section: Optional[str] = None
    admission_date: str = ""
    monthly_fee: float = 0.0
    discount: float = 0.0
    net_fee: float = 0.0
    formatted_monthly_fee: str = "Rs. 0"
    formatted_discount: str = "Rs. 0"
    formatted_net_fee: str = "Rs. 0"
    sibling_group_id: Optional[int] = None
    sibling_family_name: Optional[str] = None
    sibling_concession_type: Optional[str] = "None"
    sibling_concession_value: Optional[float] = 0.0
    status: str = "Active"
    archive_reason: Optional[str] = None
    archived_at: Optional[datetime] = None
    gender: Optional[str] = "Male"
    date_of_birth: Optional[str] = None
    address: Optional[str] = None
    remarks: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class StudentListResponse(BaseModel):
    items: List[StudentResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    active_count: int
    left_count: int = 0
    graduated_count: int = 0
    archived_count: int = 0
    total_historical_count: int = 0


