"""Hardening (backend data stream) tests.

Covers: TTL cache (expiry/cap/invalidation/school isolation), WebP
conversion, pagination caps, payment idempotency (header + body key,
409 on payload mismatch), N+1 query counts on hot list paths, the
DB-backed job queue, automatic backup snapshots, and migration 016
being the single Alembic head after 015.
"""
import base64
import io
import json
import sys
import time
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app
from backend.app.db.session import SessionLocal, engine

client = TestClient(app)
TAG = uuid.uuid4().hex[:8]


def _make_student_and_fee():
    code = f"HARD-{TAG}-{uuid.uuid4().hex[:6]}"
    class_name = f"HardClass-{TAG}-{uuid.uuid4().hex[:4]}"
    s_res = client.post("/api/v1/students", json={
        "student_id": code, "first_name": "Hard", "last_name": "Test",
        "father_name": "Parent", "guardian_phone": "03001112233",
        "class_name": class_name, "admission_date": "2026-08-01",
        "monthly_fee": 5000.0, "discount": 0.0, "status": "Active"})
    assert s_res.status_code == 201, s_res.text
    student_id = s_res.json()["id"]
    heads = client.get("/api/v1/fee-heads").json()
    t_head = next(h for h in heads if h["name"] == "Tuition Fee")
    client.post("/api/v1/fee-structures", json={
        "class_name": class_name, "name": f"{class_name} Standard",
        "effective_from": "2026-08-01",
        "items": [{"fee_head_id": t_head["id"], "amount": 5000.0}]})
    client.post("/api/v1/fee-generation/generate", json={
        "billing_year": 2026, "billing_month": 8, "class_name": class_name})
    fee_res = client.get(
        f"/api/v1/monthly-fees?student_id={student_id}&billing_month=8")
    assert fee_res.json()["items"], fee_res.text
    return student_id


# ---------------------------------------------------------------- cache
def test_cache_ttl_cap_and_invalidation():
    from backend.app.core.cache import TTLCache, school_key
    c = TTLCache(max_entries=3, default_ttl=60)
    c.set("a", 1, ttl=0.05)
    assert c.get("a") == 1
    time.sleep(0.07)
    assert c.get("a") is None  # expired
    for i in range(5):
        c.set(f"k{i}", i)
    assert len(c) == 3  # hard cap, LRU eviction
    assert c.get("k4") == 4 and c.get("k0") is None
    c.set(school_key(1, "theme"), "one")
    c.set(school_key(2, "theme"), "two")
    assert c.get(school_key(1, "theme")) == "one"
    assert c.get(school_key(2, "theme")) == "two"  # no cross-school leak
    assert c.invalidate_prefix("school:1:") == 1
    assert c.get(school_key(2, "theme")) == "two"
    calls = []
    assert c.get_or_set("x", lambda: calls.append(1) or 9) == 9
    assert c.get_or_set("x", lambda: calls.append(1) or 9) == 9
    assert len(calls) == 1


def test_theme_cache_is_school_scoped():
    from backend.app.services import phase7b_service as svc
    from backend.app.models.school import School
    db = SessionLocal()
    try:
        other_school = School(name=f"Hard Other {TAG}",
                              slug=f"hard-other-{TAG}", plan="Trial",
                              is_active=True)
        db.add(other_school)
        db.commit()
        db.refresh(other_school)
        svc.update_theme(db, 1, {"primary_color": "#111111"})
        assert svc.get_theme(db, 1)["primary_color"] == "#111111"
        other = svc.get_theme(db, other_school.id)
        assert other["primary_color"] != "#111111"
        svc.update_theme(db, 1, {"primary_color": "#222222"})
        # Write invalidated the cached copy.
        assert svc.get_theme(db, 1)["primary_color"] == "#222222"
    finally:
        db.close()


# ----------------------------------------------------------------- webp
def _png_data_uri(size=(800, 600)):
    PIL = pytest.importorskip("PIL")
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", size, (20, 120, 200)).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(
        buf.getvalue()).decode()


def test_webp_conversion_and_fallbacks():
    from backend.app.core.images import convert_data_uri_to_webp, \
        pillow_available
    png = _png_data_uri()
    out = convert_data_uri_to_webp(png, max_dimension=256)
    if pillow_available():
        assert out.startswith("data:image/webp;base64,")
        from PIL import Image
        raw = base64.b64decode(out.split(",", 1)[1])
        with Image.open(io.BytesIO(raw)) as img:
            assert img.format == "WEBP"
            assert max(img.size) <= 256
    else:
        assert out == png
    svg = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="
    assert convert_data_uri_to_webp(svg) == svg  # SVG kept as-is
    url = "https://example.com/logo.png"
    assert convert_data_uri_to_webp(url) == url  # never fetched
    bad = "data:image/png;base64,not-real-png"
    assert convert_data_uri_to_webp(bad) == bad  # graceful fallback
    assert convert_data_uri_to_webp(None) is None


def test_logo_upload_stores_webp_when_pillow_available():
    from backend.app.core.images import pillow_available
    png = _png_data_uri((400, 300))
    res = client.post("/api/v1/school-profile/logo",
                      json={"logo_data": png})
    assert res.status_code == 200, res.text
    stored = res.json()["logo_data"]
    if pillow_available():
        assert stored.startswith("data:image/webp;base64,")
    else:
        assert stored == png
    client.delete("/api/v1/school-profile/logo")


# ------------------------------------------------------------ pagination
def test_pagination_caps():
    assert client.get("/api/v1/students?page_size=201").status_code == 422
    assert client.get("/api/v1/students?page_size=200").status_code == 200
    assert client.get("/api/v1/dues/students?page_size=201").status_code == 422
    assert client.get("/api/v1/payments?page_size=201").status_code == 422
    assert client.get("/api/v1/monthly-fees?page_size=201").status_code == 422
    assert client.get("/api/v1/library/books?limit=501").status_code == 422
    res = client.get("/api/v1/library/books?limit=5&offset=0")
    assert res.status_code == 200 and isinstance(res.json(), list)
    assert len(res.json()) <= 5


# ------------------------------------------------------------ idempotency
def test_payment_idempotency_header_replay_and_conflict():
    student_id = _make_student_and_fee()
    key = f"hard-{TAG}-{uuid.uuid4().hex}"
    payload = {"student_id": student_id, "amount": 2000.0,
               "payment_method": "Cash", "payment_date": "2026-08-05"}
    first = client.post("/api/v1/payments", json=payload,
                        headers={"Idempotency-Key": key})
    assert first.status_code == 201, first.text
    replay = client.post("/api/v1/payments", json=payload,
                         headers={"Idempotency-Key": key})
    assert replay.status_code == 201
    assert replay.json()["id"] == first.json()["id"]
    assert replay.json()["receipt_number"] == first.json()["receipt_number"]

    listed = client.get(f"/api/v1/payments?student_id={student_id}")
    assert listed.json()["total"] == 1  # not double-charged

    conflict = client.post(
        "/api/v1/payments",
        json={**payload, "amount": 1000.0},
        headers={"Idempotency-Key": key})
    assert conflict.status_code == 409

    mismatch = client.post(
        "/api/v1/payments",
        json={**payload, "idempotency_key": "different-body-key"},
        headers={"Idempotency-Key": key})
    assert mismatch.status_code == 400


def test_payment_idempotency_body_key_still_works():
    student_id = _make_student_and_fee()
    key = f"body-{TAG}-{uuid.uuid4().hex}"
    payload = {"student_id": student_id, "amount": 1500.0,
               "payment_method": "Cash", "payment_date": "2026-08-06",
               "idempotency_key": key}
    first = client.post("/api/v1/payments", json=payload)
    assert first.status_code == 201, first.text
    replay = client.post("/api/v1/payments", json=payload)
    assert replay.json()["id"] == first.json()["id"]
    conflict = client.post("/api/v1/payments",
                           json={**payload, "amount": 500.0})
    assert conflict.status_code == 409


# ------------------------------------------------------------- N+1 counts
class _Counter:
    def __init__(self):
        self.n = 0

    def __call__(self, conn, cursor, statement, parameters, context,
                 executemany):
        self.n += 1


def _count_queries(fn):
    counter = _Counter()
    event.listen(engine, "before_cursor_execute", counter)
    try:
        result = fn()
    finally:
        event.remove(engine, "before_cursor_execute", counter)
    return result, counter.n


def test_library_list_query_counts_are_constant():
    from backend.app.api.v1.endpoints import phase6c
    from backend.app.models.phase6c import (InventoryCategory,
                                            InventoryItem,
                                            InventorySupplier, LibraryBook,
                                            LibraryIssue, LibraryMember)
    db = SessionLocal()
    try:
        member = LibraryMember(school_id=1, member_type="student",
                               name=f"Hard Member {TAG}")
        cat = InventoryCategory(school_id=1, name=f"Hard Cat {TAG}")
        sup = InventorySupplier(school_id=1, name=f"Hard Sup {TAG}")
        db.add_all([member, cat, sup])
        db.flush()
        for i in range(15):
            book = LibraryBook(school_id=1, title=f"Hard Book {TAG} {i}",
                               total_copies=2)
            db.add(book)
            db.flush()
            db.add(LibraryIssue(
                school_id=1, book_id=book.id, member_id=member.id,
                issue_date=date.today().isoformat(),
                due_date=date.today().isoformat(), status="Issued"))
            db.add(InventoryItem(
                school_id=1, name=f"Hard Item {TAG} {i}",
                category_id=cat.id, supplier_id=sup.id,
                stock_quantity=3, unit_price=10))
        db.commit()
    finally:
        db.close()

    class U:
        id = 1
        school_id = 1
        username = "hard"
        role = "Administrator"
        is_super_admin = False

    db = SessionLocal()
    db.info["tenant_school_id"] = 1
    try:
        books, n = _count_queries(lambda: phase6c.list_books(
            search=f"Hard Book {TAG}", category=None, available_only=False,
            limit=500, offset=0, staff=U(), db=db))
        assert len(books) == 15 and n <= 3, n  # was 16 (1 + 15)
        issues, n = _count_queries(lambda: phase6c.list_issues(
            status_filter="Issued", member_id=None, book_id=None,
            limit=500, offset=0, staff=U(), db=db))
        assert len(issues) >= 15 and n <= 4, n  # was 1 + 2/row
        items, n = _count_queries(lambda: phase6c.list_items(
            search=f"Hard Item {TAG}", category_id=None,
            low_stock_only=False, limit=500, offset=0, staff=U(), db=db))
        assert len(items) == 15 and n <= 4, n  # was 31
        assert items[0]["category_name"] == f"Hard Cat {TAG}"
    finally:
        db.close()


def test_dashboard_summary_cached_second_call():
    from backend.app.core.cache import invalidate_dashboard_cache
    from backend.app.services.dashboard_service import dashboard_service
    db = SessionLocal()
    db.info["tenant_school_id"] = 1
    try:
        invalidate_dashboard_cache(db)
        first, n1 = _count_queries(
            lambda: dashboard_service.get_summary(db, period="this_month"))
        second, n2 = _count_queries(
            lambda: dashboard_service.get_summary(db, period="this_month"))
        assert n2 == 0  # served from per-school TTL cache
        assert first.total_students.value == second.total_students.value
    finally:
        db.close()


# ------------------------------------------------------------------ jobs
def test_background_job_queue_run_and_retry():
    from backend.app.services import job_service
    db = SessionLocal()
    db.info["tenant_school_id"] = 1
    try:
        job = job_service.enqueue_job(db, 1, "ping", {"x": 1})
        result = job_service.run_due_jobs(db, school_id=1)
        assert result["done"] >= 1
        db.refresh(job)
        assert job.status == "done"
        assert json.loads(job.result_json)["pong"] == {"x": 1}

        @job_service.register_handler(f"always_fail_{TAG}")
        def _fail(db_, job_):
            raise RuntimeError("boom")

        bad = job_service.enqueue_job(db, 1, f"always_fail_{TAG}", {},
                                      max_attempts=1)
        job_service.run_due_jobs(db, school_id=1)
        db.refresh(bad)
        assert bad.status == "failed"
        assert "boom" in bad.last_error
    finally:
        db.close()


def test_backup_snapshot_and_run_if_due():
    from backend.app.models.phase7d import BackupSchedule
    from backend.app.services import job_service
    db = SessionLocal()
    db.info["tenant_school_id"] = 1
    try:
        snap = job_service.create_backup_snapshot(db, 1, retention=3,
                                                  trigger="test")
        assert snap["school_id"] == 1 and snap["size_bytes"] > 0
        assert snap["checksum_sha256"]
        from backend.app.models.hardening import BackupSnapshot
        row = db.query(BackupSnapshot).filter(
            BackupSnapshot.id == snap["id"]).first()
        bundle = json.loads(row.payload_json)
        assert bundle["backup_format"] == "json-bundle-v1"
        assert "students" in bundle["tables"]
        # Secrets never land in a snapshot.
        for user_row in bundle["tables"].get("users", []):
            assert user_row.get("pin_hash") is None
        assert "backup_snapshots" not in bundle["tables"]

        schedule = (db.query(BackupSchedule)
                    .filter(BackupSchedule.school_id == 1).first())
        if schedule is None:
            schedule = BackupSchedule(school_id=1, frequency="daily",
                                      time_of_day="02:00",
                                      retention_count=3, is_enabled=True)
            db.add(schedule)
        schedule.is_enabled = True
        schedule.next_due_at = (datetime.now()
                                - timedelta(hours=1)).isoformat()
        db.commit()
        ran = job_service.run_backup_if_due(db, 1)
        assert ran["due"] is True and ran["ran"] is True
        assert ran["snapshot"]["trigger"] == "scheduled"
        again = job_service.run_backup_if_due(db, 1)
        assert again["due"] is False  # schedule advanced
    finally:
        db.close()


def test_cron_endpoint_disabled_without_secret(monkeypatch):
    monkeypatch.delenv("CRON_SECRET", raising=False)
    res = client.get("/api/v1/backup-schedule/cron-run-due")
    assert res.status_code == 403


# -------------------------------------------------------------- migration
def test_migration_016_is_single_head():
    # Head-tolerant: later phases add migrations (017_role_separation, ...)
    # so assert a single head at or beyond 016, with 016 in its ancestry,
    # instead of pinning the exact head revision.
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    script = ScriptDirectory.from_config(cfg)
    heads = script.get_heads()
    assert len(heads) == 1, f"expected a single migration head, got {heads}"
    head = heads[0]
    assert int(head.split("_", 1)[0]) >= 16
    ancestry = [rev.revision for rev in script.walk_revisions("base", head)]
    assert "016_idempotency" in ancestry
    rev = script.get_revision("016_idempotency")
    assert rev.down_revision == "015_theme_tokens"


def test_drop_global_unique_postgres_skips_constraint_backed_index(monkeypatch):
    # Regression (Postgres drill): 019/020 _drop_global_unique must
    # not DROP INDEX a constraint-backed unique index on Postgres
    # (DependentObjectsStillExist); DROP CONSTRAINT handles it.
    # A plain unique index is still dropped. SQLite unchanged.
    import importlib.util
    from types import SimpleNamespace

    backend_dir = Path(__file__).resolve().parent.parent
    for fname in ("019_finalize_client_ready.py",
                  "020_finalize_phase2.py"):
        path = backend_dir / "alembic" / "versions" / fname
        spec = importlib.util.spec_from_file_location(fname[:-3], path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        dropped, executed = [], []
        monkeypatch.setattr(mod.op, "drop_index",
                            lambda name, table_name=None:
                            dropped.append(name))
        monkeypatch.setattr(mod.op, "execute",
                            lambda sql: executed.append(str(sql)))

        class FakeInspector:
            def get_table_names(self):
                return ["admission_applications"]

            def get_indexes(self, table):
                return [
                    {"name": "uq_admission_reference", "unique": True,
                     "column_names": ["reference_code"]},
                    {"name": "ix_plain_unique", "unique": True,
                     "column_names": ["reference_code"]},
                ]

            def get_unique_constraints(self, table):
                return [{"name": "uq_admission_reference",
                         "column_names": ["reference_code"]}]

        monkeypatch.setattr(mod.sa, "inspect",
                            lambda bind: FakeInspector())
        bind = SimpleNamespace(
            dialect=SimpleNamespace(name="postgresql"))
        mod._drop_global_unique(bind, "admission_applications",
                                "reference_code")
        assert dropped == ["ix_plain_unique"], fname
        assert executed == [
            'ALTER TABLE "admission_applications" '
            'DROP CONSTRAINT IF EXISTS "uq_admission_reference"'], fname
