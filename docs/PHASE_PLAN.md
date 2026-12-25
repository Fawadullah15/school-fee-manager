# School Fee Manager — Phase Plan

Recorded 2026-12-25. Phases 1–4 are complete and live (see
CHANGELOG.md). This plan records what comes next, in order. Standing
rules for every phase: zero budget / no card, multi-school tenancy
isolation, existing school data preserved, license/plan enforcement
stays OFF until the owner turns it on.

## Phase 5 — Parent engagement (this phase)

- **Homework diary**: staff add homework per class/subject/date
  (optional section); parents see only their children's class homework
  in the Parent Portal.
- **Leave applications**: parent applies for a linked child
  (dates/reason), admin approves/rejects with a note, parent sees the
  status; approved leave marks Leave in attendance for those dates.
- **Full Urdu**: parent portal, dashboard, students, fee collection,
  dues and settings basics translated; RTL correct; English toggle kept.
- **PWA**: installable app — manifest, icons, service-worker offline
  shell (API/auth responses are never cached), theme colour.

## Phase 6 — School operations (complete 2026-12-25)

- Certificates, ID/admit cards, study material, staff + QR
  attendance, seat plan/exam attendance/tabulation/merit list,
  library and inventory — all live, tenant-scoped (Alembic 012).
  eSkooly catalogue: ~/workspace/sfm-eskooly/FEATURE_CATALOGUE.md

## Phase 7 — Growth (complete 2026-12-25, incl. design system pass)

- Admission CRM: enquiries, follow-ups, conversion to students.
- Fee reminder schedule (planned reminders, free channels first).
- Bank reconciliation: match bank deposits to payments.
- Excel exports for main reports.
- Owner reports: income/expense and collection summaries for the owner.

## Phase 8 — Later, paid (only when there is income — NOT now)

These need paid services or hardware, so they wait until the product
earns income. Do not start them on the zero budget:

- Online fee payments (payment gateway).
- WhatsApp Business API (paid messaging).
- Biometric attendance devices.
- GPS bus tracking.
- AI features that need a paid API.
