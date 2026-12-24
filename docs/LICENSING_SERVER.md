# License Server Architecture & Operations Guide

## 1. Overview
The **Remote License Server** is a standalone, provider-owned management and validation service that issues, cryptographically signs, and validates software licenses for customer schools running the School Fee Management desktop application.

---

## 2. Architecture Diagram

```text
               ┌──────────────────────────────────────────────┐
               │         SOFTWARE PROVIDER OPERATORS          │
               └──────────────────────┬───────────────────────┘
                                      │ Protected REST API
                                      │ (Bearer API Key)
                                      ▼
               ┌──────────────────────────────────────────────┐
               │           REMOTE LICENSE SERVER              │
               │            (FastAPI + Ed25519)               │
               │                                              │
               │  • Provider Management (Schools, Licenses)   │
               │  • Ed25519 Asymmetric Digital Signatures    │
               │  • Activation & Device Authorization Logic   │
               │  • Periodic Validation Service               │
               │  • Immutable Security Audit Trail            │
               └──────────────┬───────────────────────────────┘
                              │ PostgreSQL Database
                              ▼
               ┌──────────────────────────────────────────────┐
               │           DATABASE PERSISTENCE               │
               │  • schools (Institutions)                    │
               │  • licenses (Subscriptions & Terms)          │
               │  • activations (Device Bindings)             │
               │  • license_events (Audit Trail)              │
               └──────────────────────────────────────────────┘
```

---

## 3. Database Schema (PostgreSQL)

### `schools` Table
- `id` (SERIAL PRIMARY KEY)
- `school_identifier` (VARCHAR 50, UNIQUE, INDEX) — e.g. `SCH-8F42A1D9`
- `school_name` (VARCHAR 255, NOT NULL)
- `contact_name` (VARCHAR 255)
- `contact_email` (VARCHAR 255)
- `contact_phone` (VARCHAR 100)
- `status` (VARCHAR 50, DEFAULT 'ACTIVE')
- `created_at`, `updated_at` (TIMESTAMP WITH TIME ZONE)

### `licenses` Table
- `id` (SERIAL PRIMARY KEY)
- `license_identifier` (VARCHAR 50, UNIQUE, INDEX) — e.g. `LIC-99F20A1B`
- `license_key` (VARCHAR 100, UNIQUE, INDEX) — e.g. `SFM-89A2-BC44-99D1`
- `school_id` (INTEGER, FK -> `schools.id` ON DELETE CASCADE)
- `product_id` (VARCHAR 100, NOT NULL)
- `plan` (VARCHAR 50, NOT NULL)
- `status` (VARCHAR 50, DEFAULT 'ACTIVE') — `ACTIVE`, `SUSPENDED`, `REVOKED`, `EXPIRED`
- `issued_at`, `expires_at`, `grace_period_until` (TIMESTAMP)
- `max_devices` (INTEGER, DEFAULT 1)
- `key_id` (VARCHAR 50)
- `signed_payload` (TEXT)
- `created_at`, `updated_at` (TIMESTAMP)

### `activations` Table
- `id` (SERIAL PRIMARY KEY)
- `license_id` (INTEGER, FK -> `licenses.id` ON DELETE CASCADE)
- `installation_id` (VARCHAR 100, INDEX)
- `device_identifier` (VARCHAR 255)
- `status` (VARCHAR 50, DEFAULT 'ACTIVE') — `ACTIVE`, `DEACTIVATED`
- `activated_at`, `last_validated_at` (TIMESTAMP)
- `deactivated_at` (TIMESTAMP, NULLABLE)
- `deactivation_reason` (VARCHAR 255, NULLABLE)

### `license_events` Table
- `id` (SERIAL PRIMARY KEY)
- `license_id` (INTEGER, NULLABLE)
- `school_id` (INTEGER, NULLABLE)
- `event_type` (VARCHAR 100, INDEX)
- `installation_id` (VARCHAR 100, NULLABLE)
- `details` (TEXT, JSON metadata)
- `created_at` (TIMESTAMP)

---

## 4. PostgreSQL Backup & Recovery Protocol

The provider PostgreSQL database must be backed up independently of customer school SQLite backups.

### Daily PostgreSQL Dump Script
```bash
#!/bin/bash
BACKUP_DIR="/var/backups/license_server"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
mkdir -p $BACKUP_DIR

# Atomic PostgreSQL database dump
pg_dump -U license_admin -h localhost -F c -b -v -f "$BACKUP_DIR/license_db_$TIMESTAMP.dump" license_db

# Retention: Delete backups older than 90 days
find $BACKUP_DIR -type f -name "*.dump" -mtime +90 -exec rm {} \;
```

### Database Restore Procedure
```bash
pg_restore -U license_admin -h localhost -d license_db -v /var/backups/license_server/license_db_TARGET.dump
```
