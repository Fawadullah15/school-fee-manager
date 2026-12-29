"""Phase 4 tests: parent portal + notices isolation.

Proves: parent sees only own linked children (unlinked child 404),
cross-school parents/notices are invisible, parent tokens cannot act as
staff tokens (and vice versa), notices respect school/class audience,
and PIN lockout works.
"""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]
PHONE_A = "03" + str(uuid.uuid4().int)[:9]
PHONE_B = "03" + str(uuid.uuid4().int)[:9]
PHONE_C = "03" + str(uuid.uuid4().int)[:9]  # school B parent, same PIN as A


def _headers(user):
    return {"Authorization": f"Bearer {create_access_token({'sub': user.username})}"}


def _make_student(db, school_id, tag, phone, class_name="Class 1"):
    student = Student(
        school_id=school_id,
        student_id=f"P4-{tag}-{uuid.uuid4().hex[:8].upper()}",
        first_name=f"P4{tag}{SUFFIX}",
        last_name="Test",
        father_name="Father",
        guardian_phone=phone,
        class_name=class_name,
        section="A",
        admission_date=date.today().isoformat(),
        monthly_fee=5000,
        discount=0,
        status="Active",
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


_WORLD = {}


@pytest.fixture()
def world(client, db):
    if _WORLD:
        return _WORLD
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(
        name="P4 Admin", username=f"p4_admin_{SUFFIX}",
        pin_hash=hash_pin("1234"), role="Administrator",
        is_active=True, school_id=1, is_super_admin=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)

    # School B + its admin via API
    resp = client.post(
        "/api/v1/schools", headers=_headers(admin),
        json={
            "name": f"P4 School B {SUFFIX}", "slug": f"p4-school-b-{SUFFIX}",
            "plan": "Basic", "admin_name": "B Admin",
            "admin_username": f"p4_b_admin_{SUFFIX}", "admin_pin": "567890",
        },
    )
    assert resp.status_code == 201, resp.text
    school_b = resp.json()
    admin_b = db.query(User).filter(
        User.username == f"p4_b_admin_{SUFFIX}").first()
    admin_b.must_change_pin = False  # first-login PIN change done
    db.expire_on_commit = False
    db.commit()

    child_a1 = _make_student(db, 1, "A1", PHONE_A)
    child_a2 = _make_student(db, 1, "A2", PHONE_B, class_name="Class 2")
    child_b = _make_student(db, school_b["id"], "B1", PHONE_C)

    # Fee + payment for child A1
    fee = MonthlyFee(
        school_id=1, student_id=child_a1.id, billing_year=2026,
        billing_month=12, billing_period="December 2026",
        class_name="Class 1", current_amount=5000, previous_arrears=0,
        total_due=5000, paid_amount=2000, status="Partially Paid",
    )
    db.add(fee)
    db.add(Payment(
        school_id=1, receipt_number=f"REC-P4-{SUFFIX}",
        student_id=child_a1.id, payment_date="2026-12-10", amount=2000,
        payment_method="Cash", is_reversed=False,
    ))
    db.commit()

    # Parent accounts via API (auto-link by guardian phone)
    ra = client.post(
        "/api/v1/parent-portal/accounts", headers=_headers(admin),
        json={"name": "Parent A", "phone": PHONE_A, "pin": "111111"},
    )
    assert ra.status_code == 201, ra.text
    rb = client.post(
        "/api/v1/parent-portal/accounts", headers=_headers(admin),
        json={"name": "Parent B", "phone": PHONE_B, "pin": "222222"},
    )
    assert rb.status_code == 201, rb.text
    rc = client.post(
        "/api/v1/parent-portal/accounts", headers=_headers(admin_b),
        json={"name": "Parent C", "phone": PHONE_C, "pin": "111111"},
    )
    assert rc.status_code == 201, rc.text

    # Issued PINs force a first-login change; fixtures simulate it done.
    from backend.app.models.parent_portal import ParentAccount as _PA
    db.query(_PA).filter(_PA.phone.in_([PHONE_A, PHONE_B, PHONE_C])).update(
        {_PA.must_change_pin: False}, synchronize_session=False)
    db.expire_on_commit = False
    db.commit()
    _WORLD.update({
        "admin": admin, "admin_b": admin_b, "school_b": school_b,
        "child_a1": child_a1.id, "child_a2": child_a2.id, "child_b": child_b.id,
        "parent_a": ra.json(), "parent_b": rb.json(), "parent_c": rc.json(),
    })
    return _WORLD


def _parent_token(client, phone, pin, slug=None):
    body = {"phone": phone, "pin": pin}
    if slug:
        body["school_slug"] = slug
    resp = client.post("/api/v1/parent-portal/login", json=body)
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_auto_link_and_children_balances(client, world):
    assert [c["student_id"] for c in world["parent_a"]["children"]] == [
        world["child_a1"]]
    headers = _parent_token(client, PHONE_A, "111111")
    resp = client.get("/api/v1/parent-portal/children", headers=headers)
    assert resp.status_code == 200
    children = resp.json()
    assert len(children) == 1
    assert children[0]["balance"] == 3000
    assert children[0]["total_paid"] == 2000


def test_parent_cannot_see_other_child(client, world):
    headers_a = _parent_token(client, PHONE_A, "111111")
    # Own child detail works with fees + receipts
    resp = client.get(
        f"/api/v1/parent-portal/children/{world['child_a1']}",
        headers=headers_a)
    assert resp.status_code == 200
    assert resp.json()["payments"][0]["receipt_number"] == f"REC-P4-{SUFFIX}"
    # Other parent's child in same school: 404, no data
    resp = client.get(
        f"/api/v1/parent-portal/children/{world['child_a2']}",
        headers=headers_a)
    assert resp.status_code == 404
    # Child in another school: 404
    resp = client.get(
        f"/api/v1/parent-portal/children/{world['child_b']}",
        headers=headers_a)
    assert resp.status_code == 404


def test_cross_school_accounts_and_notices_isolated(client, world):
    # School B admin lists only School B parents
    resp = client.get("/api/v1/parent-portal/accounts",
                      headers=_headers(world["admin_b"]))
    assert resp.status_code == 200
    phones = [a["phone"] for a in resp.json()]
    assert PHONE_C in phones and PHONE_A not in phones
    # School B admin cannot reset School A parent's PIN
    resp = client.post(
        f"/api/v1/parent-portal/accounts/{world['parent_a']['id']}/reset-pin",
        headers=_headers(world["admin_b"]))
    assert resp.status_code == 404
    # Notices: school A school-wide + class; school B school-wide
    for headers, payload in [
        (_headers(world["admin"]),
         {"title": f"A school {SUFFIX}", "body": "Hello A", "audience": "school"}),
        (_headers(world["admin"]),
         {"title": f"A class2 {SUFFIX}", "body": "Class 2 only",
          "audience": "class", "class_name": "Class 2"}),
        (_headers(world["admin_b"]),
         {"title": f"B school {SUFFIX}", "body": "Hello B", "audience": "school"}),
    ]:
        r = client.post("/api/v1/parent-portal/notices",
                        headers=headers, json=payload)
        assert r.status_code == 201, r.text
    # Parent A (child in Class 1): sees A school-wide only
    headers_a = _parent_token(client, PHONE_A, "111111")
    titles = [n["title"] for n in client.get(
        "/api/v1/parent-portal/my-notices", headers=headers_a).json()]
    assert f"A school {SUFFIX}" in titles
    assert f"A class2 {SUFFIX}" not in titles
    assert f"B school {SUFFIX}" not in titles
    # Parent B (child in Class 2): sees both A notices, never B's
    headers_b = _parent_token(client, PHONE_B, "222222")
    titles = [n["title"] for n in client.get(
        "/api/v1/parent-portal/my-notices", headers=headers_b).json()]
    assert f"A school {SUFFIX}" in titles
    assert f"A class2 {SUFFIX}" in titles
    assert f"B school {SUFFIX}" not in titles


def test_token_types_not_interchangeable(client, world):
    headers_a = _parent_token(client, PHONE_A, "111111")
    # Parent token on staff endpoint -> 403 (role separation R1)
    assert client.get("/api/v1/students",
                      headers=headers_a).status_code == 403
    # Staff token on parent endpoint -> 401
    assert client.get("/api/v1/parent-portal/children",
                      headers=_headers(world["admin"])).status_code == 401
    # No token -> 401
    assert client.get("/api/v1/parent-portal/children").status_code == 401


def test_wrong_pin_and_lockout(client, world):
    phone = "03" + str(uuid.uuid4().int)[:9]
    r = client.post(
        "/api/v1/parent-portal/accounts", headers=_headers(world["admin"]),
        json={"name": "Lock Test", "phone": phone, "pin": "333333",
              "auto_link_by_phone": False})
    assert r.status_code == 201, r.text
    for _ in range(5):
        resp = client.post("/api/v1/parent-portal/login",
                           json={"phone": phone, "pin": "999999"})
        assert resp.status_code == 401
    # Locked: even the correct PIN is refused now
    resp = client.post("/api/v1/parent-portal/login",
                       json={"phone": phone, "pin": "333333"})
    assert resp.status_code == 401
    # Admin PIN reset unlocks and returns a fresh PIN once
    account_id = r.json()["id"]
    resp = client.post(
        f"/api/v1/parent-portal/accounts/{account_id}/reset-pin",
        headers=_headers(world["admin"]))
    assert resp.status_code == 200
    new_pin = resp.json()["pin"]
    assert new_pin and new_pin != "333333"
    assert client.post("/api/v1/parent-portal/login",
                       json={"phone": phone, "pin": new_pin}).status_code == 200
