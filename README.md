# School Fee Management System

A simple, offline-first, professional desktop-ready fee management application tailored for school administrative staff.

---

## 1. Product Overview

The **School Fee Management System** is designed specifically to solve the daily operational challenges of school fee tracking, collection, invoicing, and arrears management without relying on persistent internet connectivity or complex ERP overhead.

### Key Capabilities
* **Dashboard & Quick Metrics**: Real-time summary cards (Total Students, Total Collected, Outstanding Dues, Today's Collection), period filter (Today, This Week, This Month, This Year), visual fee status distribution, quick action shortcuts, and recent payment ledger.
* **Student & Enrollment Management**: Record and manage student records, class allocations, guardian details, and monthly tuition fee & discount structures. Features debounced search, class/status filtering, profile drawer, and zero-loss active/inactive status transitions.
* **Fee Structure Configuration**: Define customizable Fee Heads (Tuition, Admission, Exam, Transport, Computer, Lab charges), configure Class-wise Fee Schedules with itemized amounts and auto-calculated recurring totals, and grant individual Student Concessions/Scholarships (Fixed Amount or Percentage).
* **Monthly Fee Generation Engine**: Batch generate recurring fee bills for all or specific classes for any billing cycle with one click. Features dry-run preview, database-level duplicate prevention (`UNIQUE(student_id, billing_year, billing_month)`), immutable financial snapshots, active concession deductions, and automatic previous arrears carry-forward.
* **Payment Collection & Student Ledger**: Rapid payment entry workflow (student search auto-suggest, outstanding voucher selector, full and partial payment allocations, cash/bank/cheque/online methods), atomic transactional balance updates, controlled payment reversal, and chronological statement of account ledgers.
* **Payment Receipts & Printable Vouchers**: Issue and reprint official payment receipts in **A4 Document** and **Thermal POS (80mm / 58mm)** formats. Features customizable institutional branding (School Name, Address, Contact, Logo upload), custom receipt footer notes, itemized fee allocation breakdowns, student net remaining balances, and clean `@media print` stylesheets that isolate receipt output from application UI chrome.
* **Outstanding Dues & Arrears Tracking**: Real-time administrative visibility into student debt, overdue aging distribution (`Current`, `1–30 Days`, `31–60 Days`, `61–90 Days`, `90+ Days`), class-wise dues summaries, itemized student voucher drill-down modals, CSV data export, and print-ready arrears reports. Full mathematical reconciliation guaranteed with zero double counting.
* **Fee & Financial Reports**: Multi-dimensional revenue analytics hub (`/reports`) featuring date range presets (`Today`, `This Week`, `This Month`, `Last Month`, `This Year`, `Custom`), chronological daily and monthly collection timelines, class-wise revenue performance, payment method breakdown (Cash, Bank, Online, Cheque), fee voucher status distribution, fee-head revenue analysis, searchable student payment history with receipt reprinting, CSV exports, and printable financial audit reports.
* **Optional SMS Notifications (GSM/LTE Ready)**: Completely isolated, pluggable notification module (`/sms`) communicating directly with local hardware GSM/LTE modems (USB serial / COM port) without cloud subscriptions. Features asynchronous background queue, safe retry engine, phone number normalization, customizable templates with dynamic placeholders (`{student_name}`, `{amount}`, `{receipt_number}`, etc.), live smartphone preview, duplicate prevention, and zero coupling to core financial ledger safety.
* **Local-First Backup, Verification & Restore**: High-reliability data preservation hub (`/settings/backup`). Features native atomic SQLite backups (`sqlite3.Connection.backup()`), SHA-256 cryptographic hashing, `PRAGMA integrity_check` verification, configurable 30-backup multi-version retention, mandatory pre-restore safety snapshots with automatic rollback, and optional Google Drive cloud sync.
* **School Settings & Staff Access Control**: Centralized institutional metadata & branding hub (`/settings/profile`), official logo upload with preview/removal, 3-tier Role-Based Access Control (`Administrator`, `Cashier`, `Viewer`), PBKDF2 numeric PIN authentication (100,000 iterations), brute-force lockout protection, inactivity session auto-logout, and an immutable append-only audit trail (`/settings/audit`).
* **Admin Theme Customization**: School administration can personalize primary brand colors, hover states, tints, and accents with instant live preview and SQLite persistence.

---

## 2. Technology Stack

* **Frontend**: Next.js 14+ (App Router), React 18, TypeScript (Strict), Vanilla CSS Tokens
* **Backend**: FastAPI, Python 3.10+, Pydantic v2, SQLAlchemy 2.0+
* **Database**: SQLite (local embedded database with Write-Ahead Logging `WAL`)
* **Migrations**: Alembic
* **Target Packaging**: Electron / PyInstaller (Desktop packaging architecture)

---

## 3. Core Architectural Concepts

```text
Fee Structure (Template defining standard charges)
      ↓
Monthly Fee (Voucher representing actual billing period obligation)
      ↓
Payment (Monetary transaction collected from student/guardian)
      ↓
Ledger / Balance (Chronological statement of Debits, Credits & Running Balance)
```

1. **Original Fee Immutability**: Recording payments increments `paid_amount` through `PaymentAllocation` records. The original `total_due` is **never** altered.
2. **Overpayment & Input Safeguards**: Payment amounts cannot exceed the selected voucher or total outstanding balance. Negative amounts and zero payments are rejected.
3. **Atomic Transaction Safety**: Payment creation, allocation mappings, voucher paid amount updates, and voucher status transitions (`Paid` vs `Partially Paid`) execute within a single atomic database transaction.
4. **Controlled Reversal**: Payments cannot be casually deleted. Controlled reversal marks `is_reversed = True`, records the audit reason, and accurately restores the fee voucher's outstanding balance.
5. **Statement of Account Ledger**: Calculates mathematical running balance:
   $$\text{Running Balance} = \sum \text{Charges (Debits)} - \sum \text{Valid Payments (Credits)}$$

---

## 4. Error Handling Philosophy (Zero Raw Technical Errors)

To eliminate staff frustration, raw technical exceptions (e.g. `500 Internal Server Error`, `IntegrityError`, `UNIQUE constraint failed`, `SQLAlchemyError`, `TypeError`, `AxiosError`) are **never** shown to normal school users.
1. **Calm, Actionable Messages**: Polite explanations (e.g. *"Payment amount exceeds the student's total outstanding balance."*).
2. **Form Data Preservation**: If saving fails, entered form values remain intact in the modal so administrators never have to re-type their data.
3. **Transactional Integrity**: Database operations use explicit transactions; partial updates or corrupted rows are rolled back automatically.
4. **Structured Technical Logging**: Complete stack traces are written to the server logs for developer inspection without polluting the user interface.

---

## 5. Getting Started & Development Setup

### Backend Setup
1. Open a terminal in `backend/`:
   ```bash
   cd backend
   pip install -r requirements.txt
   python run.py
   ```
   * Server runs at `http://127.0.0.1:8000`
   * Swagger Docs: `http://127.0.0.1:8000/docs`

### Frontend Setup
1. Open a terminal in `frontend/`:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   * Open `http://localhost:3000` (Home Dashboard)
   * Open `http://localhost:3000/students` (Student Directory)
   * Open `http://localhost:3000/fees` (Fee Structure Configuration Hub)
   * Open `http://localhost:3000/fee-generation` (Monthly Fee Generation Engine)
   * Open `http://localhost:3000/payments` (Payment Collection & Ledger Hub)
   * Open `http://localhost:3000/settings/appearance` (Theme Customizer)

---

## 6. Project Documentation Index

* [`PROJECT_STATE.md`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/PROJECT_STATE.md) — Live state tracking, completed tasks, and architectural decisions.
* [`DEVELOPMENT_PLAN.md`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/DEVELOPMENT_PLAN.md) — 16-phase detailed development roadmap.
* [`ARCHITECTURE.md`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/ARCHITECTURE.md) — Deep-dive architectural specification.
* [`docs/DESIGN_SYSTEM.md`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/docs/DESIGN_SYSTEM.md) — Visual tokens, UI components, and typography guidelines.
* [`docs/API_SPECIFICATION.md`](file:///d:/Programming/Vibe%20Coding/Antigravity%20IDE/docs/API_SPECIFICATION.md) — API routing patterns and schemas.
