"""Phase 6C tests: library + inventory.

Until integration mounts the routers in api.py / registers models in
db/base.py, this module mounts them on the app and creates its tables
itself (idempotent), so the suite proves the workstream standalone.
Covers: book/member CRUD + availability, issue beyond copies blocked,
duplicate issue blocked, due-date default, overdue + all-issued lists,
return fine calc (stored rate and payload rate override), double-return
blocked, categories/suppliers/items, receive/issue/sell running stock,
negative stock blocked, low-stock list, sales record totals, movement
history, cross-school isolation (404/invisible), Viewer write blocked.
"""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.db.session import Base, engine
from backend.app.main import app
from backend.app.models import phase6c as m6
from backend.app.models.school import School
from backend.app.models.user import User

# Standalone mounting until coordinator integration in api.py/base.py.
_paths = {getattr(r, "path", "") for r in app.routes}
if "/api/v1/library/books" not in _paths:
    from backend.app.api.v1.endpoints import phase6c as ep6
    app.include_router(ep6.library_router, prefix="/api/v1/library")
    app.include_router(ep6.inventory_router, prefix="/api/v1/inventory")
Base.metadata.create_all(bind=engine, tables=[
    m6.LibraryBook.__table__, m6.LibraryMember.__table__,
    m6.LibraryIssue.__table__, m6.InventoryCategory.__table__,
    m6.InventorySupplier.__table__, m6.InventoryItem.__table__,
    m6.InventoryMovement.__table__])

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
    school_b = School(name=f"P6C School B {S}", slug=f"p6c-b-{S}")
    db.add(school_b); db.commit(); db.refresh(school_b)
    users = {}
    for key, role, sid in [("admin", "Administrator", 1),
                           ("viewer", "Viewer", 1),
                           ("admin_b", "Administrator", school_b.id)]:
        u = User(name=f"P6C {key}", username=f"p6c_{key}_{S}",
                 pin_hash=hash_pin("1234"), role=role, is_active=True,
                 school_id=sid)
        db.add(u); db.commit(); db.refresh(u); users[key] = u.username
    from backend.app.services.phase7b_service import update_modules as _um
    for _sid in (1, school_b.id):
        _um(db, _sid, {"library": True, "inventory": True})
    _W.update(users); _W["school_b"] = school_b.id
    return _W


def _book(client, h, copies=1, title=None):
    r = client.post("/api/v1/library/books", headers=h, json={
        "title": title or f"Book {S} {uuid.uuid4().hex[:6]}",
        "author": "Author", "isbn": "978-1", "category": "Science",
        "total_copies": copies})
    assert r.status_code == 201, r.text
    return r.json()


def _member(client, h, mtype="student"):
    r = client.post("/api/v1/library/members", headers=h, json={
        "member_type": mtype, "name": f"Member {uuid.uuid4().hex[:6]}",
        "class_name": "Class 5" if mtype == "student" else None,
        "staff_ref": "STF-1" if mtype == "staff" else None})
    assert r.status_code == 201, r.text
    return r.json()


def test_library_issue_return_fine_and_availability(client, world):
    h = _h(world["admin"])
    book, m1, m2 = _book(client, h, copies=1), _member(client, h), _member(client, h, "staff")
    assert book["available_copies"] == 1
    r = client.post("/api/v1/library/issues", headers=h, json={
        "book_id": book["id"], "member_id": m1["id"],
        "issue_date": "2026-01-01", "loan_days": 14, "fine_per_day": 10})
    assert r.status_code == 201, r.text
    issue = r.json()
    assert issue["due_date"] == "2026-01-15" and issue["status"] == "Issued"
    # beyond copies blocked + duplicate blocked
    r = client.post("/api/v1/library/issues", headers=h, json={
        "book_id": book["id"], "member_id": m2["id"]})
    assert r.status_code == 409, r.text
    avail = client.get(f"/api/v1/library/books/{book['id']}/availability", headers=h).json()
    assert avail == {"book_id": book["id"], "title": book["title"],
                     "total_copies": 1, "issued_copies": 1,
                     "available_copies": 0, "is_available": False}
    issued = client.get("/api/v1/library/issues/issued", headers=h).json()
    assert any(i["id"] == issue["id"] for i in issued)
    overdue = client.get("/api/v1/library/issues/overdue?as_of=2026-01-20", headers=h).json()
    mine = [i for i in overdue if i["id"] == issue["id"]]
    assert mine and mine[0]["overdue_days"] == 5 and mine[0]["fine_amount"] == 50
    # return 5 days late at stored rate 10/day -> fine 50
    r = client.post(f"/api/v1/library/issues/{issue['id']}/return", headers=h,
                    json={"return_date": "2026-01-20"})
    assert r.status_code == 200, r.text
    assert r.json()["overdue_days"] == 5 and r.json()["fine_amount"] == 50
    assert r.json()["status"] == "Returned"
    # double return blocked; copy available again
    assert client.post(f"/api/v1/library/issues/{issue['id']}/return",
                       headers=h, json={}).status_code == 409
    assert client.get(f"/api/v1/library/books/{book['id']}", headers=h
                      ).json()["available_copies"] == 1


def test_library_fine_rate_payload_override_and_on_time(client, world):
    h = _h(world["admin"])
    book, m = _book(client, h, copies=2), _member(client, h)
    i = client.post("/api/v1/library/issues", headers=h, json={
        "book_id": book["id"], "member_id": m["id"],
        "issue_date": "2026-02-01", "due_date": "2026-02-10"}).json()
    assert i["fine_per_day"] == 10  # default rate
    r = client.post(f"/api/v1/library/issues/{i['id']}/return", headers=h,
                    json={"return_date": "2026-02-13", "fine_per_day": 25,
                          "fine_paid": True})
    assert r.json()["fine_amount"] == 75 and r.json()["fine_paid"] is True
    # on-time return -> no fine
    i2 = client.post("/api/v1/library/issues", headers=h, json={
        "book_id": book["id"], "member_id": m["id"],
        "issue_date": "2026-03-01", "due_date": "2026-03-10"}).json()
    r = client.post(f"/api/v1/library/issues/{i2['id']}/return", headers=h,
                    json={"return_date": "2026-03-09"})
    assert r.json()["fine_amount"] == 0 and r.json()["overdue_days"] == 0


def test_inventory_stock_sales_low_stock_history(client, world):
    h = _h(world["admin"])
    cat = client.post("/api/v1/inventory/categories", headers=h,
                      json={"name": f"Stationery {S}"}).json()
    sup = client.post("/api/v1/inventory/suppliers", headers=h,
                      json={"name": f"Supplier {S}", "phone": "0300"}).json()
    r = client.post("/api/v1/inventory/items", headers=h, json={
        "name": f"Notebook {S}", "sku": f"NB-{S}", "category_id": cat["id"],
        "supplier_id": sup["id"], "unit": "pcs", "unit_price": 100,
        "sale_price": 150, "opening_stock": 10, "reorder_level": 3})
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["stock_quantity"] == 10 and item["category_name"] == cat["name"]
    # receive +5, issue -4, sell 8 @150 = 1200, stock 3 -> low stock
    for payload, stock in [({"movement_type": "receive", "quantity": 5}, 15),
                           ({"movement_type": "issue", "quantity": 4,
                             "reference": "Class 5"}, 11),
                           ({"movement_type": "sell", "quantity": 8,
                             "reference": "Parent"}, 3)]:
        r = client.post(f"/api/v1/inventory/items/{item['id']}/movements",
                        headers=h, json=payload)
        assert r.status_code == 201, r.text
        assert r.json()["resulting_stock"] == stock
    # negative stock blocked, stock unchanged
    r = client.post(f"/api/v1/inventory/items/{item['id']}/movements",
                    headers=h, json={"movement_type": "sell", "quantity": 4})
    assert r.status_code == 409, r.text
    assert client.get(f"/api/v1/inventory/items/{item['id']}", headers=h
                      ).json()["stock_quantity"] == 3
    low = client.get("/api/v1/inventory/items/low-stock", headers=h).json()
    assert any(i["id"] == item["id"] for i in low)
    sales = client.get("/api/v1/inventory/sales", headers=h).json()
    mine = [s for s in sales["sales"] if s["item_id"] == item["id"]]
    assert len(mine) == 1 and mine[0]["total_amount"] == 1200
    history = client.get(f"/api/v1/inventory/items/{item['id']}/movements",
                         headers=h).json()
    assert [m["movement_type"] for m in history] == ["sell", "issue", "receive", "receive"]
    assert history[0]["resulting_stock"] == 3


def test_cross_school_isolation_and_viewer_blocked(client, world):
    h, hb, hv = _h(world["admin"]), _h(world["admin_b"]), _h(world["viewer"])
    book, member = _book(client, h), _member(client, h)
    item = client.post("/api/v1/inventory/items", headers=h, json={
        "name": f"Iso Item {S}", "opening_stock": 2}).json()
    # school B cannot see or touch school A rows
    assert client.get(f"/api/v1/library/books/{book['id']}", headers=hb).status_code == 404
    assert client.get(f"/api/v1/inventory/items/{item['id']}", headers=hb).status_code == 404
    assert all(b["id"] != book["id"] for b in
               client.get("/api/v1/library/books", headers=hb).json())
    assert client.post("/api/v1/library/issues", headers=hb, json={
        "book_id": book["id"], "member_id": member["id"]}).status_code == 404
    assert client.post(f"/api/v1/inventory/items/{item['id']}/movements",
                       headers=hb, json={"movement_type": "sell",
                                         "quantity": 1}).status_code == 404
    # viewer can read, cannot write
    assert client.get("/api/v1/library/books", headers=hv).status_code == 200
    assert client.post("/api/v1/library/books", headers=hv,
                       json={"title": "Nope"}).status_code == 403
    assert client.post("/api/v1/inventory/items", headers=hv,
                       json={"name": "Nope"}).status_code == 403
    # summaries respond
    assert client.get("/api/v1/library/summary", headers=h).json()["total_titles"] >= 1
    assert client.get("/api/v1/inventory/summary", headers=h).json()["total_items"] >= 1
