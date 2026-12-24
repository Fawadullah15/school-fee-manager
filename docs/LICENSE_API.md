# License Server API Reference Specification

## 1. Client-Facing Endpoints

### 1.1 Activate License
- **Path**: `POST /api/v1/activation/activate`
- **Auth**: None (Public client handshake)
- **Request Body**:
```json
{
  "license_key": "SFM-89A2-BC44-99D1",
  "installation_id": "INST-UUID-4A29-BB01",
  "device_identifier": "a67f81b299e4...",
  "product_id": "SCHOOL-FEE-MANAGER-DESKTOP"
}
```
- **Success Response (200 OK)**:
```json
{
  "success": true,
  "status": "ACTIVE",
  "message": "License activated and bound to this device successfully.",
  "license_identifier": "LIC-8F42A1D9",
  "school_identifier": "SCH-77E091BA",
  "plan": "Standard Annual",
  "expires_at": "2027-08-16T18:00:00Z",
  "grace_period_until": "2027-08-30T18:00:00Z",
  "key_id": "ed25519-v1",
  "signed_license": "{\"payload\":{...},\"signature\":\"...\"}"
}
```
- **Rejection Codes**:
  - `INVALID_LICENSE`: License key does not exist.
  - `INVALID_PRODUCT`: License key was issued for another product.
  - `LICENSE_REVOKED`: License has been terminated.
  - `LICENSE_SUSPENDED`: License is under administrative hold.
  - `LICENSE_EXPIRED`: Grace period elapsed.
  - `DEVICE_NOT_AUTHORIZED`: Active devices limit reached (`max_devices`).

---

### 1.2 Validate License
- **Path**: `POST /api/v1/validation/validate`
- **Auth**: None (Periodic client validation)
- **Request Body**:
```json
{
  "license_key": "SFM-89A2-BC44-99D1",
  "installation_id": "INST-UUID-4A29-BB01",
  "device_identifier": "a67f81b299e4...",
  "product_id": "SCHOOL-FEE-MANAGER-DESKTOP"
}
```
- **Response (200 OK)**:
```json
{
  "status": "ACTIVE",
  "is_valid": true,
  "license_identifier": "LIC-8F42A1D9",
  "school_identifier": "SCH-77E091BA",
  "plan": "Standard Annual",
  "expires_at": "2027-08-16T18:00:00Z",
  "grace_period_until": "2027-08-30T18:00:00Z",
  "validation_timestamp": "2026-08-16T18:20:00Z",
  "key_id": "ed25519-v1",
  "signed_license": "{\"payload\":{...},\"signature\":\"...\"}",
  "message": "License validated successfully."
}
```

---

## 2. Provider Management Endpoints (Requires `X-API-Key`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/provider/schools` | Register a new customer school record. |
| `GET` | `/api/v1/provider/schools` | List registered customer schools. |
| `GET` | `/api/v1/provider/schools/{id}` | Get school profile. |
| `POST` | `/api/v1/provider/licenses` | Issue a new signed license key. |
| `GET` | `/api/v1/provider/licenses` | List issued licenses. |
| `POST` | `/api/v1/provider/licenses/{id}/renew` | Extend subscription expiration and re-sign. |
| `POST` | `/api/v1/provider/licenses/{id}/suspend` | Place administrative suspension. |
| `POST` | `/api/v1/provider/licenses/{id}/reactivate` | Lift suspension. |
| `POST` | `/api/v1/provider/licenses/{id}/revoke` | Permanently terminate license. |
| `GET` | `/api/v1/provider/activations` | List active and historical device bindings. |
| `POST` | `/api/v1/provider/activations/{id}/deactivate` | Deactivate machine binding for hardware replacement. |
| `GET` | `/api/v1/provider/public-key` | Retrieve provider Ed25519 public verification key. |
| `GET` | `/api/v1/provider/events` | Inspect immutable audit log stream. |
