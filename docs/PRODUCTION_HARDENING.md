# Production Hardening — Performance, UX, Security, Scale, Reliability

Implemented 2026-12-25 against main `af3db31`. Stack inspected first:
Next.js 14 static export served by FastAPI in one container on Vercel
Hobby (Singapore), Neon Postgres free tier (1 GB), zero budget/no card.
Nothing paid was added; platform features are used where they exist and
honestly labelled where they do not.

## Implemented in this pass

### Performance
- **No Redis** (would need a paid/always-on service; serverless containers
  are ephemeral). In-process TTL cache (512-entry LRU) for dashboard
  summary (30s/school), school profile and theme (60s), invalidated on
  writes; HTTP cache headers: hashed `/_next/static/*` immutable 1y,
  icons 1d, API `private, no-store`.
- **Search debouncing** (300ms shared hook) on library, expenses, help,
  siblings, dues, reports; already present on students, archived,
  global search, fee-submission, payments, SMS, WhatsApp.
- **Lazy images + CLS**: all `<img>` sites sized with decoding async,
  lazy below the fold; skeleton space reserved on stat/list pages.
- **WebP**: logo/photo uploads converted (quality 82, max 1024px) via
  Pillow with graceful fallback; SVG/remote unchanged.
- **Pagination**: `page_size <= 200` everywhere; plain lists capped
  limit/offset max 500, response shapes unchanged; pager UI 44px.
- **N+1 eliminated** on hot paths (library 31->2 queries, issues 61->3,
  inventory 61->3, journal 61->3, search 47->11 at 30 rows; dashboard
  full-table loads -> bounded aggregates). Full table below.
- **Brotli** (quality 5) with gzip fallback for JSON/HTML/CSS/JS >500B.

### UX
- Skeleton loaders (shared Page/List skeletons) on library, hostel,
  inventory, notifications, chat, students/payments/dues/expenses tables.
- Optimistic mark-read/mark-all-read in notifications with rollback.
- Meaningful empty states with next actions (library, hostel, inventory,
  notifications, chat), gated on loading.
- 200ms page transitions, transform/opacity only, reduced-motion safe.
- Responsive/Urdu RTL/Mono Pastel preserved; build verified.

### Security
- **Argon2id** PIN/password hashing (OWASP m=19MiB t=2 p=1); legacy
  PBKDF2 hashes still verify and are transparently rehashed on login —
  existing admin login unaffected.
- Secrets server-side only (audit: frontend holds only public API URL;
  API keys stored as SHA-256 hashes, shown once).
- RBAC already enforced (359 guard usages; admin/cashier/viewer +
  custom roles + tenancy isolation) — verified, not rebuilt.
- SQL injection audit: parameterised ORM throughout; 4 metadata
  identifier sites hardened; no user-input interpolation found.
- **Rate limiting**: login 30/5min/IP, bootstrap 10/h, parent 60/5min,
  public admissions 30/h, API 900/min/IP (per-instance, plus existing
  account lockout after 5 failed PINs).
- **Secure cookie**: login sets `sfm_session` HttpOnly, SameSite=Lax,
  Secure in production, 8h; bearer token kept for desktop/API clients;
  logout clears cookie. Security headers/HSTS already present.

### Scale (honest platform split)
- Stateless app servers: sessions are signed tokens, state in Neon;
  Vercel scales/load-balances containers — that part is platform-provided,
  not code we run. No local-disk state is relied on in production.
- Background jobs: DB-backed queue (`background_jobs`, retry/backoff,
  stale requeue) executed via backup-schedule run-due/cron endpoints —
  fits serverless; a dedicated worker is a paid-tier step.
- Circuit breakers: no external service calls in request paths except
  optional SMS/WhatsApp deep-links, so a breaker library would be fake
  complexity; DB pool pre-ping + API timeouts (30s client, 60s uploads)
  bound failures instead.
- **Idempotency keys** on fee payments: `Idempotency-Key` header,
  unique per school in DB, duplicate returns original payment, payload
  mismatch 409; frontend sends one key per payment attempt.

### Reliability
- Automatic backups: schedule + DB snapshot executor with retention
  (restore deep-tested earlier; snapshots share Neon fate — download
  backups for off-site copies; Vercel Hobby cron is daily at best,
  run-due on login covers the rest; cron endpoint needs CRON_SECRET).
- Structured JSON logging in production; X-Request-Id + Server-Timing
  on every response; one JSON log line per API request (no bodies/tokens).
- OpenTelemetry: not added (no free collector in this stack); request
  IDs + timing give the same traceability locally. Add OTel when a
  collector exists.
- API timeouts client-side; integration tests: full CI subset +
  20 new hardening tests.
- Rollback: Vercel keeps previous deployments — promote the previous
  deployment in the Vercel dashboard to revert instantly; DB migrations
  are additive (016) so old code runs against new schema.
- P95 latency: `/health/metrics` aggregate P50/P95/P99 per instance;
  live health measured ~1.1s from this environment pre-change
  (network + cold container included).

## Already present before this pass
RBAC + tenancy, account lockout, TOTP 2FA, security headers, pagination
on core lists, debounce on main searches, skeletons on dashboard,
backup download/restore with preview, audit log, plan/license gates off.

## Still needs attention (future, mostly paid-tier)
- Redis/shared cache + dedicated queue worker + load balancer when
  traffic outgrows single-container serverless (paid).
- Off-site automatic backup storage (needs a storage account/keys).
- OpenTelemetry collector + alerting on P95/error rate.
- Move bearer token fully to cookie-only once desktop clients retire.
- Neon/Vercel free limits (1GB DB, Hobby terms) before commercial scale.

## Backend data hardening (N+1, pagination, cache, idempotency, WebP, jobs, auto-backup)

### N+1 / unbounded-load fixes

Hot list paths now use bulk aggregate queries or eager loading
(`joinedload` for many-to-one, `selectinload` for collections so rows
are not multiplied). Query counts measured with 30 seeded rows per
entity (SQLAlchemy `before_cursor_execute` counter, same DB before/after):

| Path | Before | After |
|---|---|---|
| Students list (page 30) | 5 | 3 |
| Payments list (page 30) | 3 | 3 (count+sum merged into 1 aggregate; allocations selectin-loaded) |
| Monthly fees (page 30) | 6 | 3 |
| Dashboard summary | 6 full-table loads | 7 aggregate queries; repeat call within 30s = 0 (cache) |
| Dashboard fee-collection | 4 full-table loads | 5 aggregate queries |
| Dashboard drilldown | 1 query, all rows | 2 queries, totals over all matches, items paged (max 500) |
| Dashboard global search | 47 | 11 |
| Dues students / summary | 3 / 3 | 3 / 3 (already bulk) |
| Library books | 31 | 2 |
| Library issues | 61 | 3 |
| Inventory items | 61 | 3 |
| Inventory movements | 31 | 2 |
| Inventory sales | 31 | 3 |
| Journal entries | 61 | 3 |
| Store sales | 31 | 2 |
| Hostel rooms | 31 | 2 |
| Teacher / student accounts | 31 / 31 | 2 / 2 |
| Roles | 31 | 2 |

Dashboard aggregates replace loading every fee/item/payment/expense
row into Python, so transferred rows stay bounded as data grows even
where the raw query count is similar.

### Pagination bounds

- Every `page`/`page_size` endpoint caps `page_size <= 200`
  (students and dues were 1000; service layer also clamps).
- Plain-list endpoints keep returning a bare list (UI shape unchanged)
  but accept `limit`/`offset`, default 500, max 500. Endpoints that
  previously allowed `limit=1000` now cap at 500; report-builder runs
  cap at 1000 rows (default 500). Clients requesting more get 422 on
  `page_size`/`limit` validation or a capped page — check any client
  that relied on >500-row lists.
- Shared bounds live in `app/core/pagination.py`
  (`MAX_PAGE_SIZE=200`, `MAX_LIST_LIMIT=500`).
- Audit CSV export remains bounded at 5000 rows (export semantics kept).

### In-process TTL cache (no Redis)

`app/core/cache.py`: thread-safe `TTLCache` (lock, per-entry TTL, hard
max 512 entries with LRU eviction, prefix/contains invalidation).
No Redis: zero budget, Vercel Hobby serverless, Neon free tier, and
the desktop build is single-process. Each warm serverless container
has its own cache; TTL bounds cross-container staleness.

Applied to:

- Dashboard summary — 30s, key includes school (or platform namespace
  for super-admin unfiltered view), period and demo flag. Invalidated
  on payment record/reversal, student, fee-generation and expense
  writes; other write paths rely on the 30s TTL.
- School profile — 60s, per-school key; profile writes invalidate all
  cached copies (profile row itself is installation-global by existing
  design; per-school branding lives in theme/settings).
- Theme (phase 7B) — 60s under `school:{id}:theme`, invalidated on update.

Rules: keys always include the school id (`school_key()` helper);
auth data, tokens, PINs and per-user data are never cached; cached
values are deep-copied in/out so callers cannot mutate cached state.

### Payment idempotency

`POST /api/v1/payments` honours the `Idempotency-Key` header (max 200
chars; legacy body `idempotency_key` still works, header wins, a
mismatch between the two is 400).

- New table `payment_idempotency_keys` (migration `016_idempotency`,
  single head after `015_theme_tokens`): `school_id`, `idempotency_key`
  (unique together), `request_hash` (SHA-256 of canonical payload:
  student, amount, method, date, reference, notes, sorted allocations),
  `payment_id`, `created_at`.
- Same key + same payload returns the original payment (same id and
  receipt number), even if it was later reversed — no double charge.
- Same key + different payload returns 409.
- The idempotency row is inserted in the same transaction as the
  payment, so concurrent duplicates hit the unique constraint; the
  loser re-reads and returns the winner's payment (or 409 on hash
  mismatch).
- Pre-016 body-key payments (key stored in `reference_number`) are
  recognised, validated, and backfilled into the new table.
- The old 3-second rapid-duplicate debounce now applies only when no
  idempotency key is supplied.

### WebP image conversion

`app/core/images.py` converts stored raster data URIs (PNG/JPG/JPEG/
WebP/GIF/BMP) to WebP (quality 82, max dimension 1024; ID-card photos
512), preserving alpha; animated GIFs keep the first frame. SVG,
remote URLs (never fetched), undecodable data, and environments
without Pillow all return the original unchanged.

Applied to school-profile logo upload/update, receipt-settings logo,
and ID-card profile photos. URL-only fields (`schools.logo_url`,
theme `logo_url`, website `image_url`, max 500 chars) are not data
URIs and are unchanged.

**Parent action — add to requirements.txt:**

```
Pillow>=10.0.0,<13.0.0
```

Until that lands, production keeps storing PNG/JPG (graceful fallback).

### SQL injection audit

Grepped `text()`, raw `execute()`, f-string SQL, dynamic `order_by`/
`getattr` sorting. Findings: no user input was interpolated into SQL.
Report-builder dataset/fields/operators are whitelist-validated and
values are bound; sort options are whitelist branches; `ilike` search
terms are bound parameters (`%`/`_` in a search term still act as LIKE
wildcards — a search-semantics quirk, not injection).

Hardening applied anyway to the four metadata-identifier sites:
backup export now uses Core `table.select()` instead of
`SELECT * FROM "{table}"`; Postgres sequence reset validates the table
identifier before quoting; enrolment backfill binds `academic_year_id`
as a parameter; licence-info column list quotes each metadata column.
The one remaining f-string SQL statement interpolates only quoted
column names from the metadata intersection.

### Background jobs (DB-backed, no extra service)

Migration 016 also adds `background_jobs` (school-scoped: type, JSON
payload, status `pending|running|done|failed`, attempts/max_attempts,
`run_after`, `locked_at`, `last_error`, JSON result) and
`backup_snapshots`. `app/services/job_service.py` provides:

- `enqueue_job(db, school_id, job_type, payload, run_after, max_attempts)`
  — unknown job types are rejected. Built-in handlers: `ping`,
  `backup_snapshot`. Register more with `@register_handler("name")`.
- `run_due_jobs(db, school_id=None, limit=20)` — claims due jobs in id
  order, retries failures with backoff (60s × attempts) up to
  `max_attempts`, and requeues jobs stuck in `running` for >15 minutes
  (crashed worker). `school_id=None` (all schools) is for the cron
  entry point only; staff endpoints always pass their own school.

Endpoints (existing backup-schedule router, no `api.py` change):

- `POST /api/v1/backup-schedule/run-due` (cashier/admin) — runs this
  school's due automatic backup + due jobs. Safe to call on app
  startup/login, same pattern as `GET /check`.
- `GET /api/v1/backup-schedule/snapshots` (admin) — snapshot metadata.
- `GET /api/v1/backup-schedule/jobs` (admin) — recent jobs.
- `GET /api/v1/backup-schedule/cron-run-due` — all schools, for Vercel
  Cron. Disabled (403) unless the `CRON_SECRET` env var is set; Vercel
  sends it as `Authorization: Bearer <CRON_SECRET>` and it is compared
  in constant time.

### Automatic backup snapshots

When a school's backup schedule is due, `run_backup_if_due` builds the
existing `json-bundle-v1` bundle for that school only (tenant tables
filtered by `school_id`, only that school's `schools` row,
`system_settings` included with secrets redacted; `pin_hash`,
`license_key`, tokens etc. are nulled; licence/backup/job/idempotency
tables excluded) and stores it as a `backup_snapshots` row in the
database — serverless disk is ephemeral, so a file would not survive.
Each snapshot records filename, size, SHA-256 checksum, per-table row
counts and trigger; retention keeps the newest N per schedule
(default 7). Snapshots are capped at 20 MB; above that the run fails
with an honest error and manual JSON export is the path.

Limits, plainly: a snapshot in the same Neon database is protection
against bad data changes, **not** off-site disaster recovery — keep
exporting/downloading backups off-platform. Restoring a snapshot uses
the existing backup-restore flow with the stored JSON bundle.

### Vercel cron (suggestion only — parent owns vercel.json)

Vercel Hobby cron is limited (effectively once per day), which matches
a daily backup schedule but not frequent job processing; the
`run-due` endpoint on app startup/login covers the rest. Suggested
config for the parent to add to `vercel.json`, plus a `CRON_SECRET`
env var in the Vercel project:

```json
{
  "crons": [
    { "path": "/api/v1/backup-schedule/cron-run-due", "schedule": "0 21 * * *" }
  ]
}
```

(`0 21 * * *` UTC = 02:00 PKT, matching the default daily schedule.)

### Known limits

- In-process cache is per container/process; dashboard summary can be
  up to 30s stale for write paths that do not invalidate it.
- Dashboard drilldown/global search still do some Python-side matching
  over bounded row sets.
- Plain-list cap 500 / page-size cap 200 may affect clients that
  requested larger pages.
- In-DB snapshots share fate with the Neon database (see above) and
  count against the free-tier storage quota; retention is the control.

