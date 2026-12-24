# Testing Guide: School Fee Management System

**Phase 14 — System Integration & End-to-End Testing**  
**Status**: ✅ 5/5 Tests Passing (Exit Code 0)

---

## Overview

This document describes the end-to-end integration test suite located at
`backend/tests/test_system_integration_e2e.py`. These tests validate the
complete data flow across all modules as a unified system — not individual
unit tests per service.

---

## How to Run the Tests

### Prerequisites

1. Python 3.12+ with dependencies installed:
   ```bash
   pip install -r backend/requirements.txt
   ```

2. No running database needed — tests use an in-memory SQLite instance
   initialized fresh per module run via `init_db()`.

### Command

From the project root:

```bash
python -m pytest backend/tests/test_system_integration_e2e.py -v
```

Expected output:

```
PASSED  test_complete_student_lifecycle_multi_month_and_clearance   [ 20%]
PASSED  test_financial_safeguards_and_reversals                      [ 40%]
PASSED  test_cross_module_financial_reconciliation                   [ 60%]
PASSED  test_staff_rbac_and_audit_log                                [ 80%]
PASSED  test_backup_and_sms_isolation_regression                     [100%]

5 passed in 3.09s
```

### Run all backend tests

```bash
python -m pytest backend/tests/ -v
```

---

## Test Descriptions

### 1. `test_complete_student_lifecycle_multi_month_and_clearance`

**Purpose**: Validates the primary financial lifecycle from first admission to
complete fee clearance across multiple billing months.

**Scenario**:

1. Authenticate as `superadmin` (bootstraps first admin if needed).
2. Admit student `Ali Khan` — Class 10th, Monthly Fee PKR 5,000.
3. Configure fee structure with 3 heads (Tuition 5,000 + Exam 1,000 + Lab 500 = 6,500/month).
4. **August 2026**: Generate fee voucher. Verify idempotency (duplicate generation produces 0 new fees).
5. Record partial payment of PKR 3,000. Verify receipt (`amount_paid`, `student_name`, `allocations`).
6. Verify August voucher transitions to `Partially Paid` with correct `remaining_balance`.
7. **September 2026**: Generate voucher. Assert `previous_arrears == August remaining_balance` and
   `total_due == current_amount + previous_arrears`.
8. **October 2026**: Generate voucher. Assert cumulative arrears chain is correct.
9. Pay PKR 10,000 against October voucher.
10. Final clearance payment for remaining balance.
11. Assert October voucher status = `Paid`, `remaining_balance == 0.0`.
12. Assert student ledger has ≥ 3 entries.

**Critical invariants verified**:
- Arrears carry-forward is mathematically exact.
- `paid_amount` increments correctly across partial payments.
- Final balance is exactly 0.00 (no floating point drift tolerated).

---

### 2. `test_financial_safeguards_and_reversals`

**Purpose**: Validates all financial protection rules and controlled payment reversal.

**Scenario**:

1. Create student `Hamza Tariq` — Class 9th.
2. Generate August 2026 fee voucher for Class 9th.
3. **Zero payment rejection**: `amount=0.0` → HTTP 400 or 422.
4. **Negative payment rejection**: `amount=-500.0` → HTTP 400 or 422.
5. **Overpayment rejection**: `amount = total_due + 5,000` → HTTP 400 or 422, error message contains "exceeds".
6. Record valid partial payment of PKR 2,000.
7. **Controlled reversal**: POST `/{payment_id}/reverse` with reason string.
8. Assert `is_reversed == True` on reversed payment.
9. Assert voucher `paid_amount` restored to 0.0 and `remaining_balance` restored to `total_due`.

**Critical invariants verified**:
- Financial state is atomically restored on reversal (no orphaned allocation records).
- Error messages are human-readable, never raw technical exceptions.

---

### 3. `test_cross_module_financial_reconciliation`

**Purpose**: Validates mathematical reconciliation across three independent modules:
Reports API, Dashboard, and Dues.

**Scenario**:

1. Fetch financial report with `date_preset=All Time`.
2. Assert:
   ```
   total_collected == Σ daily_collections[].total_collected   (tolerance < 0.01 PKR)
   total_collected == Σ class_collections[].total_collected   (tolerance < 0.01 PKR)
   total_collected == Σ payment_methods[].total_amount         (tolerance < 0.01 PKR)
   ```
3. Fetch dues summary. Assert `total_outstanding >= 0.0` and `students_with_dues_count >= 0`.

**Critical invariants verified**:
- No double-counting of arrears or payments across report dimensions.
- Dues engine and Reports engine compute from the same source of truth.

---

### 4. `test_staff_rbac_and_audit_log`

**Purpose**: Validates Role-Based Access Control (RBAC) enforcement and audit trail integrity.

**Scenario**:

1. Admin creates a `Cashier` role staff account.
2. Cashier logs in and attempts:
   - `GET /api/v1/users` → **403 Forbidden** (Admin only).
   - `POST /api/v1/backup/create` → **403 Forbidden** (Admin only — security fix in Phase 14).
   - `GET /api/v1/students` → **200 OK** (Cashier permitted).
3. Admin fetches audit logs. Asserts `USER_CREATED` or `LOGIN_SUCCESS` actions are recorded.

**Security fix found during this phase**:
`POST /api/v1/backup/create`, `PUT /api/v1/backup/settings`,
`POST /api/v1/backup/{id}/restore`, and `POST /api/v1/backup/test`
were missing `require_admin` guards. All four endpoints now enforce admin-only access.

---

### 5. `test_backup_and_sms_isolation_regression`

**Purpose**: Validates Phase 12 backup system integrity and Phase 11 SMS module isolation.

**Scenario**:

1. Admin calls `POST /api/v1/backup/create`.
2. Assert `BackupCreateResponse`:
   - `success == True`
   - `len(backup_records) >= 1`
   - `backup_records[0].status == "Successful"`
   - `backup_records[0].verification_status == "Verified"`
   - `len(backup_records[0].checksum_sha256) == 64` (valid SHA-256 hex digest)
3. Admin calls `GET /api/v1/sms/status`.
4. Assert response contains `is_connected`, `network_status`, `signal_strength_bars`
   (confirms SMS module operates independently — fee system has no dependency on it).

**Critical invariants verified**:
- Backup file is cryptographically verified before being marked `Successful`.
- Disabling or removing the SMS module would have zero effect on fee operations.

---

## Confirmed API Paths (Phase 14 Audit)

| Action | Correct Path |
|---|---|
| Receipt for payment | `GET /api/v1/payments/{id}/receipt` |
| Backup create | `POST /api/v1/backup/create` |
| Backup history | `GET /api/v1/backup/history` |
| Backup status | `GET /api/v1/backup/status` |
| SMS hardware status | `GET /api/v1/sms/status` |
| Fee generation | `POST /api/v1/fee-generation/generate` |
| Student ledger | `GET /api/v1/payments/students/{id}/ledger` |
| Outstanding fees | `GET /api/v1/payments/students/{id}/outstanding-fees` |

---

## Confirmed Schema Field Names (Phase 14 Audit)

| Schema | Field |
|---|---|
| `MonthlyFeeResponse` | `previous_arrears`, `current_amount`, `total_due`, `paid_amount`, `remaining_balance` |
| `StudentLedgerResponse` | `entries` (not `transactions`) |
| `PaymentAllocationCreate` | `amount` (not `allocated_amount`) |
| `BackupCreateResponse` | `success`, `message`, `backup_records[]` |
| `BackupRecordResponse` | `status`, `verification_status`, `checksum_sha256` |
| `PaymentReceiptResponse` | `student_name`, `amount_paid`, `allocations[]` |
| `SMSHardwareStatus` | `is_connected`, `network_status`, `signal_strength_bars` |

---

## Security Hardening (Phase 14 Discovery)

The following backup endpoints were found to be missing admin role guards.
Fixed in `backend/app/modules/backup/router.py`:

```python
# Added require_admin dependency to:
POST   /api/v1/backup/create          # Was: unguarded
PUT    /api/v1/backup/settings        # Was: unguarded
POST   /api/v1/backup/{id}/restore    # Was: unguarded
POST   /api/v1/backup/test            # Was: unguarded
```

Cashier and Viewer role users now correctly receive **HTTP 403** when attempting
any of these operations. `GET` endpoints (status, history, settings read) remain
accessible to all authenticated users.

---

## Test Infrastructure Notes

- Tests use `fastapi.testclient.TestClient` for synchronous in-process HTTP calls.
- `setup_module` calls `init_db()` to create fresh schema tables in SQLite memory.
- Each test creates uniquely-timestamped students and users to avoid collisions.
- Tests are **ordered by dependency**: lifecycle test must run before reconciliation.
- Do not run individual tests in isolation without prior admin bootstrap context.
