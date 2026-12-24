"""
Test suite for License Vault handling in Unlocked Architecture.
Verifies application operates unlocked whether vault exists, is missing, or is corrupt.
"""

import pytest
import json
from backend.app.db.session import init_db, SessionLocal
from backend.app.services.licensing_service import LicensingService, get_vault_path, STATE_ACTIVE


@pytest.fixture
def clean_vault_env():
    init_db()
    db = SessionLocal()
    vault_file = get_vault_path()
    yield {"db": db, "vault_file": vault_file}
    db.close()
    if vault_file.exists():
        try:
            vault_file.unlink()
        except Exception:
            pass


def test_missing_vault_works_unlocked(clean_vault_env):
    """Missing vault works unlocked."""
    db = clean_vault_env["db"]
    status = LicensingService.get_license_status(db)
    assert status.is_licensed is True
    assert status.status == STATE_ACTIVE


def test_corrupted_vault_json_ignored_safely(clean_vault_env):
    """Corrupted vault JSON is safely ignored and app remains unlocked."""
    vault_file = clean_vault_env["vault_file"]
    vault_file.parent.mkdir(parents=True, exist_ok=True)
    vault_file.write_text("{corrupt: json}", encoding="utf-8")

    db = clean_vault_env["db"]
    status = LicensingService.get_license_status(db)
    assert status.is_licensed is True
    assert status.status == STATE_ACTIVE
