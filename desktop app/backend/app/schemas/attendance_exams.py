from typing import List, Optional
from pydantic import BaseModel, Field


class AttendanceEntry(BaseModel):
    student_id: int
    status: str = Field(pattern="^(Present|Absent|Leave)$")
    remarks: Optional[str] = None


class AttendanceMarkRequest(BaseModel):
    class_name: str
    section: Optional[str] = None
    attendance_date: str
    entries: List[AttendanceEntry]


class ExamTermCreate(BaseModel):
    name: str
    academic_year: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class ExamSubjectCreate(BaseModel):
    exam_term_id: int
    class_name: str
    section: Optional[str] = None
    name: str
    total_marks: float = 100.0
    pass_marks: float = 40.0


class MarkEntry(BaseModel):
    student_id: int
    marks_obtained: Optional[float] = None
    is_absent: bool = False
    remarks: Optional[str] = None


class MarksBulkRequest(BaseModel):
    exam_subject_id: int
    entries: List[MarkEntry]
