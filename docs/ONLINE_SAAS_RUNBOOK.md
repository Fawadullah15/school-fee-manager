# Online SaaS Runbook — School Fee Manager

How the online (hosted) version is provisioned, what it costs, who
pays, and what must change before the first paying client. Written
2026-12-28. No prices are quoted here: check current provider pricing
at purchase time.

## How it works today (zero spend)

- One online deployment serves every school (multi-school). Each
  school's data is separated on the server by `school_id`; parents,
  teachers and students only ever see their own school and their own
  records. Everyone uses the same web address and picks
  Admin / Teacher / Student / Parent at sign-in. Per-school
  subdomains (school1.example.com) are **not built**.
- App hosting: Vercel (Hobby plan, container runtime, Singapore).
  Database: Neon Postgres free tier (Singapore). Current cost: Rs 0.
- **Vercel Hobby terms are personal / non-commercial.** This setup is
  fine for building, demos and a free pilot. It must move to a paid
  commercial plan (or a VPS) **before charging a client**. Neon free
  tier also has storage/compute/transfer caps and no SLA; the app
  scales to zero when idle, so the first open after a quiet period
  takes a few seconds (cold start), then it is fast.
- Licence/plan enforcement is OFF in the product. No prices are shown
  in the software.

## Provisioning a new school (checklist, in order)

1. Deploy/confirm the online app and set environment variables
   (table below). Confirm `/api/v1/health` returns healthy.
2. First run only: create the first Administrator in the setup
   wizard (choose the PIN yourself; never share it in chat/email).
3. **Immediately** claim platform super-admin:
   Settings → Schools & Plan → "Become platform super administrator".
   This can only be claimed once, by an Administrator. Do it before
   creating any client school admin, so a client can never claim it.
4. Create the client school (Settings → Schools & Plan) **with** its
   school admin username + temporary PIN in the same step. A school
   created without an admin is an orphan nobody can sign into.
5. Hand the temporary PIN (6-12 digits) to the school admin through
   a safe channel. The software forces a PIN change at first
   sign-in: an issued PIN cannot be used for anything else. The same
   applies to every staff/teacher/student/parent PIN an admin issues
   or resets. Usernames are unique **per school**, so two schools
   may both have an "admin"; sign-in matches by PIN and only asks
   for the school code (the school slug) when username + PIN match
   more than one school.
6. School admin sets up: school profile/branding, classes/sections,
   fee heads/structures, students (bulk Excel/CSV import available),
   then issues Teacher/Student/Parent logins in
   Admin → People → Roles & Access.
7. Take a first JSON backup download (Settings → Backup) and keep it
   outside the system. Repeat weekly (see Backup honesty).

## Environment variables (host settings, never in code/chat)

| Variable | Needed | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes (hosted) | Neon Postgres URL. The app refuses to start on Vercel without it, instead of silently using throwaway local storage. |
| `ENVIRONMENT` | Yes | `production` |
| `CRON_SECRET` | For daily auto-backup | See "Setting CRON_SECRET" below. Without it the cron endpoint stays disabled (403); due backups still run when staff sign in. |
| `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` | For Google Drive backup | Free Google Cloud OAuth web client, see below. Without them the Drive card shows setup-needed and download backup still works. |
| `PUBLIC_APP_URL` | With Drive backup | e.g. `https://school-fee-manager-one.vercel.app` (no trailing slash). |
| `APP_AUTH_SECRET` | Optional | Session signing secret. If unset, one is generated and stored in the database. |
| `LICENSE_AUTH_ENABLED` | Leave unset | Enforcement stays OFF. |
| `VAPID_PUBLIC_KEY` | Optional | Web push notifications. |
| `SFM_TRUST_PROXY` | Non-Vercel hosts | Only behind a trusted reverse proxy. |

## Setting CRON_SECRET (exact steps, do once)

The daily auto-backup cron is **off until this is set**; nothing is
broken meanwhile, backups just run at staff sign-in instead.

1. Generate a long random value on your own computer, for example
   in PowerShell: `[guid]::NewGuid().ToString() + [guid]::NewGuid().ToString()`
   or any password manager's generator (32+ characters). Do not
   reuse a PIN or password.
2. In the Vercel dashboard open the project -> Settings ->
   Environment Variables -> add `CRON_SECRET` with that value for
   the Production environment. Paste it only there: never in chat,
   email, the code repository, or a screenshot.
3. Redeploy the project (Deployments -> latest -> Redeploy) so the
   new variable takes effect. Vercel cron (`vercel.json`, daily
   02:00 UTC) then sends it automatically as a Bearer token; the
   endpoint rejects every request without it (HTTP 403).
4. Verify: open `https://<your-app-address>/api/v1/backup-schedule/cron-run-due`
   in a browser without signing in. It must answer 403 "Cron not
   authorised" -- that proves the endpoint is protected, not that
   the secret is wrong. The next morning, check Settings -> Backup
   shows a fresh automatic snapshot.
5. To rotate: generate a new value, replace the variable, redeploy.
   The old value stops working immediately.

## Setting up Google Drive backup (exact steps, do once, free)

Each school connects its own Google account in Settings -> Backup ->
Google Drive Backup (Online). Scope is `drive.file` only: the app can
see only files it creates, in a folder named
"School Fee Manager Backups". Refresh tokens are encrypted at rest
with a key derived from host secrets and never leave in a backup
export. Until the steps below are done, the card honestly shows
setup-needed; no fake success.

1. Go to console.cloud.google.com, create/select a project (free,
   no card for this API use).
2. APIs & Services -> Library -> enable **Google Drive API**.
3. APIs & Services -> OAuth consent screen: External, app name
   "School Fee Manager", your support email; add scope
   `.../auth/drive.file`; while in Testing, add each school admin
   Google account as a test user (or publish the app; drive.file is
   a non-sensitive scope).
4. APIs & Services -> Credentials -> Create credentials -> OAuth
   client ID -> Web application. Authorized redirect URI exactly:
   `https://school-fee-manager-one.vercel.app/api/v1/backup/drive/callback`
5. In Vercel project -> Settings -> Environment Variables (Production)
   add `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` and
   `PUBLIC_APP_URL=https://school-fee-manager-one.vercel.app`.
   Paste secrets only there: never chat, email, repo or screenshot.
6. Redeploy, then in the app: Settings -> Backup -> Connect Google
   Drive -> allow -> Upload Backup to Drive. Verify the file appears
   in Drive folder "School Fee Manager Backups" and the card shows
   last upload file/date. Optional toggle: also upload automatically
   when a backup is downloaded.

## School settings, support contact, health

- Every school has its own profile/branding, theme, receipt,
  security policy, late-fee, SMS, WhatsApp and support-contact
  settings. Changing one school's settings never changes another
  school's. A new school starts from safe defaults (for example
  late fee off, SMS off), not from the first school's values.
- Installation-wide items stay platform-level and only the
  super-admin should touch them: session secret, installation code,
  desktop backup paths/schedule, and the Quantum AI support-contact
  fallback below.
- Support contact: each school admin can set their own help contact
  (name, phone, email, hours) in settings; the super-admin can set
  one platform fallback shown to schools that have not set their
  own. If neither is set, the software shows no contact at all --
  it never invents one. Set the fallback only with a real monitored
  phone/email.
- Health: `/api/v1/health` answers "healthy" only when the database
  answers **and** startup database migrations succeeded. A failed
  migration reports "degraded" with HTTP 503 (and `migrations_ok:
  false`) so monitoring alerts instead of the app silently running
  on an old schema. Fix by checking server logs and redeploying;
  do not ignore a degraded health.

## Custom domain

- Today: the shared Vercel address. A custom domain (for example
  `school.example.com`) is added in the Vercel project settings and
  pointed with DNS records from the domain registrar. The domain
  itself is a paid purchase; the client (or Quantum AI, by agreement)
  buys and owns it. Check the current registrar price at purchase
  time; do not quote from memory.
- One domain for the whole platform is enough. Per-school subdomains
  would need new host-routing work and are not promised.

## Who pays

- Pilot/demo phase: nobody (free tiers, Rs 0), with the limits above.
- Before the first paying client, budget for: commercial app hosting
  (Vercel Pro or a VPS), a paid Neon plan if usage needs it, and the
  domain. Agree in writing whether Quantum AI pays and includes it
  in the service fee, or the client pays the providers directly.
  Either way, the school must never be surprised by a bill, and
  service must not stop because a free quota ran out.

## Backup honesty

- The real online backup is **Settings → Backup → Download JSON
  backup**. A school admin's download contains only their school;
  the super-admin's contains every school. Keep copies outside the
  system (school computer + cloud drive), weekly and before any big
  change (bulk import, restore, month generation).
- Automatic snapshots inside the database are a convenience, not an
  off-site backup: they live in the same Neon database and count
  against its quota. They run when due at staff sign-in, and daily
  via cron when `CRON_SECRET` is set.
- Local SQLite file snapshots and Google Drive folder sync are
  **desktop-version features**. On the hosted version they do not
  contain live data and the app says so instead of pretending.
- Restore: preview first (dry run), then type RESTORE. Staff logins
  and licence state are preserved. A school admin's restore replaces
  **only their own school** (data, settings, parent-child links);
  other schools and platform secrets are untouched, and record ids
  that collide with another school are remapped, never deleted from
  that school. A full multi-school restore is super-admin only
  (explicit full-restore option, or a bundle containing several
  schools). A backup file without settings never wipes settings.

## Exit / data portability

- A school can download its own JSON backup at any time (above).
  That file is the exit copy: students, fees, payments, attendance,
  exams and the rest of the school's records, with PIN hashes and
  secrets removed.
- On exit, agree a date, take a final export together, then delete
  the school's data from the platform if the school asks. Put the
  timeline in the client agreement (see `docs/PRIVACY_DRAFT.md` and
  `docs/TERMS_DRAFT.md` — drafts, pending lawyer review).

## Rollback and safety

- Before a release that migrates the database, take a JSON backup
  download and, on Neon, a database branch/snapshot if available.
- App rollback: promote the previous Vercel deployment. Database
  migrations are additive/inspect-first; do not downgrade a live
  database without a tested restore.
- Health: monitor `/api/v1/health` (HTTP 503 when the database is
  unreachable or startup migrations failed). See
  `docs/UPTIME_MONITORING.md`.
- Never run seed/demo scripts against a client database. Demo data
  is a separate labelled backup file, restored only into a demo
  school/install.

### Money Numeric migration (Alembic 021, Phase 3)

Money columns are Numeric(12,2). On the hosted Postgres the first
start after this release runs `ALTER COLUMN TYPE numeric(12,2)
USING round(col::numeric, 2)` for 52 columns; values are rounded
to paisa, totals do not change beyond sub-paisa noise. Before
deploying: take a fresh JSON backup (above) and a Neon
branch/snapshot. Rollback must move database and code together
(old code cannot do Decimal arithmetic); downgrade returns the
columns to double precision. If the migration fails at startup
the app still starts but `/health` reports degraded with HTTP 503
(`migrations_ok=false`) so monitors alert; check server logs,
fix, and restart — the migration is inspect-first/idempotent.


## Growth and large data

- Tested locally 2026-12-28 on an isolated copy: 3 schools, 4,500
  students, 54,000 monthly fee rows (a full year). Search, dues
  aggregate, class counts and paged student lists each answered in
  under 5 ms on SQLite; database size about 21 MB. Tenant, class,
  status, student and billing-period indexes already exist.
- Watch Neon free-tier storage, compute hours and transfer in the
  Neon console. In-database backup snapshots count against storage;
  the weekly JSON download does not. When storage or compute nears
  the free cap, or a school reports slow first-open (cold start)
  during fee hours, move to a paid Neon plan and commercial hosting
  before adding more schools. Check current provider limits/pricing
  at that time; do not quote from memory.
- A very large school (several thousand students, many years of
  history) can later move to its own database/deployment using the
  school-scoped JSON export. Archive old academic sessions by
  exporting first, then removing closed-session detail only with the
  school's written agreement.
- Backup size grows with data: at the scale above a full JSON export
  is tens of MB. Download it on a desktop connection, keep two
  copies, and test restore into an isolated copy before relying on
  it.

## Security posture (honest)

- Server-enforced tenant isolation and role permissions, hashed
  PINs with lockout, session revocation on logout and PIN reset,
  rate limiting, security headers, audit log, scoped backup export
  with secrets redacted. Verified by the test suite and probes on
  isolated demo data.
- No system can be promised breach-proof. Residual risks: a weak or
  shared admin PIN, a lost logged-in device, free-tier limits, and
  provider outages. Keep admin accounts few, use strong PINs, sign
  out on shared computers, and keep weekly off-site JSON backups.

## Clear link map (2026-12-29)

Every screen has its own clear link; chooser and dashboard no
longer share the root address.

| Link | Screen |
| --- | --- |
| `/` | Redirect only: signed out to `/login`, signed in to that role's home. Old bookmarks keep working. |
| `/login` | Role chooser (Who is signing in?). PWA `start_url`. Signed-in users bounce to their home. |
| `/admin-login` | Staff/Admin sign-in form. Success lands on `/dashboard`. |
| `/dashboard` | Staff/Admin home. |
| `/teacher` | Teacher sign-in and home. |
| `/student` | Student sign-in and home. |
| `/parent` | Parent sign-in and home. |
| `/landing` | Public sales page. |

Logout from every role returns to `/login`. Credential slips
print the role's own link (staff slips: `/admin-login`).

Language rule (2026-12-29): Urdu selected means the whole
software is Urdu with RTL direction; English selected means
totally English with LTR. One stored value (`sfm_language`),
direction always derived, stale values self-heal. Exceptions:
user-entered data (names, school-authored text), numbers,
dates, amounts, and proper nouns/codes.

## Shipping sequence — 2026-12-29 morning check (exact, in order)

Scope: ship the local finalization work to production. Repository:
`Fawadullah15/school-fee-manager`. Live site:
https://school-fee-manager-one.vercel.app. Recorded remote `main`
(sync-base): `3a2f5fd`. Local finalization commits on top of the
local baseline copy of that sync-base: `bfb367c` (Phase 1),
`7b6cd1b` (Phase 2), `338b4c3` (Phase 3), `260d811` (Phase 4),
`5320d5e` (one-language rule), plus the text-safe conversion commit
on top of `5320d5e` (no binary files vs baseline: website Nastaliq
via next/font/google at build, backend Nastaliq as zlib+base64 text
assets decoded with sha256 check, PWA PNG icons generated at build
by app/icons route handlers; also the Postgres constraint-backed
index fix in migrations 019/020) — fill in that head at ship time,
before anything is pushed:

- [ ] Phase 4 local head recorded here: `________` (date/time PKT: `________`)

Work the steps in order. Do not skip ahead: each step's stop
condition ends the run until it is cleared. Tick boxes as evidence
is seen, not as work is intended. Zero spend throughout: no paid
plan, no card, no purchase is part of this sequence.

### Step 1 — Local readiness gate (no network)

- [ ] Working tree clean (`git status` shows nothing uncommitted)
      at the recorded Phase 4 head.
- [ ] Page-completion register complete for Teacher, Student,
      Parent, Admin, Super Admin/settings and public/role chooser,
      with any open limit written down, not silently dropped.
- [ ] Full backend test suite run at this exact head, result
      recorded (passed/failed/errors and the exact command). A
      result from an earlier head does not count if code changed
      since.
- [ ] CI-list suite (the exact test list the repository CI
      workflow runs) run locally at this exact head, result
      recorded the same way.
- [ ] Frontend typecheck and production build pass at this exact
      head, evidence recorded.
- [ ] Migration chain is a single head: `019_finalize_client_ready`
      -> `020_finalize_phase2` -> `021_money_numeric`, and nothing
      else claims to be head.
- [ ] **Stop condition:** if any box above is unticked, finish the
      work locally first. Do not ship a partial build and do not
      start Step 2 to "see if GitHub works yet".

### Step 2 — One minimal GitHub sync-base check

- [ ] Make exactly ONE minimal GitHub request: read the current
      head of remote `main` in `Fawadullah15/school-fee-manager`.
      Nothing else — no push, no PR, no extra API calls bundled in.
- [ ] **If the answer is HTTP 429 or any rate-limit response: stop
      all GitHub requests immediately.** No retry, no waiting-and-
      retrying in the same run, no workaround (different token,
      different tool, browser instead of API). Report the stop
      plainly, keep all work local, and schedule exactly one
      next-morning check. Repeat that one-check-per-morning pattern
      at most until **2027-01-04**; if the limit still blocks on
      2027-01-04, stop scheduling and wait for the owner's decision.
- [ ] If the check succeeds, record the remote `main` head seen
      and the time (PKT): `________`.

### Step 3 — Reconcile, branch, PR, merge on seen-green CI

- [ ] Remote `main` still equals the recorded sync-base `3a2f5fd`.
      If it has moved: stop, read what changed, and reconcile the
      local commits onto the new remote head first. Never push a
      stale snapshot over newer remote work, and never force-push
      `main`.
- [ ] Local history sits on a baseline copy of the sync-base, so
      confirm how the local commits land on remote `main` before
      pushing: if a direct push is not a clean fast-forward, create
      the shipping branch from current remote `main` and apply the
      finalization commits (`bfb367c`, `7b6cd1b`, `338b4c3`, Phase 4
      head) onto it in order, then re-run Step 1 evidence on the
      resulting branch head if the tree differs in any way.
- [ ] Push the shipping branch only (not `main`) and open a pull
      request into `main`. Record branch name and PR number.
- [ ] Wait for CI on the exact PR head commit. Merge only when CI
      is **actually seen green** on that head (open the run and
      read the result; local test passes are not a substitute, and
      a green run on an older head does not count).
- [ ] If CI is red: fix on the branch, push, and wait for green on
      the new head. Do not merge red, do not merge "probably fixed".
- [ ] Workflow-file permission split: if the push or PR is refused
      because it touches CI workflow files and the available
      credentials lack workflow permission, split the change —
      ship the code change without the workflow files, and land the
      workflow-file change separately through a route that has the
      permission (for example the GitHub web editor by the owner).
      Never weaken or delete CI checks to get around the refusal.
- [ ] After merging, read back: the merge is present on remote
      `main`, and record the new remote `main` head: `________`.
      "PR merged" on screen without this read-back is not done.

### Step 4 — Postgres money migration drill BEFORE production deploy

Migrations `019`, `020`, `021` run in that sequence; `021_money_numeric`
converts 52 money columns across 29 tables to `numeric(12,2)` (see
`docs/MONEY_MIGRATION_PLAN.md`). The Postgres `ALTER` path was not
drilled locally (no local PostgreSQL), so this drill is mandatory
before production sees the new code.

- [ ] Backup first: fresh JSON backup download from the live site
      (Settings -> Backup, super-admin, every school) kept outside
      the system, plus a Neon branch or snapshot of the production
      database if the free tier offers one. Record time and where
      each copy is kept (never record secrets).
- [ ] Create a Neon branch (or copy) of the production database for
      the drill. Point a drill run of the new code/migrations at
      the branch only, using host secure settings or a local
      environment variable — the branch connection string never
      goes in chat, logs, code, or this file.
- [ ] Before migrating the branch, record row counts and money
      totals on it (at minimum: monthly fees total due and paid,
      payments total, expenses total, payroll total) and the
      current Alembic revision.
- [ ] Run the migrations on the branch in sequence `019` -> `020`
      -> `021`. Confirm a single head (`021_money_numeric`) after.
- [ ] After migrating, record the same row counts and money totals.
      They must equal the before values (paisa rounding of stored
      values only; any other difference is a failure). Spot-check
      that money columns now report type `numeric(12,2)`.
- [ ] Confirm the rollback path on the branch: downgrade returns
      the columns to double precision, and code and database move
      together (old code cannot do the new Decimal arithmetic, new
      code must not run against a half-migrated database).
- [ ] **Stop condition:** if the drill cannot be proven safely —
      no branch/copy available, totals differ, migration errors,
      rollback unproven — stop and report. Do not deploy to
      production and hope the first production start works it out.
- [ ] Only with a passed drill: deploy to production. On first
      production start the same sequence runs against the live
      database; immediately check
      https://school-fee-manager-one.vercel.app/api/v1/health —
      it must report healthy. A degraded health (HTTP 503,
      `migrations_ok: false`) means the migration failed: read the
      server logs, fix, restart; do not leave it degraded and do
      not announce the release.

### Step 5 — CRON_SECRET secure setup and verification

Follow "Setting CRON_SECRET" above; in this shipping run also:

- [ ] Value generated by the owner and entered only in the host's
      secure environment-variable settings for Production. It never
      appears in chat, logs, screenshots, code, or any file,
      including this runbook.
- [ ] Redeploy after setting it so the variable takes effect.
- [ ] Unauthenticated request to the cron endpoint answers HTTP 403
      "Cron not authorised" (endpoint protected).
- [ ] Next morning, Settings -> Backup shows a fresh automatic
      snapshot from the scheduled run — that, not the 403, proves
      the scheduled backup works. Until seen, report it as
      "set, first scheduled run not yet verified".
- [ ] Rotation when needed: generate a new value, replace it in
      host settings, redeploy; the old value stops working
      immediately. Rotate at once if the value was ever exposed.

### Step 6 — Live acceptance per role (after deploy)

Use demo/pilot accounts only. **Never use the owner's PIN** for
acceptance testing, and never create test data in a real client
school. Licence/plan enforcement stays OFF: confirm
`LICENSE_AUTH_ENABLED` is unset in host settings and no licence
prompt blocks sign-in.

- [ ] Health endpoint healthy (Step 4) and the live site loads at
      https://school-fee-manager-one.vercel.app.
- [ ] Role chooser offers Admin / Teacher / Student / Parent and
      each choice reaches its own sign-in.
- [ ] Admin sign-in (demo/pilot admin): dashboard loads, students
      and dues open.
- [ ] Teacher sign-in (demo/pilot teacher): own classes only,
      attendance and homework open, no money screens.
- [ ] Student sign-in (demo/pilot student): homework, results and
      attendance open.
- [ ] Parent sign-in (demo/pilot parent): children, fees and
      notices open.
- [ ] Fee payment flow: record a payment for a demo student as
      Admin; the parent balance/dues for that child reflect it.
- [ ] Absence flow: mark a demo student absent; the absence
      notification reaches the parent view.
- [ ] Homework flow: teacher sets homework; student and parent
      views show it.
- [ ] Marks flow: teacher enters marks; the student's result view
      shows them.
- [ ] Urdu: switch language; parent portal renders Urdu-first with
      correct right-to-left layout, no clipped or overlapping text.
- [ ] Phone layout: repeat sign-in and one key screen per role at
      phone width; no page-level horizontal overflow, primary
      actions reachable.
- [ ] Tenant isolation spot check: a demo account from one school
      cannot see another school's students, fees or settings.
- [ ] Backup: download the JSON backup from Settings -> Backup and
      confirm the file opens and is the expected school scope.
- [ ] Record who ran acceptance, when (PKT), and every failure
      found. A failure in any box above is reported, fixed, and
      re-checked live before the release is called done.
- [ ] Hosting caveat stated in the ship report: Vercel Hobby is
      personal/non-commercial, so this deployment is demo/pilot
      only. Paid commercial hosting (and a paid database plan if
      usage needs it) must be in place **before the first paying
      client** — see "Who pays" above.

### Step 7 — Rollback and decision points

Decide by where the failure is, not by optimism:

- [ ] **Before production migration** (drill failed, CI red, remote
      moved): nothing to roll back. Fix locally/on the branch and
      restart from the failed step.
- [ ] **App broken after deploy, database healthy and migrated:**
      promote the previous Vercel deployment to restore service —
      but only if that code is compatible with the migrated schema.
      For the money migration, code and database move together:
      old code must not run against `numeric(12,2)` columns it
      cannot handle, and new code must not run against an
      unmigrated database.
- [ ] **Migration failed or totals wrong on production:** health
      will report degraded (HTTP 503). Stop announcing the release,
      keep users off if data integrity is in doubt, and restore
      the database from the pre-deploy Neon branch/snapshot (or the
      fresh JSON backup via the restore flow, preview first, then
      type RESTORE) together with the matching previous code
      deployment. Do not hand-edit money columns to "fix" totals.
- [ ] **Data written after deploy, then a defect is found:** prefer
      fixing forward on a branch + PR + seen-green CI. Restore a
      backup only with the owner's decision, knowing restore
      replaces data written since that backup; take a fresh backup
      of the current state first so nothing is unrecoverable.
- [ ] **Decision points needing the owner:** any restore that
      discards live data, any paid hosting purchase, turning licence
      enforcement on, and continuing past 2027-01-04 if GitHub is
      still rate-limiting. Everything else in this sequence is
      executed as written and reported with evidence.
- [ ] After any rollback: re-check health, role chooser and one
      sign-in per role, and record what was restored, to which
      deployment/database state, and when (PKT).
