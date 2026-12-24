# Staff Access Control & Institutional Settings Architecture (Phase 13)

This document provides a comprehensive overview of the **Settings & Staff Access Control System** designed for the single-school offline-first Fee Management desktop application.

---

## 1. Core Principles

```text
                               ┌────────────────────────────────┐
                               │     Single School Platform     │
                               │                                │
                               │  - 1 Installation = 1 School   │
                               │  - 1 SQLite DB = 1 School      │
                               │  - Local PBKDF2 PIN Auth       │
                               │  - RBAC Backend Guarding       │
                               │  - Append-Only Audit Trail     │
                               └────────────────────────────────┘
```

1. **Local-First & Single-School Scope**: Eliminates cloud SSO, multi-tenant overhead, and enterprise Active Directory/LDAP complexity while providing secure local staff authentication.
2. **Centralized School Metadata**: Single source of truth stored in `system_settings` (`school_profile`) that supplies institutional branding, official logo, receipt headers, and currency across all application modules.
3. **Backend-Enforced Authorization**: High-risk financial adjustments, staff management, and database restoration are strictly guarded at the FastAPI route level via dependency injection.
4. **Data Safety Invariant**: Phase 12 Local-First Backup, Verification & Restore engine captures all staff users, school profiles, and audit records seamlessly without schema modifications or data duplication.

---

## 2. Settings Architecture

The Settings module is structured into dedicated administrative hubs:

```text
Settings
├── /settings/profile       # Institutional Metadata, Logo Upload & Receipt Branding
├── /settings/appearance    # Theme Customization & Brand Colors (Phase 2)
├── /settings/users         # Staff Accounts, Role Assignments & PIN Resets
├── /settings/security      # Session Inactivity Timeout & Failed Login Policies
├── /settings/backup        # Local-First Backups, SHA-256 Checksums & Restore (Phase 12)
└── /settings/audit         # Append-Only Immutable Activity & Security Logs
```

---

## 3. Role-Based Access Control (RBAC)

The application defines 3 role tiers:

| Feature / Operation | Administrator | Cashier | Viewer |
| :--- | :---: | :---: | :---: |
| **Search & View Students** | ✅ YES | ✅ YES | ✅ YES |
| **View Fee Structures & Vouchers** | ✅ YES | ✅ YES | ✅ YES |
| **Collect Payments & Issue Receipts** | ✅ YES | ✅ YES | ❌ NO |
| **Reverse Payment Record** | ✅ YES | ❌ NO | ❌ NO |
| **Generate Monthly Fee Batches** | ✅ YES | ❌ NO | ❌ NO |
| **Modify Class Fee Structures / Heads** | ✅ YES | ❌ NO | ❌ NO |
| **Manage Staff Accounts & PINs** | ✅ YES | ❌ NO | ❌ NO |
| **Update School Profile & Logo** | ✅ YES | ❌ NO | ❌ NO |
| **Modify Security & Timeout Settings** | ✅ YES | ❌ NO | ❌ NO |
| **Database Restore (High-Risk)** | ✅ YES | ❌ NO | ❌ NO |
| **View Audit Trail Logs** | ✅ YES | ❌ NO | ❌ NO |
| **View Financial & Collection Reports** | ✅ YES | ✅ YES | ✅ YES |

---

## 4. PIN Authentication & Security Mechanisms

### 4.1 PBKDF2 Cryptographic Hashing
- Staff PINs (minimum 4 numeric digits) are hashed using `hashlib.pbkdf2_hmac` with **100,000 SHA-256 iterations** and a 16-byte cryptographically secure random salt (`secrets.token_hex(16)`).
- Storage format: `pbkdf2_sha256$100000$<salt>$<hash>`.
- Plaintext PINs and raw hashes are never exposed in API responses or application logs.

### 4.2 Brute-Force Protection & Account Lockout
- Tracks failed login attempts per account.
- Upon 5 consecutive failed attempts, the account is temporarily locked for **5 minutes**.
- Generic response: `"Incorrect username or PIN."` is returned on all failures to prevent username enumeration.

### 4.3 Session Inactivity Auto-Logout
- Client activity monitor tracks mouse movement, keystrokes, and clicks.
- If idle time exceeds the configured threshold (default **15 minutes**; options: 5m, 15m, 30m, 60m, Never), the session token is invalidated, clearing active credentials from memory.

---

## 5. Append-Only Audit Trail

Records every security and administrative action in the `audit_logs` table:

```sql
CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    username VARCHAR(50) NOT NULL,
    action VARCHAR(100) NOT NULL,
    module VARCHAR(50) NOT NULL,
    details TEXT,
    status VARCHAR(30) NOT NULL,
    ip_address VARCHAR(50),
    created_at DATETIME NOT NULL
);
```

### Audited Event Types:
- **Authentication**: `BOOTSTRAP_ADMIN_CREATED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_LOCKED_ATTEMPT`, `LOGOUT`.
- **Staff Operations**: `USER_CREATED`, `USER_UPDATED`, `PIN_RESET`.
- **Financial Operations**: `PAYMENT_COLLECTED`, `PAYMENT_REVERSED`, `FEE_GENERATION_EXECUTED`.
- **System Operations**: `PROFILE_UPDATED`, `LOGO_UPLOADED`, `LOGO_REMOVED`, `SECURITY_SETTINGS_UPDATED`, `BACKUP_CREATED`, `RESTORE_EXECUTED`.

> [!NOTE]
> Audit log writing is decoupled using defensive try/except blocks so an audit writing failure never corrupts or aborts a financial payment transaction.

---

## 6. Integration with Receipts & Phase 12 Backup

1. **Printable Receipts & Reports**:
   - `ReceiptService` and financial reports read school metadata (`school_name`, `address`, `phone`, `logo_data`, `receipt_header`, `receipt_footer`, `currency`) directly from the centralized `SchoolProfileService`.
2. **Phase 12 Backup Verification**:
   - When a backup snapshot is created, all tables (`users`, `audit_logs`, `system_settings`, `students`, `payments`) are atomically copied via `sqlite3.Connection.backup()`.
   - Restoring a backup snapshot restores users and institutional settings with 100% fidelity.
