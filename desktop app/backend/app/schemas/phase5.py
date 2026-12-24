"""Phase 5: homework diary + leave application schemas."""
from typing import List, Optional

from pydantic import BaseModel, Field

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"


class HomeworkCreate(BaseModel):
    class_name: str = Field(..., min_length=1, max_length=50)
    # None = homework for every section of the class.
    section: Optional[str] = Field(None, max_length=20)
    subject: str = Field(..., min_length=1, max_length=100)
    title: Optional[str] = Field(None, max_length=200)
    description: str = Field(..., min_length=1)
    homework_date: str = Field(..., pattern=DATE_PATTERN)
    due_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    is_published: bool = True


class HomeworkUpdate(BaseModel):
    class_name: Optional[str] = Field(None, min_length=1, max_length=50)
    section: Optional[str] = Field(None, max_length=20)
    subject: Optional[str] = Field(None, min_length=1, max_length=100)
    title: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = Field(None, min_length=1)
    homework_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    due_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    is_published: Optional[bool] = None


class HomeworkResponse(BaseModel):
    id: int
    class_name: str
    section: Optional[str] = None
    subject: str
    title: Optional[str] = None
    description: str
    homework_date: str
    due_date: Optional[str] = None
    is_published: bool
    school_id: int
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    # Parent view only: names of this parent's children the entry is for.
    for_children: List[str] = Field(default_factory=list)


class LeaveApplyRequest(BaseModel):
    student_id: int
    start_date: str = Field(..., pattern=DATE_PATTERN)
    end_date: str = Field(..., pattern=DATE_PATTERN)
    reason: str = Field(..., min_length=1, max_length=2000)


class LeaveDecisionRequest(BaseModel):
    # "Approved" or "Rejected".
    decision: str = Field(..., pattern="^(Approved|Rejected)$")
    admin_note: Optional[str] = Field(None, max_length=2000)


class LeaveResponse(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_code: str
    class_name: str
    section: Optional[str] = None
    parent_account_id: int
    parent_name: str
    start_date: str
    end_date: str
    reason: str
    status: str
    admin_note: Optional[str] = None
    reviewed_at: Optional[str] = None
    school_id: int
    created_at: Optional[str] = None
    # Set on approval: how many attendance days were marked Leave.
    attendance_days_marked: Optional[int] = None
