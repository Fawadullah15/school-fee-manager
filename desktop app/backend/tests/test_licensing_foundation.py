"""
Unit Test Suite for Licensing Foundation in Unlocked Architecture.
Verifies service returns unlocked status with zero blocking gates.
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


def test_license_bootstrap_creation():
    """Asserts that bootstrap returns active record."""
    db = next(get_db())
    try:
        record = licensing_service.get_or_create_license_record(db)
        assert record is not None
        assert record.status == STATE_ACTIVE
    finally:
        db.close()


def test_license_activation_flow():
    """Asserts activation returns active and unlocked."""
    db = next(get_db())
    try:
        res = licensing_service.activate(db, license_key="SFM-89A2-BC44-99D1")
        assert res.success is True
        assert res.status == STATE_ACTIVE

        status_res = licensing_service.get_license_status(db)
        assert status_res.is_licensed is True
        assert status_res.status == STATE_ACTIVE
    finally:
        db.close()


def test_license_deactivation():
    """Asserts deactivation returns success without locking."""
    db = next(get_db())
    try:
        success, msg = licensing_service.deactivate(db)
        assert success is True
    finally:
        db.close()
