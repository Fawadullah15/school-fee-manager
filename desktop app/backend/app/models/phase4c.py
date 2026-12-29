"""Phase 4C: Transport, Staff Payroll, Timetable models (tenant-scoped)."""
from datetime import datetime, timezone, date
from backend.app.core.money import Money
from sqlalchemy import (Boolean, Column, Date, DateTime, Float, ForeignKey,
                        Integer, String, Text, UniqueConstraint)
from sqlalchemy.orm import relationship
from backend.app.db.session import Base, TenantMixin

def _now():
    return datetime.now(timezone.utc)

class TransportVehicle(TenantMixin, Base):
    __tablename__ = "transport_vehicles"
    id = Column(Integer, primary_key=True, index=True)
    registration_number = Column(String(30), nullable=False, index=True)
    vehicle_type = Column(String(50), default="Van", nullable=False)
    capacity = Column(Integer, default=0, nullable=False)
    driver_name = Column(String(120), nullable=True)
    driver_phone = Column(String(30), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    routes = relationship("TransportRoute", back_populates="vehicle")

class TransportRoute(TenantMixin, Base):
    __tablename__ = "transport_routes"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    start_point = Column(String(150), nullable=True)
    end_point = Column(String(150), nullable=True)
    stops = Column(Text, nullable=True)  # comma-separated stop names
    monthly_fee = Column(Money, default=0, nullable=False)
    vehicle_id = Column(Integer, ForeignKey("transport_vehicles.id", ondelete="SET NULL"), nullable=True, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    vehicle = relationship("TransportVehicle", back_populates="routes")
    assignments = relationship("StudentTransportAssignment", back_populates="route")

class StudentTransportAssignment(TenantMixin, Base):
    __tablename__ = "student_transport_assignments"
    __table_args__ = (UniqueConstraint("student_id", name="uq_student_transport"),)
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    route_id = Column(Integer, ForeignKey("transport_routes.id", ondelete="CASCADE"), nullable=False, index=True)
    pickup_stop = Column(String(150), nullable=True)
    monthly_fee_override = Column(Money, nullable=True)
    effective_from = Column(Date, default=date.today, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    student = relationship("Student")
    route = relationship("TransportRoute", back_populates="assignments")
    @property
    def monthly_fee(self):
        if self.monthly_fee_override is not None:
            return float(self.monthly_fee_override)
        return float(self.route.monthly_fee or 0.0) if self.route else 0.0

class StaffMember(TenantMixin, Base):
    __tablename__ = "staff_members"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False, index=True)
    designation = Column(String(100), default="Teacher", nullable=False)
    phone = Column(String(30), nullable=True)
    email = Column(String(150), nullable=True)
    joining_date = Column(Date, nullable=True)
    basic_salary = Column(Money, default=0, nullable=False)
    allowances = Column(Money, default=0, nullable=False)
    deductions = Column(Money, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    @property
    def net_salary(self):
        return round(float(self.basic_salary or 0) + float(self.allowances or 0) - float(self.deductions or 0), 2)

class PayrollRun(TenantMixin, Base):
    __tablename__ = "payroll_runs"
    __table_args__ = (UniqueConstraint("school_id", "payroll_year", "payroll_month", name="uq_payroll_month"),)
    id = Column(Integer, primary_key=True, index=True)
    payroll_year = Column(Integer, nullable=False, index=True)
    payroll_month = Column(Integer, nullable=False, index=True)
    status = Column(String(20), default="Draft", nullable=False)  # Draft|Finalized
    total_amount = Column(Money, default=0, nullable=False)
    expense_id = Column(Integer, ForeignKey("expenses.id", ondelete="SET NULL"), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
    payslips = relationship("Payslip", back_populates="run", cascade="all, delete-orphan")

class Payslip(TenantMixin, Base):
    __tablename__ = "payslips"
    __table_args__ = (UniqueConstraint("payroll_run_id", "staff_id", name="uq_payslip_staff_run"),)
    id = Column(Integer, primary_key=True, index=True)
    payroll_run_id = Column(Integer, ForeignKey("payroll_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    staff_id = Column(Integer, ForeignKey("staff_members.id", ondelete="CASCADE"), nullable=False, index=True)
    basic_salary = Column(Money, default=0, nullable=False)
    allowances = Column(Money, default=0, nullable=False)
    deductions = Column(Money, default=0, nullable=False)
    bonus = Column(Money, default=0, nullable=False)
    net_pay = Column(Money, default=0, nullable=False)
    payment_method = Column(String(50), default="Cash", nullable=False)
    is_paid = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    run = relationship("PayrollRun", back_populates="payslips")
    staff = relationship("StaffMember")

class TimetableEntry(TenantMixin, Base):
    __tablename__ = "timetable_entries"
    __table_args__ = (UniqueConstraint("school_id", "class_name", "section", "day_of_week", "period_number", name="uq_timetable_slot"),)
    id = Column(Integer, primary_key=True, index=True)
    class_name = Column(String(50), nullable=False, index=True)
    section = Column(String(20), default="A", nullable=False)
    day_of_week = Column(String(10), nullable=False, index=True)  # Monday..Saturday
    period_number = Column(Integer, nullable=False)
    start_time = Column(String(10), nullable=True)
    end_time = Column(String(10), nullable=True)
    subject = Column(String(100), nullable=False)
    teacher_name = Column(String(150), nullable=True, index=True)
    room = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)
