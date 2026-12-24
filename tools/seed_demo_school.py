#!/usr/bin/env python3
"""Seed a DEMO school into School Fee Manager through its HTTP API.

DEMO ONLY. Every name, phone number and amount below is made up for
demonstration/training. Never run this against a real school's data, and
never replace the demo values with real student data.

What it creates (via the same /api/v1 endpoints the web app uses):
  * 2 fee heads (Tuition Fee, Transport Fee)
  * 1 fee structure for "Class 5"
  * 6 demo students in Class 5 (including one sibling pair)
  * this month's fee generation for Class 5
  * 2 sample counter payments (Cash and Easypaisa)

Configuration (environment variables, no secrets in this file):
  SFM_BASE_URL  Base URL of the API host, e.g. http://127.0.0.1:8000
                (the script appends /api/v1 if it is not already there)
  SFM_TOKEN     Bearer token for an Admin account on that instance

Safety:
  * Refuses to run against the production host
    (school-fee-manager-one.vercel.app) unless you pass --i-understand.
    Even then: demo data in production pollutes real records — don't.
  * --dry-run prints what would be sent and makes no requests.
  * It only POSTs new records; it never deletes or edits anything.
    Running it twice creates duplicates — use a fresh/demo instance.

Usage:
  SFM_BASE_URL=http://127.0.0.1:8000 SFM_TOKEN=<admin-token> \
      python3 tools/seed_demo_school.py --dry-run
  SFM_BASE_URL=http://127.0.0.1:8000 SFM_TOKEN=<admin-token> \
      python3 tools/seed_demo_school.py

Exit code 0 = all steps succeeded; 1 = refused/failed (see message).
Stdlib only — no pip installs needed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date

PRODUCTION_HOST = "school-fee-manager-one.vercel.app"

# --- Demo data (all invented; phone numbers use a clearly fake pattern) ---
FEE_HEADS = [
    {"name": "Tuition Fee (Demo)", "description": "Demo monthly tuition",
     "fee_type": "Recurring", "default_amount": 3000, "is_active": True},
    {"name": "Transport Fee (Demo)", "description": "Demo monthly transport",
     "fee_type": "Recurring", "default_amount": 1000, "is_active": True},
]

# (student_id, first, last, father, class, monthly_fee)
STUDENTS = [
    ("DEMO-001", "Ali", "Demo", "Demo Father One", "Class 5", 4000),
    ("DEMO-002", "Fatima", "Demo", "Demo Father One", "Class 5", 4000),  # sibling of DEMO-001
    ("DEMO-003", "Ahmed", "Sample", "Demo Father Two", "Class 5", 4000),
    ("DEMO-004", "Ayesha", "Sample", "Demo Father Three", "Class 5", 4000),
    ("DEMO-005", "Bilal", "Example", "Demo Father Four", "Class 5", 4000),
    ("DEMO-006", "Zainab", "Example", "Demo Father Five", "Class 5", 4000),
]


def api_base(raw: str) -> str:
    base = raw.rstrip("/")
    return base if base.endswith("/api/v1") else base + "/api/v1"


def post(base: str, token: str, path: str, payload: dict, dry_run: bool):
    """POST JSON to base+path; return parsed JSON (or {} on dry-run)."""
    url = base + path
    if dry_run:
        print(f"[dry-run] POST {url}\n          {json.dumps(payload)}")
        return {}
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise SystemExit(f"FAILED POST {path}: HTTP {exc.code} {detail}") from exc
    except urllib.error.URLError as exc:
        raise SystemExit(f"FAILED POST {path}: cannot reach {url} ({exc.reason})") from exc


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true",
                        help="print requests, send nothing")
    parser.add_argument("--i-understand", action="store_true",
                        help="allow running against the production host "
                             "(demo data will pollute real records — avoid)")
    args = parser.parse_args()

    raw_base = os.environ.get("SFM_BASE_URL", "").strip()
    token = os.environ.get("SFM_TOKEN", "").strip()
    if not raw_base:
        print("Set SFM_BASE_URL, e.g. SFM_BASE_URL=http://127.0.0.1:8000",
              file=sys.stderr)
        return 1
    if not token and not args.dry_run:
        print("Set SFM_TOKEN to an Admin bearer token for that instance.",
              file=sys.stderr)
        return 1
    if PRODUCTION_HOST in raw_base and not args.i_understand:
        print(
            f"Refusing: {raw_base} is the production host and this script "
            "creates DEMO data.\nUse a local/demo instance, or pass "
            "--i-understand if you truly mean it.",
            file=sys.stderr,
        )
        return 1

    base = api_base(raw_base)
    today = date.today()
    print(f"Seeding DEMO school via {base} (dry_run={args.dry_run})")

    # 1) Fee heads
    head_ids = []
    for head in FEE_HEADS:
        created = post(base, token, "/fee-heads", head, args.dry_run)
        head_ids.append(created.get("id", 0))
        print(f"  fee head: {head['name']} -> id={created.get('id', '(dry-run)')}")

    # 2) Fee structure for Class 5
    structure = {
        "class_name": "Class 5",
        "name": "Class 5 Monthly (Demo)",
        "effective_from": today.replace(day=1).isoformat(),
        "is_active": True,
        "remarks": "Demo structure created by tools/seed_demo_school.py",
        "items": [
            {"fee_head_id": head_ids[0], "amount": 3000},
            {"fee_head_id": head_ids[1], "amount": 1000},
        ],
    }
    created = post(base, token, "/fee-structures", structure, args.dry_run)
    print(f"  fee structure: Class 5 -> id={created.get('id', '(dry-run)')}")

    # 3) Students
    student_ids = []
    for sid, first, last, father, class_name, fee in STUDENTS:
        payload = {
            "student_id": sid,
            "first_name": first,
            "last_name": last,
            "father_name": father,
            "guardian_phone": "03000000000",  # fake demo number
            "class_name": class_name,
            "section": "A",
            "admission_date": today.replace(day=1).isoformat(),
            "monthly_fee": fee,
            "discount": 0,
            "status": "Active",
            "remarks": "Demo student — not a real person",
        }
        created = post(base, token, "/students", payload, args.dry_run)
        student_ids.append(created.get("id", 0))
        print(f"  student: {sid} {first} {last} -> id={created.get('id', '(dry-run)')}")

    # 4) Generate this month's fees for Class 5
    generation = {
        "billing_year": today.year,
        "billing_month": today.month,
        "class_name": "Class 5",
        "remarks": "Demo generation",
    }
    result = post(base, token, "/fee-generation/generate", generation, args.dry_run)
    print(f"  fee generation {today:%Y-%m}: {result or '(dry-run)'}")

    # 5) Two sample counter payments
    for idx, (amount, method) in enumerate([(4000, "Cash"), (2000, "Easypaisa")]):
        payment = {
            "student_id": student_ids[idx],
            "amount": amount,
            "payment_method": method,
            "payment_date": today.isoformat(),
            "notes": "Demo payment",
        }
        created = post(base, token, "/payments", payment, args.dry_run)
        print(f"  payment: student index {idx} Rs {amount} via {method} "
              f"-> id={created.get('id', '(dry-run)')}")

    print("Done. This was DEMO data only — remove/ignore it outside training.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
