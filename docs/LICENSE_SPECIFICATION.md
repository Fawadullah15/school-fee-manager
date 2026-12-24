# Fee Management Software — Canonical License Key Specification

**Specification Version**: 2.0.0  
**Canonical Format**: `XXXX-XXXX-XXXX-XXXX`  
**Character Encoding**: Crockford Base32 (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`)  
**Total Length**: 19 characters (16 Base32 characters + 3 hyphens)  
**Security Model**: 80-bit Payload with 50-bit Asymmetric/HMAC Cryptographic Signature Tag  

---

## 1. Overview & Format

The official license key format used across both the **Activation Key Generator** and the **School Fee Management Software** is:

$$\texttt{XXXX-XXXX-XXXX-XXXX}$$

* Exactly **4 groups** of **4 characters**
* Groups separated by hyphens (`-`)
* Total length including hyphens = **19 characters**
* Case-insensitive input, auto-capitalized to uppercase.

### Example Valid License Keys:
```text
A7K2-M9PQ-4X8B-ZT6R
AKKE-MGEW-M7Z8-3JKY
LK8P-7XQM-2R9A-L6ZT
```

---

## 2. Bitwise Payload & Signature Architecture

The 16 Base32 characters encode an **80-bit binary sequence** ($16 \times 5 = 80\text{ bits}$):

```
┌───────────────────────────────────────┬─────────────────────────────────────────────────────────────┐
│       30-bit Payload (6 Chars)        │              50-bit Cryptographic Tag (10 Chars)            │
├───────────┬──────────────┬────────────┼─────────────────────────────────────────────────────────────┤
│ Type (2b) │ Expiry (14b) │ Serial(14b)│ HMAC-SHA256(Payload, SigningKey)[0:50]                      │
└───────────┴──────────────┴────────────┴─────────────────────────────────────────────────────────────┘
```

### Component Details:
1. **Type (2 bits)**:
   - `00` (`0`): Annual License (1-year subscription)
   - `01` (`1`): Lifetime License (Permanent offline authorization)
   - `10` (`2`): Enterprise License (Multi-campus)
   - `11` (`3`): Trial License (30-day evaluation)
2. **Expiry (14 bits)**:
   - Offset in days from base epoch `2026-01-01` ($0 \text{ to } 16382 \text{ days}$, covering dates through year 2070).
   - `0x3FFF` (`16383`): Designates a permanent **Lifetime** license with no expiration.
3. **Serial Hash (14 bits)**:
   - Truncated hash derived from the unique License ID and registered school name.
4. **Cryptographic Tag (50 bits / 10 Base32 characters)**:
   - Computed from `HMAC-SHA256(payload_str, master_secret)`.
   - Modifying any single character in the key alters the expected tag, causing verification to fail with a false positive probability of $< 1 \text{ in } 10^{15}$.

---

## 3. Mandatory Activation Gate Flow

```mermaid
graph TD
    Start[Software Launch] --> CheckLic[Query /api/v1/licensing/status]
    CheckLic -->|Unactivated / Expired / Invalid| ActModal[License Activation Modal]
    ActModal --> EnterKey[User Enters XXXX-XXXX-XXXX-XXXX]
    EnterKey --> VerifyKey{verify_license_key_19}
    VerifyKey -->|Invalid / Tampered| ErrorFeedback[Show Error: Stay on Modal]
    ErrorFeedback --> EnterKey
    VerifyKey -->|Valid| SaveState[Persist Status: ACTIVE in DB]
    SaveState --> SetupCheck[Query /api/v1/auth/setup-status]
    CheckLic -->|Active & Valid| SetupCheck
    SetupCheck -->|First Launch| AdminSetup[Admin Bootstrap Screen]
    SetupCheck -->|Existing System| LoginScreen[Staff Login Screen]
    AdminSetup --> Dashboard[School Dashboard]
    LoginScreen --> Dashboard
```

---

## 4. Error Handling & Validation Rules

| Case | System Response | User-Facing Message |
| :--- | :--- | :--- |
| **Empty Input** | 400 Bad Request | `"Please enter your license key."` |
| **Invalid Format** | 400 Bad Request | `"Invalid license key format. Expected format: XXXX-XXXX-XXXX-XXXX."` |
| **Invalid Signature / Tampered** | 400 Bad Request | `"The license key is invalid. Please check the key and try again."` |
| **Expired Subscription** | 400 Bad Request | `"This license subscription expired on YYYY-MM-DD."` |
| **Valid Key** | 200 OK | `"License key activated successfully."` |
