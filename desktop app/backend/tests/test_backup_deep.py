"""Deep backup download/restore matrix (Fawad 2026-12-25).

Isolated/disposable DBs only. Covers export auth + secret redaction,
dry-run accuracy, demo restore, round-trip, corrupt/oversized input,
admin/licence preservation, tenancy guard and large-dataset timing.
"""
import copy
import json
import time
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

DEMO = Path.home() / "workspace/your_files/school-fee-manager-demo-backup/School-Fee-Manager-DEMO-backup.json"


def _session(tmp_path, name="deep.db"):
    import backend.app.db.base as base
    eng = create_engine(f"sqlite:///{tmp_path}/{name}")
    base.Base.metadata.create_all(eng)
    s = sessionmaker(bind=eng)()
    from backend.app.db.tenancy import ensure_default_school
    ensure_default_school(s)
    return s


def _seed_admin_student(s, sid="OLD-1"):
    from backend.app.models.settings import SystemSetting
    from backend.app.models.student import Student
    from backend.app.models.user import User
    s.add(User(name="Keep Admin", username="keep_admin_deep",
               pin_hash="original-hash", role="Administrator", is_active=True))
    s.add(Student(student_id=sid, first_name="Old", last_name="Student",
                  father_name="F", guardian_phone="03001111111",
                  class_name="Class 9", admission_date="2025-01-01",
                  monthly_fee=1000.0, discount=0.0, status="Active"))
    s.add(SystemSetting(key="auth.hmac_secret_key", value="keep-me-secret"))
    s.add(SystemSetting(key="school_name", value="Old School"))
    s.commit()


def _demo():
    if not DEMO.exists():
        pytest.skip("demo backup file not present")
    return json.loads(DEMO.read_text())


# ------------------------------------------------------------------ export
def test_export_requires_admin_and_redacts_secrets(client, admin_headers, viewer_headers, db):
    from backend.app.models.settings import SystemSetting
    from backend.app.models.user import User
    # Full export is super-admin-only once multiple schools exist.
    for u in db.query(User).filter(User.role.in_(["Administrator", "Admin"])).all():
        u.is_super_admin = True
    db.commit()
    row = db.query(SystemSetting).filter_by(key="auth.hmac_secret_key").first()
    if not row:
        row = SystemSetting(key="auth.hmac_secret_key", value="EXPORT-SECRET-XYZ")
        db.add(row)
    else:
        row.value = "EXPORT-SECRET-XYZ"
    db.commit()
    assert client.get("/api/v1/backup/export",
                      headers={"Authorization": "Bearer NO_AUTH"}).status_code == 401
    assert client.get("/api/v1/backup/export", headers=viewer_headers).status_code == 403
    res = client.get("/api/v1/backup/export", headers=admin_headers)
    assert res.status_code == 200, res.text[:300]
    assert "attachment" in res.headers.get("content-disposition", "")
    assert ".json" in res.headers.get("content-disposition", "")
    bundle = res.json()
    assert bundle["app"] == "School Fee Management System"
    assert bundle["backup_format"] == "json-bundle-v1"
    for name, rows in bundle["tables"].items():
        assert bundle["table_counts"][name] == len(rows), name
    blob = res.text
    assert "EXPORT-SECRET-XYZ" not in blob
    for rows in bundle["tables"].values():
        for r in rows:
            for col in ("pin_hash", "totp_secret", "license_key",
                        "activation_key", "secret", "token", "key_hash"):
                if col in r:
                    assert r[col] is None, col


# ------------------------------------------------------------------ demo
def test_demo_dry_run_accuracy_and_no_change(tmp_path):
    from backend.app.models.student import Student
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    bundle = _demo()
    dry = restore_json_bundle(s, bundle, confirm="RESTORE", dry_run=True)
    assert dry["restored_counts"]["students"] == 60
    assert dry["restored_counts"]["monthly_fees"] == 60
    assert dry["restored_counts"]["payments"] == 45
    assert "users" in dry["skipped_tables"]
    assert s.query(Student).count() == 1  # untouched
    s.close()


def test_demo_restore_preserves_admin_and_secret(tmp_path):
    from backend.app.models.settings import SystemSetting
    from backend.app.models.student import Student
    from backend.app.models.user import User
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    out = restore_json_bundle(s, _demo(), confirm="RESTORE", dry_run=False)
    assert out["success"] and out["restored_counts"]["students"] == 60
    assert s.query(Student).count() == 60
    assert s.query(User).filter_by(username="keep_admin_deep").one().pin_hash == "original-hash"
    settings = {x.key: x.value for x in s.query(SystemSetting).all()}
    assert settings["auth.hmac_secret_key"] == "keep-me-secret"
    s.close()


def test_round_trip_counts_match(tmp_path):
    """Restore demo, snapshot tables, wipe students, restore snapshot."""
    from backend.app.db.base import Base
    from backend.app.models.student import Student
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    restore_json_bundle(s, _demo(), confirm="RESTORE")
    tables = {}
    for name in Base.metadata.tables:
        tables[name] = [dict(r) for r in
                        s.execute(text(f'SELECT * FROM "{name}"')).mappings().all()]
        for r in tables[name]:
            for k, v in list(r.items()):
                if hasattr(v, "isoformat"):
                    r[k] = v.isoformat()
    bundle = {"app": "School Fee Management System",
              "backup_format": "json-bundle-v1", "tables": tables}
    s.execute(text("UPDATE students SET first_name='CHANGED'"))
    s.commit()
    assert s.query(Student).filter_by(first_name="CHANGED").count() == 60
    out = restore_json_bundle(s, bundle, confirm="RESTORE")
    assert out["restored_counts"]["students"] == 60
    assert s.query(Student).count() == 60
    assert s.query(Student).filter_by(first_name="CHANGED").count() == 0
    s.close()


# ------------------------------------------------------------------ corrupt
@pytest.mark.parametrize("mutate", [
    lambda b: b.update(app="Other App"),
    lambda b: b.update(backup_format="v9"),
    lambda b: b.update(tables="nope"),
    lambda b: b["tables"].update(students="nope"),
    lambda b: b["tables"].update(students=[{"student_id": "X"}]),
    lambda b: b["tables"]["students"].append(dict(b["tables"]["students"][0])),
])
def test_corrupt_bundles_rejected_no_data_loss(tmp_path, mutate):
    from backend.app.core.errors import AppException
    from backend.app.models.student import Student
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    bundle = copy.deepcopy(_demo())
    mutate(bundle)
    with pytest.raises(AppException) as ei:
        restore_json_bundle(s, bundle, confirm="RESTORE")
    assert ei.value.status_code in (400, 413)
    assert s.query(Student).filter_by(student_id="OLD-1").count() == 1
    s.close()


def test_wrong_confirm_and_unknown_table(tmp_path):
    from backend.app.core.errors import AppException
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    with pytest.raises(AppException):
        restore_json_bundle(s, _demo(), confirm="yes")
    bundle = _demo()
    bundle["tables"]["mystery_table"] = [{"id": 1}]
    dry = restore_json_bundle(s, bundle, confirm="RESTORE", dry_run=True)
    assert "mystery_table" in dry["skipped_tables"]
    s.close()


def test_oversized_bundle_rejected_easy(tmp_path):
    from backend.app.core.errors import AppException
    from backend.app.models.student import Student
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    bundle = _demo()
    bundle["tables"]["notices"] = [
        {"id": 1, "title": "x" * (26 * 1024 * 1024), "body": "y"}]
    with pytest.raises(AppException) as ei:
        restore_json_bundle(s, bundle, confirm="RESTORE", dry_run=True)
    assert ei.value.status_code == 413
    assert "too large" in str(ei.value).lower()
    assert s.query(Student).count() == 1
    s.close()


def test_large_dataset_restore_performance(tmp_path):
    from backend.app.models.student import Student
    from backend.app.services.backup_restore_service import restore_json_bundle
    s = _session(tmp_path)
    _seed_admin_student(s)
    bundle = _demo()
    base_row = dict(bundle["tables"]["students"][0])
    rows = []
    for i in range(2000):
        r = dict(base_row)
        r["id"] = 10000 + i
        r["student_id"] = f"BULK-{i}"
        rows.append(r)
    bundle["tables"] = {"students": rows}
    t0 = time.time()
    out = restore_json_bundle(s, bundle, confirm="RESTORE")
    elapsed = time.time() - t0
    assert out["restored_counts"]["students"] == 2000
    assert s.query(Student).count() == 2000
    assert elapsed < 30, f"restore took {elapsed:.1f}s"
    s.close()
