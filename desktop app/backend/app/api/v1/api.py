from fastapi import APIRouter
from backend.app.api.v1.endpoints import (
    health,
    settings,
    dashboard,
    students,
    fee_heads,
    fee_structures,
    concessions,
    fee_generation,
    monthly_fees,
    payments,
    dues,
    reports,
    auth,
    users,
    school_profile,
    security,
    audit,
    academic,
    whatsapp,
    vouchers,
    licensing,
    siblings,
    expenses,
    voucher_templates,
    schools,
    super_admin,
    attendance,
    exams,
    transport,
    payroll,
    timetable,
    parent_portal,
    phase5,
    phase6a,
    phase6b,
    phase6c,
    phase7a,
    phase7b,
    phase7c,
    phase7d,
    phase8a,
    phase8b,
    role_portals,
)

api_router = APIRouter()

# Register core endpoint routers
api_router.include_router(health.router, tags=["System Health"])
api_router.include_router(licensing.router, prefix="/license", tags=["Offline Installation-Bound Licensing"])
api_router.include_router(auth.router, prefix="/auth", tags=["Staff Authentication & PIN Access"])
api_router.include_router(users.router, prefix="/users", tags=["Staff & Role Management"])
api_router.include_router(schools.router, prefix="/schools", tags=["Multi-School & Plans (Phase 3)"])
api_router.include_router(super_admin.router, prefix="/super-admin", tags=["Super Admin Centre"])

api_router.include_router(academic.router, prefix="/academic", tags=["Academic Classes, Sections & Factory Reset"])

api_router.include_router(school_profile.router, prefix="/school-profile", tags=["School Profile & Branding"])
api_router.include_router(security.router, prefix="/security-settings", tags=["Security Policies & Session Timeout"])
api_router.include_router(audit.router, prefix="/audit", tags=["Security & Activity Audit Trail"])
api_router.include_router(settings.router, prefix="/settings", tags=["Application Settings"])
api_router.include_router(whatsapp.router, prefix="/whatsapp", tags=["WhatsApp Communication Foundation"])
api_router.include_router(siblings.router, prefix="/siblings", tags=["Sibling & Family Management"])
api_router.include_router(vouchers.router, prefix="/vouchers", tags=["Fee Voucher PDF Generation"])
api_router.include_router(voucher_templates.router, prefix="/voucher-templates", tags=["Voucher Customization Foundation"])
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["Dashboard & Metrics"])
api_router.include_router(students.router, prefix="/students", tags=["Student Management"])
api_router.include_router(fee_heads.router, prefix="/fee-heads", tags=["Fee Heads Configuration"])
api_router.include_router(fee_structures.router, prefix="/fee-structures", tags=["Class Fee Structures"])
api_router.include_router(concessions.router, prefix="/concessions", tags=["Student Concessions"])
api_router.include_router(fee_generation.router, prefix="/fee-generation", tags=["Monthly Fee Generation"])
api_router.include_router(monthly_fees.router, prefix="/monthly-fees", tags=["Monthly Fee Records"])
api_router.include_router(payments.router, prefix="/payments", tags=["Payment Collection & Ledger"])
api_router.include_router(expenses.router, prefix="/expenses", tags=["School Expenses & Financial Records"])
api_router.include_router(dues.router, prefix="/dues", tags=["Outstanding Dues & Arrears Tracking"])
api_router.include_router(reports.router, prefix="/reports", tags=["Fee & Financial Reports"])
api_router.include_router(transport.router, prefix="/transport", tags=["Transport (Phase 4C)"])
api_router.include_router(payroll.router, prefix="/payroll", tags=["Staff Payroll (Phase 4C)"])
api_router.include_router(timetable.router, prefix="/timetable", tags=["Timetable (Phase 4C)"])

# Optional Isolated SMS Module Router
try:
    from backend.app.modules.sms import sms_router
    api_router.include_router(sms_router, prefix="/sms", tags=["SMS Notifications (GSM/LTE Ready)"])
except ImportError:
    pass

# Local-First Backup, Verification & Restore Router
try:
    from backend.app.modules.backup import backup_router
    api_router.include_router(backup_router, prefix="/backup", tags=["Backup & Restore"])
except ImportError:
    pass


api_router.include_router(attendance.router, prefix="/attendance", tags=["Daily Attendance (Phase 4B)"])
api_router.include_router(exams.router, prefix="/exams", tags=["Exams & Results (Phase 4B)"])

api_router.include_router(parent_portal.router, prefix="/parent-portal", tags=["Parent Portal & Notices (Phase 4A)"])

api_router.include_router(phase5.homework_router, prefix="/homework", tags=["Homework Diary (Phase 5)"])
api_router.include_router(phase5.leave_router, prefix="/leave-applications", tags=["Leave Applications (Phase 5)"])
api_router.include_router(phase5.parent_router, prefix="/parent-portal", tags=["Parent Homework & Leave (Phase 5)"])

api_router.include_router(phase6a.certificates_router, prefix="/certificates", tags=["Certificates (Phase 6)"])
api_router.include_router(phase6a.id_cards_router, prefix="/id-cards", tags=["ID Cards (Phase 6)"])
api_router.include_router(phase6a.admit_cards_router, prefix="/admit-cards", tags=["Admit Cards (Phase 6)"])
api_router.include_router(phase6b.router, tags=["Study Material, Staff/QR Attendance, Exam Reports (Phase 6)"])
api_router.include_router(phase6c.library_router, prefix="/library", tags=["Library (Phase 6)"])
api_router.include_router(phase6c.inventory_router, prefix="/inventory", tags=["Inventory (Phase 6)"])

api_router.include_router(phase7a.router, prefix="/phase7a", tags=["Teacher/Student Portals, Roles (Phase 7)"])
api_router.include_router(phase7b.public_router, prefix="/public", tags=["Public School Website (Phase 7)"])
api_router.include_router(phase7b.customization_router, prefix="/customization", tags=["Customization (Phase 7)"])
api_router.include_router(phase7b.website_router, prefix="/website-cms", tags=["School Website CMS (Phase 7)"])
api_router.include_router(phase7b.admissions_router, prefix="/admissions", tags=["Online Admissions (Phase 7)"])
api_router.include_router(phase7b.enquiries_router, prefix="/enquiries", tags=["Enquiry CRM (Phase 7)"])
api_router.include_router(phase7c.timetable_generator_router, prefix="/timetable-generator", tags=["Timetable Generator (Phase 7)"])
api_router.include_router(phase7c.behaviour_router, prefix="/behaviour", tags=["Behaviour & Skills (Phase 7)"])
api_router.include_router(phase7c.question_bank_router, prefix="/question-bank", tags=["Question Bank & Papers (Phase 7)"])
api_router.include_router(phase7c.online_exams_router, prefix="/online-exams", tags=["Online Exams (Phase 7)"])
api_router.include_router(phase7d.accounts_router, prefix="/accounts", tags=["Accounts (Phase 7)"])
api_router.include_router(phase7d.email_router, prefix="/email", tags=["Email Templates (Phase 7)"])
api_router.include_router(phase7d.chat_router, prefix="/chat", tags=["Internal Chat (Phase 7)"])
api_router.include_router(phase7d.front_office_router, prefix="/front-office", tags=["Front Office (Phase 7)"])
api_router.include_router(phase7d.store_router, prefix="/store", tags=["Store & POS (Phase 7)"])
api_router.include_router(phase7d.hostel_router, prefix="/hostel", tags=["Hostel (Phase 7)"])
api_router.include_router(phase7d.report_builder_router, prefix="/report-builder", tags=["Report Builder (Phase 7)"])
api_router.include_router(phase7d.backup_schedule_router, prefix="/backup-schedule", tags=["Backup Schedule (Phase 7)"])
api_router.include_router(phase7d.api_keys_router, prefix="/api-keys", tags=["Public API Keys (Phase 7)"])
api_router.include_router(phase7d.public_router, prefix="/public-api", tags=["Public API (Phase 7)"])
api_router.include_router(phase7d.help_router, prefix="/help", tags=["Help Centre (Phase 7)"])

api_router.include_router(phase8a.homework_submissions_router, prefix="/homework-submissions", tags=["Homework Submissions (Phase 8)"])
api_router.include_router(phase8a.birthdays_router, prefix="/birthdays", tags=["Birthdays (Phase 8)"])
api_router.include_router(phase8a.notifications_router, prefix="/notifications", tags=["Notifications (Phase 8)"])
api_router.include_router(phase8b.academic_setup_router, prefix="/academic-setup", tags=["Academic Setup (Phase 8)"])
api_router.include_router(phase8b.student_records_router, prefix="/student-records", tags=["Student Records (Phase 8)"])
api_router.include_router(phase8b.curriculum_router, prefix="/curriculum", tags=["Curriculum (Phase 8)"])
api_router.include_router(phase8b.departments_router, prefix="/departments", tags=["Departments & Letters (Phase 8)"])
api_router.include_router(phase8b.date_sheet_router, prefix="/date-sheet", tags=["Date Sheet (Phase 8)"])
api_router.include_router(phase8b.challan_router, prefix="/challan", tags=["Bank Challan (Phase 8)"])
api_router.include_router(phase8b.reminders_router, prefix="/reminders", tags=["Reminder Schedule (Phase 8)"])
api_router.include_router(phase8b.exports_router, prefix="/exports", tags=["Excel Exports (Phase 8)"])
api_router.include_router(phase8b.owner_reports_router, prefix="/owner-reports", tags=["Owner Reports (Phase 8)"])

# Role separation (R2): role API groups over shared services.
# Old groups above keep working; portal tokens are role-checked.
api_router.include_router(role_portals.teacher_router, prefix="/teacher", tags=["Teacher Portal (Role Separation)"])
api_router.include_router(role_portals.student_router, prefix="/student", tags=["Student Portal (Role Separation)"])
api_router.include_router(role_portals.parent_router, prefix="/parent", tags=["Parent Portal (Role Separation)"])
api_router.include_router(role_portals.office_chat_router, prefix="/office-chat", tags=["Parent-Office Chat (Role Separation)"])
# Online exams + question bank in the role portals (phase7c); paths
# (/teacher/online-exams, /student/online-exams,
# /parent/children/{id}/online-exam-results, ...) do not collide
# with the role_portals routes above.
api_router.include_router(phase7c.teacher_exams_router, prefix="/teacher", tags=["Teacher Online Exams & Question Bank"])
api_router.include_router(phase7c.student_exams_router, prefix="/student", tags=["Student Online Exams"])
api_router.include_router(phase7c.parent_exams_router, prefix="/parent", tags=["Parent Online Exam Results"])
