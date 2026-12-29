import os
import sys
from pathlib import Path
from typing import List, Union
from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def get_default_data_dir() -> Path:
    """
    Resolve persistent data directory:
    - If custom SFM_DATA_DIR is provided (e.g. testing or custom install), use it.
    - If running as a frozen/packaged app, use user AppData/local share folder.
    - If AppData database doesn't exist yet, check adjacent data folders for existing DB.
    - Otherwise, default to ./data directory inside the backend root.
    """
    if os.getenv("SFM_DATA_DIR"):
        custom_p = Path(os.environ["SFM_DATA_DIR"])
        custom_p.mkdir(parents=True, exist_ok=True)
        return custom_p

    if getattr(sys, "frozen", False):
        # Packaged application mode
        if sys.platform == "win32":
            app_data = os.getenv("APPDATA") or os.path.expanduser("~")
            data_path = Path(app_data) / "SchoolFeeManager" / "data"
        else:
            data_path = Path.home() / ".school_fee_manager" / "data"

        data_path.mkdir(parents=True, exist_ok=True)

        target_db = data_path / "school_fees.db"
        if not target_db.exists():
            import shutil
            exe_dir = Path(sys.executable).resolve().parent
            candidates = [
                exe_dir / "data" / "school_fees.db",
                exe_dir / "school_fees.db",
                exe_dir.parent / "backend" / "data" / "school_fees.db",
            ]
            for c in candidates:
                if c.exists() and c.is_file() and c.stat().st_size > 0:
                    try:
                        shutil.copy2(c, target_db)
                        break
                    except Exception:
                        pass
    else:
        # Development mode: resolve to backend/data or project root/data
        base_dir = Path(__file__).resolve().parent.parent.parent
        data_path = base_dir / "data"
        data_path.mkdir(parents=True, exist_ok=True)

    return data_path


def get_temp_vouchers_dir() -> Path:
    """
    Resolve temporary directory for generated WhatsApp fee vouchers:
    - Located under data/temp/vouchers/
    - Auto-creates directory if not existing
    """
    data_dir = get_default_data_dir()
    vouchers_dir = data_dir / "temp" / "vouchers"
    vouchers_dir.mkdir(parents=True, exist_ok=True)
    return vouchers_dir


def normalize_database_url(url: str) -> str:
    """
    Normalise a Postgres DATABASE_URL to the psycopg (v3) driver scheme.

    Hosted providers and integrations (e.g. Vercel–Neon) provision plain
    ``postgresql://`` or legacy ``postgres://`` URLs, which SQLAlchemy maps
    to the psycopg2 driver — not installed in this deployment. Rewrite
    those two schemes to ``postgresql+psycopg://`` so provisioned URLs work
    without manual editing. URLs that already name a driver
    (``postgresql+psycopg://``, ``postgresql+asyncpg://``, ...) and
    non-Postgres URLs (SQLite desktop mode) are returned unchanged.
    """
    cleaned = url.strip()
    for prefix in ("postgresql://", "postgres://"):
        if cleaned.startswith(prefix):
            return "postgresql+psycopg://" + cleaned[len(prefix):]
    return cleaned


class Settings(BaseSettings):
    APP_NAME: str = "School Fee Management System"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str = "production"
    API_V1_STR: str = "/api/v1"
    
    # Server Binding
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    
    # Database Settings
    DATABASE_URL: Union[str, None] = None
    
    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:8001",
        "http://127.0.0.1:8001",
        "tauri://localhost",
        "https://tauri.localhost",
    ]

    # License activation gate. Disabled by default (owner decision 2026-12-24):
    # the app goes straight to first-run setup/login. Set
    # LICENSE_AUTH_ENABLED=true to re-enable activation enforcement.
    LICENSE_AUTH_ENABLED: bool = False

    # Remote Licensing Server
    LICENSE_SERVER_URL: str = "http://127.0.0.1:8080"
    LICENSE_PUBLIC_KEY_PEM: str = ""
    LICENSE_VALIDATION_INTERVAL_HOURS: int = 24
    OFFLINE_GRACE_DAYS: int = 14

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="allow",
    )

    def get_database_url(self) -> str:
        if self.DATABASE_URL:
            return normalize_database_url(self.DATABASE_URL)
        if os.getenv("VERCEL") or os.getenv("SFM_REQUIRE_DATABASE_URL") == "1":
            raise RuntimeError(
                "DATABASE_URL is not set on this hosted deployment. "
                "Refusing to start on ephemeral local SQLite, which "
                "would lose school data. Set DATABASE_URL in the "
                "host environment and redeploy.")
        data_dir = get_default_data_dir()
        db_file = data_dir / "school_fees.db"
        return f"sqlite:///{db_file.as_posix()}"


settings = Settings()
