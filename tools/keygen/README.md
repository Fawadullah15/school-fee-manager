# Fee Management — Activation Key Generator

A standalone desktop application for software administrators to issue and manage cryptographically signed activation keys for the **School Fee Management Software**.

---

## 1. Application Overview

* **Algorithm**: Ed25519 asymmetric public-key digital signatures (RFC 8032).
* **Format**: Versioned compact license string:
  $$\texttt{FMS-LICENSE-V1}.\langle\text{Base64URL(Payload)}\rangle.\langle\text{Base64URL(Signature)}\rangle$$
* **Private Key Security**: The private signing key (`ed25519_private.pem`) is generated on the owner's machine and stored securely in `%APPDATA%\SchoolFeeManagerKeyGen\keys\`. It is **never** bundled or distributed with the client software.
* **Public Key Verification**: The main Fee Management software requires only the matching public key to verify genuine licenses.

---

## 2. Directory Structure

```
tools/keygen/
├── core/
│   ├── crypto.py         # Ed25519 signing, canonical JSON, and verification logic
│   └── storage.py        # SQLite history log of issued licenses
├── gui/
│   └── app.py            # Modern multi-tab desktop UI (Generate, History, Keys)
├── tests/
│   └── test_keygen.py    # Automated test suite (Signing, Tampering, Isolation)
├── build_keygen.py       # Standalone PyInstaller compilation script
├── main.py               # Application entry point (GUI + CLI)
└── README.md
```

---

## 3. How to Launch & Generate Keys

### A. Run via Standalone Executable
Double-click the compiled standalone executable:
```
release/KeyGenerator/Fee-Management-Key-Generator.exe
```

### B. Run from Source (Python)
```bash
python tools/keygen/main.py
```

### C. Run via Command-Line Interface (CLI)
```bash
# Generate an Annual license
python tools/keygen/main.py --school "ABC Grammar School" --id "FMS-2026-000101" --type Annual

# Generate a Lifetime license
python tools/keygen/main.py --school "Beaconhouse Campus" --id "FMS-2026-000102" --type Lifetime

# Export Public Key PEM
python tools/keygen/main.py --export-public-key
```

---

## 4. Key Generator Features

1. **Generate Activation Key Tab**:
   - Fields for School Name, License ID, Issue Date, Expiration Date, License Type (Annual, Lifetime, Enterprise, Trial), Max Devices, and Notes.
   - 1-Click **Auto ID** generation (`FMS-YYYY-XXXXXX`).
   - 1-Click **Copy Key to Clipboard**.
2. **Issued Licenses Tab**:
   - Searchable table of previously generated licenses with full details and re-copy capabilities.
3. **Key Management Tab**:
   - Status indicators for active Ed25519 key pair.
   - **Export Public Key PEM** button (exports the verification key for the main software).
   - **Copy Public Key (Base64)** button.
   - **Generate New Key Pair** button (with safety confirmation dialog).

---

## 5. Automated Tests

Run the test suite with:
```bash
pytest tools/keygen/tests/test_keygen.py -v
```
Verifies:
* Valid Annual and Lifetime license signature verification.
* Tampered payload rejection.
* Tampered signature rejection.
* Expired date logic.
* Duplicate License ID tracking.
* Private key isolation from the main software repository.
