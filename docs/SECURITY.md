# Security & Cryptographic Key Management Guide

## 1. Asymmetric Cryptography (Ed25519)

The Licensing System uses **Ed25519 (Edwards-curve Digital Signature Algorithm)** to achieve high performance, small signature footprints (64 bytes), and collision resistance.

```text
┌────────────────────────────────────────────────────────┐
│                     PRIVATE KEY                        │
│  • Exists ONLY on Remote License Server                │
│  • Used exclusively to sign license payloads           │
│  • NEVER deployed to client desktop or public bundles  │
└───────────────────────────┬────────────────────────────┘
                            │ Digital Signature
                            ▼
┌────────────────────────────────────────────────────────┐
│                 SIGNED LICENSE PAYLOAD                 │
│  • Canonical JSON representation                       │
│  • Base64 URL-safe digital signature                   │
└───────────────────────────┬────────────────────────────┘
                            │ Public Verification
                            ▼
┌────────────────────────────────────────────────────────┐
│                      PUBLIC KEY                        │
│  • Distributed with desktop application                │
│  • Verifies authenticity and detects tampering         │
└────────────────────────────────────────────────────────┘
```

---

## 2. Key Rotation & Versioning

- Every issued license includes a `key_id` tag (e.g. `ed25519-v1`).
- When rotating keys:
  1. The server loads the new private key version (e.g. `ed25519-v2`).
  2. The desktop client maintains a registry of trusted provider public keys.
  3. Existing licenses with `ed25519-v1` remain verifiable until renewed or re-signed.

---

## 3. Threat Mitigation & Defensive Architecture

| Threat | Mitigation |
|---|---|
| **Software Cloning / Copying** | Installation ID + deterministic SHA-256 hardware device fingerprint binding with `max_devices` enforcement. |
| **Payload Tampering** | Asymmetric Ed25519 signature fails immediately if any byte of the license data is altered. |
| **Replay Attacks** | License payload contains mandatory expiration date (`expires_at`) and validation timestamps. |
| **Information Disclosure** | Private keys and internal database errors are never returned over API endpoints. Controlled error codes are used. |
| **Provider API Abuse** | Provider endpoints require secret `X-API-Key` or Bearer token authentication. |
