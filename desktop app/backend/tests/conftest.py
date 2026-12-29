import sys
from pathlib import Path
from typing import Optional
import pytest
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.core.config import settings

# Explicitly declare test environment for test suite execution
settings.ENVIRONMENT = "test"

from backend.app.db.base import Base
from backend.app.db.session import engine, SessionLocal, get_db
from backend.app.models.user import User
from backend.app.core.security import hash_pin, decode_access_token
from backend.app.core.auth_deps import get_current_user, get_token_from_header
from backend.app.db.tenancy import apply_tenant_context
from fastapi import Header as _Header
from backend.app.main import app


def override_get_current_user(
    request: Request = None,
    token: Optional[str] = Depends(get_token_from_header),
    x_school_id: Optional[str] = _Header(None, alias="X-School-Id"),
    db: Session = Depends(get_db),
) -> User:
    """
    Test override for get_current_user:
    - If token is explicitly 'NO_AUTH', 'UNAUTHENTICATED', or empty, raises 401.
    - If token is provided, delegates to the REAL get_current_user so
      token-type separation, role claims and the R1 permission matrix
      are enforced exactly as in production.
    - If no authorization header was provided by an older functional test,
      defaults to an active test administrator to preserve existing business tests.
    """
    if token in ("NO_AUTH", "UNAUTHENTICATED", ""):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in with your staff account.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if token:
        from backend.app.core.auth_deps import get_current_user as _real
        return _real(request=request, token=token,
                     x_school_id=x_school_id, db=db)
    # Default fallback for unannotated functional test calls
    admin = db.query(User).filter(User.username == "pytest_default_admin").first()
    if not admin:
        admin = User(
            name="Pytest Default Admin",
            username="pytest_default_admin",
            pin_hash=hash_pin("1234"),
            role="Administrator",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
    apply_tenant_context(db, admin, x_school_id)
    return admin


def override_require_active_license(db: Session = Depends(get_db)):
    """
    Default active license override for functional business logic test execution.
    Dedicated security tests in tests/ test the live cryptographic license guard separately.
    """
    return {"status": "ACTIVE", "plan": "Enterprise", "licensed": True}


@pytest.fixture
def db():
    db_conn = SessionLocal()
    try:
        yield db_conn
    finally:
        db_conn.close()


@pytest.fixture
def db_session(db):
    return db


@pytest.fixture
def api_client(db):
    from fastapi.testclient import TestClient
    return TestClient(app)


@pytest.fixture
def client(api_client):
    return api_client


@pytest.fixture
def admin_headers(db):
    admin = db.query(User).filter(User.role.in_(["Administrator", "Admin"])).first()
    if not admin:
        admin = User(name="Test Admin", username="test_admin_hdr", pin_hash=hash_pin("1234"), role="Administrator", is_active=True)
        db.add(admin)
        db.commit()
        db.refresh(admin)
    token = decode_access_token.__globals__["create_access_token"]({"sub": admin.username, "role": admin.role})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def viewer_headers(db):
    viewer = db.query(User).filter(User.role == "Viewer").first()
    if not viewer:
        viewer = User(name="Test Viewer", username="test_viewer_hdr", pin_hash=hash_pin("1234"), role="Viewer", is_active=True)
        db.add(viewer)
        db.commit()
        db.refresh(viewer)
    token = decode_access_token.__globals__["create_access_token"]({"sub": viewer.username, "role": viewer.role})
    return {"Authorization": f"Bearer {token}"}


_isolation_snapshot = {}


@pytest.fixture(scope="module", autouse=True)
def isolate_test_module(setup_test_database):
    """
    Per-module isolation (Phase 4 stream F).

    All test modules share one SQLite database and one app object, so
    rows/settings/overrides left by an earlier module leaked into later
    ones and the suite only passed in CI's hand-picked file order.
    Example: test_dues creates custom fee heads before any
    GET /fee-heads, so FeeHeadService.seed_defaults() (seed only when
    the table is empty) never created the 8 default heads and
    test_fee_generation/test_fee_structures found no "Tuition Fee".

    Each module therefore starts from the same state a fresh data dir
    gives it: every table emptied (ids reset), default school
    re-seeded, settings/environment/dependency-overrides restored to
    their session-start values. Tests inside a module still share
    state in file order, exactly as written.
    """
    import copy
    import os

    from sqlalchemy import text

    if not _isolation_snapshot:
        _isolation_snapshot["settings"] = copy.deepcopy(settings.__dict__)
        _isolation_snapshot["environ"] = dict(os.environ)
        _isolation_snapshot["overrides"] = dict(app.dependency_overrides)

    # Restore process-global state mutated by earlier modules.
    settings.__dict__.clear()
    settings.__dict__.update(copy.deepcopy(_isolation_snapshot["settings"]))
    settings.ENVIRONMENT = "test"
    os.environ.clear()
    os.environ.update(_isolation_snapshot["environ"])
    app.dependency_overrides.clear()
    app.dependency_overrides.update(_isolation_snapshot["overrides"])

    # Empty every application table (alembic_version is not in the
    # metadata and keeps the schema revision). Raw SQL bypasses the
    # tenancy ORM filters, so rows of every school are removed.
    is_sqlite = engine.dialect.name == "sqlite"
    with engine.begin() as conn:
        if is_sqlite:
            conn.execute(text("PRAGMA foreign_keys=OFF"))
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
        if is_sqlite:
            conn.execute(text(
                "DELETE FROM sqlite_sequence WHERE name != 'alembic_version'"))
            conn.execute(text("PRAGMA foreign_keys=ON"))

    # Re-run init_db so the module sees exactly a fresh data dir:
    # default school, expense categories, academic year, settings.
    from backend.app.db.session import init_db

    init_db()
    yield


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """
    Ensure all database tables are cleanly created before tests run,
    and activate test dependency overrides for authentication and licensing.
    """
    from backend.app.db.session import init_db
    from backend.app.core.auth_deps import require_active_license
    init_db()
    app.dependency_overrides[get_current_user] = override_get_current_user
    app.dependency_overrides[require_active_license] = override_require_active_license
    yield
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(require_active_license, None)

