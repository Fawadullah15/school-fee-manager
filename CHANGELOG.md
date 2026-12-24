# Changelog

All notable changes to School Fee Manager are recorded here.

## [1.5.0] - 2026-12-25 — Phase 4C transport + payroll + timetable

- Transport: vehicles, routes with monthly fee, student assignments;
  assigned students are charged automatically in monthly fee generation.
- Staff payroll: staff salary structure, monthly payroll run, payslip
  print; finalizing adds the total to Expenses (Salaries & Staff).
- Timetable: class grid by day/period with class and teacher clash
  protection, print view.
- Alembic 009; all new tables tenant-scoped (multi-school isolation).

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
