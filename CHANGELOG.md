# Changelog

All notable changes to School Fee Manager are recorded here.

## [2.0.0] - 2026-12-25 — Phase 8 platform depth (free)

- Homework submission/evaluation, birthday alerts, notifications
  centre + push subscription storage (free limits documented).
- Academic sessions/holidays, student categories/groups/documents,
  chapters/topics, departments/job letters, date sheet, bank
  challan, reminder schedule, Excel exports, owner reports.
- Alembic 014. Paid items documented as later decisions only.

## [1.9.0] - 2026-12-25 — Phase 7 platform + new design

- Design system: clean light canvas, white rounded-3xl cards, black
  slim icon sidebar, pill tabs (black active), black pill buttons,
  pastel icon badges/charts, striped progress, big bold numbers.
- Teacher + student portals, custom roles/permissions, auto
  credentials, login report + IP filter.
- Themes, custom fields, report layouts, module toggles, school
  website CMS, online admissions + letters, enquiry CRM.
- Auto timetable generator, behaviour/skills, question bank + paper
  generator, online MCQ exams with auto-marking.
- Chart of accounts/journal/balance sheet, email templates/queue,
  internal chat + file sharing, front-office logs, store/POS,
  hostel, custom report builder, backup scheduling, public API
  keys, help centre, Android SMS gateway design doc.
- Alembic 013. Paid items remain later decisions (zero budget).

## [1.8.0] - 2026-12-25 — Phase 6 school operations (eSkooly parity)

- Certificates: editable templates (character/bonafide/leaving/merit),
  issue with serial + snapshot, landscape PDF with QR, revoke, verify.
- ID cards (student/staff, photo, QR, bulk print sheet) and admit
  cards per exam term (bulk generate, subjects, print sheet).
- Study material/syllabus per class/subject/chapter with parent
  visibility; staff attendance with monthly summary; QR scan
  attendance (camera + manual code, printable QR cards, rotate).
- Exam seat plans, exam attendance, tabulation sheet, merit list.
- Library: books/members/issue/return/fines/overdue; Inventory:
  categories/suppliers/items, receive/issue/sell movements, low
  stock, sales totals. All tenant-scoped, Alembic 012.

## [1.7.0] - 2026-12-25 — Phase 5 parent engagement

- Homework diary: staff add/edit/delete homework per class, subject and
  date (optional section, draft/published) on the new Homework Diary
  page; parents see only published homework for their linked
  children's class/section in the Parent Portal.
- Leave applications: parents apply for a linked child (dates/reason)
  and can cancel while pending; the administrator approves/rejects
  with an optional note on the new Leave Applications page; parents
  see the status and note. Approved leave marks Leave in attendance
  for every date in the range (rows created when missing, earlier
  marks overwritten; rejected/cancelled leave never touches
  attendance).
- Full Urdu: parent portal, dashboard, students, fee collection, dues
  and settings basics translated with correct RTL (Noto Nastaliq);
  English toggle kept, including a language switch on /parent.
- PWA: installable app — web app manifest, branded icons, theme
  colour and a service worker with an offline shell that never caches
  API/auth responses.
- Alembic 011 (homework_entries, leave_applications; tenant-scoped,
  idempotent). Phase roadmap recorded in docs/PHASE_PLAN.md
  (Phase 6 school operations, Phase 7 growth, Phase 8 later paid).

## [1.6.0] - 2026-12-25 — Phase 4 parallel merge fix

- Parent portal (Phase 4A), attendance/exams (4B) and transport/payroll/
  timetable (4C) now coexist: parent-portal API routes and models restored
  after the parallel pushes clobbered shared registrations.
- Alembic chain single-headed again: 008 attendance/exams ->
  009 parent portal -> 010 transport/payroll/timetable (4C renumbered
  from its duplicate 009; idempotent, existing databases upgrade safely).

## [1.5.1] - 2026-12-25 — Phase 4A parent portal & notices

- Parent Portal at /parent: guardians sign in with phone + school-issued
  PIN (no paid SMS) and see only their own linked children — fee status
  and balance, fee history, payment receipts — plus school/class notices.
- Administrator manages parent accounts in Settings -> Parent Portal &
  Notices: create (children auto-linked by guardian phone), PIN shown
  once, reset PIN, enable/disable; publish/hide/delete notices.
- Isolation: school-scoped; unlinked-child access not-found; parent and
  staff tokens not interchangeable; PIN lockout after 5 failures.
  Alembic 009. Guide: docs/PARENT_PORTAL.md.

## [1.5.0] - 2026-12-25 — Phase 4C transport + payroll + timetable

- Transport: vehicles, routes with monthly fee, student assignments;
  assigned students are charged automatically in monthly fee generation.
- Staff payroll: staff salary structure, monthly payroll run, payslip
  print; finalizing adds the total to Expenses (Salaries & Staff).
- Timetable: class grid by day/period with class and teacher clash
  protection, print view.
- Alembic 010 (renumbered in 1.6.0 merge fix); tenant-scoped tables.

## [1.4.0] - 2026-12-25 — Phase 4B attendance + exams/results

- Daily attendance by class (Present/Absent/Leave), monthly summary with
  attendance percentage, absent list with WhatsApp follow-up deep-links.
- Exams: exam terms, subjects with total/pass marks, bulk marks entry,
  grade calculation, class position, printable result card PDF.
- Alembic 008; all new tables tenant-scoped (multi-school isolation).
- Attendance and Exams & Results pages in the sidebar (English/Urdu labels).

## [1.3.0] - 2026-12-25 — Phase 3 commercial readiness

- Multi-school tenancy: one system can now serve many schools with each
  school's data fully separate (session-level isolation, cross-school
  access returns not-found, cross-school writes refused). Existing data
  migrates to the default school automatically (Alembic 007). Platform
  super administrator creates schools and school admins and can switch
  between schools; first super-admin is claimed once from Settings ->
  Schools & Plan.
- Plan tiers Trial/Basic/Pro with student/user limits and expiry in
  code and on the Schools & Plan screen. Enforcement stays OFF unless
  LICENSE_AUTH_ENABLED=true; no prices are shown.
- Sales kit: public landing page (/landing), one-page sales sheet
  (docs/sales), demo-school seed script (tools/seed_demo_school.py).
- Support basics: docs/SUPPORT.md, GitHub issue templates, help entry
  on the Schools & Plan screen.
- Draft terms/privacy (docs/TERMS_DRAFT.md, docs/PRIVACY_DRAFT.md,
  marked for lawyer review) and later-decision notes for hosting,
  custom domain and WhatsApp Business API (docs/LATER_DECISIONS.md).
  No purchases or signups made.

## [1.2.0] - 2026-12-25 — Phase 2 backend

- Database migrations now run automatically on startup (Alembic): existing
  installations are stamped and upgraded in place, fresh installs are
  stamped at head; a migration failure is logged clearly but never blocks
  the health endpoint. New performance indexes for fees, payments,
  students and the activity log.
- Restore from JSON backup: Administrator can restore a downloaded backup
  bundle (dry-run preview first, type RESTORE to confirm). Staff accounts
  and licence state are never overwritten; a damaged file rolls back
  completely. See docs/BACKUP_RESTORE.md for the restore drill and the
  free weekly-backup routine.
- Stronger login: sessions now last 8 hours (was 24). Optional TOTP
  two-factor authentication for Administrator accounts (authenticator
  app code required at login once enabled).
- Bulk student import: download a CSV template, preview a CSV/XLSX file
  with per-row errors and duplicate warnings, then import with
  skip-duplicates or update mode.
- New reports: month comparison (expected vs collected), per-class
  collection for a month, and daily cash summary by payment method.
- Receipt QR code (SVG) linking to a signed public verification page,
  plus a WhatsApp receipt deep link for guardians.
- Activity Log (audit) endpoints are now Administrator-only.
- Payments list pagination confirmed capped (page_size max 200).

## [1.1.0] - 2026-12-25 — Phase 1 quick wins

- Faster cold start: database schema check is now a single fast query on
  cloud (Postgres) instead of checking every table on each wake-up.
- Security headers on every response; CORS tightened (explicit methods and
  headers, no localhost allowance in production).
- Database connection safety for Neon: pool pre-ping and recycling so idle
  connections never cause random errors.
- One-click cloud backup: Administrator can download a full JSON backup
  bundle from Settings → Backup (secrets redacted).
- Error messages in easy words; no raw technical text shown to staff.
- Mobile polish: bigger tap targets, no sideways scrolling on key screens.
- Automatic tests + CI on every push (fee generation, payments, dues,
  siblings, health, Phase 1 regressions).
- Fixed stale receipt-number assertions in older tests (REC- format).

## [1.0.0] - 2026-12-24

- Live on Vercel (Singapore) with Neon Postgres, Rs 0 hosting.
- License activation gate disabled by default (`LICENSE_AUTH_ENABLED` flag,
  reversible).
- Startup logs redact the database connection string; database password
  rotated.
- Complete visual user guide (PDF) and Urdu/animated demo videos.
