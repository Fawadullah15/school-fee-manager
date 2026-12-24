import logging
import os
import sys

def setup_logging():
    handlers = []
    if sys.stdout is not None:
        handlers.append(logging.StreamHandler(sys.stdout))
    
    try:
        from backend.app.core.config import settings
        if settings.ENVIRONMENT != "test":
            log_file = os.path.join(settings.LOGS_DIR, "app.log")
            os.makedirs(settings.LOGS_DIR, exist_ok=True)
            handlers.append(logging.FileHandler(log_file, encoding="utf-8"))
    except Exception:
        pass


    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=handlers,
        force=True,
    )
