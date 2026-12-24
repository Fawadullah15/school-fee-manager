# Uptime monitoring (free, no card)

The live app exposes a light health endpoint:

- `GET https://school-fee-manager-one.vercel.app/health`
  returns `{"status":"ok", ...}` without touching heavy work.

To be alerted if the site goes down, create a free monitor (no card) at
any uptime service, for example UptimeRobot's free plan:

1. Sign up with email (free plan, no payment method).
2. Add monitor: type HTTP(s), URL above, interval 5 minutes.
3. Alert contact: your email.

Notes: the free Vercel container sleeps after idle time, so the first
check after a quiet period can take a few seconds — set the monitor
timeout to 30 seconds to avoid false alarms. The 5-minute ping also
keeps the app warmer during school hours. Do not add any paid plan.
