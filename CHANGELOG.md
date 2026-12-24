# Changelog

All notable changes to School Fee Manager are recorded here.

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
