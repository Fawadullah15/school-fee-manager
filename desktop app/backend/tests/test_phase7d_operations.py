"""Phase 7D tests: accounts/balance sheet, email queue, chat, front-office,
store/POS, hostel, report builder, backup schedule, API keys, help centre.

Until integration mounts routers in api.py / registers models in db/base.py,
this module mounts them and creates its tables itself (idempotent).
"""
import hashlib
import sys
import uuid
from datetime import datetime
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase7d as m
from backend.app.models.attendance_exams import AttendanceRecord
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.phase6c import InventoryItem
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

_paths = {getattr(r, "path", "") for r in app.routes}
if "/api/v1/accounts/chart" not in _paths:
    from backend.app.api.v1.endpoints import phase7d as ep
    for router, prefix in [
            (ep.accounts_router, "/api/v1/accounts"), (ep.email_router, "/api/v1/email"),
            (ep.chat_router, "/api/v1/chat"), (ep.front_office_router, "/api/v1/front-office"),
            (ep.store_router, "/api/v1/store"), (ep.hostel_router, "/api/v1/hostel"),
            (ep.report_builder_router, "/api/v1/report-builder"),
            (ep.backup_schedule_router, "/api/v1/backup-schedule"),
            (ep.api_keys_router, "/api/v1/api-keys"), (ep.public_router, "/api/v1/public"),
            (ep.help_router, "/api/v1/help")]:
        app.include_router(router, prefix=prefix)
Base.metadata.create_all(bind=engine, tables=[
    getattr(m, n).__table__ for n in (
        "ChartAccount", "JournalEntry", "JournalLine", "EmailTemplate",
        "EmailQueueItem", "ChatChannel", "ChatMessage", "FrontOfficeLog",
        "StoreProduct", "StoreSale", "StoreSaleItem", "HostelDorm",
        "HostelRoom", "HostelAllocation", "ReportDefinition",
        "BackupSchedule", "ApiKey", "HelpArticle")])

S = uuid.uuid4().hex[:8]
_W = {}


def _h(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


@pytest.fixture()
def world(client, db):
    if _W:
        return _W
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    school_b = School(name=f"P7D School B {S}", slug=f"p7d-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"P7D {key}", username=f"p7d_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True, school_id=sid)
        db.add(u); db.commit(); db.refresh(u); users[key] = u.username
    student = Student(student_id=f"P7D-{S}", first_name="Ali", last_name="Khan",
                      father_name="Father", guardian_phone="0300-1",
                      class_name=f"P7DClass{S}", admission_date="2026-01-01",
                      monthly_fee=5000, status="Active", school_id=1)
    db.add(student); db.commit(); db.refresh(student)
    db.add_all([
        MonthlyFee(student_id=student.id, billing_year=2026, billing_month=1,
                   billing_period="January 2026", class_name=student.class_name,
                   current_amount=5000, total_due=5000, paid_amount=5000,
                   status="Paid", school_id=1),
        Payment(receipt_number=f"P7D-R-{S}", student_id=student.id,
                payment_date="2026-01-05", amount=5000, payment_method="Cash",
                school_id=1),
        AttendanceRecord(student_id=student.id, class_name=student.class_name,
                         attendance_date="2026-01-05", status="Present", school_id=1),
    ])
    db.commit()
    from backend.app.services.phase7b_service import update_modules as _um
    for _sid in (1, school_b.id):
        _um(db, _sid, {"store": True, "hostel": True, "inventory": True})
    _W.update(users); _W.update(school_b=school_b.id, student_id=student.id,
                               class_name=student.class_name)
    return _W


def test_accounts_journal_statements_and_void(client, world):
    h = _h(world["admin"])
    r = client.post("/api/v1/accounts/chart/seed", headers=h)
    assert r.status_code == 201, r.text
    again = client.post("/api/v1/accounts/chart/seed", headers=h).json()
    assert again["created"] == 0  # idempotent
    chart = {a["code"]: a for a in client.get("/api/v1/accounts/chart", headers=h).json()}
    cash, tuition, salary = chart["1000"], chart["4000"], chart["5000"]
    # unbalanced rejected; debit+credit on one line rejected
    bad = client.post("/api/v1/accounts/journal", headers=h, json={
        "description": "bad", "lines": [
            {"account_id": cash["id"], "debit": 100},
            {"account_id": tuition["id"], "credit": 90}]})
    assert bad.status_code == 422
    bad2 = client.post("/api/v1/accounts/journal", headers=h, json={
        "description": "bad2", "lines": [
            {"account_id": cash["id"], "debit": 100, "credit": 100},
            {"account_id": tuition["id"], "credit": 100}]})
    assert bad2.status_code == 422
    # unique code per school, allowed in other school (isolation)
    dup = client.post("/api/v1/accounts/chart", headers=h, json={
        "code": "1000", "name": "Dup", "account_type": "asset"})
    assert dup.status_code == 409
    hb = _h(world["admin_b"])
    assert client.get("/api/v1/accounts/chart", headers=hb).json() == []
    # fee income 5000, salary expense 2000; baseline first (DB persists across runs)
    base = client.get("/api/v1/accounts/income-statement?from_date=2099-01-01"
                      "&to_date=2099-01-31", headers=h).json()
    for desc, lines in [("fees", [{"account_id": cash["id"], "debit": 5000},
                                  {"account_id": tuition["id"], "credit": 5000}]),
                        ("salary", [{"account_id": salary["id"], "debit": 2000},
                                    {"account_id": cash["id"], "credit": 2000}])]:
        r = client.post("/api/v1/accounts/journal", headers=h, json={
            "entry_date": "2099-01-10", "description": f"P7D {desc} {S}", "lines": lines})
        assert r.status_code == 201, r.text
        assert r.json()["total_amount"] in (5000, 2000)
    inc = client.get("/api/v1/accounts/income-statement?from_date=2099-01-01"
                     "&to_date=2099-01-31", headers=h).json()
    assert inc["total_income"] == base["total_income"] + 5000
    assert inc["total_expenses"] == base["total_expenses"] + 2000
    assert inc["net_profit"] == base["net_profit"] + 3000
    tb = client.get("/api/v1/accounts/trial-balance", headers=h).json()
    assert tb["balanced"] is True and tb["total_debits"] == tb["total_credits"]
    bs = client.get("/api/v1/accounts/balance-sheet", headers=h).json()
    assert bs["balanced"] is True
    assert bs["total_assets"] == bs["total_liabilities_and_equity"]
    # void removes from statements
    entries = client.get("/api/v1/accounts/journal?from_date=2099-01-01", headers=h).json()
    salary_entry = [e for e in entries if "salary" in e["description"]][0]
    assert client.post(f"/api/v1/accounts/journal/{salary_entry['id']}/void",
                       headers=h).status_code == 200
    assert client.post(f"/api/v1/accounts/journal/{salary_entry['id']}/void",
                       headers=h).status_code == 409
    inc2 = client.get("/api/v1/accounts/income-statement?from_date=2099-01-01"
                      "&to_date=2099-01-31", headers=h).json()
    assert inc2["total_expenses"] == base["total_expenses"]
    assert inc2["net_profit"] == base["net_profit"] + 5000
    # viewer cannot write
    hv = _h(world["viewer"])
    assert client.post("/api/v1/accounts/journal", headers=hv, json={
        "description": "x", "lines": [{"account_id": cash["id"], "debit": 1},
                                      {"account_id": tuition["id"], "credit": 1}]}
    ).status_code == 403


def test_email_templates_queue_mailto_mark_sent(client, world):
    h = _h(world["admin"])
    tpl = client.post("/api/v1/email/templates", headers=h, json={
        "name": f"Fee reminder {S}", "category": "fee",
        "subject": "Fee reminder for {{name}}",
        "body": "Dear {{name}}, fee Rs {{amount}} is due."})
    assert tpl.status_code == 201, tpl.text
    q = client.post("/api/v1/email/queue", headers=h, json={
        "template_id": tpl.json()["id"], "to_email": "parent@example.com",
        "to_name": "Ali Khan", "variables": {"amount": 5000}})
    assert q.status_code == 201, q.text
    item = q.json()
    assert item["subject"] == "Fee reminder for Ali Khan"
    assert "Rs 5000" in item["body"] and item["status"] == "queued"
    assert item["mailto_url"].startswith("mailto:parent%40example.com?subject=")
    sent = client.post(f"/api/v1/email/queue/{item['id']}/mark-sent", headers=h).json()
    assert sent["status"] == "sent" and sent["sent_at"]
    assert client.get("/api/v1/email/queue?status=queued", headers=h).json() == \
        [i for i in client.get("/api/v1/email/queue?status=queued", headers=h).json()
         if i["id"] != item["id"]]
    # invalid email + missing subject/body rejected; cross-school invisible
    assert client.post("/api/v1/email/queue", headers=h, json={
        "to_email": "not-an-email", "subject": "x", "body": "y"}).status_code == 422
    assert client.post("/api/v1/email/queue", headers=h, json={
        "to_email": "a@b.com"}).status_code == 422
    hb = _h(world["admin_b"])
    assert all(t["id"] != tpl.json()["id"]
               for t in client.get("/api/v1/email/templates", headers=hb).json())


def test_chat_channels_messages_files(client, world):
    h, hv = _h(world["admin"]), _h(world["viewer"])
    ch = client.post("/api/v1/chat/channels", headers=h,
                     json={"name": f"staff-{S}", "description": "Staff room"})
    assert ch.status_code == 201, ch.text
    cid = ch.json()["id"]
    assert client.post("/api/v1/chat/channels", headers=h,
                       json={"name": f"STAFF-{S}"}).status_code == 409
    m1 = client.post(f"/api/v1/chat/channels/{cid}/messages", headers=h,
                     json={"body": "Assalamualaikum staff"})
    assert m1.status_code == 201 and m1.json()["sender_name"] == "P7D admin"
    # Viewer is read-only (role separation matrix): cannot post.
    assert client.post(f"/api/v1/chat/channels/{cid}/messages", headers=hv,
                       json={"body": "hi"}).status_code == 403
    m2 = client.post(f"/api/v1/chat/channels/{cid}/messages", headers=h, json={
        "body": "Timetable attached", "file_url": "https://example.com/tt.pdf",
        "file_name": "tt.pdf"})
    assert m2.status_code == 201
    assert client.post(f"/api/v1/chat/channels/{cid}/messages", headers=h,
                       json={"body": "  "}).status_code == 422
    assert client.post(f"/api/v1/chat/channels/{cid}/messages", headers=h,
                       json={"file_url": "javascript:alert(1)"}).status_code == 422
    msgs = client.get(f"/api/v1/chat/channels/{cid}/messages", headers=h).json()
    assert [x["id"] for x in msgs] == [m1.json()["id"], m2.json()["id"]]
    since = client.get(f"/api/v1/chat/channels/{cid}/messages?since_id={m1.json()['id']}",
                       headers=h).json()
    assert [x["id"] for x in since] == [m2.json()["id"]]
    # other school cannot see/post; non-sender viewer cannot delete admin msg
    hb = _h(world["admin_b"])
    assert client.get(f"/api/v1/chat/channels/{cid}/messages", headers=hb).status_code == 404
    assert client.delete(f"/api/v1/chat/messages/{m1.json()['id']}",
                         headers=hv).status_code == 403
    assert client.delete(f"/api/v1/chat/messages/{m2.json()['id']}",
                         headers=h).status_code == 200


def test_front_office_logs(client, world):
    h = _h(world["admin"])
    ids = {}
    for typ, name in [("visitor", "Guest"), ("call", "Caller"),
                      ("postal", "Board"), ("complaint", "Parent")]:
        r = client.post("/api/v1/front-office/logs", headers=h, json={
            "log_type": typ, "name": f"{name} {S}", "subject": f"{typ} subject",
            "phone": "0300-2", "direction": "in" if typ in ("call", "postal") else None})
        assert r.status_code == 201, r.text
        ids[typ] = r.json()["id"]
    visitors = client.get("/api/v1/front-office/logs?log_type=visitor", headers=h).json()
    assert any(v["id"] == ids["visitor"] for v in visitors)
    assert all(v["log_type"] == "visitor" for v in visitors)
    upd = client.put(f"/api/v1/front-office/logs/{ids['complaint']}", headers=h,
                     json={"status": "resolved", "assigned_to": "Office"})
    assert upd.json()["status"] == "resolved" and upd.json()["resolved_at"]
    summary = client.get("/api/v1/front-office/summary", headers=h).json()
    assert summary["by_type"]["visitor"] and summary["today"] >= 4
    hb = _h(world["admin_b"])
    assert client.put(f"/api/v1/front-office/logs/{ids['visitor']}", headers=hb,
                      json={"status": "closed"}).status_code == 404
    assert client.post("/api/v1/front-office/logs", headers=_h(world["viewer"]),
                       json={"log_type": "visitor", "name": "X"}).status_code == 403


def test_store_pos_cash_easypaisa_and_inventory_link(client, world, db):
    h = _h(world["admin"])
    inv = InventoryItem(name=f"P7D Notebook {S}", sku=f"NB-{S}", unit_price=80,
                        sale_price=120, stock_quantity=10, school_id=1)
    db.add(inv); db.commit(); db.refresh(inv)
    p = client.post("/api/v1/store/products", headers=h, json={
        "name": f"Notebook {S}", "sku": f"NB-{S}", "category": "Stationery",
        "price": 120, "cost_price": 80, "stock_quantity": 10,
        "inventory_item_id": inv.id})
    assert p.status_code == 201, p.text
    pid = p.json()["id"]
    # oversell + underpay blocked, nothing decremented
    assert client.post("/api/v1/store/sales", headers=h, json={
        "items": [{"product_id": pid, "quantity": 11}]}).status_code == 409
    assert client.post("/api/v1/store/sales", headers=h, json={
        "amount_paid": 100, "items": [{"product_id": pid, "quantity": 2}]}
    ).status_code == 422
    sale = client.post("/api/v1/store/sales", headers=h, json={
        "buyer_name": "Ali Khan", "buyer_student_id": world["student_id"],
        "payment_method": "easypaisa", "payment_reference": "EP-123",
        "amount_paid": 500, "items": [{"product_id": pid, "quantity": 2}]})
    assert sale.status_code == 201, sale.text
    body = sale.json()
    assert body["total_amount"] == 240 and body["change_given"] == 260
    assert body["items"][0]["line_total"] == 240
    prod = [x for x in client.get("/api/v1/store/products", headers=h).json()
            if x["id"] == pid][0]
    assert prod["stock_quantity"] == 8
    db.expire_all()
    assert db.query(InventoryItem).filter(InventoryItem.id == inv.id).first().stock_quantity == 8
    cash = client.post("/api/v1/store/sales", headers=h, json={
        "payment_method": "cash", "items": [{"product_id": pid, "quantity": 1}]})
    assert cash.status_code == 201 and cash.json()["amount_paid"] == 120
    summary = client.get("/api/v1/store/summary", headers=h).json()
    assert summary["by_payment_method"]["easypaisa"]["total"] >= 240
    assert summary["by_payment_method"]["cash"]["total"] >= 120
    hb = _h(world["admin_b"])
    assert all(x["id"] != pid for x in client.get("/api/v1/store/products", headers=hb).json())
    assert client.post("/api/v1/store/sales", headers=hb, json={
        "items": [{"product_id": pid, "quantity": 1}]}).status_code == 404


def test_hostel_capacity_duplicate_checkout(client, world):
    h = _h(world["admin"])
    dorm = client.post("/api/v1/hostel/dorms", headers=h, json={
        "name": f"Boys Dorm {S}", "gender": "boys", "warden_name": "Warden"})
    assert dorm.status_code == 201, dorm.text
    room = client.post("/api/v1/hostel/rooms", headers=h, json={
        "dorm_id": dorm.json()["id"], "room_number": "101", "capacity": 1,
        "monthly_fee": 8000})
    assert room.status_code == 201 and room.json()["free_beds"] == 1
    rid = room.json()["id"]
    assert client.post("/api/v1/hostel/rooms", headers=h, json={
        "dorm_id": dorm.json()["id"], "room_number": "101"}).status_code == 409
    alloc = client.post("/api/v1/hostel/allocations", headers=h, json={
        "room_id": rid, "student_id": world["student_id"], "bed_number": "1"})
    assert alloc.status_code == 201, alloc.text
    assert alloc.json()["student_name"] == "Ali Khan"
    assert alloc.json()["monthly_fee"] == 8000  # room fee default
    # room full + duplicate active allocation both blocked
    assert client.post("/api/v1/hostel/allocations", headers=h, json={
        "room_id": rid, "student_name": "Other"}).status_code == 409
    room2 = client.post("/api/v1/hostel/rooms", headers=h, json={
        "dorm_id": dorm.json()["id"], "room_number": "102", "capacity": 2}).json()
    assert client.post("/api/v1/hostel/allocations", headers=h, json={
        "room_id": room2["id"], "student_id": world["student_id"]}).status_code == 409
    summary = client.get("/api/v1/hostel/summary", headers=h).json()
    assert summary["occupied_beds"] >= 1 and summary["monthly_fee_income"] >= 8000
    out = client.post(f"/api/v1/hostel/allocations/{alloc.json()['id']}/checkout",
                      headers=h, json={})
    assert out.json()["status"] == "checked_out" and out.json()["checkout_date"]
    assert client.post(f"/api/v1/hostel/allocations/{alloc.json()['id']}/checkout",
                       headers=h, json={}).status_code == 409
    rooms = client.get(f"/api/v1/hostel/rooms?dorm_id={dorm.json()['id']}", headers=h).json()
    assert [r for r in rooms if r["id"] == rid][0]["free_beds"] == 1
    hb = _h(world["admin_b"])
    assert client.get("/api/v1/hostel/dorms", headers=hb).json() == [] or all(
        d["id"] != dorm.json()["id"] for d in client.get("/api/v1/hostel/dorms", headers=hb).json())


def test_report_builder_run_csv_saved_and_isolation(client, world):
    h = _h(world["admin"])
    datasets = client.get("/api/v1/report-builder/datasets", headers=h).json()
    assert {d["dataset"] for d in datasets} == {"students", "fees", "payments", "attendance"}
    run = client.post("/api/v1/report-builder/run", headers=h, json={
        "dataset": "students", "fields": ["student_id", "first_name", "class_name"],
        "filters": {"class_name": world["class_name"]}})
    assert run.status_code == 200, run.text
    assert run.json()["row_count"] == 1
    assert run.json()["rows"][0]["first_name"] == "Ali"
    fees = client.post("/api/v1/report-builder/run", headers=h, json={
        "dataset": "fees", "fields": ["student_name", "total_due", "status"],
        "filters": {"student_name": {"op": "contains", "value": "ali"},
                    "total_due": {"op": "gte", "value": 1000}}}).json()
    assert fees["row_count"] >= 1 and any(r["student_name"] == "Ali Khan" for r in fees["rows"])
    for ds in ("payments", "attendance"):
        r = client.post("/api/v1/report-builder/run", headers=h,
                        json={"dataset": ds, "fields": ["id", "student_name"]})
        assert r.status_code == 200 and r.json()["row_count"] >= 1
    # whitelist enforced (no arbitrary columns / injection surface)
    assert client.post("/api/v1/report-builder/run", headers=h, json={
        "dataset": "students", "fields": ["pin_hash"]}).status_code == 422
    assert client.post("/api/v1/report-builder/run", headers=h, json={
        "dataset": "students", "filters": {"id; DROP": 1}}).status_code == 422
    export = client.post("/api/v1/report-builder/export", headers=h, json={
        "dataset": "students", "fields": ["student_id", "first_name"],
        "filters": {"class_name": world["class_name"]}}).json()
    assert export["filename"].endswith(".csv") and export["row_count"] == 1
    assert export["csv"].splitlines()[0] == "student_id,first_name"
    assert "Ali" in export["csv"]
    saved = client.post("/api/v1/report-builder/definitions", headers=h, json={
        "name": f"Class list {S}", "dataset": "students",
        "fields": ["first_name", "class_name"],
        "filters": {"class_name": world["class_name"]}})
    assert saved.status_code == 201, saved.text
    rerun = client.post(f"/api/v1/report-builder/definitions/{saved.json()['id']}/run",
                        headers=h).json()
    assert rerun["row_count"] == 1
    hb = _h(world["admin_b"])
    assert client.post(f"/api/v1/report-builder/definitions/{saved.json()['id']}/run",
                       headers=hb).status_code == 404
    assert client.post("/api/v1/report-builder/run", headers=hb, json={
        "dataset": "students",
        "filters": {"class_name": world["class_name"]}}).json()["row_count"] == 0


def test_backup_schedule_due_logic(client, world):
    from backend.app.api.v1.endpoints.phase7d import compute_next_due
    # daily: before time -> today, after -> tomorrow
    assert compute_next_due("daily", "02:00", after=datetime(2026, 1, 5, 1, 0)) == \
        datetime(2026, 1, 5, 2, 0)
    assert compute_next_due("daily", "02:00", after=datetime(2026, 1, 5, 3, 0)) == \
        datetime(2026, 1, 6, 2, 0)
    # weekly Monday(0): Wed 2026-01-07 -> Mon 2026-01-12
    assert compute_next_due("weekly", "02:00", weekday=0,
                            after=datetime(2026, 1, 7, 3, 0)) == datetime(2026, 1, 12, 2, 0)
    # monthly day 1: after Jan 1 02:00 -> Feb 1; Dec -> next year
    assert compute_next_due("monthly", "02:00", day_of_month=1,
                            after=datetime(2026, 12, 2, 0, 0)) == datetime(2027, 1, 1, 2, 0)
    h = _h(world["admin"])
    put = client.put("/api/v1/backup-schedule", headers=h, json={
        "frequency": "weekly", "time_of_day": "03:30", "weekday": 0,
        "retention_count": 4, "is_enabled": True})
    assert put.status_code == 200, put.text
    assert put.json()["next_due_at"] and put.json()["retention_count"] == 4
    check = client.get("/api/v1/backup-schedule/check", headers=h).json()
    assert check["due"] is False and check["frequency"] == "weekly"
    done = client.post("/api/v1/backup-schedule/mark-done", headers=h).json()
    assert done["last_backup_at"] and done["next_due_at"] > done["last_backup_at"]
    # disabled -> never due; viewer cannot change schedule
    client.put("/api/v1/backup-schedule", headers=h, json={
        "frequency": "daily", "time_of_day": "02:00", "is_enabled": False})
    assert client.get("/api/v1/backup-schedule/check", headers=h).json()["due"] is False
    assert client.put("/api/v1/backup-schedule", headers=_h(world["viewer"]),
                      json={"frequency": "daily"}).status_code == 403
    # restore enabled daily for other runs
    client.put("/api/v1/backup-schedule", headers=h, json={
        "frequency": "daily", "time_of_day": "02:00", "is_enabled": True})


def test_api_keys_hashed_scoped_public_reads(client, world, db):
    h = _h(world["admin"])
    docs = client.get("/api/v1/public-api/docs")
    assert docs.status_code == 200 and docs.json()["scopes"]
    created = client.post("/api/v1/api-keys", headers=h, json={
        "name": f"Integration {S}", "scopes": ["students:read", "fees:read"]})
    assert created.status_code == 201, created.text
    key = created.json()["api_key"]
    assert key.startswith("sfm_live_")
    db.expire_all()
    row = db.query(m.ApiKey).filter(m.ApiKey.id == created.json()["id"]).first()
    assert row.key_hash == hashlib.sha256(key.encode()).hexdigest()
    assert key not in (row.key_hash + row.key_prefix + row.name)  # plaintext not stored
    listed = client.get("/api/v1/api-keys", headers=h).json()
    assert all("api_key" not in k and "key_hash" not in k for k in listed)
    kh = {"X-API-Key": key}
    students = client.get(f"/api/v1/public-api/students?class_name={world['class_name']}",
                          headers=kh)
    assert students.status_code == 200 and len(students.json()) == 1
    assert client.get("/api/v1/public-api/fees?billing_year=2026", headers=kh).status_code == 200
    # scope enforcement + missing/invalid key
    assert client.get("/api/v1/public-api/payments", headers=kh).status_code == 403
    assert client.get("/api/v1/public-api/students").status_code == 401
    assert client.get("/api/v1/public-api/students",
                      headers={"X-API-Key": "sfm_live_wrong"}).status_code == 401
    assert client.post("/api/v1/api-keys", headers=h, json={
        "name": "bad", "scopes": ["students:write"]}).status_code == 422
    assert client.post("/api/v1/api-keys", headers=_h(world["viewer"]),
                       json={"name": "x"}).status_code == 403
    # key of school A cannot be revoked/seen by school B; revoke kills access
    hb = _h(world["admin_b"])
    assert client.post(f"/api/v1/api-keys/{created.json()['id']}/revoke",
                       headers=hb).status_code == 404
    assert client.post(f"/api/v1/api-keys/{created.json()['id']}/revoke",
                       headers=h).status_code == 200
    assert client.get("/api/v1/public-api/students", headers=kh).status_code == 401


def test_help_centre_seed_crud_visibility(client, world):
    h, hv = _h(world["admin"]), _h(world["viewer"])
    seed = client.post("/api/v1/help/seed", headers=h)
    assert seed.status_code == 201, seed.text
    assert client.post("/api/v1/help/seed", headers=h).json()["created"] == 0
    articles = client.get("/api/v1/help/articles", headers=hv).json()
    assert len(articles) >= 10
    assert any("Easypaisa" in a["body"] for a in articles)
    found = client.get("/api/v1/help/articles?search=journal", headers=hv).json()
    assert found and all("journal" in (a["title"] + a["body"]).lower() for a in found)
    draft = client.post("/api/v1/help/articles", headers=h, json={
        "title": f"Draft {S}", "category": "Internal", "body": "secret",
        "is_published": False})
    assert draft.status_code == 201
    assert all(a["id"] != draft.json()["id"]
               for a in client.get("/api/v1/help/articles", headers=hv).json())
    assert any(a["id"] == draft.json()["id"] for a in client.get(
        "/api/v1/help/articles?include_unpublished=true", headers=h).json())
    assert client.post("/api/v1/help/articles", headers=hv, json={
        "title": "x", "body": "y"}).status_code == 403
    hb = _h(world["admin_b"])
    assert client.put(f"/api/v1/help/articles/{draft.json()['id']}", headers=hb, json={
        "title": "hacked", "body": "x"}).status_code == 404
    assert client.delete(f"/api/v1/help/articles/{draft.json()['id']}",
                         headers=h).status_code == 200
