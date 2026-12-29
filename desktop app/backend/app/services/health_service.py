from datetime import datetime, timezone
import logging
from sqlalchemy import text
from sqlalchemy.orm import Session
from backend.app.core.config import settings
from backend.app.schemas.health import HealthResponse

logger = logging.getLogger(__name__)


class HealthService:
    @staticmethod
    def check_health(db: Session) -> HealthResponse:
        """
        Verify database connectivity and compile system health metadata.
        """
        db_connected = False
        try:
            # Execute a lightweight ping query
            result = db.execute(text("SELECT 1")).scalar()
            db_connected = bool(result == 1)
        except Exception as e:
            logger.error(f"Database health check failed: {e}")
            db_connected = False

        # A swallowed startup migration failure must surface here:
        # the schema may be older than the code, so never report
        # healthy (Phase 2). Detail stays in logs; the endpoint is
        # public, so only a generic note is exposed.
        from backend.app.db import session as _session
        migration_error = getattr(_session, "last_migration_error", None)
        migrations_ok = migration_error is None
        status = "healthy" if (db_connected and migrations_ok) else "degraded"
        
        # Read build_id if build_info.json exists
        build_id = "SFM-1.0.0-PROD"
        try:
            import json
            import os
            import sys
            candidates = []
            if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
                candidates.append(os.path.join(sys._MEIPASS, "frontend", "out", "build_info.json"))
                candidates.append(os.path.join(sys._MEIPASS, "build_info.json"))
            else:
                candidates.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build_info.json"))
                candidates.append(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "website", "out", "build_info.json"))

            for info_p in candidates:
                if os.path.exists(info_p):
                    with open(info_p, "r", encoding="utf-8") as f:
                        b_val = json.load(f).get("build_id")
                        if b_val:
                            build_id = b_val
                            break
        except Exception:
            pass


        return HealthResponse(
            status=status,
            app_name=settings.APP_NAME,
            version=settings.VERSION,
            build_id=build_id,
            database_connected=db_connected,
            migrations_ok=migrations_ok,
            migration_error=(None if migrations_ok else
                             "Database migration failed at startup; "
                             "see server logs."),
            timestamp=datetime.now(timezone.utc),
            environment=settings.ENVIRONMENT,
        )



health_service = HealthService()
