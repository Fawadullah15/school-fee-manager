# System Architecture Specification

## 1. Overview & Architectural Principles

The **School Fee Management System** is built as an offline-first desktop-class business application. The software prioritizes financial accuracy, transaction safety, audit trails, and exceptional usability for school administrative staff.

---

## 2. Core Relational Schema

```text
┌───────────────────────────┐          ┌───────────────────────────┐
│         students          │          │  fee_generation_batches   │
├───────────────────────────┤          ├───────────────────────────┤
│ id (PK, int)              │          │ id (PK, int)              │
│ student_id (Unique, str)  │          │ billing_year, month       │
│ first_name, last_name     │          │ billing_period (str)      │
│ class_name, phone         │          │ fees_generated (int)      │
│ monthly_fee, discount     │          │ total_due_amount (float)  │
└─────────────┬─────────────┘          └─────────────┬─────────────┘
              │ 1                                    │ 1
              │                                      │
              │ *                                    │ *
┌─────────────┴──────────────────────────────────────┴─────────────┐
│                          monthly_fees                            │
├──────────────────────────────────────────────────────────────────┤
│ id (PK, int)                                                     │
│ student_id (FK -> students.id)                                   │
│ billing_year (int), billing_month (int)                          │
│ billing_period (str, e.g. "September 2026")                      │
│ class_name (str snapshot)                                        │
│ current_amount (float), previous_arrears (float)                 │
│ total_due (float - NEVER altered by payment)                     │
│ paid_amount (float, default 0 - incremented by allocations)      │
│ status (str, default 'Unpaid' -> 'Partially Paid' -> 'Paid')     │
│ UNIQUE(student_id, billing_year, billing_month)                  │
└─────────────┬──────────────────────────────────────┬─────────────┘
              │ 1                                    │ 1
              │                                      │
              │ *                                    │ *
┌─────────────┴────────────────────┐   ┌─────────────┴─────────────┐
│        monthly_fee_items         │   │    payment_allocations    │
├──────────────────────────────────┤   ├───────────────────────────┤
│ id (PK, int)                     │   │ id (PK, int)              │
│ monthly_fee_id (FK)              │   │ payment_id (FK)           │
│ head_name (str snapshot)         │   │ monthly_fee_id (FK)       │
│ fee_type (Recurring/One-Time)    │   │ allocated_amount (float)  │
│ amount, concession, final_amount │   └─────────────┬─────────────┘
└──────────────────────────────────┘                 │ *
                                                     │
                                                     │ 1
                                       ┌─────────────┴─────────────┐
                                       │         payments          │
                                       ├───────────────────────────┤
                                       │ id (PK, int)              │
                                       │ receipt_number (Unique)   │
                                       │ student_id (FK)           │
                                       │ payment_date (YYYY-MM-DD) │
                                       │ amount (float > 0)        │
                                       │ payment_method (str)      │
                                       │ reference_number (str)    │
                                       │ is_reversed (bool)        │
                                       │ reversal_reason (text)    │
                                       └───────────────────────────┘
```

---

## 3. Financial Transaction Safety & Immutability

1. **Original Fee Immutability**:
   `MonthlyFee.total_due` represents the immutable historical charge generated for that billing cycle. When a payment is recorded, `total_due` is **never** decreased. Instead, `MonthlyFee.paid_amount` is incremented.
2. **Derived Voucher Status**:
   - If `paid_amount <= 0.01`: `status = "Unpaid"`
   - If `0.01 < paid_amount < total_due - 0.01`: `status = "Partially Paid"`
   - If `paid_amount >= total_due - 0.01`: `status = "Paid"`
3. **Overpayment & Allocation Integrity**:
   The engine enforces $\sum \text{Allocations} = \text{Payment.amount}$ and $\text{Allocated} \le (\text{total\_due} - \text{paid\_amount})$. Overpayments are rejected before writing any records.
4. **Atomic Transaction Scope**:
   Payment creation, allocation rows, and monthly fee balance increments execute inside a single transaction. Failure at any point triggers a full rollback (`db.rollback()`).

---

## 4. Controlled Payment Reversal Strategy

Financial records are never deleted permanently:
1. `POST /api/v1/payments/{id}/reverse` requires an audit justification reason.
2. Sets `Payment.is_reversed = True`, `reversed_at = utc_now`, and records `reversal_reason`.
3. Subtracts allocated amounts from `MonthlyFee.paid_amount` and re-derives `MonthlyFee.status` (`Unpaid` or `Partially Paid`).
4. Reflects in the student ledger as a reversal debit adjustment without erasing the original receipt history.

---

## 5. Ledger & Running Balance Calculation

The student statement of account / ledger calculates running balance strictly as:
$$\text{Running Balance} = \sum \text{Charges (Debits)} - \sum \text{Valid Payments (Credits)}$$

Entries stream in chronological order:
* **Fee Voucher Generated**: `Debit = current_amount`, `Credit = None`, increases balance.
* **Payment Received**: `Credit = amount`, `Debit = None`, decreases balance.
* **Payment Reversed**: `Debit = amount`, `Credit = None`, restores balance.

---

## 6. Payment Receipts & Printable Vouchers Architecture (Phase 8)

### 6.1 Core Principle: Presentation Representation of Payments
A receipt is strictly a read-only representation of an already committed payment transaction:
```text
Student → MonthlyFee → Payment → PaymentAllocation → Receipt Presentation
```
Generating or printing a receipt **never** mutates database financial records, updates balances, or creates separate financial amounts.

### 6.2 Supported Print Formats
1. **A4 Document Receipt**:
   - Designed for standard office and laser printers.
   - Header with school logo, institutional address, contact info, official receipt badge, and receipt number (`PAY-YYYY-XXXXX`).
   - Student particulars (Name, Roll No/ID, Class, Father's Name).
   - Itemized fee allocation breakdown table (Period, Current Fee, Arrears, Total Due, Paid, Voucher Balance).
   - Financial summary card with Total Paid and net remaining student balance.
   - Notice/Footer note + Authorized Cashier signature line.
2. **Thermal POS Receipt (80mm & 58mm)**:
   - Designed for POS receipt printers.
   - Monochrome typography with dashed dividers and concise summary.
   - Supported widths: `80mm` (`280px`) and `58mm` (`210px`).

### 6.3 Browser Print Strategy & CSS Isolation
- Printing is triggered via `window.print()` targeting `.printable-receipt` within the `ReceiptModal`.
- Global `@media print` rules hide the entire application shell (`#app-sidebar`, `#app-navbar`, buttons, dialog chrome) and strip container shadows/backgrounds so only the receipt is sent to the printer.

### 6.4 Print Failure Safety Rule
The workflow strictly decouples transaction recording from printing:
1. Payment is recorded and committed to SQLite (`POST /api/v1/payments`).
2. Receipt is previewed/printed (`window.print()`).
If the printer jams, runs out of paper, or fails, the payment record in SQLite remains 100% safe and intact. Administrators can reprint old receipts anytime from Payment History or Student Ledger.

### 6.5 Branding & Historical Data Snapshot Strategy
- Institutional details (School Name, Address, Contact, Logo Data URL, Footer Note, Default Thermal Width) are centrally configured under `/settings/receipt`.
- Receipt representations use the stable payment transaction metadata and allocated voucher snapshots to ensure consistency across reprints.

---

## 7. Outstanding Dues & Arrears Tracking Architecture (Phase 9)

### 7.1 Single Source of Truth & Reconciliation Formula
Outstanding dues are calculated strictly from primary financial ledgers without storing duplicate un-synchronized balance columns:
$$\text{Student Outstanding Balance} = \sum \text{Monthly Fee Charges} - \sum \text{Valid Payments}$$

Total institutional reconciliation is guaranteed at all times:
$$\text{Total Outstanding} = \sum_{\text{all students}} \text{Student Balance} = \sum_{\text{all classes}} \text{Class Balance} = \sum_{\text{aging buckets}} \text{Bucket Amount}$$

### 7.2 Zero Double-Counting of Carried-Forward Arrears
When monthly fees carry forward previous arrears into `total_due`, the dues service isolates each month's pure `current_amount` and satisfies charges chronologically against the student's payment credits. This ensures that uncollected arrears are counted once and attributed to their original due date.

### 7.3 Aging Brackets & Overdue Calculation
Aging is computed based on the original `due_date` of each unpaid monthly voucher ($\text{Age in Days} = \text{max}(0, \text{Today} - \text{Due Date})$):
- **Current**: $\text{Due Date} \ge \text{Today}$ (or $\text{Age} \le 0$).
- **1–30 Days Overdue**: $1 \le \text{Age} \le 30$.
- **31–60 Days Overdue**: $31 \le \text{Age} \le 60$.
- **61–90 Days Overdue**: $61 \le \text{Age} \le 90$.
- **90+ Days Overdue**: $\text{Age} \ge 91$.

### 7.4 Inactive & Historical Student Balances
When a student is deactivated or marked as graduated/withdrawn, their historical fee records and unpaid balances remain preserved in all dues reports and statements without generating new recurring fee vouchers.

### 7.5 Read-Only Operation Safety
All dues queries, aging aggregations, class summaries, CSV exports, and report printing are strictly read-only and **never** mutate database rows or alter payment allocations.

---

## 8. Fee & Financial Reporting Architecture (Phase 10)

### 8.1 Reporting Philosophy & Single Source of Truth
Financial reports represent read-only analytical projections over primary database records (`MonthlyFee`, `Payment`, `PaymentAllocation`, `MonthlyFeeItem`, and `Student`). No shadow reporting tables or duplicated balances are maintained.

### 8.2 Date Semantics & Filtering Engine
Collection metrics filter exclusively on `Payment.payment_date` (the calendar date funds were physically received), not fee generation or batch dates:
- **Preset Resolvers**: `today`, `this_week`, `this_month`, `last_month`, `this_year`, and `custom`.
- **Date Format**: Standardized ISO-8601 strings (`YYYY-MM-DD`) mapped to the school's local operating calendar.

### 8.3 Mathematical Reconciliation Guard
For any applied date range, class filter, or payment method filter, the reporting engine mathematically validates:
$$\text{Total Collection} = \sum_{\text{dates}} \text{Daily Amount} = \sum_{\text{classes}} \text{Class Amount} = \sum_{\text{methods}} \text{Method Amount}$$
$$\text{Collection Efficiency (\%)} = \left( \frac{\text{Total Collected}}{\text{Total Billed Charges}} \right) \times 100$$

### 8.4 Aggregation & Performance Strategy
All aggregation calculations (`SUM`, `COUNT`, `GROUP BY`) execute directly at the SQLite database layer with proper indexing on `payments.payment_date`, `payments.payment_method`, `monthly_fees.billing_period`, and `monthly_fees.class_name`. Raw transactional datasets are never transferred unaggregated to the frontend.

### 8.5 Export & Print Isolation
- **CSV Engine**: Generates RFC 4180-compliant CSV files with sanitized headers and localized numeric values.
- **Print Isolation**: Dedicated `@media print` rules target the printable report sheet while stripping navigation, buttons, and app shell chrome.

---

## 9. Isolated SMS Notifications Architecture (Phase 11)

### 9.1 Core System Independence & Pluggability
The core fee-management system **does not depend on the SMS module**. Core services (`StudentService`, `PaymentService`, `FeeGenerationService`, `LedgerService`, `ReceiptService`, `ReportsService`, `DuesService`) never import serial communication code or require modem connectivity.

### 9.2 Event Boundary & Financial Transaction Safety
When a payment is recorded or monthly fees are generated:
1. The financial database transaction completes and commits to SQLite.
2. An optional decoupled notification helper (`notify_payment_recorded`) checks if SMS is globally enabled.
3. If enabled, the message is queued into `sms_messages` with an `idempotency_key`.
4. A background thread processes the queue asynchronously without blocking the UI or HTTP request.
5. **Critical Invariant**: If the modem is disconnected, SIM is missing, serial times out, or the phone number is invalid, the SMS record transitions to `Failed`. The financial payment, receipt, and ledger remain **100% saved, immutable, and unaffected**.

### 9.3 Adapter Pattern & Future Provider Replacement
All hardware communication is encapsulated behind `BaseSMSAdapter`:
```text
BaseSMSAdapter (Interface)
   ├── GSMModemAdapter (Local Serial COM Port / AT Commands)
   └── FutureCloudSMSAdapter (Future HTTP REST Provider)
```
Switching hardware or moving to a cloud provider in the future requires zero changes to core accounting modules.

### 9.4 Safe Module Removal Procedure
The SMS module can be disabled or deleted cleanly at any time:
1. **Disable via Master Switch**: `PUT /api/v1/sms/settings` -> `{ "is_enabled": false }`.
2. **Remove Codebase Folder**: Delete `backend/app/modules/sms/`. The FastAPI app safely catches the optional import and starts without errors.
3. **Database Cleanup**: Dropping `sms_messages` and `sms_templates` tables leaves all financial tables (`students`, `monthly_fees`, `payments`, `payment_allocations`, `ledger`) completely intact.

---

## 10. Local-First Backup, Verification & Restore Architecture (Phase 12)

### 10.1 Local-First & Storage Provider Abstraction
The backup architecture is completely decoupled from core financial operations and follows an open provider pattern:
```text
                     CORE FINANCIAL SYSTEM
                               │
                               ▼
                       SQLite Live Database
                               │
                               ▼
                         BackupService
                        /             \
                       ▼               ▼
             LocalStorageProvider    GoogleDriveStorageProvider
                   (Primary)                 (Optional)
                       │                          │
                       ▼                          ▼
              backups/local/*.db          Google Drive Folder
                       │                          │
                       └─────────────┬────────────┘
                                     ▼
                               BackupVerifier
                        (SHA-256 + PRAGMA Check)
                                     │
                                     ▼
                              Database Restore
                    (with Pre-Restore Safety Snapshot)
```

### 10.2 Atomic SQLite Online Backup
Instead of unsafe raw file copying (`shutil.copy`) which can corrupt databases in WAL mode during write transactions, `LocalStorageProvider` utilizes SQLite's native `sqlite3.Connection.backup()` API with lock management and page-by-page replication.

### 10.3 Cryptographic & Schema Verification Pipeline
Every backup file is passed through `BackupVerifier` before being marked `Successful` / `Verified`:
1. **Existence & Size Check**: Verifies non-zero byte size on disk.
2. **SHA-256 Checksum**: Calculates a 64-character SHA-256 cryptographic hash for tamper and bit-rot detection.
3. **SQLite PRAGMA Integrity Check**: Opens the backup in read-only mode and runs `PRAGMA integrity_check;` expecting `"ok"`.
4. **Schema Presence & Readability**: Asserts the existence of essential application tables (`students`, `monthly_fees`, `payments`, `system_settings`) and queries table counts.

### 10.4 30-Backup Configurable Retention Engine
* Automatically maintains the newest 30 verified snapshots.
* Prunes expired backups **only after** a new verified backup has been successfully written and verified.
* Pre-restore safety backups are tagged with `is_safety_backup = True` and preserved separately.

### 10.5 High-Risk Database Restore Safety Protocol
1. **Pre-Verification**: Verifies target backup file integrity before initiating restore.
2. **Pre-Restore Safety Snapshot**: Automatically creates and verifies a timestamped snapshot of the live database (`safety_backup_pre_restore_<timestamp>.db`).
3. **Atomic Restore**: Disposes SQLAlchemy connection pools and restores the database using SQLite's online backup engine.
4. **Post-Restore Integrity & Rollback**: Verifies the newly restored live database. If any corruption or schema incompatibility is detected, the system immediately rolls back to the pre-restore safety snapshot with zero data loss.

---

## 11. Settings & Staff Access Control Architecture (Phase 13)

### 11.1 Single-School Local Authentication Engine
```text
               ┌───────────────────────────────────────────┐
               │         Client UI / REST Request          │
               └─────────────────────┬─────────────────────┘
                                     │ Authorization: Bearer <token>
                                     ▼
                      FastAPI Dependency Injection
                       ├── get_current_user
                       ├── require_admin (High-Risk Operations)
                       └── require_cashier_or_admin
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
       Verified Staff Session                  HTTP 403 Forbidden
                 │                             ("Administrator role required")
                 ▼
       Append-Only Audit Trail
         (audit_logs table)
```

### 11.2 Cryptographic PIN Protection & Brute-Force Defense
- **PBKDF2 Hashing**: 100,000 SHA-256 iterations with 16-byte random salt.
- **Throttling & Lockout**: 5 failed PIN attempts trigger a temporary 5-minute lock.
- **Username Enumeration Guard**: All authentication failures return generic `"Incorrect username or PIN."`.

### 11.3 Centralized Institutional Profile
- Single source of truth stored under `system_settings.school_profile`.
- Supplies institutional metadata (School Name, Campus Address, Contact, Currency, Timezone, Receipt Header/Footer, Official Logo) dynamically to `ReceiptService`, report builders, and voucher templates.

### 11.4 Append-Only Audit Trail
- Records all authentication events, user lifecycle transitions, financial operations, and system settings modifications.
- Decoupled exception safety: Audit logging failure never aborts or corrupts financial transactions.

---

## 12. WhatsApp Communication Feature Foundation

### 12.1 Core Architectural Principles
- **Assisted Administrator Workflow**: The software never attempts to automatically send WhatsApp messages or bypass user review. The system normalizes guardian phone numbers, resolves real-time fee dues, formats the message template, and generates a pre-filled `https://wa.me/` universal deep-link URL for the administrator to manually review and send inside WhatsApp.
- **Offline-First Resilience**: WhatsApp integration operates completely client-side without third-party online messaging servers or Meta Cloud API dependencies. Fee management and receipts remain fully functional even when offline.
- **Zero Credential / Session Storage**: The application never stores WhatsApp passwords, QR tokens, cookies, or browser automation scripts.
- **Single Source of Truth**: Uses the existing `students.guardian_phone` database field without duplicating contact columns or mutating raw stored strings.

### 12.2 Phone Number Normalization Pipeline
```text
Raw Database Phone (e.g. "0300-1234567" / "+92 300 1234567")
        │
        ▼
backend.app.core.whatsapp_utils.normalize_phone_number()
  ├── Strips non-digit formatting characters (+, -, spaces, parentheses)
  ├── Converts local Pakistani '03XX' format (11 digits) to international '923XX'
  └── Validates international E.164 length (10–15 digits)
        │
        ▼
Normalized Destination: "923001234567"
```

### 12.3 Message Generation & URL Encoding
- **Placeholder Templating**: Supports dynamic tokens `{student_name}`, `{guardian_name}`, `{class_name}`, `{billing_month}`, `{total_fee}`, `{paid_amount}`, `{remaining_amount}`, `{school_name}`.
- **Universal Deep-Link URL**: Generates `https://wa.me/<normalized_number>?text=<url_encoded_payload>`, ensuring cross-platform compatibility across WhatsApp Web and desktop clients without OS-level automation dependencies.

### 12.4 Student Fee Reminder Workflow
```text
Student Selection (/whatsapp workspace OR Student Table / Profile Modal)
        │
        ▼
Resolve Guardian Phone (students.guardian_phone)
        │
        ▼
POST /api/v1/whatsapp/prepare-reminder
  ├── Authoritative outstanding fee calculation from monthly_fees & payments
  ├── Replaces template placeholders with live student/school values
  └── Formats exact message payload & wa.me deep-link URL
        │
        ▼
Frontend Message Preview Modal / Card
  ├── Exact read-only message inspection
  └── "Open WhatsApp" action button
        │
        ▼
openWhatsAppChat(url)
  ├── Launches desktop default browser / WhatsApp application
  ├── Guardian chat opens with pre-filled message text
  └── Administrator manually presses "Send" in WhatsApp
```
> **Critical Architectural Rule**: Opening WhatsApp does not mean the message was sent. The software never claims a message was sent and does not record false delivery history in the database.

### 12.5 Student-Level Shortcuts Integration
- **Student Table Row Action**: Action button in each student row triggering [`WhatsAppReminderModal`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/frontend/components/students/WhatsAppReminderModal.tsx).
- **Student Profile Modal Footer Action**: Action button in the profile details drawer triggering the same centralized preview modal.
- **Zero Duplication**: Reuses existing `prepareWhatsAppReminder` API client, `openWhatsAppChat` utility, and backend financial calculations without duplicating logic or emitting separate API queries.

---

## 13. Fee Voucher PDF Generation & Temporary File Management

### 13.1 Architecture Overview
```text
Student & Fee Data
        │
        ▼
VoucherPDFService (ReportLab)
  ├── Assembles authoritative school profile, student, and dues records
  ├── Builds professional standard A4 PDF voucher document
  └── Persists temporarily to application data path (data/temp/vouchers/)
        │
        ▼
Safe Identifier API (POST /api/v1/vouchers/generate)
  ├── Returns unique collision-resistant voucher identifier (e.g. vch_8f32a1...)
  └── Never exposes absolute host filesystem paths to frontend
        │
        ▼
Preview / Download Endpoint (GET /api/v1/vouchers/download/{voucher_id})
  ├── Streams PDF binary with content-type "application/pdf"
  └── Protected against directory path traversal
        │
        ▼
Automatic TTL-Based Cleanup
### 13.2 Temporary PDF $\to$ WhatsApp Manual Attachment & Send Workflow
```text
Student Record Selection
        │
        ▼
"Send Voucher via WhatsApp" Action
  ├── Generates/caches temporary voucher PDF via VoucherPDFService
  ├── Formats live WhatsApp fee reminder text via WhatsAppService
  └── Generates universal wa.me deep-link destination URL
        │
        ▼
UI Instructions & Action Interface
  ├── "Open Voucher PDF": Streams PDF for user inspection/saving
  └── "Open WhatsApp": Opens pre-filled guardian chat
        │
        ▼
Manual Attachment & Send
  ├── Administrator manually drags/attaches the voucher PDF into WhatsApp chat
  ├── Administrator reviews message text and attached document
  └── Administrator manually presses "Send" inside WhatsApp
        │
        ▼
Transient File Retention
  └── Temporary PDF remains on disk until TTL expiry (1 hour) or routine cleanup
```
> **Critical Architectural Rule**: The application never automates DOM buttons, manipulates WhatsApp Web internals, or attempts unsupported URL file attachment parameters. The software never claims a voucher was delivered and does not record false delivery records.

---

## 14. Installation Licensing & Cross-School Database Architecture

### 14.1 Core Architectural Principles
The licensing and database architecture adheres to strict separation of concerns:
```text
INSTALLATION
    │
    └── LICENSE (license.vault)
          ├── Installation ID (UUID)
          ├── Activation Key (XXXX-XXXX-XXXX-XXXX)
          ├── Plan & Expiration
          └── Status (ACTIVE / UNACTIVATED)

DATABASE (school_fees.db)
    ├── School Profile (Name, Address, Logo)
    ├── Classes & Sections
    ├── Students & Fee Structures
    └── Payments, Receipts & Audit Trail
```

1. **License = Permission for the Installation**:
   - The license authorizes the software installation on the host PC.
   - Activation requires solely the 16-character Crockford Base32 Activation Key (`XXXX-XXXX-XXXX-XXXX`).
   - The installation maintains an independent cryptographic vault at `%APPDATA%/SchoolFeeManager/license.vault` (V3 Schema).
2. **Database = Independent School Data**:
   - The database contains the school's operational records, students, fee structures, payments, and branding settings (`school_profile.school_name`).
3. **Universal Cross-School Database Portability**:
   - There is **no restriction** preventing an installation running License A from restoring or opening a database from School B.
   - When School B's database is restored, all student records, fee vouchers, and configurations from School B are loaded.
   - The installation's active License A is **strictly preserved** in `license.vault` and re-applied to the restored database's `license_info` table post-restore. School B's database license does not replace License A.

