"""
Test suite for First Launch flow in Unlocked Architecture.
Verifies first launch starts directly in active state.
"""

import pytest
from backend.app.services.licensing_service import LicensingService, STATE_ACTIVE
from backend.app.db.session import init_db, SessionLocal


@pytest.fixture
def first_launch_env():
    init_db()
    db = SessionLocal()
    yield {"db": db}
    db.close()


def test_first_launch_returns_unlocked(first_launch_env):
    """First launch returns unlocked state."""
    db = first_launch_env["db"]
    status = LicensingService.get_license_status(db)
    assert status.is_licensed is True
    assert status.status == STATE_ACTIVE
