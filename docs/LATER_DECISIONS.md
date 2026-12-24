# Later Decisions — Hosting, Domain, WhatsApp Business API

> **Later decisions only. Nothing in this file is approved, purchased, or
> to be bought now.** Current setup stays: Vercel Hobby (free) + Neon free
> tier, zero budget, license gate OFF. All costs below are rough,
> order-of-magnitude estimates to re-check at decision time — provider
> prices and free-tier limits change, and USD/PKR rates move. Do not quote
> these figures to customers as prices.

## 1. Hosting upgrade path (when free tiers stop being enough)

Current: Vercel Hobby + Neon free. Known free-tier pressures: usage caps,
no commercial-use guarantee on Hobby terms, database storage/compute caps,
cold starts, and no uptime SLA. Re-check current terms before relying on
any of this.

Possible steps, in order (each is a separate later decision):

| Step | What changes | Approx. cost (re-check) | Notes |
| --- | --- | --- | --- |
| 0. Stay free | Nothing | Rs 0 | Fine while usage is small; watch caps and backups. |
| 1. Paid database only | Neon paid plan (or similar Postgres) | Roughly US$5–20/month at small scale | First thing to upgrade if storage/compute caps bite; keeps app hosting free. |
| 2. Paid app hosting | Vercel Pro (or similar) | Roughly US$20/month per seat (re-check) | Needed if Hobby commercial terms or bandwidth/function limits become a problem. |
| 3. Small VPS | One rented server running app + database | Roughly US$5–15/month + your time | Cheaper cash-wise but you own updates, backups, security and downtime. |
| 4. Managed everything | Paid app + paid DB + monitoring/backups | Roughly US$30–60+/month | Only when paying schools justify it. |

Decision triggers (examples): hitting a free cap, a school depending on it
daily at fee-counter peak, commercial terms requiring a paid plan, or
needing an SLA. Before any upgrade: export/backup everything, test restore,
and confirm who pays and how (card availability is itself a decision —
zero budget today).

## 2. Custom domain (later)

Steps when decided:

1. Choose a name and check availability (avoid names that clash with
   existing products/trademarks).
2. Register through a registrar — roughly US$10–20/year for a `.com`-style
   domain, or a `.pk` domain through the PKNIC route at its current fee
   (re-check both; `.pk` may need extra paperwork).
3. Point DNS at the host (Vercel or successor): add the records the host
   shows, wait for propagation, confirm HTTPS certificate is issued.
4. Update links everywhere: landing page, sales sheet, guide, receipts
   wording if it shows a URL, and any WhatsApp message templates.
5. Keep the old `*.vercel.app` address working/redirecting during changeover
   so existing schools are not locked out.
6. Turn on auto-renew only if a payment method is approved; otherwise diary
   the renewal date — an expired domain takes the service offline.

Approx. total: domain fee only (above) if DNS/HTTPS stay on the host's free
features. No purchase now.

## 3. WhatsApp Business API (later — big step, not a small upgrade)

Today: WhatsApp is a **deep link** — staff tap, WhatsApp opens with a
ready message, staff press send. No automation, no per-message API cost,
uses the school's own WhatsApp number.

The official WhatsApp Business Platform (API) is a different thing:

Requirements (re-check Meta's current rules at decision time):

- A Meta Business account and business verification.
- A dedicated phone number for the API (generally cannot be the same number
  used in the normal WhatsApp app at the same time).
- Message templates approved by Meta for starting conversations
  (e.g. fee reminders outside the 24-hour customer-service window).
- A provider/BSP or direct Cloud API integration, webhook hosting, and
  ongoing template/quality-rating management. Low quality ratings can
  restrict or ban the number.
- Parent consent/opt-in handling and an opt-out path.

Costs (rough, re-check): Meta charges per conversation/message depending on
category (utility vs marketing) and country; Pakistan rates are per-message
in the low US-cent range, plus any BSP platform fee (often US$0–50+/month).
At school scale (hundreds–thousands of reminders/month) expect a real
monthly bill, not zero — model it per school before promising it.

Risks/notes:

- Unofficial "WhatsApp automation" tools that mimic WhatsApp Web risk the
  school's number being banned. Do not adopt them as a shortcut.
- API messaging changes the privacy/terms drafts (processor, consent,
  template content) — lawyer review again before launch.
- Decide who owns the number and who pays per message: each school, or
  centrally. That is a pricing decision, not just a technical one.

Until then: keep the manual deep link, and describe it honestly as manual.

## Decision log (fill in later)

| Date | Decision | Decided by | Cost approved |
| --- | --- | --- | --- |
| — | None yet — all items above are later decisions | — | Rs 0 |
