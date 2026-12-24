# Backup, Verification & Restore Architecture & Operations Guide

## 1. Overview & Core Philosophy

The School Fee Management System implements a **local-first, cryptographically verified, and restorable backup architecture** designed to ensure school administration never loses financial or student data due to hardware failure, operating system crashes, SQLite corruption, or power loss.

### Core Architectural Invariants
1. **Local-First & Offline-Ready**:
   Primary backups are stored on local persistent storage. An active internet connection or cloud service is **never required** to create, verify, or restore backups.
2. **Zero Coupling to Financial Workflows**:
   Financial transactions (student admissions, monthly fee generation, payment collection, ledger updates, receipts) **never depend on backup success**. If a backup fails or times out, payments remain 100% committed.
3. **Mandatory Verification**:
   No backup is marked `Successful` until it passes file size validation, SHA-256 cryptographic hashing, SQLite `PRAGMA integrity_check`, and core table readability tests.
4. **Safety Backup Before Restore**:
   Every database restore operation automatically creates and verifies a pre-restore safety snapshot of the live database. If post-restore validation fails, the system automatically rolls back.
5. **Multi-Version Retention (Default 30 Backups)**:
   Maintains the latest 30 verified snapshots. Pruning of older backups occurs **only after** a new verified backup is successfully written and confirmed.

---

## 2. System Architecture

```text
                     CORE FINANCIAL SYSTEM
        (Students, Fee Structures, Monthly Fees, Payments, Ledger)
                                │
                                ▼
                       SQLite Live Database
                   (backend/data/school_fees.db)
                                │
                                ▼
                         BackupService
                        /             \
                       ▼               ▼
             LocalStorageProvider    GoogleDriveStorageProvider
                   (Primary)                 (Optional)
                       │                          │
                       ▼                          ▼
              backups/local/*.db          Google Drive Cloud Folder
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

---

## 3. Storage Providers & Abstraction

### 3.1 `BaseStorageProvider` Interface
All storage implementations inherit from the abstract `BaseStorageProvider` class (`backend/app/modules/backup/providers/base.py`), exposing:
* `save_backup(source_db_path, filename)` -> `(success, path_or_id, error)`
* `list_backups()` -> `List[Dict]`
* `delete_backup(file_identifier)` -> `bool`
* `get_backup(file_identifier, target_local_path)` -> `bool`
* `get_storage_info()` -> `Dict`

### 3.2 `LocalStorageProvider`
* **Atomic SQLite Backup**: Uses SQLite's native online backup API (`sqlite3.Connection.backup()`) rather than naive raw file copying, ensuring safe consistent snapshots even while write transactions are active in WAL mode.
* **Storage Path**: Resolves to `backups/local/` (or user-configured directory on local disk).
* **Disk Space Guard**: Validates free storage before initiating backup cycles.

### 3.3 `GoogleDriveStorageProvider` (Optional Cloud Sync)
* **Restricted OAuth Scope**: Operates strictly within the application folder (`School Fee Management Backups`) using `https://www.googleapis.com/auth/drive.file`.
* **Offline Fallback / Simulation Mode**: Built-in mock synchronization for development and desktop environments without attached Google API credentials.
* **Graceful Degradation**: If Google Drive token expires or internet is disconnected, local backups continue seamlessly with status `Local: Successful / Google Drive: Failed`.

---

## 4. Cryptographic Verification Pipeline (`BackupVerifier`)

Before a backup record is marked `Verified`:
1. **Existence & Size**: Checks that the file exists and has size > 0 bytes.
2. **SHA-256 Hashing**: Generates and stores a 64-character hexadecimal SHA-256 checksum.
3. **SQLite Integrity Check**: Executes `PRAGMA integrity_check;` against the backup file and expects `ok`.
4. **Schema Presence**: Confirms presence of critical tables: `students`, `monthly_fees`, `payments`, `system_settings`.
5. **Readability Test Query**: Executes a test `SELECT count(*)` to verify table accessibility.

---

## 5. Retention & Pruning Engine

* **Default Limit**: Keeps the latest 30 successful, verified backups (configurable from 5 to 100 in Settings).
* **Safe Pruning Order**:
  1. A new backup is created.
  2. New backup is cryptographically verified.
  3. Query existing successful backups sorted newest-first.
  4. Only backups beyond the retention limit are deleted from disk.
* **Safety Backups Exemption**: Pre-restore safety snapshots are tagged with `is_safety_backup = True` and preserved separately.

---

## 6. High-Risk Restore Safety Protocol

1. **Step 1 — Pre-Verification**: Verifies the selected backup file on disk prior to making any live changes.
2. **Step 2 — Mandatory Pre-Restore Safety Snapshot**: Automatically creates a safety backup named `safety_backup_pre_restore_<timestamp>.db`.
3. **Step 3 — Connection Disposal & Atomic Restore**: Disposes SQLAlchemy connection pools and applies the backup over the live database using SQLite's online backup engine.
4. **Step 4 — Post-Restore Integrity Verification**: Runs `BackupVerifier` on the newly restored database.
5. **Step 5 — Safe Rollback on Error**: If post-restore checks fail, the system automatically restores the pre-restore safety snapshot with zero data loss.

---

## 7. REST API Reference (`/api/v1/backup`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/backup/status` | Overall health, backup age, storage free space, and warning indicators |
| `GET` | `/api/v1/backup/settings` | Current auto-backup schedule, frequency, retention count, and cloud config |
| `PUT` | `/api/v1/backup/settings` | Update backup settings |
| `POST` | `/api/v1/backup/create` | Trigger immediate verified backup snapshot (`destination`: Local / Google Drive / Both) |
| `GET` | `/api/v1/backup/history` | Paginated archive of backup records with status, size, and SHA-256 hash |
| `POST` | `/api/v1/backup/{id}/restore` | High-risk restore with mandatory safety backup and automatic rollback |
| `POST` | `/api/v1/backup/test` | Non-destructive diagnostic test verifying local and cloud backup pipelines |
| `GET` | `/api/v1/backup/google-drive/status` | Google Drive account connection and sync status |
| `POST` | `/api/v1/backup/google-drive/connect` | Connect a Google account for cloud synchronization |
| `POST` | `/api/v1/backup/google-drive/disconnect` | Disconnect Google Drive cloud synchronization |

---

## 8. Safe Removal or Replacement Guide

### Removing Google Drive Cloud Sync
1. Open **Settings → Backup & Restore**.
2. Click `[ Disconnect Account ]` or toggle off Google Drive.
3. Local backups continue operating with zero disruption.

### Adding a New Storage Provider (e.g. Local Network NAS or USB Drive)
1. Create a new provider class implementing `BaseStorageProvider` in `backend/app/modules/backup/providers/`.
2. Register the provider in `BackupService`.
3. Core database and financial modules remain 100% untouched.
