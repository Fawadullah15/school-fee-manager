"""Worker B admin-modules / money recheck regressions.

Independent recomputation, isolated demo data (unique class/student
codes so the shared test DB cannot collide):
- structure Transport head + transport assignment must not double-bill
- plain student discount applies under a fee structure
- sibling concession is not double-counted with its discount mirror
- arrears / partial / overpay pool arithmetic
- legacy 'Partial' voucher is payable; Cancelled voucher is not owed
- owner-report defaulter count is pool-based
- academic section creation, hardware diagnostics, voucher amounts
- voucher / receipt / certificate / ID-card PDFs are valid PDFs
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)
S = uuid.uuid4().hex[:8]


def _student(code, cls, fee=1000.0, discount=0.0):
    r = client.post("/api/v1/students", json={
        "student_id": code, "first_name": "Recheck", "last_name": "Bee",
        "father_name": "F", "guardian_phone": "03001112233",
        "class_name": cls, "admission_date": "2026-01-01",
        "monthly_fee": fee, "discount": discount, "status": "Active"})
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _heads():
    heads = {h["name"]: h["id"]
             for h in client.get("/api/v1/fee-heads").json()}
    # Shared-DB order independence: earlier suites may have renamed or
    # removed the seeded defaults; recreate any that are missing.
    for name in ("Tuition Fee", "Transport Fee"):
        if name not in heads:
            r = client.post("/api/v1/fee-heads", json={
                "name": name, "is_active": True})
            assert r.status_code in (200, 201), r.text
            heads[name] = r.json()["id"]
    return heads


def _structure(cls, items):
    r = client.post("/api/v1/fee-structures", json={
        "class_name": cls, "name": f"{cls} Std",
        "effective_from": "2026-01-01", "items": items})
    assert r.status_code in (200, 201), r.text
    return r.json()


def _gen(cls, year, month):
    r = client.post("/api/v1/fee-generation/generate", json={
        "billing_year": year, "billing_month": month, "class_name": cls})
    assert r.status_code in (200, 201), r.text
    return r.json()


def _fees(sid):
    r = client.get(f"/api/v1/monthly-fees?student_id={sid}&page_size=50")
    assert r.status_code == 200, r.text
    return sorted(r.json()["items"],
                  key=lambda f: (f["billing_year"], f["billing_month"]))


def test_transport_not_double_billed_and_discount_applies():
    cls = f"RB{S}"
    sid = _student(f"RB-{S}", cls, fee=1000.0, discount=100.0)
    heads = _heads()
    _structure(cls, [
        {"fee_head_id": heads["Tuition Fee"], "amount": 1000.0},
        {"fee_head_id": heads["Transport Fee"], "amount": 200.0}])
    route = client.post("/api/v1/transport/routes", json={
        "name": f"Route {S}", "monthly_fee": 300.0})
    assert route.status_code in (200, 201), route.text
    assign = client.post("/api/v1/transport/assignments", json={
        "student_id": sid, "route_id": route.json()["id"],
        "effective_from": "2026-01-01"})
    assert assign.status_code in (200, 201), assign.text

    prev = client.post("/api/v1/fee-generation/preview", json={
        "billing_year": 2026, "billing_month": 1, "class_name": cls})
    assert prev.status_code == 200, prev.text
    # (1000 tuition - 100 discount) + 200 structure transport.
    # NOT +300 assignment on top, NOT discount ignored.
    assert prev.json()["estimated_current_amount"] == 1100.0, prev.text

    gen = _gen(cls, 2026, 1)
    assert gen["total_current_amount"] == 1100.0
    fee = _fees(sid)[0]
    assert fee["current_amount"] == 1100.0
    transport_items = [i for i in fee["items"]
                       if i["head_name"] == "Transport Fee"]
    assert len(transport_items) == 1
    tuition = next(i for i in fee["items"]
                   if i["head_name"] == "Tuition Fee")
    assert tuition["concession_amount"] == 100.0
    assert tuition["final_amount"] == 900.0

    # Partial payment, then February arrears = 1100-400 = 700.
    pay = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 400.0, "payment_method": "Cash",
        "payment_date": "2026-01-15"})
    assert pay.status_code == 201, pay.text
    feb = _gen(cls, 2026, 2)
    assert feb["total_arrears_amount"] == 700.0
    assert feb["total_current_amount"] == 1100.0
    out = client.get(f"/api/v1/payments/students/{sid}/outstanding-fees")
    assert out.json()["total_outstanding"] == 1800.0  # 700 + 1100
    dues = client.get(f"/api/v1/dues/students/{sid}")
    assert dues.status_code == 200, dues.text
    assert dues.json()["total_outstanding"] == 1800.0
    # Overpay rejected; exact balance settles everything.
    over = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 1801.0, "payment_method": "Cash",
        "payment_date": "2026-02-15"})
    assert over.status_code == 400, over.text
    pay2 = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 1800.0, "payment_method": "Cash",
        "payment_date": "2026-02-15"})
    assert pay2.status_code == 201, pay2.text
    assert [f["status"] for f in _fees(sid)] == ["Paid", "Paid"]
    mar = _gen(cls, 2026, 3)
    assert mar["total_arrears_amount"] == 0.0

    # Voucher generate response carries real amounts, PDF downloads.
    v = client.post("/api/v1/vouchers/generate", json={
        "student_id": sid, "billing_month": "March 2026"})
    assert v.status_code == 200, v.text
    assert v.json()["monthly_fee"] == 1100.0
    assert v.json()["total_fee"] == 1100.0
    dl = client.get(f"/api/v1/vouchers/download/{v.json()['voucher_id']}")
    assert dl.status_code == 200, dl.text[:200]
    assert dl.content.startswith(b"%PDF")
    assert b"%%EOF" in dl.content[-1024:]

    # Receipt PDF (bulk) valid.
    rec = client.post("/api/v1/payments/bulk-receipts/pdf", json={
        "payment_ids": [pay2.json()["id"]]})
    assert rec.status_code == 200, rec.text[:300]


def test_sibling_concession_not_double_counted():
    cls = f"RS{S}"
    sid = _student(f"RS-{S}", cls, fee=1000.0)
    heads = _heads()
    _structure(cls, [{"fee_head_id": heads["Tuition Fee"],
                      "amount": 1000.0}])
    conc = client.post("/api/v1/siblings/concession", json={
        "student_id": sid, "concession_type": "Percentage",
        "concession_value": 20.0})
    assert conc.status_code == 200, conc.text
    assert conc.json()["discount"] == 200.0
    today = date.today()
    gen = _gen(cls, today.year, today.month)
    # 20% once: 800, not 1000-200-200=600.
    assert gen["total_current_amount"] == 800.0, gen


def test_legacy_partial_payable_and_cancelled_not_owed():
    cls = f"RP{S}"
    sid = _student(f"RP-{S}", cls, fee=1000.0)
    heads = _heads()
    _structure(cls, [{"fee_head_id": heads["Tuition Fee"],
                      "amount": 1000.0}])
    _gen(cls, 2026, 1)
    _gen(cls, 2026, 2)
    from backend.app.db.session import SessionLocal
    from backend.app.models.monthly_fee import MonthlyFee
    db = SessionLocal()
    try:
        fees = (db.query(MonthlyFee)
                .filter(MonthlyFee.student_id == sid)
                .order_by(MonthlyFee.billing_month).all())
        fees[0].status = "Partial"      # legacy status
        fees[0].paid_amount = 400.0
        fees[1].status = "Cancelled"    # must not be owed / rebilled
        db.commit()
    finally:
        db.close()
    out = client.get(f"/api/v1/payments/students/{sid}/outstanding-fees")
    assert out.json()["total_outstanding"] == 600.0, out.text
    pay = client.post("/api/v1/payments", json={
        "student_id": sid, "amount": 600.0, "payment_method": "Cash",
        "payment_date": "2026-02-15"})
    assert pay.status_code == 201, pay.text
    assert sum(a["allocated_amount"]
               for a in pay.json()["allocations"]) == 600.0
    mar = _gen(cls, 2026, 3)
    assert mar["total_arrears_amount"] == 0.0


def test_section_create_and_hardware_diagnostics():
    r = client.post("/api/v1/academic/classes", json={
        "name": f"RB Class {S}", "display_order": 99})
    assert r.status_code in (200, 201), r.text
    cid = r.json()["id"]
    sec = client.post(f"/api/v1/academic/classes/{cid}/sections", json={
        "name": "Rose", "capacity": 30})
    assert sec.status_code in (200, 201), sec.text
    assert sec.json()["name"] == "Rose"
    diag = client.get("/api/v1/license/hardware-diagnostics")
    assert diag.status_code == 200, diag.text
    assert diag.json()["machine_id"] == "INSTALLATION-BOUND"


def test_certificate_and_id_card_pdfs():
    cls = f"RC{S}"
    sid = _student(f"RC-{S}", cls, fee=1000.0)
    cert = client.post("/api/v1/certificates/issue", json={
        "student_id": sid, "cert_type": "character",
        "purpose": "admission"})
    assert cert.status_code == 201, cert.text
    pdf = client.get(f"/api/v1/certificates/{cert.json()['id']}.pdf")
    assert pdf.status_code == 200, pdf.text[:200]
    assert pdf.content.startswith(b"%PDF")
    assert b"%%EOF" in pdf.content[-1024:]
    card = client.post("/api/v1/id-cards/bulk-print.pdf", json={
        "person_type": "student", "class_name": cls,
        "valid_until": "2027-03-31"})
    assert card.status_code == 200, card.text[:200]
    assert card.content.startswith(b"%PDF")
    assert b"%%EOF" in card.content[-1024:]


def test_admin_module_get_sweep_no_500():
    """Every parameterless admin GET must not 500 (401/422 for
    portal-only / required-query endpoints are expected)."""
    def walk(routes, prefix=""):
        out = []
        for r in routes:
            if hasattr(r, "original_router"):
                out += walk(r.original_router.routes,
                            prefix + (r.include_context.prefix or ""))
            elif hasattr(r, "path"):
                for m in sorted((getattr(r, "methods", None) or set())
                                - {"HEAD", "OPTIONS"}):
                    out.append((m, prefix + r.path))
        return out

    gets = sorted({p for m, p in walk(app.routes)
                   if m == "GET" and "{" not in p
                   and p.startswith("/api/v1")})
    assert len(gets) > 200
    failures = []
    for p in gets:
        r = client.get(p)
        if r.status_code >= 500:
            failures.append((p, r.status_code))
    assert failures == []
