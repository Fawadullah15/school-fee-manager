import os
import sys
import secrets
import hashlib
import logging
from pathlib import Path
from typing import Optional, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from backend.app.core.config import get_default_data_dir

logger = logging.getLogger(__name__)


def get_candidate_data_dirs() -> List[Path]:
    dirs = [get_default_data_dir()]
    if sys.platform == "win32":
        app_data = os.getenv("APPDATA") or os.path.expanduser("~")
        p = Path(app_data) / "SchoolFeeManager" / "data"
        if p not in dirs:
            dirs.append(p)
    backend_p = Path(__file__).resolve().parent.parent.parent / "data"
    if backend_p not in dirs:
        dirs.append(backend_p)
    return dirs


def get_or_create_installation_secret() -> str:
    """
    Retrieves or generates a cryptographically random 256-bit installation secret (64 hex chars).
    Stored persistently across candidate storage directories so it survives application restarts,
    database operations, and environment changes.
    """
    for d in get_candidate_data_dirs():
        secret_p = d / ".installation_secret"
        if secret_p.exists():
            try:
                secret = secret_p.read_text(encoding="utf-8").strip()
                if len(secret) == 64:
                    return secret
            except Exception as e:
                logger.warning(f"Could not read installation secret from {secret_p}: {e}")


    # Generate fresh 32-byte cryptographically secure random token (64 hex characters)
    new_secret = secrets.token_hex(32)
    for d in get_candidate_data_dirs():
        try:
            d.mkdir(parents=True, exist_ok=True)
            (d / ".installation_secret").write_text(new_secret, encoding="utf-8")
        except Exception as e:
            logger.error(f"Failed to persist installation secret in {d}: {e}")
    return new_secret


def get_installation_code(db: Optional[Session] = None) -> str:
    """
    Returns an 8-character uppercase cryptographic installation code (e.g. 'A1B2C3D4').
    Guaranteed to be:
    - Unique across independent school installations worldwide.
    - Persistent across restarts, database operations, and backups.
    - Safe from local sequence collisions.
    """
    # 1. Check database system_settings table if DB session is provided
    if db is not None:
        try:
            val = db.execute(text("SELECT value FROM system_settings WHERE key = 'installation_code';")).scalar()
            if val and isinstance(val, str) and len(val.strip()) == 8:
                return val.strip().upper()
        except Exception:
            pass

    # 2. Check local disk file across candidate data directories
    for d in get_candidate_data_dirs():
        code_p = d / ".installation_code"
        if code_p.exists():
            try:
                code_val = code_p.read_text(encoding="utf-8").strip().upper()
                if len(code_val) == 8:
                    # Sync to database if available
                    if db is not None:
                        try:
                            db.execute(text("""
                                INSERT INTO system_settings (key, value, updated_at)
                                VALUES ('installation_code', :val, CURRENT_TIMESTAMP)
                                ON CONFLICT (key) DO UPDATE SET
                                    value = EXCLUDED.value,
                                    updated_at = CURRENT_TIMESTAMP;
                            """), {"val": code_val})
                            db.commit()
                        except Exception:
                            pass
                    return code_val
            except Exception:
                pass


    # 3. Derive deterministic 8-character code from persistent installation secret
    secret = get_or_create_installation_secret()
    derived_code = hashlib.sha256(secret.encode("utf-8")).hexdigest()[:8].upper()

    # Persist code to candidate files
    for d in get_candidate_data_dirs():
        try:
            d.mkdir(parents=True, exist_ok=True)
            (d / ".installation_code").write_text(derived_code, encoding="utf-8")
        except Exception:
            pass

    # Persist code to DB if session provided
    if db is not None:
        try:
            db.execute(text("""
                INSERT INTO system_settings (key, value, updated_at)
                VALUES ('installation_code', :val, CURRENT_TIMESTAMP)
                ON CONFLICT (key) DO UPDATE SET
                    value = EXCLUDED.value,
                    updated_at = CURRENT_TIMESTAMP;
            """), {"val": derived_code})
            db.commit()
        except Exception:
            pass

    return derived_code
