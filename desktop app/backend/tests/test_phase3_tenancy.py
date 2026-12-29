"""Phase 3 tests: multi-school isolation, migration backfill, plans.

Proves cross-school access is impossible through the API (list, detail,
create-stamping, cross-write refusal), existing data migrates to the
default school, and plan enforcement is OFF by default.
"""
import sys
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

import pytest
from sqlalchemy import create_engine, inspect, text

from backend.app.core.config import settings
from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

SUFFIX = uuid.uuid4().hex[:8]

def _current_alembic_head():
    """Head revision from the migration scripts (never hard-code it:
    later phases add revisions and the drill must land on the real head)."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    return ScriptDirectory.from_config(cfg).get_current_head()



def _headers(user):
    return {"Authorization": f"Bearer {create_access_token({'sub': user.username})}"}


def _student_payload(tag):
    return {
        "student_id": f"P3-{tag}-{uuid.uuid4().hex[:8].upper()}",
        "first_name": f"P3{tag}{SUFFIX}",
        "last_name": "Test",
        "father_name": "Father",
        "guardian_phone": "03" + str(uuid.uuid4().int)[:9],
        "class_name": "Class 1",
        "section": "A",
        "admission_date": date.today().isoformat(),
        "monthly_fee": 5000,
        "discount": 0,
    }


_WORLD = {}


@pytest.fixture()
def world(client, db):
    if _WORLD:
        return _WORLD
    """Super-admin (school 1) + School B with its own admin, via API."""
    # Ensure default school exists
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    super_admin = User(
        name="P3 Super", username=f"p3_super_{SUFFIX}",
        pin_hash=hash_pin("1234"), role="Administrator",
        is_active=True, school_id=1, is_super_admin=True,
    )
    db.add(super_admin)
    db.commit()
    db.refresh(super_admin)

    resp = client.post(
        "/api/v1/schools",
        headers=_headers(super_admin),
        json={
            "name": f"School B {SUFFIX}",
            "slug": f"school-b-{SUFFIX}",
            "plan": "Basic",
            "admin_name": "B Admin",
            "admin_username": f"p3_b_admin_{SUFFIX}",
            "admin_pin": "567890",
        },
    )
    assert resp.status_code == 201, resp.text
    school_b = resp.json()
    admin_b = db.query(User).filter(
        User.username == f"p3_b_admin_{SUFFIX}"
    ).first()
    assert admin_b is not None and admin_b.school_id == school_b["id"]
    admin_b.must_change_pin = False  # first-login PIN change done
    db.expire_on_commit = False
    db.commit()
    _WORLD.update({"super": super_admin, "school_b": school_b, "admin_b": admin_b})
    return _WORLD


def test_schools_list_visibility(client, world):
    # Super-admin sees all schools
    resp = client.get("/api/v1/schools", headers=_headers(world["super"]))
    assert resp.status_code == 200
    slugs = [s["slug"] for s in resp.json()]
    assert "default" in slugs and world["school_b"]["slug"] in slugs
    # School B admin sees only School B
    resp = client.get("/api/v1/schools", headers=_headers(world["admin_b"]))
    assert resp.status_code == 200
    assert [s["id"] for s in resp.json()] == [world["school_b"]["id"]]


def test_student_isolation_list_and_detail(client, world):
    # Create one student in each school through the API
    ra = client.post("/api/v1/students", headers=_headers(world["super"]),
                     json=_student_payload("A"))
    # super-admin without switcher is platform view; stamp defaults to 1
    assert ra.status_code == 201, ra.text
    rb = client.post("/api/v1/students", headers=_headers(world["admin_b"]),
                     json=_student_payload("B"))
    assert rb.status_code == 201, rb.text
    a_id, b_id = ra.json()["id"], rb.json()["id"]

    # School B list contains B student, never A student
    resp = client.get("/api/v1/students?page_size=100",
                      headers=_headers(world["admin_b"]))
    assert resp.status_code == 200
    ids = [s["id"] for s in resp.json().get("items", resp.json())]
    assert b_id in ids and a_id not in ids

    # Cross-school detail access 404s both ways
    assert client.get(f"/api/v1/students/{a_id}",
                      headers=_headers(world["admin_b"])).status_code == 404
    headers_a = {**_headers(world["super"]), "X-School-Id": "1"}
    assert client.get(f"/api/v1/students/{b_id}",
                      headers=headers_a).status_code == 404
    # Own detail works
    assert client.get(f"/api/v1/students/{b_id}",
                      headers=_headers(world["admin_b"])).status_code == 200


def test_super_admin_switcher_scopes(client, world):
    headers_b = {**_headers(world["super"]),
                 "X-School-Id": str(world["school_b"]["id"])}
    resp = client.get("/api/v1/schools/current", headers=headers_b)
    assert resp.status_code == 200
    assert resp.json()["id"] == world["school_b"]["id"]
    # Normal user cannot switch into another school via header
    headers_spoof = {**_headers(world["admin_b"]), "X-School-Id": "1"}
    resp = client.get("/api/v1/schools/current", headers=headers_spoof)
    assert resp.json()["id"] == world["school_b"]["id"]


def test_cross_school_write_refused(db, world):
    from backend.app.db.tenancy import apply_tenant_context

    apply_tenant_context(db, world["admin_b"])
    evil = Student(
        student_id=f"P3-EVIL-{SUFFIX}", first_name="Evil", father_name="X",
        guardian_phone="03000000000", class_name="Class 1",
        admission_date=date.today().isoformat(), school_id=1,
    )
    db.add(evil)
    with pytest.raises(Exception):
        db.commit()
    db.rollback()
    db.info.pop("tenant_school_id", None)


def test_non_super_cannot_create_school(client, world):
    resp = client.post("/api/v1/schools", headers=_headers(world["admin_b"]),
                       json={"name": "Nope School"})
    assert resp.status_code == 403


def test_plans_and_enforcement_off_by_default(client, world, db):
    assert settings.LICENSE_AUTH_ENABLED is False
    resp = client.get("/api/v1/schools/plans", headers=_headers(world["admin_b"]))
    assert resp.status_code == 200
    body = resp.json()
    assert body["licensing_enforced"] is False
    assert [p["name"] for p in body["plans"]] == ["Trial", "Basic", "Pro"]

    # Even an expired school can create students while gate is OFF
    from backend.app.services.plan_service import enforce_plan
    school = db.query(School).filter(School.id == world["school_b"]["id"]).first()
    school.plan_expires_at = datetime.now(timezone.utc) - timedelta(days=1)
    db.commit()
    assert enforce_plan(db, school, resource="students") == {"enforced": False}
    # With gate ON, expiry blocks
    settings.LICENSE_AUTH_ENABLED = True
    try:
        with pytest.raises(Exception):
            enforce_plan(db, school, resource="students")
    finally:
        settings.LICENSE_AUTH_ENABLED = False
        school.plan_expires_at = None
        db.commit()


def test_migration_backfills_existing_data(tmp_path):
    """Pre-Phase-3 DB (no schools/school_id) upgrades; rows -> school 1."""
    import backend.app.db.base as base
    from backend.app.db.session import _run_alembic_migrations

    eng = create_engine(f"sqlite:///{tmp_path}/old.db")
    with eng.begin() as conn:
        conn.execute(text(
            "CREATE TABLE students (id INTEGER PRIMARY KEY, student_id VARCHAR(50),"
            " first_name VARCHAR(100), father_name VARCHAR(150),"
            " guardian_phone VARCHAR(30), class_name VARCHAR(50),"
            " admission_date VARCHAR(20), monthly_fee FLOAT, discount FLOAT,"
            " sibling_concession_type VARCHAR(20),"
            " sibling_concession_value FLOAT, status VARCHAR(20),"
            " created_at DATETIME, updated_at DATETIME)"
        ))
        conn.execute(text(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, name VARCHAR(100),"
            " username VARCHAR(50), pin_hash VARCHAR(255), role VARCHAR(30),"
            " is_active BOOLEAN, failed_attempts INTEGER,"
            " totp_secret VARCHAR(64), totp_enabled BOOLEAN,"
            " created_at DATETIME, updated_at DATETIME)"
        ))
        conn.execute(text(
            "INSERT INTO students (student_id, first_name, father_name,"
            " guardian_phone, class_name, admission_date, monthly_fee,"
            " discount, sibling_concession_type, sibling_concession_value,"
            " status, created_at, updated_at) VALUES ('OLD-1','Old','F',"
            " '0300','Class 1','2026-01-01',1000,0,'None',0,'Active',"
            " CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        ))
        conn.execute(text(
            "INSERT INTO users (name, username, pin_hash, role, is_active,"
            " failed_attempts, totp_enabled, created_at, updated_at) VALUES"
            " ('Old Admin','old_admin_p3','x','Administrator',1,0,0,"
            " CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        ))
    existing_before = set(inspect(eng).get_table_names())
    _run_alembic_migrations(eng, existing_before, set(base.Base.metadata.tables))

    insp = inspect(eng)
    assert "schools" in insp.get_table_names()
    with eng.connect() as conn:
        assert conn.execute(text(
            "SELECT school_id FROM students WHERE student_id='OLD-1'"
        )).scalar() == 1
        assert conn.execute(text(
            "SELECT school_id FROM users WHERE username='old_admin_p3'"
        )).scalar() == 1
        assert conn.execute(text(
            "SELECT name FROM schools WHERE id=1"
        )).scalar() == "Default School"
        assert conn.execute(text(
            "SELECT version_num FROM alembic_version"
        )).scalar() == _current_alembic_head()
        assert int(_current_alembic_head().split("_")[0]) >= 7
