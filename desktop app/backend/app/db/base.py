# Import all models here so that Alembic and Base.metadata have access to them
from backend.app.db.session import Base
from backend.app.models.settings import SystemSetting
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.fee_structure import (
    FeeHead,
    FeeStructure,
    FeeStructureItem,
    StudentConcession,
)
from backend.app.models.monthly_fee import (
    FeeGenerationBatch,
    MonthlyFee,
    MonthlyFeeItem,
)
from backend.app.models.payment import (
    Payment,
    PaymentAllocation,
    ReceiptSequence,
)
from backend.app.models.user import User
from backend.app.models.audit import AuditLog

from backend.app.models.license import LicenseInfo
from backend.app.models.academic import SchoolClass, SchoolSection, AcademicYear, StudentEnrollment
from backend.app.models.sibling import StudentSibling
from backend.app.models.expense import ExpenseCategory, Expense
from backend.app.models.attendance_exams import (
    AttendanceRecord, ExamTerm, ExamSubject, ExamMark,
)
from backend.app.models.voucher_template import VoucherTemplate
from backend.app.models.phase4c import (TransportVehicle, TransportRoute,
    StudentTransportAssignment, StaffMember, PayrollRun, Payslip, TimetableEntry)
from backend.app.modules.sms.models import SMSMessage, SMSTemplate
from backend.app.models.parent_portal import ParentAccount, ParentStudentLink, Notice
from backend.app.models.phase5 import HomeworkEntry, LeaveApplication

from backend.app.models.phase6a import CertificateTemplate, IssuedCertificate, IdCardProfile, AdmitCard
from backend.app.models.phase6b import StudyMaterialEntry, StaffAttendanceRecord, StudentQrCode, ExamSeatPlan, ExamSeatAssignment, ExamAttendanceRecord
from backend.app.models.phase6c import LibraryBook, LibraryMember, LibraryIssue, InventoryCategory, InventorySupplier, InventoryItem, InventoryMovement

__all__ = [
    "Base",
    "SystemSetting",
    "School",
    "Student",
    "StudentSibling",
    "FeeHead",
    "FeeStructure",
    "FeeStructureItem",
    "StudentConcession",
    "FeeGenerationBatch",
    "MonthlyFee",
    "MonthlyFeeItem",
    "Payment",
    "PaymentAllocation",
    "ReceiptSequence",
    "User",

    "AuditLog",
    "LicenseInfo",
    "SchoolClass",
    "SchoolSection",
    "AcademicYear",
    "StudentEnrollment",
    "ExpenseCategory",
    "Expense",
    "VoucherTemplate",
    "AttendanceRecord",
    "ExamTerm",
    "ExamSubject",
    "ExamMark",
    "SMSMessage",
    "SMSTemplate", "TransportVehicle", "TransportRoute",
    "StudentTransportAssignment", "StaffMember", "PayrollRun", "Payslip",
    "TimetableEntry",
    "ParentAccount",
    "ParentStudentLink",
    "Notice",
    "HomeworkEntry",
    "LeaveApplication",
    "CertificateTemplate","IssuedCertificate","IdCardProfile","AdmitCard",
    "StudyMaterialEntry","StaffAttendanceRecord","StudentQrCode","ExamSeatPlan","ExamSeatAssignment","ExamAttendanceRecord",
    "LibraryBook","LibraryMember","LibraryIssue","InventoryCategory","InventorySupplier","InventoryItem","InventoryMovement",
]

