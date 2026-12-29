"""Phase 4C tests: transport (+fee generation), payroll (+expense), timetable,
and cross-school isolation for all three."""
import sys
import uuid
from datetime import date
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest
from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]

def _headers(user):
    return {"Authorization": f"Bearer {create_access_token({'sub': user.username})}"}

_WORLD = {}

@pytest.fixture()
def world(client, db):
    if _WORLD:
        return _WORLD
    if not db.query(User).filter(User.username == "pytest_default_admin").first():
        db.add(User(name="Pytest Default Admin", username="pytest_default_admin",
                    pin_hash=hash_pin("1234"), role="Administrator",
                    is_active=True, school_id=1)); db.commit()
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default")); db.commit()
    super_admin = User(name="P4C Super", username=f"p4c_super_{SUFFIX}",
                       pin_hash=hash_pin("1234"), role="Administrator",
                       is_active=True, school_id=1, is_super_admin=True)
    db.add(super_admin); db.commit(); db.refresh(super_admin)
    resp = client.post("/api/v1/schools", headers=_headers(super_admin), json={
        "name": f"P4C School B {SUFFIX}", "slug": f"p4c-b-{SUFFIX}", "plan": "Basic",
        "admin_name": "B Admin", "admin_username": f"p4c_b_{SUFFIX}", "admin_pin": "567890"})
    assert resp.status_code == 201, resp.text
    b_admin = db.query(User).filter(User.username == f"p4c_b_{SUFFIX}").first()
    b_admin.must_change_pin = False  # first-login PIN change done
    db.expire_on_commit = False
    db.commit()
    _WORLD.update(super=super_admin, b_admin=b_admin)
    return _WORLD

def _make_student(client, headers, tag):
    resp = client.post("/api/v1/students", headers=headers, json={
        "student_id": f"P4C-{tag}-{uuid.uuid4().hex[:8].upper()}",
        "first_name": f"P4C{tag}", "last_name": "Test", "father_name": "Father",
        "guardian_phone": "03" + str(uuid.uuid4().int)[:9],
        "class_name": "P4C Class", "section": "A",
        "admission_date": date.today().isoformat(), "monthly_fee": 5000, "discount": 0})
    assert resp.status_code in (200, 201), resp.text
    return resp.json()

def test_transport_route_assignment_and_fee_generation(client, world):
    h = _headers(world["super"])
    v = client.post("/api/v1/transport/vehicles", headers=h, json={
        "registration_number": f"ABC-{SUFFIX}", "vehicle_type": "Van", "capacity": 15,
        "driver_name": "Driver One"})
    assert v.status_code == 201, v.text
    r = client.post("/api/v1/transport/routes", headers=h, json={
        "name": f"Route {SUFFIX}", "start_point": "School", "end_point": "Town",
        "stops": "Stop A, Stop B", "monthly_fee": 2000, "vehicle_id": v.json()["id"]})
    assert r.status_code == 201, r.text
    student = _make_student(client, h, "T")
    a = client.post("/api/v1/transport/assignments", headers=h, json={
        "student_id": student["id"], "route_id": r.json()["id"], "pickup_stop": "Stop A"})
    assert a.status_code == 201, a.text
    assert a.json()["monthly_fee"] == 2000
    routes = client.get("/api/v1/transport/routes", headers=h).json()
    mine = [x for x in routes if x["id"] == r.json()["id"]][0]
    assert mine["assigned_students"] == 1
    # Fee generation includes transport charge (5000 tuition fallback + 2000)
    gen = client.post("/api/v1/fee-generation/generate", headers=h, json={
        "billing_year": 2027, "billing_month": 3, "class_name": "All",
        "student_ids": [student["id"]]})
    assert gen.status_code in (200, 201), gen.text
    fees = client.get(f"/api/v1/monthly-fees/students/{student['id']}", headers=h)
    if fees.status_code != 200:
        fees = client.get("/api/v1/monthly-fees", headers=h,
                          params={"student_id": student["id"]})
    assert fees.status_code == 200, fees.text
    data = fees.json()
    items = data if isinstance(data, list) else data.get("items", data.get("fees", []))
    march = [f for f in items if f.get("billing_year") == 2027 and f.get("billing_month") == 3]
    assert march, data
    assert march[0]["current_amount"] == 7000, march[0]
    head_names = [i["head_name"] for i in march[0].get("items", [])]
    assert "Transport Fee" in head_names
    # Cleanup so later fee-generation tests see a clean world
    client.delete(f"/api/v1/transport/assignments/{a.json()['id']}", headers=h)
    client.delete(f"/api/v1/students/{student['id']}", headers=h)

def test_payroll_run_finalize_creates_expense_and_payslip_print(client, world):
    h = _headers(world["super"])
    s = client.post("/api/v1/payroll/staff", headers=h, json={
        "name": f"Teacher {SUFFIX}", "designation": "Teacher",
        "basic_salary": 50000, "allowances": 5000, "deductions": 2000})
    assert s.status_code == 201, s.text
    assert s.json()["net_salary"] == 53000
    run = client.post("/api/v1/payroll/runs", headers=h,
                      json={"payroll_year": 2030 + (int(SUFFIX[:2], 16) % 60), "payroll_month": 1 + (int(SUFFIX[2:4], 16) % 12)})
    assert run.status_code == 201, run.text
    run = run.json()
    assert run["total_amount"] >= 53000 and run["payslips"]
    dup = client.post("/api/v1/payroll/runs", headers=h,
                      json={"payroll_year": 2030 + (int(SUFFIX[:2], 16) % 60), "payroll_month": 1 + (int(SUFFIX[2:4], 16) % 12)})
    assert dup.status_code == 400
    slip = [p for p in run["payslips"] if p["staff_id"] == s.json()["id"]][0]
    upd = client.put(f"/api/v1/payroll/payslips/{slip['id']}", headers=h, json={"bonus": 1000})
    assert upd.status_code == 200 and upd.json()["net_pay"] == 54000
    fin = client.post(f"/api/v1/payroll/runs/{run['id']}/finalize", headers=h)
    assert fin.status_code == 200, fin.text
    assert fin.json()["status"] == "Finalized" and fin.json()["expense_id"]
    exp = client.get(f"/api/v1/expenses/{fin.json()['expense_id']}", headers=h)
    assert exp.status_code == 200 and exp.json()["amount"] == fin.json()["total_amount"]
    page = client.get(f"/api/v1/payroll/payslips/{slip['id']}/print", headers=h)
    assert page.status_code == 200 and "Payslip" in page.text and "54,000" in page.text
    locked = client.put(f"/api/v1/payroll/payslips/{slip['id']}", headers=h, json={"bonus": 5})
    assert locked.status_code == 400

def test_timetable_grid_conflicts_and_print(client, world):
    h = _headers(world["super"])
    e = client.post("/api/v1/timetable", headers=h, json={
        "class_name": f"P4C Class {SUFFIX}", "section": "A", "day_of_week": "Monday",
        "period_number": 1, "subject": "Mathematics", "teacher_name": f"Ms {SUFFIX}"})
    assert e.status_code == 201, e.text
    clash = client.post("/api/v1/timetable", headers=h, json={
        "class_name": f"P4C Class {SUFFIX}", "section": "A", "day_of_week": "Monday",
        "period_number": 1, "subject": "English"})
    assert clash.status_code == 400
    teacher_clash = client.post("/api/v1/timetable", headers=h, json={
        "class_name": f"P4C Class2 {SUFFIX}", "section": "A", "day_of_week": "Monday",
        "period_number": 1, "subject": "Science", "teacher_name": f"Ms {SUFFIX}"})
    assert teacher_clash.status_code == 400
    bad_day = client.post("/api/v1/timetable", headers=h, json={
        "class_name": f"P4C Class {SUFFIX}", "day_of_week": "Sunday", "period_number": 2, "subject": "Art"})
    assert bad_day.status_code == 400
    grid = client.get("/api/v1/timetable", headers=h, params={"class_name": f"P4C Class {SUFFIX}"})
    assert grid.status_code == 200 and any(x["subject"] == "Mathematics" for x in grid.json())
    page = client.get("/api/v1/timetable/print", headers=h, params={"class_name": f"P4C Class {SUFFIX}"})
    assert page.status_code == 200 and "Mathematics" in page.text

def test_phase4c_cross_school_isolation(client, world):
    hb = _headers(world["b_admin"])
    # School B sees none of school 1's transport/payroll/timetable rows
    assert client.get("/api/v1/transport/routes", headers=hb).json() == []
    assert client.get("/api/v1/transport/assignments", headers=hb).json() == []
    assert client.get("/api/v1/payroll/staff", headers=hb).json() == []
    assert client.get("/api/v1/payroll/runs", headers=hb).json() == []
    assert client.get("/api/v1/timetable", headers=hb).json() == []
    # School B cannot assign school 1's student/route (ids do not resolve)
    h = _headers(world["super"])
    routes = client.get("/api/v1/transport/routes", headers=h).json()
    assert routes
    resp = client.post("/api/v1/transport/assignments", headers=hb, json={
        "student_id": 999999, "route_id": routes[0]["id"]})
    assert resp.status_code == 404
