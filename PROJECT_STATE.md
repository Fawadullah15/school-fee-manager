# Project State & Knowledge Base: School Fee Management System

**Current Milestone**: Phase 4: Full Licensing Integration & Testing Completed  
**System Status**: 210 backend, licensing, and keygen tests passing (100%), 15/15 real-world licensing scenarios verified (100%), Next.js frontend compiled statically (`out/`) with 0 errors across 29 static pages.

* **Offline Licensing Architecture (Installation-Level Pure Activation Key)**:
  * **License = Installation Permission**: The cryptographic license authorizes the software installation on the host PC, completely decoupled from database school data.
  * **Zero School Identity in Licensing**: The concept of School ID has been completely removed from licensing. License activation requires solely the 16-character Activation Key (`XXXX-XXXX-XXXX-XXXX`).
  * **Cross-School Database Portability**: An installation running License A can open and restore any authentic database from School B without restrictions. The installation's active License A is strictly preserved in `license.vault` and re-applied to the restored database's `license_info` table.
  * **Crockford Base32 Offline Activation Keys**: Cryptographic 16-character keys formatted as `XXXX-XXXX-XXXX-XXXX` with 50-bit HMAC integrity payload verifying license tier, duration, and cryptographic signature.
  * **Multi-Layer License Vault (V3 Schema)**: Independent installation-level state stored in `%APPDATA%/SchoolFeeManager/license.vault` decoupled from SQLite database resets and restores.
  * **School Profile Preservation**: Institutional branding and school name remain standard application data stored within SQLite `system_settings` (`school_profile.school_name`).


* **Security Remediation — Phase 1 (Critical Security Hardening Completed)**:
  * **API Authorization & Role-Based Access Control (RBAC)**:
    * Enforced backend authorization dependencies on all sensitive application routes.
    * `require_cashier_or_admin`: Guarded student directory/management, fee structures listing, monthly fee records, fee payment collection, payment ledger/receipt generation, outstanding dues inquiry, student-level payment history, and WhatsApp reminder generation.
    * `require_admin`: Guarded high-impact administrative operations including student archiving/restoration, class graduation, fee generation execution/preview, class fee structure modifications, payment reversals, consolidated financial reports, school branding and profile updates, security policies/session timeout configuration, GSM modem configuration/testing/bulk SMS dispatch, and local/cloud database backups and restores.
    * Unauthenticated requests are rejected with 401 Unauthorized across all protected routes.
  * **Static File Path Traversal Defense**:
    * Hardened static asset routing in `main.py` (`serve_frontend`) with canonical boundary checking against `frontend/out/`.
    * Blocks all parent directory escapes (`..`, URL encoded `%2e%2e`, encoded slashes), returning a clean 404 response without leaking internal paths or files.
    * Replaced automatic SPA fallbacks on missing static files (files with extensions) with explicit 404s while preserving Next.js client-side page routing.
  * **Cryptographic HMAC Secret Key Persistence**:
    * Replaced static fallback authentication secret in `security.py` with dynamic 256-bit cryptographic key generation (`secrets.token_hex(32)`).
    * Persists key in the database `system_settings` table (`auth.hmac_secret_key`) with in-memory caching and optional `APP_AUTH_SECRET` environment variable override.
    * Ensures auth secret survives server reboots and preserves session tokens without token invalidation.
* **External Database Restore & Validation (Phase 38)**:
  * **External Backup Input**: Added `[ Restore Database ]` modal in `Settings → Backup & Restore` supporting drag-and-drop or file picker for `.db` and `.sqlite` files from local PC, USB drives, or external storage.
  * **Cryptographic & Structural Validation**: Inspects candidate files via `BackupVerifier.verify_backup()` to verify SQLite integrity, required core schema tables (`students`, `monthly_fees`, `payments`, `system_settings`), and cryptographic hash.
  * **Rich Metadata Preview**: Extracts and displays actual student count, payment count, monthly fee vouchers, class count, school profile name, and backup timestamp before applying the restore.
  * **Mandatory Pre-Restore Safety Snapshot**: Automatically creates a timestamped safety backup (`safety_backup_pre_restore_YYYY-MM-DD_HHMMSS.db`) of the live database prior to replacement; aborts if the safety backup fails.
  * **Atomic SQLite Replacement & Rollback**: Uses SQLite online backup API to atomically overwrite the live database, runs post-restore integrity check, and automatically rolls back if post-restore validation fails.
  * **Seamless Application Reload**: Provides countdown and automatic application reload (`window.location.reload()`) to refresh in-memory state and database connections.
* **Application Performance Optimization**:
  * **Eliminated $N+1$ Dues Calculations**: Implemented `_compute_students_financial_states_batch()` in [`backend/app/services/dues_service.py`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/backend/app/services/dues_service.py), reducing over 1,000 sequential database queries per dues summary down to 2 bulk indexed queries.
  * **Database Index Optimization**: Added composite and single-column SQLite indexes on `students(first_name, last_name, father_name, guardian_phone, (class_name, status))`, `payments((student_id, payment_date), (payment_date, is_reversed))`, and `monthly_fees((student_id, status), (class_name, status))`.
  * **SQLite Pragma Tuning**: Configured high-performance, crash-safe PRAGMAs: 64MB cache (`cache_size = -64000`), in-RAM temporary sorting (`temp_store = MEMORY`), and 256MB memory-mapped I/O (`mmap_size = 268435456`) in WAL mode.
  * **Consolidated Aggregation Queries**: Replaced separate sequential count queries in student listings with a single `GROUP BY` query, direct `with_entities` scalar sums in payment history, and lightweight scalar tuple fetches in dashboard calculations.
  * **Tab Navigation Round-Trip Elimination**: Removed `pathname` reactivity from `Sidebar.tsx` to prevent redundant network re-fetching on every page click while retaining live event-driven updates.
* **School Logo — Sidebar Integration**:
  * **Brand Header Alignment**: Renders the school's official uploaded logo in a clean 40x40 container next to the institutional school name at the top of the sidebar.
  * **Live Event-Driven Reactivity**: Updates to school profile or logo in `/settings/profile` immediately reflect in the sidebar via `school-profile-updated` event dispatching without requiring page refresh or restart.
  * **Fallback & Corrupted Image Protection**: Gracefully falls back to a clean `<GraduationCap>` icon when no logo is set or if an image file fails to load (`onError`).
  * **Desktop Packaging Persistence**: Reuses the centralized SQLite `system_settings` persistence (`school_profile.logo_data`), ensuring logo persistence across Windows `%APPDATA%\SchoolFeeManager\` installations.
* **Centralized Backend Configuration & Packaging-Safe Setup**:
  * **Authoritative Server Binding**: Standardized backend port to `8000` (`http://127.0.0.1:8000`), managed in [`backend/app/core/config.py`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/backend/app/core/config.py).
  * **Packaging-Safe Dynamic Base URL**: Implemented `getApiBaseUrl()` in [`frontend/lib/api.ts`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/frontend/lib/api.ts) which dynamically detects same-origin requests in packaged desktop/webview mode (`window.location.origin + "/api/v1"`) while seamlessly pointing to `http://127.0.0.1:8000/api/v1` during Next.js standalone dev server mode.
  * **Purged Inconsistent Ports**: Fixed `.env.local` discrepancy (which was pointing to port 8001) and aligned with `.env.local.example` and `backend/.env.example`.
  * **Comprehensive Local CORS**: Configured CORS origins in [`backend/app/core/config.py`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/backend/app/core/config.py) to allow `localhost:3000`, `127.0.0.1:3000`, `localhost:8000`, `127.0.0.1:8000`, and `tauri://localhost` origins.
* **Fee Submission History — Student Payment Filtering**:
  * **Time Range Tabs**: `Today`, `This Month`, `This Year`, `All Time` with live reactive data filtering.
  * **Student Search & Selection**: Debounced search by Student ID, first name, last name, and full name.
  * **Preserved Student Selection**: Retains selected student state seamlessly when switching between time tabs without requiring re-entry.
  * **Payment Date vs Fee Month**: Strict filtering by actual transaction payment date (`payment_date`) rather than billing voucher period.
  * **Dynamic Period Summary**: Real-time summary displaying `Payments: X` and `Total Paid: Rs. Y` reflecting the exact active date preset.
  * **Safe Empty State**: Displays `"No payments found for this period."` when no payments exist for the selected range without clearing student selection or displaying technical errors.
* **Student Archiving System**:
  * **Three-State System**: Replaced generic Active/Inactive toggles with `Current Student` (Active), `Graduated`, and `Left School`.
  * **Non-Destructive Design**: Student records, fee vouchers, and payment histories are permanently preserved in the database.
  * **Dedicated Settings Area**: Created `/settings/archived` for managing all archived students with tabbed views (All, Graduated, Left School), individual Restore functionality, and bulk **Graduate Entire Class** capability.
  * **Filtered Active Operations**: Main Student Directory (`/students`) and Fee Generation Engine default strictly to current students, automatically excluding archived students while preserving historical dues reports.
* **Cash-Only Payment Policy**:
  * **The software supports CASH payments only.**
  * **Zero Non-Cash Method Options**: Removed all Bank Transfer, Card, Online Transfer, Cheque, Digital Wallet, and Other payment method selectors, filters, dropdowns, schemas, and reports across the frontend and backend.
  * **Automatic Cash Recording**: Payment submission automatically records transactions as `Cash` without requiring manual method selection.
  * **Clean Receipts & Reports**: Printed receipts and exportable ledger sheets reflect payments as cash without obsolete transaction ID / bank slip requirements.
  * **Historical Data Safety**: All existing financial ledger records remain intact without data loss.

---

## 1. Accomplished Modules & Capabilities

### First-Time School Setup Wizard & Dynamic Class Management
* **Zero Hardcoded Classes**:
  - Completely purged all static class/section names (such as *Class 1*, *Class 2*, *8A*, *8B*) from the Student module and form states.
  - Student registration and edit modals now fetch active school-configured classes dynamically from the SQLite database (`getSchoolClasses(true)`).
* **Dependent Section Filtering**:
  - Selecting a class (e.g. *Grade 8*) automatically filters and displays only sections belonging to that class (e.g. *Jasmine*, *Rose*).
  - Handles empty states with direct guidance links to `/settings/classes`.
* **First-Time Setup Wizard (`FirstRunSetupModal.tsx`)**:
  - 3-Step Guided Onboarding:
    1. **School Identity**: Official school name & campus abbreviation.
    2. **Academic Structure**: Custom grades and sections definition.
    3. **Administrator Account**: Primary admin login username & PIN setup.
  - Automatically completes initial setup state (`is_initialized = true`).
* **Factory Reset Integration**:
  - Factory reset cleanly purges students, classes, and admin users, returning the application to the 3-step setup wizard on subsequent launch while safely preserving device license binding.
* **Test Suite Verification**: 83 of 83 backend tests passing (100%).

### Phase 16: Pre-Packaging Cleanup, School Configuration & Factory Reset
* **Dashboard & UI Polish**:
  - Removed all developer/technical badges (*FastAPI + SQLite*) and replaced with clean status indicators.
  - Zero dead code or orphaned endpoints.
* **School Name & Institutional Configuration**:
  - Authoritative School Name, abbreviation, and contact settings configured in `/settings/profile`.
  - Propagated across headers, receipts, vouchers, and reports.
* **Dynamic Classes & Sections**:
  - Created [`SchoolClass`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/backend/app/models/academic.py) and [`SchoolSection`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/backend/app/models/academic.py) models for customizable grading structures (e.g. *Grade 8 - Jasmine*, *Nursery - Rose*, *Class 10 - Blue*).
  - Built interactive management interface at `/settings/classes`.
  - Implemented safe delete protection: prevents deleting classes or sections with active enrolled students or fee schedules.
* **Safe Software Factory Reset**:
  - Created atomic transaction reset endpoint at `/api/v1/academic/factory-reset`.
  - Multi-step security verification: requires typing uppercase confirmation phrase `RESET` and providing administrator PIN.
  - Optional pre-reset safety snapshot creation.
  - Clears students, vouchers, payments, classes, audit logs, and staff accounts while **strictly preserving local LicenseInfo registration and backup history**.
* **Test Suites & Frontend Verification**:
  - 83 of 83 school backend tests passing (100%).
  - 22 static pages generated in Next.js production build with 0 errors.

### Phase 15D: Final Licensing Security Audit & Desktop Packaging Readiness
* **Security & Piracy Defense Audit**:
  - Validated private Ed25519 signing key isolation (0 private keys in client code).
  - Simulated piracy scenarios: verified that copied executables, cloned databases, and altered timestamps are completely blocked by hardware fingerprinting and digital signature verification.
  - Formally documented all findings in [`docs/SECURITY_AUDIT.md`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/docs/SECURITY_AUDIT.md).
* **Desktop Packaging Readiness**:
  - Persistent Windows `%APPDATA%\SchoolFeeManager\` path verified for SQLite database and backups, ensuring updates preserve customer data.
  - Zero raw technical exceptions or stack traces exposed to school staff users.
* **Test Suite Verification**: 80 backend tests + 9 license server tests passing with 0 errors.

### Phase 15C: Desktop Licensing Integration, Device Binding & License Enforcement
* **Desktop Licensing Integration (`LicensingService`)**:
  - Connected school desktop `LicensingService` to the Remote License Server via HTTPS with configurable `LICENSE_SERVER_URL`.
  - Embedded provider **Public Verification Key** (`ed25519-v1`); private key strictly confined to the remote server.
* **Cryptographic Tamper Protection & Copy Detection**:
  - Deterministic Ed25519 signature verification on all remote and cached payloads. Single-byte tampering of expiry date, status, or school ID causes immediate rejection (`VALIDATION_FAILED`).
  - Physical machine binding through SHA-256 hardware fingerprinting ensures copied SQLite databases or cloned binaries cannot run unauthorized on other machines (`DEVICE_MISMATCH`).
* **Offline Grace Periods & Non-Destructive Enforcement**:
  - 14-day offline grace period countdown (`GRACE_PERIOD`) allows local operation during temporary internet outages.
  - Non-destructive invariant strictly guaranteed: expired, revoked, or unactivated states **never** delete or alter student, payment, voucher, or backup records.
* **Modern UI Activation & Diagnostics**:
  - Created [`LicenseActivationModal.tsx`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/frontend/components/settings/LicenseActivationModal.tsx) triggered from Navbar status badge.
  - Maintained [`LicenseSettingsCard.tsx`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/frontend/components/settings/LicenseSettingsCard.tsx) in `/settings/license`.
* **Pytest Suites**: 80 passing backend tests across all application modules + 9 passing license server tests.

### Phase 15B: Remote License Server, License Management & Cryptographic Signing
* **Standalone Provider Project (`license-server/`)**:
  - FastAPI standalone service completely decoupled from the desktop school application and its local SQLite database.
  - PostgreSQL-compatible schema (`schools`, `licenses`, `activations`, `license_events`).
* **Ed25519 Asymmetric Cryptographic Signing**:
  - `KeyManager` and `crypto` modules producing canonical deterministic JSON signatures.
  - Private signing key remains strictly confined to the server. Public key verification guarantees tamper resistance and copy detection.
* **Full Provider Management APIs**:
  - Endpoints for customer school onboarding, license creation with clean format keys (`SFM-XXXX-XXXX-XXXX`), renewal, suspension, reactivation, revocation, and device deactivation.
* **Client Handshakes & Copy Protection**:
  - `/api/v1/activation/activate`: Binds `installation_id` and SHA-256 hardware device fingerprint; enforces `max_devices` with idempotent re-activations.
  - `/api/v1/validation/validate`: Authoritative validation for periodic client checks with grace-period handling.
* **Pytest Suites**: 9 passing test suites (including Section 54's complete 20-step integration lifecycle test).

### Phase 15A: Licensing System Foundation & Architecture
* **Isolated Licensing Architecture**:
  - `LicenseInfo` database model (`license_info` table) maintaining single-installation identity, school identifier, installation UUID, hardware binding fingerprint, and signed cryptographic payload.
  - Decoupled from all operational business logic (students, payments, fees, receipts, backups, SMS).
* **Cryptographic Signing & Device Binding**:
  - `LicensingService` with deterministic hardware fingerprint computation combining OS platform, CPU architecture, processor details, machine network node, and system identity.
  - Generation of random institutional `school_identifier` (`SCH-XXXXXX`) and `installation_id` (UUID v4) on bootstrap.
* **Controlled State Lifecycle**:
  - State machine: `UNACTIVATED`, `ACTIVE`, `GRACE_PERIOD`, `EXPIRED`, `REVOKED`, `DEVICE_MISMATCH`, `VALIDATION_REQUIRED`, `VALIDATION_FAILED`.
  - Non-blocking development mode with local offline grace periods (14-day default buffer upon expiration).
* **Administrative Settings & UI**:
  - `/settings/license` dedicated dashboard with `LicenseSettingsCard` displaying installation UUID, hardware fingerprint, subscription term, diagnostic integrity verification, and activation/deactivation controls.
  - Linked directly in the Settings Hub (`/settings`).
* **Pytest Suite**: 75 passing backend tests (100% test coverage across all modules).

### Phase 1: Foundation & Architecture
* FastAPI backend with dynamic SQLite WAL connection.
* Next.js 14+ App Router frontend skeleton with CSS token variables.
* Live health check (`/api/v1/health` and `/health`).

### Phase 2: Design System & Theme Customization
* Centralized Theme Customizer with live color pickers, validation, preset palettes, and SQLite persistence (`system_settings`).
* UI Library: `Button`, `Input`, `Select`, `Card`, `Badge`, `Modal`, `ConfirmationDialog`, `Table`, `Toast`, `EmptyState`, `LoadingState`, `ErrorBoundary`.
* Global error handling guaranteeing zero raw technical errors shown to users.

### Phase 3: Dashboard & Quick Metrics
* `DashboardService` with period filtering (`today`, `this_week`, `this_month`, `this_year`, `all_time`), live SQLite payment sums, fee status distributions, and recent payment transactions ledger.

### Phase 4: Student Management Module
* Student database schema (`students` table) and Alembic migration (`001_create_students_table.py`).
* `StudentService` with debounced search across student name/ID/father/phone, class/status filtering, and pagination.
* Frontend Student Directory (`/students`) with registration & edit modal, profile drawer, and status deactivation confirmation dialogs.

### Phase 5: Fee Structure Configuration Module
* Configurable fee heads (`fee_heads` table) with Recurring, One-Time, and Optional classifications, default amounts, and active status toggles. Seeded with 8 standard school heads.
* Class-wise fee structures (`fee_structures` & `fee_structure_items`) with itemized amounts and auto-calculated recurring totals.
* Individual student concessions (`student_concessions` table) supporting percentage and fixed amount discounts with date validity schedules.

### Phase 6: Monthly Fee Generation Engine
* Relational models `monthly_fees`, `monthly_fee_items`, and `fee_generation_batches` with database constraint `UNIQUE(student_id, billing_year, billing_month)`.
* Snapshot Immutability: Stores itemized snapshots of base fee rates, concession deductions, and final amounts at generation time.
* Arrears Carry-Forward: Automated calculation of unpaid balances from the immediate prior billing record.
* Frontend Hub (`/fee-generation`) with Generator Form, Preview Card, Vouchers Table, and itemized Fee Voucher Modal.

### Phase 7: Payment Collection & Ledger
* **Relational Schema**: `payments` (receipt number `PAY-YYYY-XXXXX`, amount, date, method, reference, notes, reversal fields) and `payment_allocations` (allocation to specific `MonthlyFee` vouchers).
* **Alembic Migration**: `004_create_payments_tables.py`.
* **Immutability & Safety**: Never changes `MonthlyFee.total_due`. Increments `paid_amount` and derives status (`Paid`, `Partially Paid`).
* **Overpayment Protection**: Strictly rejects payment amounts exceeding selected voucher or student outstanding balance. Rejects zero and negative amounts.
* **Controlled Reversal**: Marks `is_reversed = True`, logs reason, and reopens voucher balances without deleting transaction history.
* **Student Ledger**: Chronological debit (charges) / credit (payments) calculation of running balance.
* **Frontend Hub (`/payments`)**: Rapid Payment Form (auto-suggest student search, voucher selector, quick amounts), Payment Success Card, Payment History Table, Payment Detail Modal, Payment Reversal Modal, and Student Ledger View.
* **Pytest Suite**: 36 passing tests.

### Phase 8: Payment Receipts & Printable Vouchers
* **Printable Formats**:
  - **A4 Document Receipt**: Professional office format with school logo, contact header, student info block, voucher itemized table (Current Fee, Arrears, Total Due, Paid, Remaining Balance), summary cards, custom footer note, and authorized cashier signature line.
  - **Thermal POS Receipt (80mm & 58mm)**: Compact receipt format with clean dashed borders, monospace layout, student details, allocation summary, totals, and cashier signature line.
* **School Branding & Customization**:
  - Centralized Settings (`/settings/receipt`) for School Name, Address, Phone, Email, Website, Logo upload (PNG/JPG/WebP/SVG up to 2MB with live preview and removal), custom footer note, and default thermal paper width.
* **Print CSS & Application UI Isolation**:
  - Dedicated `@media print` rules hiding app sidebar, navbar, interactive buttons, and modal overlays to guarantee 100% clean receipt printouts.
* **Print Failure Safety & Reprint Consistency**:
  - Printing decoupled from transaction storage. Print cancellations or printer jams never affect saved payment records.
  - Instant print trigger from `PaymentSuccessCard`, plus reprint actions in `PaymentHistoryTable` and `PaymentDetailModal`.
* **Pytest Suite**: 38 passing backend tests (100%).

### Phase 9: Outstanding Dues & Arrears Tracking
* **Consolidated Dues Engine**:
  - `DuesService` with mathematical balance reconciliation: $\text{Total Outstanding} = \sum \text{Charges} - \sum \text{Valid Payments}$.
  - Chronological single-source-of-truth allocation guaranteeing zero double-counting of carried-forward arrears.
* **Overdue Aging System**:
  - Dynamic classification based on original voucher due date: `Current`, `1–30 Days`, `31–60 Days`, `61–90 Days`, `90+ Days`.
* **Frontend Hub (`/dues`)**:
  - High-level metric summary cards (Total Dues, Students with Dues, Prior Arrears, Oldest Overdue days).
  - Interactive color-coded aging distribution progress bar.
  - Searchable, filterable (Class, Aging, Status), sortable student dues table with pagination.
  - Class-wise dues & collection summary table.
  - Student itemized voucher drill-down modal with direct `[ Pay ]` jump.
  - CSV Data Export & print-ready arrears report.
* **Pytest Suite**: 42 passing backend tests (100%).

### Phase 10: Fee & Financial Reports
* **Consolidated Financial Reports Engine**:
  - `ReportsService` with database-level aggregations and date preset resolution (`Today`, `This Week`, `This Month`, `Last Month`, `This Year`, `Custom Range`).
  - Total Collection, Payment Count, Average Transaction, Billed Fees, and Collection Efficiency Rate.
  - Multi-dimensional reporting: Daily Collection Breakdown, Monthly Historical Summary, Class-wise Performance, Payment Method Distribution (Cash, Bank, Online, Cheque), Fee Voucher Statuses (Paid, Partially Paid, Unpaid), and Fee-Head Revenue Allocation.
  - Reconciled: $\text{Total Collection} = \sum \text{Daily} = \sum \text{Class} = \sum \text{Method}$.
* **Student Payment History Ledger**:
  - Paginated transaction ledger with search (Name, Roll #, Father, Receipt #) and direct `[ View Receipt ]` integration.
* **Export & Print Formats**:
  - Downloadable CSVs (`student_payments_report.csv`, `financial_collections_report.csv`) and print-ready A4 stylesheet.
* **Pytest Suite**: 46 passing backend tests (100%).

### Phase 11: Optional SMS Notifications (GSM/LTE Ready)
* **Isolated Pluggable Architecture**:
  - Encapsulated module in `backend/app/modules/sms/` with zero coupling to core accounting.
  - Pluggable `GSMModemAdapter` communicating via Serial (COM port) with standard Hayes AT commands (`AT`, `AT+CPIN?`, `AT+CSQ`, `AT+CREG?`, `AT+CMGF=1`, `AT+CMGS=...`).
  - Fallback simulation mode for development and offline unit tests.
* **Asynchronous Queue & Retry Engine**:
  - Background worker thread processing `Pending` queue items without blocking UI requests.
  - Exponential retry engine and duplicate prevention via `idempotency_key`.
* **Templates & Dynamic Placeholders**:
  - Configurable templates (`Payment Acknowledgment`, `Monthly Fee Due Reminder`, `Overdue Arrears Alert`).
  - Safe placeholder interpolation (`{student_name}`, `{amount}`, `{receipt_number}`, `{due_date}`, etc.).
  - Character counter and GSM 7-bit segment estimator (160 chars/SMS).
* **Frontend Hub (`/sms`)**:
  - Live hardware diagnostics card (Modem connection, COM port scanner, SIM status, signal strength bars).
  - Master Switch (`Enabled / Disabled`) with automatic triggers.
  - Searchable queue and history table with retry and cancel controls.
  - Live smartphone preview of rendered templates.
  - Modals: `SendTestSMSModal` and `BulkSMSDispatchModal`.
* **Pytest Suite**: 52 passing backend tests (100%).

---

### Phase 12: Local-First Backup, Verification & Restore
* **Local-First & Isolated Architecture**:
  - Encapsulated module in `backend/app/modules/backup/` with abstract `BaseStorageProvider` pattern.
  - Native atomic SQLite snapshots via `sqlite3.Connection.backup()` protecting against corruption in WAL mode.
  - Cryptographic verification pipeline (`BackupVerifier`): checks non-zero size, computes SHA-256 hash, runs `PRAGMA integrity_check`, and validates core schema readability.
* **Configurable Multi-Version Retention**:
  - Enforces 30-backup retention limit (configurable from 5 to 100).
  - Safe pruning order: Old backups are deleted *only after* the new verified backup is confirmed.
* **High-Risk Restore Safety Pipeline**:
  - Mandatory pre-restore safety snapshot creation with automatic rollback protection on post-restore check failure.
* **Optional Google Drive Cloud Sync**:
  - Restricted application folder OAuth scope (`https://www.googleapis.com/auth/drive.file`) with offline simulation fallback.
* **Frontend Hub (`/settings/backup`)**:
  - Health & Diagnostics Card, Searchable Archive Table with SHA-256 copy action, Local Schedule Settings Card, Google Drive Connection Card, Restore Confirmation Modal, and Non-Destructive Test Modal.
* **Pytest Suite**: 59 passing backend tests (100%).

### Phase 13: Settings & Staff Access Control
* **Centralized Institutional Profile & Branding**:
  - `SchoolProfileService` managing centralized school profile stored in `SystemSetting` (`school_profile`).
  - School metadata, campus address, contact details, currency, timezone, receipt header, and receipt footer.
  - Official logo upload with format/size validation (PNG/JPG/WebP <= 2MB), live image preview, replacement, and removal.
* **Staff Accounts & 3-Tier Role-Based Access Control**:
  - `User` SQLAlchemy model with uniqueness constraints on `username`.
  - Roles: `Administrator` (Full access), `Cashier` (Student viewing, Fee voucher viewing, Payment collection, Receipt issuing, Permitted reports), `Viewer` (Read-only access).
  - FastAPI backend permission guards (`require_admin`, `require_cashier_or_admin`) rejecting unauthorized API operations with HTTP 403.
* **Cryptographic PIN Authentication & Session Management**:
  - PBKDF2-HMAC-SHA256 hashing (100,000 iterations + random 16-byte salt). Zero plaintext PIN exposure.
  - Failed attempt throttling: 5 failed attempts trigger a 5-minute temporary lockout.
  - Inactivity auto-logout timer (5m, 15m, 30m, 60m, Never).
  - First-run administrator bootstrap modal when database has 0 users.
* **Append-Only Audit Trail**:
  - `AuditLog` SQLAlchemy model and `AuditService` logging authentication events, staff modifications, financial operations, and system settings changes.
  - Paginated audit log viewer with filtering by module, action, username, and status.
* **Settings Navigation Hub & Sub-Pages**:
  - `/settings` (Settings Hub), `/settings/profile` (School Profile), `/settings/users` (Staff & Users), `/settings/security` (Security & Session), `/settings/backup` (Backup & Restore), `/settings/audit` (Audit Logs), `/settings/appearance` (Theme Customizer).
* **Pytest Suite**: 65 passing backend tests (100%).

### Phase 14: System Integration & End-to-End Testing
* **5/5 End-to-End Integration Tests Passing** (`backend/tests/test_system_integration_e2e.py`):
  - `test_complete_student_lifecycle_multi_month_and_clearance` — Full lifecycle: Admission → Fee Generation (Aug, Sep, Oct) → Partial Payment → Receipt → Arrears Carry-Forward → Final Clearance → Ledger verification.
  - `test_financial_safeguards_and_reversals` — Rejects zero/negative/overpayment amounts. Controlled reversal restores voucher balances atomically.
  - `test_cross_module_financial_reconciliation` — Mathematical reconciliation across Reports, Dashboard, and Dues: `Total Collected == Σ Daily == Σ Class == Σ Method` (tolerance < 0.01 PKR).
  - `test_staff_rbac_and_audit_log` — Cashier blocked from `/users` (403) and `/backup/create` (403). Admin audit trail verified.
  - `test_backup_and_sms_isolation_regression` — Backup create verified (SHA-256 checksum, `Successful` status, `Verified` state). SMS module responds independently from fee system.
* **Security Bug Fixed**: `POST /api/v1/backup/create`, `PUT /api/v1/backup/settings`, `POST /api/v1/backup/{id}/restore`, and `POST /api/v1/backup/test` now enforce `require_admin` guard — Cashier role correctly blocked.
* **API Path Corrections Confirmed**: Receipt endpoint is `GET /payments/{id}/receipt`. Backup response is `BackupCreateResponse` with `success`, `message`, `backup_records[]`. SMS status is `GET /sms/status`.

---

## 2. Pending Next Phases

* **Phase 15: Desktop Packaging (Offline Standalone)** (Electron / PyInstaller bundle with embedded SQLite engine).
* **Phase 16: Final Production Hardening & QA**.
