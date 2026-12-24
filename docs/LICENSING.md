## 1. Overview & Objectives

The Licensing System integrates an isolated, local-first licensing verification engine for the School Fee Management Desktop Application connected to the provider's Remote License Server.

Its primary commercial purpose is to **prevent unauthorized software cloning**:
An authorized school must not be able to simply duplicate the packaged installation folder or SQLite database onto another computer or another school without explicit licensing validation and device authorization.

---

## 2. Integrated Architecture (Phase 15C)

```text
               ┌─────────────────────────────────┐
               │     Remote License Server       │
               │  (FastAPI + PostgreSQL Backend) │
               │  • Issues & signs with Ed25519  │
               │  • Tracks activations & devices │
               │  • Authoritative state authority│
               └────────────────┬────────────────┘
                                │ HTTPS Handshake
                                │
               ┌────────────────▼────────────────┐
               │    School Desktop Application   │
               │                                 │
               │  ┌───────────────────────────┐  │
               │  │ Next.js Frontend (React)  │  │
               │  │ • LicenseActivationModal  │  │
               │  │ • LicenseSettingsCard     │  │
               │  └─────────────┬─────────────┘  │
               │                │ JSON API       │
               │  ┌─────────────▼─────────────┐  │
               │  │ FastAPI Local Backend     │  │
               │  │ • LicensingService        │  │
               │  │ • Ed25519 Public Verifier │  │
               │  │ • SQLite Cached Verified  │  │
               │  │ • Device Hardware Binding │  │
               │  └───────────────────────────┘  │
               └─────────────────────────────────┘
```

### Critical Boundaries
1. **Isolation from Business Logic**: The licensing layer is completely separate from students, fees, vouchers, payments, ledger records, backup services, and SMS modules.
2. **Non-Destructive Invariant**: An expired, revoked, or unactivated license **never** alters, truncates, or deletes student financial data or SQLite backups.
3. **No Secrets in Client**: The desktop application **never** stores private signing keys, payment provider master secrets, or administrative backend credentials.
4. **Offline Grace Periods**: The desktop application functions locally without requiring an active internet connection for individual daily operations (payments, receipts, searches).

---

## 3. Installation Identity & Device Binding

To prevent simple file copy attacks, every installation combines three independent identifiers:

| Identifier | Source | Purpose |
|---|---|---|
| **School Identifier (`school_identifier`)** | Generated randomly (`SCH-XXXXXX`) upon first setup | Unique customer institutional ID. |
| **Installation ID (`installation_id`)** | Cryptographic UUID v4 generated on install | Identifies the physical installation instance. |
| **Device Fingerprint (`device_fingerprint`)** | SHA-256 hash of hardware parameters (CPU, system UUID, network node, platform architecture) | Binds the installation to the authorized machine. |

### Device Replacement Protocol
If a school's computer fails or is upgraded:
1. The school administrator contacts support.
2. The license provider deactivates the previous device registration on the License Server.
3. The school enters their license key on the new computer; the License Server binds the new hardware fingerprint.

---

## 4. Licensing State Lifecycle

```text
                      ┌───────────────┐
                      │  UNACTIVATED  │
                      └───────┬───────┘
                              │ Activation (Key + Device Binding)
                              ▼
                      ┌───────────────┐
                      │    ACTIVE     │◄─────────────────┐
                      └───────┬───────┘                  │
                              │ Expiry Date Reached      │
                              ▼                          │
                      ┌───────────────┐                  │
                      │ GRACE_PERIOD  │ (14-day window)  │
                      └───────┬───────┘                  │
                              │ Grace Elapsed            │
                              ▼                          │ Renewal
                      ┌───────────────┐                  │
                      │    EXPIRED    │──────────────────┘
                      └───────────────┘
                              │
               ┌──────────────┼──────────────┐
               ▼                             ▼
       ┌───────────────┐             ┌─────────────────┐
       │    REVOKED    │             │ DEVICE_MISMATCH │
       └───────────────┘             └─────────────────┘
```

### State Descriptions
- `UNACTIVATED`: New installation or wiped activation.
- `ACTIVE`: Valid cryptographically signed license matching the local device fingerprint.
- `GRACE_PERIOD`: Subscription term elapsed; temporary offline grace period active to prevent disruption.
- `EXPIRED`: Grace period elapsed; requires renewal.
- `REVOKED`: Manually invalidated by software provider (e.g. refund, chargeback, breach).
- `DEVICE_MISMATCH`: The license key is valid on the server but already registered to another machine.
- `VALIDATION_REQUIRED`: Connectivity needed to complete pending periodic integrity check.
- `VALIDATION_FAILED`: Tampered local cryptographic signature or payload corruption.

---

## 5. Security & Safe Failure Design

1. **User-Friendly Error Handling**: Raw stack traces, cryptographic errors, and internal server URLs are never presented to school staff.
2. **Development Non-Blocking Mode**: In Phase 15A, feature gates remain non-blocking (`is_feature_allowed()` returns `True`) so ongoing development and testing can proceed smoothly.
3. **Role-Based Access Control**:
   - Only `Administrator` users can view the installation identity, run diagnostics, or activate/deactivate keys.
   - `Cashier` and `Viewer` accounts can only access operational fee workflows.

---

## 6. Verification & Test Coverage

The licensing foundation is validated with automated tests in `backend/tests/test_licensing_foundation.py`:
- `test_license_bootstrap_creation`: Asserts automatic initialization of school and installation IDs.
- `test_license_activation_flow`: Validates activation handshake, signature generation, and `ACTIVE` transition.
- `test_license_device_mismatch_rejection`: Asserts controlled rejection when a key is already bound to another machine.
- `test_license_deactivation`: Asserts cleanup and return to `UNACTIVATED` state.
- `test_licensing_endpoint_security_and_diagnostics`: Validates administrative endpoints and diagnostic payloads.
