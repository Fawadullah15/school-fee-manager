import json
import logging
import os
import sys
from datetime import datetime, timezone


class JsonFormatter(logging.Formatter):
    """One JSON object per line for log aggregation (Vercel/host logs).
    Never logs message args separately; callers must not log secrets."""

    def format(self, record):
        payload = {
            "ts": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def setup_logging():
    handlers = []
    if sys.stdout is not None:
        handlers.append(logging.StreamHandler(sys.stdout))

    environment = "production"
    try:
        from backend.app.core.config import settings
        environment = settings.ENVIRONMENT
        if environment != "test":
            log_file = os.path.join(settings.LOGS_DIR, "app.log")
            os.makedirs(settings.LOGS_DIR, exist_ok=True)
            handlers.append(logging.FileHandler(log_file, encoding="utf-8"))
    except Exception:
        pass

    # Structured JSON in production (or when LOG_FORMAT=json), readable text else
    if os.getenv("LOG_FORMAT") == "json" or environment == "production":
        formatter = JsonFormatter()
    else:
        formatter = logging.Formatter(
            "%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    for handler in handlers:
        handler.setFormatter(formatter)

    logging.basicConfig(level=logging.INFO, handlers=handlers, force=True)
