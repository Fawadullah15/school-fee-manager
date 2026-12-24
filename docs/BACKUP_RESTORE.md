# Backup & Restore — School Fee Manager

Zero-budget guidance. No new signups, no paid plans, no card anywhere.

## What exists today

- **Download backup** (Settings → Backup, Administrator only, or
  `GET /api/v1/backup/export`): one JSON file containing every school table
  (students, fees, payments, expenses, settings, audit log, …).
  Secrets are never included: staff PIN hashes, licence keys and TOTP
  secrets are redacted, so a leaked backup file cannot be used to sign in.
- **Restore backup** (`POST /api/v1/backup/restore-json`, Administrator
  only): replaces school data from a downloaded JSON bundle.
  Staff user accounts and licence state are **never** restored — the
  accounts on the current installation keep working with their current
  PINs. A restore runs as a single transaction: if anything in the file
  is damaged, everything rolls back and existing data is untouched.

## Restore drill (practise before you need it)

Do this once now, and again after any big change, so a real emergency is
not the first attempt:

1. Sign in as Administrator and download a fresh backup
   (Settings → Backup). Keep the file somewhere safe (USB drive + one
   copy in a free cloud drive you already use).
2. **Dry run first.** Send the bundle with `dry_run: true` and
   `confirm: "RESTORE"`:
   `POST /api/v1/backup/restore-json`
   with body `{"bundle": <file contents>, "confirm": "RESTORE", "dry_run": true}`.
   Check the returned per-table record counts look right (students,
   payments, monthly_fees). Nothing is changed by a dry run.
3. Only when the counts are correct, repeat with `dry_run: false`.
   The response reports restored counts per table; an entry is written
   to the Activity Log (`BACKUP_RESTORED_JSON`).
4. Spot-check in the app: student count, one recent payment/receipt,
   current month dues. Sign-in PINs are unchanged (users are not restored).

If the file is not a School Fee Manager `json-bundle-v1` backup, or the
confirmation word is missing, the restore is refused before touching data.

## Free automatic-backup routine (no signups)

There is no paid backup service in this setup, so make the free routine
boring and regular:

- **Weekly download reminder:** every Friday (or the school's last working
  day), the Administrator downloads the JSON backup and saves it with the
  date in the filename. Keep at least the last 4 weekly copies; delete
  older ones only after the newest opens correctly (dry-run counts).
- **Two places:** one copy on the school computer/USB, one copy in a free
  cloud drive account the school already has. A backup that only exists
  on the same disk as the database is not a backup.
- **Before big operations** (bulk import, class graduation, year-end):
  download a backup first, labelled with the operation.
- **Cloud database (Neon free tier):** Neon offers branch-based
  point-in-time restore, but on the free plan the history window is short
  and the exact limits change over time — check the current limits in the
  Neon console and do not treat it as your only backup. It is a safety
  net for "oops, just now", not a substitute for the weekly download.
  Creating a Neon branch before a risky operation is free and takes a
  minute; delete old branches so you stay inside free-tier limits.
- **Desktop/SQLite installs:** the same JSON download works; additionally
  copy the `school_fees.db` file while the app is closed if you want a
  file-level copy.

## Honest limits

- Restore replaces the tables present in the bundle. Tables missing from
  an old bundle are left as they are on the current installation.
- Because PIN hashes are redacted, a backup cannot recreate staff
  accounts on a brand-new installation — create the Administrator again
  on first launch, then restore the school data.
- A backup is only as recent as the last download. The weekly habit is
  the real protection; the restore button is just the way back.
