# School Fee Manager

## Complete User & Administrator Documentation

**Version 1.0.0** · Live application: https://school-fee-manager-one.vercel.app
Prepared 24 December 2026 · Based on source code at commit `1270ec4`

---

## Contents

1. Overview — what the software does
2. Getting started (opening the app, first-run setup, signing in)
3. Dashboard
4. Students
5. Siblings & families
6. Fee configuration (fee heads, class fee structures, concessions)
7. Monthly fee generation
8. Fee submission (collecting payments)
9. Payments, receipts & student ledger
10. Fee vouchers (printable bills) & voucher customization
11. Outstanding dues & arrears
12. Expenses
13. Reports
14. WhatsApp fee reminders
15. SMS notifications (GSM modem)
16. Quick actions
17. Settings (all 15 settings areas)
18. Staff accounts, roles & permissions
19. Security features
20. Backup & restore
21. Licensing (currently switched off)
22. Deployment & technical architecture
23. Updating the software
24. Troubleshooting
25. Frequently asked questions
26. Feature index

---

## 1. Overview — what the software does

School Fee Manager is a complete fee-management system for a school office. It covers the full monthly fee cycle:

**Set up classes and fee rates → register students → generate monthly fee vouchers → collect payments → print receipts → track who still owes → report collections and expenses.**

Everything a school office needs for fee work is in one place:

- **Students** — admission records, class/section allocation, guardian contacts, sibling families, archiving and graduation.
- **Fees** — customizable fee heads (tuition, admission, exam, transport, computer, lab…), class-wise fee structures, and per-student concessions/scholarships.
- **Monthly billing** — one-click generation of fee vouchers for a whole class or the whole school, with preview, duplicate protection, late-fee penalties and arrears carried forward automatically.
- **Collection** — fast payment entry (cash, bank, Easypaisa, other), full or partial payments, printed receipts in A4 and thermal (80mm/58mm) formats, and a complete statement-of-account ledger per student.
- **Dues tracking** — who owes what, ageing buckets (current, 1–30, 31–60, 61–90, 90+ days), class-wise summaries, CSV export and printable arrears reports.
- **Expenses** — school expense categories and records with summaries, so collections and spending can be seen together.
- **Reports** — daily/monthly collections, class-wise revenue, payment-method breakdown, fee-head analysis, student payment history, CSV exports and printable audit reports.
- **Reminders** — WhatsApp fee reminders (deep-link based) and an optional SMS module for a local GSM/LTE modem.
- **Administration** — school profile and logo branding, staff accounts with roles and PIN login, security policies, audit log, theme customization, backup/restore, and a guarded factory reset.

**Financial integrity rules built into the software:**

- A generated fee voucher's original amount is never changed by payments; payments are recorded as allocations against vouchers.
- Overpayment is blocked — a payment cannot exceed the voucher or the student's total outstanding balance. Zero and negative payments are rejected.
- Every payment, allocation and balance update happens in one atomic transaction — either everything saves or nothing does.
- Payments are never silently deleted. A mistaken payment is *reversed* with a recorded reason, restoring the balance, and the reversal stays visible in the audit trail.
- Duplicate monthly vouchers are prevented at database level: one voucher per student per month.
- Staff never see raw technical error messages; errors are shown in calm, plain language and form data is preserved so nothing has to be re-typed.

The software was originally designed as an offline-first desktop application (local SQLite database, optional desktop packaging). The live deployment documented here runs the same software on the web: frontend and backend in one service on Vercel, with a Neon PostgreSQL database (see Section 22). A few desktop-only features (GSM modem SMS, local SQLite backup files) behave differently online — each is labelled honestly in its section.

---

## 2. Getting started

### 2.1 Opening the application

Open **https://school-fee-manager-one.vercel.app** in any modern browser (Chrome, Edge, Firefox). No installation is needed on the school computer.

> **Note on first load:** the free hosting sleeps after about 5 minutes without visitors. The first opening after a quiet period can take up to a minute while the service wakes; after that it responds normally.

### 2.2 First-run setup (one time only)

The very first time the software runs on an empty database, a guided 3-step setup wizard appears:

1. **School identity** — official school name and campus abbreviation.
2. **Academic structure** — define your classes/grades and their sections (for example *Grade 8 – Jasmine*, *Nursery – Rose*). There are no hard-coded classes; you create exactly your school's structure.
3. **Administrator account** — choose the primary admin username and numeric PIN.

After the wizard, the system is initialized and goes straight to the login screen on every visit. (On the live deployment this setup has already been completed.)

### 2.3 Signing in

- Enter your **username** and **numeric PIN**.
- PINs are stored hashed (PBKDF2, 100,000 iterations) — nobody, including the administrator, can read another user's PIN.
- Repeated wrong PIN attempts trigger **brute-force lockout** protection.
- Sessions **auto-logout after inactivity** (duration configurable in Settings → Security & Session).
- Use **Logout** when leaving the desk, especially on a shared computer.

### 2.4 The main screen layout

After login you see a sidebar with the main areas:

| Menu item | Purpose |
|---|---|
| Dashboard | Today's picture: collections, dues, recent payments |
| Students | Student directory and records |
| Siblings | Family groups and sibling concessions |
| Fee Generation | Create monthly fee vouchers |
| Fee Submission | Collect payments at the counter |
| Payments | Payment history, receipts, ledgers |
| Dues | Outstanding balances and arrears |
| Expenses | School expenses |
| Reports | Financial reports and exports |
| WhatsApp | Fee reminders via WhatsApp |
| SMS | SMS notifications (modem-based) |
| Quick Actions | Shortcuts for common tasks |
| Settings | All configuration (15 areas, Section 17) |

Fee configuration (fee heads and class structures) lives under **Settings → Fee Configuration** and the fees screens described in Section 6.

---

## 3. Dashboard

The dashboard is the morning screen for the school office. It shows, in real time:

- **Summary cards** — Total Students, Total Collected, Outstanding Dues, Today's Collection.
- **Period filter** — Today / This Week / This Month / This Year, so every figure can be viewed for the period you care about.
- **Fee status distribution** — a visual breakdown of vouchers by status (paid, partially paid, unpaid/overdue).
- **Fee collection view with drill-down** — collection totals you can click into for detail.
- **Recent payments ledger** — the latest payments received, so counter activity is visible at a glance.
- **Quick action shortcuts** — jump straight to common tasks such as collecting a fee or adding a student.
- **Global search** — search across students, parents/guardians, classes, payments, fees and expenses from one box.

**How to use it:** open the dashboard at the start of the day to see today's collection target and outstanding dues; use the period filter at month-end to review the month; click any figure to drill into the underlying records.

---

## 4. Students

**Menu: Students**

### 4.1 What a student record contains

- Admission / roll number (student ID, e.g. `ST-001`) — must be unique and non-blank.
- First name, last name (optional), father's/guardian's name.
- Guardian phone (required) and optional emergency contact.
- Class and section — chosen from your configured classes; selecting a class automatically filters to that class's sections.
- Admission date, gender, date of birth, address, remarks.
- Standard monthly fee and agreed monthly discount/concession (the discount can never exceed the fee — the form enforces this).
- Status: **Active**, **Left**, or **Graduated** (only these three).
- Optional sibling/family group link (Section 5).

### 4.2 Working with the directory

- **Search** — type a name or ID; search is debounced (results update as you type without flooding the server).
- **Filter** by class and by status.
- **Add student** — fill the form; if saving fails for any reason, your typed data stays in the form.
- **Profile drawer** — click a student to see the full profile, fee history and ledger without leaving the page.
- **Edit** — update any field, including moving a student to another class/section.
- **Status changes** — mark Active / Left / Graduated; transitions are zero-loss (history is preserved).
- **Archive & restore** — archive a student who has left or graduated (with reason); archived students are listed under Settings → Archived Students and can be restored.
- **Graduate a whole class** — one action graduates every student in a class at year end.
- **Delete** — available for records created in error (administrator-level; prefer archive for real students so history remains).

### 4.3 Enrollment history

The system keeps academic enrollment records per student (class/section per academic year), so promotions and class history remain traceable. Class promotion is handled in Settings → Classes & Sections (Section 17.6).

---

## 5. Siblings & families

**Menu: Siblings**

Many schools give concessions when brothers and sisters study together. This module manages that properly:

- **Search** for students and **link** them into a sibling/family group; **unlink** if linked by mistake.
- View a student's family group and all linked siblings together.
- **Enroll a sibling** — add a new student directly into an existing family, reusing guardian details.
- **Sibling concession** — apply a family concession rule so linked siblings receive the agreed discount consistently.
- Guardian contact details stay consistent across the family, which also helps WhatsApp/SMS reminders reach the right number once.

---

## 6. Fee configuration

Set this up once, then adjust when rates change. Three building blocks:

### 6.1 Fee heads

**Settings → Fee Configuration** (fee heads)

A *fee head* is a type of charge: Tuition, Admission, Exam, Transport, Computer, Lab, etc.

- Create, edit, and activate/deactivate fee heads.
- Each head can be marked recurring (monthly) or one-time in nature, so monthly generation knows what to include.

### 6.2 Class fee structures

A *fee structure* is the price list for one class: itemized amounts per fee head, with the recurring monthly total calculated automatically.

- Create a structure per class (e.g. Grade 8: Tuition 3,000 + Transport 800 + Computer 300).
- Edit amounts when rates change; activate/deactivate structures.
- Generated vouchers snapshot the amounts at generation time — changing a structure later never alters already-issued vouchers.

### 6.3 Student concessions / scholarships

Individual students can receive a concession on top of the class structure:

- **Fixed amount** (e.g. Rs. 500 off) or **percentage** (e.g. 25% off).
- Create, edit, activate/deactivate per student.
- Active concessions are deducted automatically during monthly fee generation, and shown itemized on the voucher.

> **Recommended order of setup:** classes & sections → fee heads → class fee structures → students → concessions → first monthly generation.

---

## 7. Monthly fee generation

**Menu: Fee Generation**

This engine creates the monthly fee vouchers (bills) for students.

### 7.1 How to generate a month's fees

1. Choose the **billing month and year**.
2. Choose scope: **all classes** or **specific classes**.
3. Click **Preview** first — a dry-run shows exactly how many vouchers will be created, for whom, and the totals, without saving anything.
4. Click **Generate** to create the vouchers in one batch.

### 7.2 What happens automatically

- Each voucher is built from the student's class fee structure, itemized by fee head.
- Active **concessions** are deducted and shown on the voucher.
- **Previous arrears carry forward** — unpaid balance from earlier months is included so nothing is lost between months.
- **Duplicate protection**: the database enforces one voucher per student per month; running generation twice for the same month does not double-bill anyone.
- **Immutable snapshots**: voucher amounts are frozen at generation; later rate changes do not rewrite history.
- Every run is recorded as a **generation batch** you can review afterwards.

### 7.3 Late-fee penalties

- Configure late-fee rules in the fee generation screen (grace period and penalty amount/percentage as implemented in late-fee settings).
- Penalties apply to overdue vouchers according to those settings.
- A penalty can be **waived** for an individual voucher (for example for a deserving case) — the waiver is recorded, not hidden.

---

## 8. Fee submission (collecting payments)

**Menu: Fee Submission**

Designed for the counter, where speed matters:

1. **Search the student** — type name or ID; auto-suggest finds them instantly.
2. The student's **outstanding vouchers** are shown; select the voucher(s) being paid.
3. Enter the **amount** — full or partial. The system prevents paying more than the voucher or total outstanding.
4. Choose **payment method**: Cash, Bank, Easypaisa, or Other.
5. Save — balances, voucher status (Paid / Partially Paid) and the ledger update atomically.
6. **Print the receipt** immediately (Section 9.2).

Partial payments are fully supported: a voucher can be paid in several instalments, and its remaining balance is always exact.

---

## 9. Payments, receipts & student ledger

**Menu: Payments**

### 9.1 Payment history

- Browse and search all payments; filter by student, date, method and status.
- Open any payment to see its allocations (which vouchers it paid, and how much to each).
- **Edit** payment details where permitted (e.g. correcting the method).
- **Reverse** a payment entered in error: reversal requires a reason, restores voucher balances exactly, and remains visible in history and the audit log. Payments are never hard-deleted.

### 9.2 Receipts

Every payment produces an official receipt:

- **A4 document** format for office printers and files.
- **Thermal POS** formats (80mm and 58mm) for counter receipt printers.
- School name, address, contact and **logo** from School Profile settings; customizable footer note (Settings → Voucher & Receipt Customization).
- Itemized breakdown of what the payment covered, plus the student's remaining balance after payment.
- **Reprint** any receipt at any time from payment history or reports.
- **Bulk receipts**: generate receipts for many payments at once, including a combined PDF download — useful for class-wise distribution or audit files.
- Receipt numbers follow a controlled sequence (no gaps from casual deletion, because payments reverse rather than delete).

### 9.3 Student ledger & financial history

For any student you can open:

- **Outstanding fees** — current unpaid vouchers and total balance.
- **Statement of account (ledger)** — chronological debits (charges) and credits (payments) with a running balance: *Running Balance = Total Charges − Valid Payments*.
- **Financial history** — month-by-month fee and payment history with fee-head detail, suitable for showing a parent exactly where a balance comes from.

---

## 10. Fee vouchers & voucher customization

### 10.1 Printable fee vouchers (bills)

- Generate printable **PDF fee vouchers** for students to take home (single or per class), showing itemized charges, concession, arrears, total payable and due date.
- Download and print, or share the PDF digitally.

### 10.2 Voucher templates & customization

**Settings → Voucher & Receipt Customization**

- Multiple voucher **templates**; choose the active one, edit layouts, reset to defaults.
- **Preview PDF** before printing a batch; a fit calculator checks the layout fits the page.
- Generate PDFs from the customized template and download them.
- Receipt settings (footer text, format defaults) are managed here and in Settings → Receipt options.

---

## 11. Outstanding dues & arrears

**Menu: Dues**

The defaulter-management screen:

- **Summary** — total outstanding, number of students owing, and ageing distribution: **Current, 1–30 days, 31–60 days, 61–90 days, 90+ days**.
- **Student list** — every student with a balance, searchable and filterable.
- **Class-wise summary** — which classes carry the most arrears.
- **Drill-down** — click a student to see their itemized unpaid vouchers in a modal.
- **CSV export** — download dues data for follow-up calls or spreadsheets.
- **Print-ready arrears report** — for the principal's desk or a staff meeting.
- Figures reconcile exactly with vouchers and payments — zero double counting by design.

**Typical workflow:** open Dues → filter 31–60 days → export CSV → call/WhatsApp guardians (Section 14) → collect via Fee Submission.

---

## 12. Expenses

**Menu: Expenses**

Track where school money goes, alongside fee income:

- **Expense categories** — create/edit/delete categories (salaries, utilities, maintenance, stationery…).
- **Expense records** — amount, date, category, description/payee; create, edit, delete.
- **Summary** — totals by category and period, so management can compare collections vs spending.
- Expenses also appear in global search and financial reporting.

---

## 13. Reports

**Menu: Reports**

The financial analytics hub:

- **Date presets**: Today, This Week, This Month, Last Month, This Year, or a Custom range.
- **Collection timeline**: daily and monthly collection charts over the selected period.
- **Class-wise revenue**: which classes collected how much.
- **Payment-method breakdown**: Cash vs Bank vs Easypaisa vs Other.
- **Voucher status distribution**: paid / partially paid / unpaid.
- **Fee-head revenue analysis**: income per charge type (tuition, transport…).
- **Student payment history**: searchable, with receipt reprinting.
- **Student history report**: complete per-student financial record.
- **CSV exports** for spreadsheets and external accounting.
- **Printable financial audit report** for records and inspections.

---

## 14. WhatsApp fee reminders

**Menu: WhatsApp** · Settings → WhatsApp Configuration

- Configure the reminder **message template** with placeholders (student name, amount due, etc.).
- Select recipients: **individual student**, **specific class**, or **all defaulters**.
- The system compiles each student's current balance, formats the message, and prepares a **WhatsApp deep link** to the guardian's number — click to open WhatsApp with the message ready to send.
- A dispatch summary shows who was prepared/messaged.

> **Honest note:** this is deep-link based (opens WhatsApp with a pre-filled message for you to send), not an automated WhatsApp Business API bulk sender. That keeps it free and compliant, at the cost of one click per message.

---

## 15. SMS notifications (GSM modem)

**Menu: SMS** · Settings → GSM / SMS Settings

An optional, isolated module for schools with a local GSM/LTE modem (USB serial / COM port) — no cloud SMS subscription:

- Asynchronous sending **queue** with a safe **retry engine**.
- Phone-number normalization, duplicate prevention.
- Customizable **templates** with placeholders such as `{student_name}`, `{amount}`, `{receipt_number}`, with a live phone preview.
- Completely decoupled from the financial ledger — an SMS failure can never affect fee records.

> **Honest note:** this module needs physical modem hardware attached to the computer running the backend. On the current cloud deployment there is no modem attached, so SMS sending is effectively unavailable online; use WhatsApp reminders instead. The module remains fully functional in a desktop/local installation with a modem.

---

## 16. Quick actions

**Menu: Quick Actions**

A shortcut hub for the most common counter and office tasks (collect fee, add student, generate vouchers, view dues, print receipts, etc.), so staff don't need to navigate menus during busy hours. It mirrors the dashboard shortcuts in one dedicated screen.

---

## 17. Settings

**Menu: Settings** — fifteen areas:

### 17.1 School Profile & Branding
School name, campus abbreviation, address, contact details, and **logo upload** with preview/removal. These appear on receipts, vouchers, reports and headers everywhere.

### 17.2 Classes & Sections
Create/edit/delete classes and their sections; define **academic years** and set the current year; view students per class; **promote students** to the next class at year end; enrollment history per student. Safe-delete protection prevents removing a class/section that still has enrolled students or fee schedules.

### 17.3 Fee Configuration
Fee heads and class fee structures (Section 6).

### 17.4 Voucher & Receipt Customization
Templates, active template selection, PDF preview, receipt footer and formats (Section 10.2).

### 17.5 Staff Accounts & Users
Create staff accounts, assign roles (Section 18), edit users, and **reset a forgotten PIN** (administrator only).

### 17.6 Security & Session
Session timeout / inactivity auto-logout duration and related security policies.

### 17.7 Database Backup & Safety
Backup status, settings, history, create/restore, upload-restore preview, integrity test, and optional Google Drive folder sync (Section 20 — read the cloud note there).

### 17.8 Appearance & Theme
Personalize primary brand colors, hover states, tints and accents with **instant live preview**; reset to defaults anytime. Settings persist in the database.

### 17.9 Activity Log (Audit)
Immutable, append-only audit trail of important actions (logins, payments, reversals, settings changes, resets), with **CSV export**. Use it to answer "who did this, and when?".

### 17.10 Archived Students
Students archived as Left/Graduated; restore them if they return.

### 17.11 WhatsApp Configuration
Reminder template and WhatsApp settings (Section 14).

### 17.12 GSM / SMS Settings
Modem connection and SMS templates (Section 15).

### 17.13 Software License & Activation
License status, installation identity, activation/deactivation and diagnostics (Section 21 — currently switched off).

### 17.14 Danger Zone & Factory Reset
Guarded reset: requires typing the confirmation phrase `RESET` **and** the administrator PIN, with an optional pre-reset safety snapshot. It clears students, vouchers, payments, classes, audit logs and staff accounts, returning to the setup wizard — while preserving license registration and backup history. **Use only when intentionally starting over.**

### 17.15 About & Software Information
Version and software information.

---

## 18. Staff accounts, roles & permissions

Three roles:

| Role | Can do | Cannot do |
|---|---|---|
| **Administrator** (Admin) | Everything: settings, users, fee configuration, factory reset, PIN resets, all operations | — |
| **Cashier** (Administration/operational staff) | Day-to-day operations: students, fee generation, collecting payments, receipts, dues, reports, WhatsApp reminders | Administrator-only actions (user management, factory reset, critical settings) |
| **Viewer** | View screens and reports | Any create/edit/delete operation (rejected with a clear permission message) |

- Accounts are created by the administrator in Settings → Staff Accounts & Users.
- Each user signs in with username + numeric PIN (Section 2.3).
- Forgotten PIN: administrator resets it; the old PIN is never revealed.

**Recommended practice:** one Administrator account for the owner/principal, Cashier accounts for counter staff, Viewer for anyone who only needs to look (e.g. an accountant reviewing reports).

---

## 19. Security features

- **PIN authentication** with PBKDF2 hashing (100,000 iterations); PINs are never stored or shown in plain text.
- **Brute-force lockout** after repeated failed logins.
- **Inactivity auto-logout** (configurable).
- **Role-based access control** enforced on the server, not just hidden in the UI.
- **Append-only audit log** with CSV export.
- **No raw technical errors** shown to staff; full details go to server logs only.
- **Secrets hygiene in deployment**: database credentials live only in hosting environment variables, never in the code repository; startup logs redact the database target (scheme/host/database only, never the password) since commit `1270ec4`.
- **Factory reset guard**: typed confirmation phrase + admin PIN + optional snapshot.

---

## 20. Backup & restore

**Settings → Database Backup & Safety**

Built for the original desktop/local installation:

- Native atomic SQLite backups with **SHA-256 hashing** and **integrity verification** (`PRAGMA integrity_check`).
- Configurable retention (multi-version, e.g. last 30 backups).
- **Mandatory pre-restore safety snapshot** with automatic rollback if a restore fails.
- Restore from an uploaded backup file, with a preview step before committing.
- Optional **Google Drive** folder sync for off-site copies.
- Backup history and a built-in backup test.

> **Important cloud note:** the live deployment stores data in **Neon PostgreSQL**, not a local SQLite file. The in-app backup module targets the desktop SQLite database and should not be relied on as the cloud backup method. For the live system, data safety comes from Neon's managed PostgreSQL (point-in-time restore/branching on the Neon side). Before any major operation (bulk import, factory reset), ask for a Neon branch snapshot to be taken. CSV exports from Dues/Reports/Audit remain available anytime as human-readable records.

---

## 21. Licensing (currently switched off)

The software contains a complete offline licensing system, built for desktop distribution:

- 16-character activation keys (`XXXX-XXXX-XXXX-XXXX`), installation identity and hardware fingerprint binding, Ed25519-signed license payloads, device limits, 14-day offline grace period, and states such as ACTIVE / EXPIRED / REVOKED / DEVICE_MISMATCH.
- Enforcement is non-destructive by design: an expired or missing license never deletes student or payment data.
- A separate license-server component exists in the project for issuing/renewing/suspending licenses.

**Current status (24 December 2026):** at the owner's instruction, license authentication is **disabled** via the `LICENSE_AUTH_ENABLED=false` flag (the default). The app opens straight to login/setup with no activation screen. To re-enable enforcement later, set `LICENSE_AUTH_ENABLED=true` in the hosting environment variables and redeploy — no code change needed. The Settings → Software License page remains available for status/diagnostics either way.

---

## 22. Deployment & technical architecture

### 22.1 Live deployment (current)

| Component | Detail |
|---|---|
| Live URL | https://school-fee-manager-one.vercel.app |
| Hosting | Vercel Hobby (free, no card), Container runtime, Singapore region (`sin1`) |
| Database | Neon PostgreSQL 18, free plan, Singapore (`ap-southeast-1`), pooled connection |
| Repository | GitHub `Fawadullah15/school-fee-manager` (private), branch `main` |
| Deployed commit | `1270ec4` (license gate off + log redaction) |
| Cost | $0 — free tiers only |

The whole application ships as **one Docker container**: Stage 1 builds the Next.js frontend as a static export; Stage 2 runs the FastAPI backend (Python 3.12) which serves both the API (`/api/v1/...`) and the frontend same-origin. There is no separate frontend server and no CORS split.

**Free-tier behaviour to know:** the service scales to zero after ~5 idle minutes (first request wakes it, up to ~1 minute); Hobby plan is intended for personal/non-commercial use per Vercel terms — review if the school use becomes commercial. Render was evaluated first but demanded a payment method despite its free plan, so it was not used.

### 22.2 Environment variables (names only — never share values)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (scheme `postgresql+psycopg://`), stored only in Vercel settings |
| `ENVIRONMENT` | `production` |
| `LICENSE_AUTH_ENABLED` | `false` currently; `true` re-enables license enforcement |
| `PORT` | Injected by the host; do not set manually |

### 22.3 Technology stack

- **Frontend:** Next.js 14 (App Router, static export), React 18, TypeScript, CSS design tokens, theme customization.
- **Backend:** FastAPI, Python 3.12, Pydantic v2, SQLAlchemy 2.0, Alembic migrations.
- **Database:** PostgreSQL (live) / SQLite with WAL (desktop/local).
- **API:** 130+ REST endpoints under `/api/v1` grouped by module (auth, students, academic, fee-heads, fee-structures, concessions, fee-generation, monthly-fees, payments, dues, reports, expenses, siblings, vouchers, voucher-templates, whatsapp, sms, backup, users, school-profile, security-settings, audit, settings, license, dashboard, health).
- **Data model:** 23+ tables including students, school_classes, school_sections, academic_years, student_enrollments, fee_heads, fee_structures + items, student_concessions, monthly_fees + items, fee_generation_batches, payments, payment_allocations, receipt_sequences, expenses + categories, student_siblings, voucher_templates, users, system_settings, audit_logs, license_info.
- **Health check:** `GET /health` returns status, app name and version.

### 22.4 Desktop/local mode (original design)

The same codebase runs locally: backend on `http://127.0.0.1:8000` (SQLite database in the app-data folder), frontend served by the backend or via `npm run dev` on port 3000 during development. Desktop packaging (PyInstaller/Electron/Tauri specs) exists in the repository for producing an installable Windows app, where the GSM SMS module and SQLite backup module work as designed.

---

## 23. Updating the software

1. Changes are committed to the GitHub repository `main` branch.
2. Vercel automatically builds and deploys the new commit (Dockerfile build).
3. Verify after deploy: open the live URL, check `GET /health` returns `"status":"ok"`, sign in, and spot-check dashboard figures.
4. Database schema changes run through Alembic migrations / startup initialization; take a Neon branch snapshot before major updates.
5. Rollback: redeploy the previous deployment from the Vercel dashboard, or revert the commit and push.

**Changing settings without code:** environment variables (Section 22.2) are edited in Vercel → Project → Settings → Environment Variables, then redeploy. Database password rotation: reset in Neon console → update `DATABASE_URL` in Vercel → redeploy → verify health.

---

## 24. Troubleshooting

| Symptom | Likely cause & fix |
|---|---|
| First page load is slow / blank for up to a minute | Free hosting waking from sleep. Wait and refresh once. |
| "System Online" but login fails | Check username/PIN; repeated failures lock the account temporarily — wait, or ask the administrator to reset the PIN. |
| Student not found in search | Check class/status filters; archived students appear under Settings → Archived Students. |
| Class dropdown empty when adding a student | No classes configured yet — create them in Settings → Classes & Sections. |
| Monthly generation created fewer vouchers than expected | Use Preview to see who is included; inactive/left students and already-generated months are excluded by design (duplicate protection). |
| Payment amount rejected | Amount exceeds voucher/outstanding balance, or is zero/negative — by design. Check the student's ledger. |
| Receipt prints with wrong school name/logo | Update Settings → School Profile & Branding; check voucher/receipt customization. |
| WhatsApp link opens wrong number | Correct the guardian phone on the student record (include country code format). |
| SMS not sending | Expected on cloud deployment (no GSM modem). Use WhatsApp reminders, or run desktop mode with a modem. |
| Backup button errors online | In-app backup targets desktop SQLite; cloud data lives in Neon PostgreSQL (Section 20). |
| Activation screen appears | License enforcement was re-enabled (`LICENSE_AUTH_ENABLED=true`). Set it back to `false` in Vercel env vars and redeploy, or enter a valid key. |
| Figures look wrong after a correction | Check payment reversals and the audit log; ledgers always reflect valid (non-reversed) payments. |

If something still fails, note the exact plain-language message shown, the screen you were on, and the time — that is enough to diagnose from server logs without exposing technical details to staff.

---

## 25. Frequently asked questions

**Can several staff use it at the same time?**
Yes — it is a web application with individual accounts and roles. Counter staff use Cashier accounts; the owner keeps the Administrator account.

**Can a parent pay part of the fee now and the rest later?**
Yes. Partial payments are supported; the voucher shows Paid / Partially Paid with an exact remaining balance.

**What if a payment was entered for the wrong student?**
Reverse it with a reason (Payments → payment → Reverse), then enter it correctly. Balances restore exactly and the audit log keeps the full story.

**What happens to unpaid fees next month?**
Arrears carry forward automatically into the next generation, and the Dues screen ages them (1–30, 31–60, 61–90, 90+ days).

**Can we give a discount to one student only?**
Yes — concessions can be fixed-amount or percentage, per student, and sibling concessions handle families.

**Can we print fee slips to send home?**
Yes — PDF fee vouchers per student or class, with customizable templates; receipts print in A4 or thermal 80mm/58mm.

**Is our data backed up?**
Live data is in managed Neon PostgreSQL. In-app backup/restore is designed for the desktop SQLite edition; for cloud, Neon snapshots/branches are the safety net (Section 20).

**Does it need internet?**
The live web version does. The desktop edition is offline-first and runs entirely on the school computer.

**How do we turn license activation back on?**
Set `LICENSE_AUTH_ENABLED=true` in Vercel environment variables and redeploy (Section 21).

**What does it cost to run?**
Currently $0 on free tiers (Vercel Hobby + Neon free). Review Vercel Hobby non-commercial terms if usage becomes commercial, and expect cold-start delays after idle periods.

---

## 26. Feature index

| # | Feature | Where |
|---|---|---|
| 1 | First-run setup wizard (school, classes, admin) | Automatic on empty database |
| 2 | PIN login, lockout, auto-logout | Login screen; Settings → Security |
| 3 | Dashboard metrics, period filter, drill-down, global search | Dashboard |
| 4 | Student records, search/filter, profile drawer | Students |
| 5 | Archive / restore / graduate class | Students; Settings → Archived |
| 6 | Sibling families & sibling concession | Siblings |
| 7 | Fee heads | Settings → Fee Configuration |
| 8 | Class fee structures | Settings → Fee Configuration |
| 9 | Student concessions (fixed / %) | Fees / student profile |
| 10 | Monthly fee generation with preview & batches | Fee Generation |
| 11 | Late-fee settings & penalty waiver | Fee Generation |
| 12 | Counter payment collection (full/partial) | Fee Submission |
| 13 | Payment methods: Cash, Bank, Easypaisa, Other | Fee Submission |
| 14 | Receipts A4 + thermal 80/58mm, reprint, bulk PDF | Payments |
| 15 | Payment reversal with reason | Payments |
| 16 | Student ledger & financial history | Payments / student profile |
| 17 | Printable PDF fee vouchers | Vouchers |
| 18 | Voucher templates & customization, PDF preview | Settings → Voucher Customization |
| 19 | Dues ageing, class summary, CSV, print report | Dues |
| 20 | Expense categories & records, summaries | Expenses |
| 21 | Financial reports, timelines, breakdowns, CSV | Reports |
| 22 | WhatsApp reminders (deep-link) | WhatsApp; Settings → WhatsApp |
| 23 | SMS via GSM modem (desktop only) | SMS; Settings → GSM |
| 24 | Quick actions hub | Quick Actions |
| 25 | School profile & logo branding | Settings → Profile |
| 26 | Classes, sections, academic years, promotion | Settings → Classes & Sections |
| 27 | Staff accounts & roles (Admin/Cashier/Viewer) | Settings → Users |
| 28 | Theme / appearance customization | Settings → Appearance |
| 29 | Audit log with CSV export | Settings → Activity Log |
| 30 | Backup & restore (desktop SQLite; see cloud note) | Settings → Backup |
| 31 | License activation system (currently off) | Settings → License |
| 32 | Factory reset (guarded) | Settings → Danger Zone |
| 33 | Health endpoint & version info | `/health`; Settings → About |

---

*Documentation generated from the actual source code (444 files inspected: frontend pages/components, backend endpoints/models/services, licensing and deployment configuration) at commit `1270ec4`, 24 December 2026. Authenticated in-app screenshots are not included because the administrator PIN is private to the owner; screens are described from the implemented UI structure. Features labelled desktop-only or currently disabled are stated as such rather than presented as live.*
