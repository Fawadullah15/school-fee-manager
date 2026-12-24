# Quantum AI Key Management Protocol

## 1. Cryptographic System Architecture

* **Signature Scheme:** Ed25519 (Asymmetric EdDSA over Curve25519 with SHA-512)
* **Payload Serialization:** Canonical Deterministic UTF-8 JSON
* **Authority Model:**
  * **Private Signing Key:** Held strictly in private custody by authorized Quantum AI operations staff. Never deployed to client machines, never bundled into the school software executable, and never committed to version control.
  * **Public Verification Key:** Embedded in the School Fee Management System desktop application for offline signature validation.

---

## 2. Key Identification and Key IDs

* **Current Active Key ID:** `ed25519-v1`
* **Public Key Identifier:**
  ```text
  MCowBQYDK2VwAyEAapzkpIzr9YrSJk2d0rjdfsB5yJu04dO4Wq7+bBUa5aY=
  ```

---

## 3. Storage and Access Rules

1. **Storage Location:**
   * In development/tooling: `tools/keygen/keys/production_private_key.pem` (enforced via `.gitignore`).
   * In production CI/CD or internal generator systems: Injected via secure environment secret `QUANTUM_AI_SIGNING_KEY_PEM` or an encrypted hardware security token (HSM / YubiKey).
2. **Access Control:**
   * Only authorized Quantum AI licensing administrators are permitted access to the private signing key.
   * School administrators and end users receive only the signed `.lic` output files.

---

## 4. Backup & Disaster Recovery Protocol

1. **Encrypted Offline Backup:**
   * The production private key must be backed up to two physically separated, encrypted USB storage media (AES-256 encrypted using VeraCrypt or hardware-encrypted drive).
   * Stored in fire-rated secure physical safes.
2. **Loss of Private Key Scenario:**
   * If the active private signing key is permanently lost, previously issued licenses remain valid and verifiable by installed desktop clients until their normal expiration.
   * However, new licenses cannot be issued under `ed25519-v1`. A new key pair (`ed25519-v2`) must be minted, and an application update shipped to clients adding the new public key.

---

## 5. Key Compromise and Rotation Protocol

1. **Compromise Response:**
   * If the private key is ever suspected of being leaked or compromised:
     1. Immediately revoke the compromised key ID in internal operations.
     2. Mint a new Ed25519 key pair with key ID `ed25519-v2`.
     3. Issue a software update to the desktop application updating `DEFAULT_PUBLIC_KEY_PEM` or adding `ed25519-v2` to trusted keys.
     4. Re-issue valid customer licenses under `ed25519-v2`.
2. **Scheduled Key Rotation:**
   * For standard maintenance rotations, the desktop application's `LicenseVerifier` can accept a mapping of active key IDs to public keys, allowing graceful multi-year transition periods.
