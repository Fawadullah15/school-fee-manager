# Android SMS Gateway — Design (Phase 7D, doc/design only)

Status: **design only — not implemented in Phase 7D.** No code in this
workstream sends SMS. This document defines how a school can send SMS from
its own Android phone + SIM, at zero platform cost (only the school's own
SIM bundle is used), reusing the existing SMS module
(`desktop app/backend/app/modules/sms/`: `SMSMessage` queue with
`status="Pending"`, `SMSTemplate`, adapters, router).

## Why an Android gateway

- Paid SMS APIs need a card/budget — not available (zero-budget rule).
- Schools already have an Android phone and a cheap SMS bundle
  (e.g. Jazz/Zong/Telenor/Ufone monthly SMS packages).
- The phone sends from the school's own number, which parents recognise.

## Architecture

```
School Fee Manager (server/desktop)
  SMSMessage queue (Pending)                Android phone (gateway app)
        │  HTTPS poll (outbound from phone)        │
        ├──────────────────────────────────────────┤  1. GET  /api/v1/sms/gateway/pending
        │                                          │     header: X-Gateway-Key: <device key>
        │  ◄── list of {id, recipient, body} ──────┤  2. SmsManager.sendTextMessage(...)
        │                                          │  3. POST /api/v1/sms/gateway/{id}/result
        └──────────────────────────────────────────┘     {status: sent|failed, error?}
```

Key choice: **the phone polls the server** (outbound only). The school PC /
hosted server never needs to reach the phone, so it works behind NAT, on
mobile data, and with the free hosting tiers. No port forwarding, no
static IP, no Firebase/push dependency.

## Server side (to implement in a later phase)

Reuse the existing queue; add a thin gateway surface:

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/v1/sms/gateway/pending?limit=20` | `X-Gateway-Key` | Claim pending messages for this school (mark `Sending`, lease 5 min so a crashed phone does not lose or duplicate them) |
| `POST /api/v1/sms/gateway/{id}/result` | `X-Gateway-Key` | `{status: "sent"\|"failed", error?: string}` → update `SMSMessage.status`, `sent_at`, retry count |
| `POST /api/v1/sms/gateway/heartbeat` | `X-Gateway-Key` | Device online, SIM operator, battery, queue depth — shown in SMS settings |

- **Device key**: one per school, created by an admin in Settings, stored
  hashed exactly like Phase 7D public API keys (`api_keys` pattern:
  SHA-256 hash + prefix, shown once, revocable). Scope it to the school
  (`school_id`); a key can only claim/report its own school's messages.
- **Claim/lease**: claiming sets `status="Sending"` + `claimed_at`; a
  sweeper returns messages claimed > 5 minutes without a result to
  `Pending` (max 3 attempts, then `Failed`).
- **Rate limit**: server caps claims (e.g. 20/poll, poll ≥ 15 s) and the
  app spaces sends (≥ 3–5 s apart) to avoid carrier spam blocks and
  Android's SMS rate limits.
- **Idempotency**: message `id` is the dedupe key; the app stores sent ids
  locally and never re-sends an id it already reported.

## Android app (to build in a later phase)

Minimal Kotlin app (or a configured open-source gateway app) that:

1. Stores server URL + device key (entered once, or QR code from Settings).
2. Requests `SEND_SMS` permission; shows SIM/bundle guidance.
3. Foreground service polls `pending` every 30–60 s (WorkManager fallback),
   sends via `SmsManager` (multipart for long Urdu/English messages),
   reports each result, and heartbeats.
4. Shows: connected school, messages sent today, last error, pause switch.
5. Handles: no signal (retry later), dual SIM (choose sending SIM),
   bundle exhausted (carrier failure → mark failed with error, stop
   claiming until staff resume).

Distribution: direct APK download from the school's own deployment (no
Play Store fee). Android may warn on sideloading — include install steps
in the help centre. Note: Google Play policy restricts `SEND_SMS` for
Play-distributed apps; sideloading for the school's own device avoids it.

## Safety, privacy, compliance

- Only send to guardian numbers already in the system, for school
  purposes (fee reminders, notices). Keep an opt-out list; honour "STOP".
- Message bodies contain fee amounts — the gateway key is a secret:
  revocable, hashed at rest, HTTPS only, never logged.
- Tenant isolation: queue rows are already `school_id`-scoped; the device
  key resolves to exactly one school.
- Audit: every claim/result writes who/when (device key id, timestamps) so
  staff can prove a reminder was sent.
- Carrier rules: bulk SMS from a personal SIM can be throttled/blocked by
  the operator; keep volumes school-sized, spread sends, and advise the
  school to check its bundle terms. This is the school's own SIM and
  responsibility — the software must say so in Settings.

## Alternatives considered

| Option | Cost | Verdict |
|---|---|---|
| Paid SMS API (Twilio/local aggregator) | per-SMS + card | Rejected: zero budget |
| GSM modem / USB dongle on school PC | hardware purchase | Later option; existing SMS module adapters already anticipate GSM/LTE |
| WhatsApp links (existing) | free | Complementary, not a substitute for SMS |
| **Android phone gateway** | school's existing SIM bundle | **Chosen design** |

## Implementation checklist (future phase)

1. Server: gateway endpoints + device-key table (reuse `api_keys` hashing),
   claim/lease + retry sweeper, heartbeat, tests (isolation, lease expiry,
   duplicate report, revoked key).
2. Settings UI: create/revoke device key, QR pairing, device status,
   sent/failed counts, pause sending.
3. Android app: poll/send/report/heartbeat, dual-SIM picker, local
   sent-id store, pause switch; signed APK + install guide.
4. Pilot with one school SIM; measure delivery/failure reasons before
   offering it to all schools. Do not claim delivery beyond the phone's
   sent report (carrier delivery receipts are optional and unreliable).
