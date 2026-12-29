"""
Desktop Integration Tests for Unlocked Architecture.
Verifies application operations remain 100% functional and unlocked.
"""

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.db.session import init_db, get_db
from backend.app.models.license import LicenseInfo
from backend.app.services.licensing_service import (
    licensing_service,
    STATE_ACTIVE,
)

client = TestClient(app)


@pytest.fixture(autouse=True)
def setup_clean_db():
    init_db()
    db = next(get_db())
    try:
        db.query(LicenseInfo).delete()
        db.commit()
    finally:
        db.close()


def test_scenario_fresh_installation():
    """Fresh installation -> starts directly in ACTIVE unlocked state."""
    db = next(get_db())
    try:
        status = licensing_service.get_license_status(db)
        assert status.status == STATE_ACTIVE
        assert status.is_licensed is True
    finally:
        db.close()


def test_scenario_valid_and_invalid_activation():
    """Activation always returns active without blocking."""
    db = next(get_db())
    try:
        # Invalid key rejected honestly; enforcement OFF means the
        # app remains active/unlocked regardless.
        res = licensing_service.activate(db, "SFM-8899-AAAA-BBBB")
        assert res.success is False
        status = licensing_service.get_license_status(db)
        assert status.is_licensed is True
        assert status.status == STATE_ACTIVE
    finally:
        db.close()
