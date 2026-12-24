# Isolated SMS Notifications Module (GSM/LTE Ready)

## 1. Overview

The SMS module is a **completely optional, isolated, plug-and-play component** designed to dispatch SMS notifications (payment receipts, fee reminders, and overdue alerts) directly via a locally connected GSM/LTE hardware modem (USB serial dongle or RS232 modem).

### Key Highlights
- **Zero SaaS Dependencies**: Operates 100% locally and offline via GSM SIM card. No recurring subscriptions, cloud APIs, or third-party web services required.
- **Core System Independence**: The core financial accounting system (`StudentService`, `PaymentService`, `FeeGenerationService`, `LedgerService`, `ReportsService`) **never depends on SMS**.
- **Financial Safety**: If the GSM modem fails, disconnects, has zero SIM balance, or encounters serial timeouts, **financial transactions remain 100% saved and intact**.

---

## 2. Module Architecture

```text
┌──────────────────────────────────────────────────────┐
│                  Core Fee System                     │
│  (Students, Fees, Payments, Ledger, Reports)         │
└──────────────────────────┬───────────────────────────┘
                           │ Optional Decoupled Event
                           ▼
┌──────────────────────────────────────────────────────┐
│                    SMS Module                        │
│  ├── router.py         (/api/v1/sms)                 │
│  ├── service.py        (Orchestrator & deduplication)│
│  ├── queue.py          (Async background worker)     │
│  ├── templates.py      (Placeholder rendering)       │
│  ├── models.py         (sms_messages, sms_templates) │
│  └── adapters/                                       │
│        ├── base.py     (Abstract BaseSMSAdapter)     │
│        └── gsm.py      (GSM/LTE AT Command Adapter)  │
└──────────────────────────┬───────────────────────────┘
                           │ Serial (COM Port)
                           ▼
┌──────────────────────────────────────────────────────┐
│           Hardware GSM / LTE Modem (SIM)             │
└──────────────────────────────────────────────────────┘
```

---

## 3. How to Disable SMS

The module includes a Master Switch accessible via UI at `/sms` or API:
```bash
PUT /api/v1/sms/settings
{ "is_enabled": false }
```
When disabled, no messages are sent, no background workers poll serial ports, and the entire system operates normally.

---

## 4. How to Remove the SMS Module

If the SMS feature is ever no longer needed:
1. Delete the folder `backend/app/modules/sms/`.
2. In `backend/app/api/v1/api.py`, remove the `/sms` router inclusion.
3. In `frontend/components/layout/Sidebar.tsx`, remove the SMS link or mark it hidden.
4. Optional: Drop the database tables `sms_messages` and `sms_templates`.

> **Note**: Removing SMS will **never** alter or corrupt `students`, `monthly_fees`, `payments`, `payment_allocations`, or ledger tables.
