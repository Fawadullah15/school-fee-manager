"""Role-separation permission matrix (R1).

Single source of truth for staff permissions. The matrix is enforced
server-side on every staff request (see ``auth_deps.get_current_user``,
which maps the request path+method to a required permission here);
the UI only hides what the server already forbids.

Roles
-----
Administrator / Admin   full access (super-admin above Admin).
Administration          legacy office/operational role: everything except
                        user management, backup, audit, payroll, accounts
                        and API keys (those stay Administrator-only).
Cashier                 fees only: view students, view/collect fees,
                        view/sell store, dashboard + own notifications.
Viewer                  read-only: every ``*.view`` except sensitive
                        modules (users, backup, audit, payroll, accounts,
                        API keys, owner reports).
<any other role name>   custom-role-only user: no built-in grants, only
                        permissions from assigned active CustomRoles.
Custom roles            additive grants on top of the built-in role
                        (existing Phase 7A semantics preserved).

Teacher / Student / Parent are portal roles with their own tokens and
ownership scopes (my class / me / my children); their matrix rows live
in ``PORTAL_ROLE_PERMISSIONS`` for documentation/UI use and are
enforced by the role API groups, never by staff endpoints.
"""
from typing import Iterable, List, Optional, Set

# module -> human label; every module gets .view and .manage, plus the
# specific actions below. Existing Phase 7A keys are preserved verbatim.
MODULES = {
    "dashboard": "Dashboard",
    "students": "Students",
    "admissions": "Admissions & enquiries",
    "fees": "Fees, vouchers and dues",
    "attendance": "Attendance",
    "homework": "Homework",
    "exams": "Exams and results",
    "notices": "Notices",
    "chat": "Chat",
    "leave": "Leave applications",
    "transport": "Transport",
    "library": "Library",
    "hostel": "Hostel",
    "store": "Store / POS",
    "inventory": "Inventory",
    "payroll": "Payroll",
    "accounts": "Accounts",
    "expenses": "Expenses",
    "reports": "Reports",
    "timetable": "Timetable",
    "certificates": "Certificates and cards",
    "study_material": "Study material",
    "behaviour": "Behaviour & skills",
    "curriculum": "Curriculum & question bank",
    "front_office": "Front office",
    "communication": "SMS / WhatsApp / email",
    "website": "School website & CMS",
    "settings": "School settings & theme",
    "users": "Staff users and roles",
    "backup": "Backup & restore",
    "audit": "Audit trail",
    "api_keys": "Public API keys",
    "owner_reports": "Owner reports",
    "schools": "Schools (multi-school)",
}

_SPECIFIC = {
    "students.edit": "Add/edit students",
    "fees.collect": "Collect payments",
    "fees.generate": "Generate monthly fees",
    "attendance.mark": "Mark attendance",
    "exams.enter": "Enter exam marks",
    "homework.manage": "Manage homework",
    "notices.publish": "Publish notices",
    "leave.approve": "Approve/reject leave",
    "store.sell": "Sell in store / POS",
    "chat.use": "Use chat",
    "expenses.manage": "Manage expenses",
    "payroll.view": "View payroll",
    "transport.manage": "Manage transport",
    "library.manage": "Manage library",
    "inventory.manage": "Manage inventory",
    "users.manage": "Manage staff users and roles",
    "settings.manage": "Manage school settings",
    "reports.view": "View reports",
}

PERMISSION_CATALOG = {}
for _mod, _label in MODULES.items():
    PERMISSION_CATALOG[f"{_mod}.view"] = f"View {_label.lower()}"
    PERMISSION_CATALOG[f"{_mod}.manage"] = f"Manage {_label.lower()}"
PERMISSION_CATALOG.update(_SPECIFIC)
# homework.manage / notices.publish etc. already added via _SPECIFIC;
# keep catalog stable-sorted for the UI.
PERMISSION_CATALOG = dict(sorted(PERMISSION_CATALOG.items()))

_ALL = set(PERMISSION_CATALOG)
_VIEW = {k for k in PERMISSION_CATALOG if k.endswith(".view")}
_SENSITIVE = {"users", "backup", "audit", "payroll", "accounts",
              "api_keys", "owner_reports"}

BUILTIN_ROLE_PERMISSIONS = {
    "Administrator": sorted(_ALL),
    "Admin": sorted(_ALL),
    "Administration": sorted(_ALL - {
        f"{m}.{a}" for m in _SENSITIVE for a in ("view", "manage")
    } - {"users.manage", "payroll.view"}),
    "Cashier": sorted({
        "dashboard.view", "students.view", "fees.view", "fees.collect",
        "store.view", "store.sell",
    }),
    "Viewer": sorted(
        {k for k in _VIEW
         if k.split(".")[0] not in _SENSITIVE and k != "schools.view"}
        | {"dashboard.view"}),
}

# Portal matrix (plan section 5). Ownership scope is enforced in the
# role API layer: teacher=my classes/subjects, student=me,
# parent=my linked children.
PORTAL_ROLE_PERMISSIONS = {
    "Teacher": sorted({
        "students.view", "attendance.view", "attendance.mark",
        "homework.view", "homework.manage", "exams.view", "exams.enter",
        "notices.view", "notices.publish", "chat.use", "leave.view",
        "transport.view", "library.view", "hostel.view", "store.view",
        "payroll.view",  # own payslip only (ownership scope)
        "timetable.view", "study_material.view", "study_material.manage",
        "behaviour.view", "behaviour.manage", "dashboard.view",
    }),
    "Student": sorted({
        "fees.view", "attendance.view", "homework.view", "exams.view",
        "notices.view", "chat.use", "leave.view", "transport.view",
        "library.view", "hostel.view", "timetable.view",
        "study_material.view", "dashboard.view",
    }),
    "Parent": sorted({
        "students.view", "fees.view", "attendance.view", "homework.view",
        "exams.view", "notices.view", "chat.use", "leave.view",
        "leave.manage", "transport.view", "library.view", "hostel.view",
        "timetable.view", "study_material.view", "dashboard.view",
    }),
}

ADMIN_ROLES = ("Administrator", "Admin")

# ---------------------------------------------------------------------------
# Path -> required permission mapping for staff endpoints.
# Longest prefix wins. ``(view_perm, write_perm)``; GET/HEAD use view,
# everything else uses write, with per-path overrides below.
# ---------------------------------------------------------------------------
_PREFIX_MODULE = [
    ("/api/v1/dashboard", "dashboard"),
    ("/api/v1/students", "students"),
    ("/api/v1/siblings", "students"),
    ("/api/v1/student-records", "students"),
    ("/api/v1/academic", "students"),
    ("/api/v1/academic-setup", "settings"),
    ("/api/v1/admissions", "admissions"),
    ("/api/v1/enquiries", "admissions"),
    ("/api/v1/fee-heads", "fees"),
    ("/api/v1/fee-structures", "fees"),
    ("/api/v1/fee-generation", "fees"),
    ("/api/v1/monthly-fees", "fees"),
    ("/api/v1/payments", "fees"),
    ("/api/v1/dues", "fees"),
    ("/api/v1/concessions", "fees"),
    ("/api/v1/vouchers", "fees"),
    ("/api/v1/voucher-templates", "fees"),
    ("/api/v1/challan", "fees"),
    ("/api/v1/reminders", "fees"),
    ("/api/v1/attendance", "attendance"),
    ("/api/v1/staff-attendance", "attendance"),
    ("/api/v1/qr-attendance", "attendance"),
    ("/api/v1/homework", "homework"),
    ("/api/v1/homework-submissions", "homework"),
    ("/api/v1/exams", "exams"),
    ("/api/v1/exam-reports", "exams"),
    ("/api/v1/online-exams", "exams"),
    ("/api/v1/admit-cards", "exams"),
    ("/api/v1/date-sheet", "exams"),
    ("/api/v1/parent-portal/accounts", "users"),
    ("/api/v1/parent-portal/notices", "notices"),
    ("/api/v1/leave-applications", "leave"),
    ("/api/v1/transport", "transport"),
    ("/api/v1/library", "library"),
    ("/api/v1/hostel", "hostel"),
    ("/api/v1/store", "store"),
    ("/api/v1/inventory", "inventory"),
    ("/api/v1/payroll", "payroll"),
    ("/api/v1/accounts", "accounts"),
    ("/api/v1/expenses", "expenses"),
    ("/api/v1/reports", "reports"),
    ("/api/v1/report-builder", "reports"),
    ("/api/v1/exports", "reports"),
    ("/api/v1/owner-reports", "owner_reports"),
    ("/api/v1/timetable", "timetable"),
    ("/api/v1/timetable-generator", "timetable"),
    ("/api/v1/certificates", "certificates"),
    ("/api/v1/id-cards", "certificates"),
    ("/api/v1/study-material", "study_material"),
    ("/api/v1/behaviour", "behaviour"),
    ("/api/v1/curriculum", "curriculum"),
    ("/api/v1/question-bank", "curriculum"),
    ("/api/v1/departments", "users"),
    ("/api/v1/front-office", "front_office"),
    ("/api/v1/birthdays", "notices"),
    ("/api/v1/notifications", "notices"),
    ("/api/v1/chat", "chat"),
    ("/api/v1/office-chat", "chat"),
    ("/api/v1/sms", "communication"),
    ("/api/v1/whatsapp", "communication"),
    ("/api/v1/email", "communication"),
    ("/api/v1/website-cms", "website"),
    ("/api/v1/customization", "settings"),
    ("/api/v1/school-profile", "settings"),
    ("/api/v1/settings", "settings"),
    ("/api/v1/security-settings", "settings"),
    ("/api/v1/users", "users"),
    ("/api/v1/phase7a/teacher-accounts", "users"),
    ("/api/v1/phase7a/student-accounts", "users"),
    ("/api/v1/phase7a/teacher-assignments", "users"),
    ("/api/v1/phase7a/credentials", "users"),
    ("/api/v1/phase7a/roles", "users"),
    ("/api/v1/phase7a/login-attempts", "audit"),
    ("/api/v1/phase7a/ip-filter", "settings"),
    ("/api/v1/backup", "backup"),
    ("/api/v1/backup-schedule", "backup"),
    ("/api/v1/audit", "audit"),
    ("/api/v1/api-keys", "api_keys"),
    ("/api/v1/schools", "schools"),
    ("/api/v1/super-admin", "schools"),
    ("/api/v1/help", "dashboard"),
    ("/api/v1/license", "settings"),
]

# Write-action permission per module (default "<module>.manage").
_WRITE_PERM = {
    "students": "students.edit",
    "fees": "fees.manage",
    "attendance": "attendance.mark",
    "exams": "exams.enter",
    "homework": "homework.manage",
    "notices": "notices.publish",
    "leave": "leave.approve",
    "chat": "chat.use",
    "store": "store.manage",
    "expenses": "expenses.manage",
    "transport": "transport.manage",
    "library": "library.manage",
    "inventory": "inventory.manage",
    "users": "users.manage",
    "settings": "settings.manage",
}

# Self-service / read-like paths any authenticated staff user may use
# regardless of module grants (own profile, own inbox read state,
# permission introspection, theme/profile reads for the shell).
_EXEMPT_PREFIXES = (
    "/api/v1/auth/",
    "/api/v1/phase7a/permissions/",
    "/api/v1/notifications/staff",
    "/api/v1/notifications/push/staff",
    "/api/v1/notifications/push/vapid-public-key",
    "/api/v1/help/articles",
    "/api/v1/customization/theme",
    "/api/v1/customization/modules/check",
    "/api/v1/schools/current",
    "/api/v1/schools/plans",
)
_EXEMPT_EXACT = {
    "/api/v1/school-profile",      # GET shell branding (write checked below)
    "/api/v1/settings/theme",
    "/api/v1/settings/receipt",
    "/api/v1/settings/support-contact",  # GET: help contact for every role
}


def _is_exempt(method: str, path: str) -> bool:
    if path.startswith(_EXEMPT_PREFIXES):
        # customization/theme write still needs settings.manage
        if path.startswith("/api/v1/customization/theme") and method != "GET":
            return False
        return True
    if method == "GET" and path in _EXEMPT_EXACT:
        return True
    return False


def required_permission(method: str, path: str) -> Optional[str]:
    """Permission a staff request needs, or None when exempt/unmapped.

    Unmapped staff paths return ``settings.manage`` (fail closed:
    Administrator/Administration only) rather than silently allowing.
    Portal/public paths never reach here (they don't use staff auth).
    """
    method = (method or "GET").upper()
    path = (path or "").rstrip("/") or "/"
    if _is_exempt(method, path):
        return None
    # Specific money actions: collecting is Cashier work; generating,
    # reversing, waiving and fee configuration are not.
    if path == "/api/v1/payments" and method == "POST":
        return "fees.collect"
    if path.startswith("/api/v1/payments/") and (
            path.endswith("/reverse") or method in ("PUT", "PATCH", "DELETE")):
        return "fees.manage"
    if path.startswith("/api/v1/fee-generation/generate") or \
            path.startswith("/api/v1/fee-generation/preview"):
        return "fees.generate"
    if path.startswith("/api/v1/office-chat/notices/"):
        return "notices.view"
    if path.endswith("/factory-reset"):
        return "settings.manage"
    if path.startswith("/api/v1/store/sales") and method == "POST":
        return "store.sell"
    if path.startswith("/api/v1/students/import/preview"):
        return "students.view"
    if "/read" in path and path.startswith("/api/v1/notifications/"):
        return None  # own inbox read state
    best = None
    for prefix, module in _PREFIX_MODULE:
        if path == prefix or path.startswith(prefix + "/"):
            if best is None or len(prefix) > len(best[0]):
                best = (prefix, module)
    if best is None:
        return "settings.manage"
    module = best[1]
    if method in ("GET", "HEAD"):
        # Read-like POSTs handled above; exports are GETs needing reports.
        return f"{module}.view"
    # Read-like POST endpoints (preview/search/run/report generation)
    if any(path.endswith(seg) or (seg + "/") in path for seg in
           ("/preview", "/calculate-fit", "/prepare-reminder", "/check",
            "/generate-pdf", "/preview-pdf")) or \
            path == "/api/v1/vouchers/generate":
        return f"{module}.view" if module != "fees" else "fees.view"
    if path.startswith("/api/v1/report-builder/run") or \
            path.startswith("/api/v1/report-builder/export") or \
            "/run" in path and path.startswith("/api/v1/report-builder/"):
        return "reports.view"
    return _WRITE_PERM.get(module, f"{module}.manage")


def custom_role_permissions(db, user) -> Set[str]:
    """Permissions from the user's active custom roles (same school)."""
    try:
        from backend.app.models.phase7a import CustomRole, UserCustomRole
        rows = (db.query(CustomRole)
                .join(UserCustomRole,
                      UserCustomRole.custom_role_id == CustomRole.id)
                .filter(UserCustomRole.user_id == user.id,
                        CustomRole.school_id == user.school_id,
                        CustomRole.is_active.is_(True)).all())
    except Exception:
        return set()
    perms: Set[str] = set()
    for role in rows:
        perms.update(p for p in role.permissions if p in PERMISSION_CATALOG)
    return perms


def effective_permissions(db, user) -> List[str]:
    """Built-in role permissions union active custom-role permissions."""
    if getattr(user, "is_super_admin", False):
        return sorted(_ALL)
    perms = set(BUILTIN_ROLE_PERMISSIONS.get(user.role, []))
    if db is not None:
        perms |= custom_role_permissions(db, user)
    return sorted(perms)


def user_has_permission(db, user, permission: str) -> bool:
    if user.role in ADMIN_ROLES or getattr(user, "is_super_admin", False):
        return permission in PERMISSION_CATALOG
    return permission in effective_permissions(db, user)


def has_any_write_permission(db, user) -> bool:
    return any(not p.endswith(".view")
               for p in effective_permissions(db, user))
