"""Phase 4C schemas: Transport, Payroll, Timetable."""
from datetime import date
from typing import List, Optional
from pydantic import BaseModel, Field

class VehicleCreate(BaseModel):
    registration_number: str
    vehicle_type: str = "Van"
    capacity: int = Field(default=0, ge=0)
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    is_active: bool = True
class VehicleResponse(VehicleCreate):
    id: int
    class Config: from_attributes = True

class RouteCreate(BaseModel):
    name: str
    start_point: Optional[str] = None
    end_point: Optional[str] = None
    stops: Optional[str] = None
    monthly_fee: float = Field(default=0.0, ge=0)
    vehicle_id: Optional[int] = None
    is_active: bool = True
class RouteResponse(RouteCreate):
    id: int
    assigned_students: int = 0
    class Config: from_attributes = True

class AssignmentCreate(BaseModel):
    student_id: int
    route_id: int
    pickup_stop: Optional[str] = None
    monthly_fee_override: Optional[float] = Field(default=None, ge=0)
    effective_from: Optional[date] = None
    is_active: bool = True
class AssignmentResponse(BaseModel):
    id: int; student_id: int; student_name: str; route_id: int; route_name: str
    pickup_stop: Optional[str] = None; monthly_fee: float; is_active: bool
    effective_from: Optional[date] = None

class StaffCreate(BaseModel):
    name: str
    designation: str = "Teacher"
    phone: Optional[str] = None
    email: Optional[str] = None
    joining_date: Optional[date] = None
    basic_salary: float = Field(default=0.0, ge=0)
    allowances: float = Field(default=0.0, ge=0)
    deductions: float = Field(default=0.0, ge=0)
    is_active: bool = True
class StaffResponse(StaffCreate):
    id: int; net_salary: float
    class Config: from_attributes = True

class PayrollRunCreate(BaseModel):
    payroll_year: int = Field(ge=2020, le=2100)
    payroll_month: int = Field(ge=1, le=12)
class PayslipResponse(BaseModel):
    id: int; payroll_run_id: int; staff_id: int; staff_name: str; designation: str
    basic_salary: float; allowances: float; deductions: float; bonus: float
    net_pay: float; payment_method: str; is_paid: bool
class PayrollRunResponse(BaseModel):
    id: int; payroll_year: int; payroll_month: int; status: str
    total_amount: float; expense_id: Optional[int] = None
    payslips: List[PayslipResponse] = []
class PayslipUpdate(BaseModel):
    bonus: Optional[float] = Field(default=None, ge=0)
    deductions: Optional[float] = Field(default=None, ge=0)
    payment_method: Optional[str] = None
    is_paid: Optional[bool] = None

class TimetableCreate(BaseModel):
    class_name: str
    section: str = "A"
    day_of_week: str
    period_number: int = Field(ge=1, le=12)
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    subject: str
    teacher_name: Optional[str] = None
    room: Optional[str] = None
class TimetableResponse(TimetableCreate):
    id: int
    class Config: from_attributes = True
