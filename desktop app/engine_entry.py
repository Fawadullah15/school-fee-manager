import os
import sys
import io
import logging
import multiprocessing
from pathlib import Path

# Required for PyInstaller on Windows
multiprocessing.freeze_support()

# Ensure root directory is in sys.path
root_dir = Path(__file__).resolve().parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))


class SafeNullStream:
    """Safe stream providing isatty, write, and flush for windowed PyInstaller executables."""
    def isatty(self):
        return False

    def write(self, s):
        pass

    def flush(self):
        pass

    def fileno(self):
        raise io.UnsupportedOperation("fileno not available on SafeNullStream")


if sys.stdout is None or not hasattr(sys.stdout, "isatty"):
    sys.stdout = SafeNullStream()
if sys.stderr is None or not hasattr(sys.stderr, "isatty"):
    sys.stderr = SafeNullStream()

# Robust logging configuration that avoids uvicorn.logging.ColourizedFormatter isatty crashes in GUI binaries
SAFE_LOG_CONFIG = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        },
    },
    "handlers": {
        "null_handler": {
            "class": "logging.NullHandler",
        },
    },
    "loggers": {
        "uvicorn": {"handlers": ["null_handler"], "level": "INFO", "propagate": False},
        "uvicorn.error": {"handlers": ["null_handler"], "level": "INFO", "propagate": False},
        "uvicorn.access": {"handlers": ["null_handler"], "level": "INFO", "propagate": False},
    },
}

import uvicorn
import argparse
import threading
import time
import socket
import json
from datetime import datetime, timezone
from backend.app.main import app
from backend.app.core.config import settings, get_default_data_dir


def find_available_port(preferred_port: int = 8000, host: str = "127.0.0.1") -> int:
    """
    Safely finds an available local port.
    Tries preferred_port first. If occupied, asks the OS kernel for an ephemeral free port.
    """
    if preferred_port and preferred_port > 0:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                s.bind((host, preferred_port))
                return preferred_port
        except OSError:
            pass

    # Ask OS for a free dynamic/ephemeral port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


def write_runtime_port_descriptor(host: str, port: int, data_dir: Path):
    """
    Writes the active runtime backend URL and port to disk for frontend discovery.
    """
    descriptor = {
        "host": host,
        "port": port,
        "url": f"http://{host}:{port}",
        "pid": os.getpid(),
        "started_at": datetime.now(timezone.utc).isoformat(),
    }
    targets = [
        data_dir / "runtime_port.json",
        data_dir.parent / "runtime_port.json",
    ]
    for target in targets:
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(descriptor, indent=2), encoding="utf-8")
        except Exception:
            pass


def start_parent_watchdog(parent_pid: int):
    """
    Monitors the launcher process.
    If the launcher process terminates or crashes unexpectedly, shuts down engine.exe immediately.
    """
    def watchdog_loop():
        while True:
            time.sleep(1.5)
            if sys.platform == "win32":
                try:
                    import ctypes
                    SYNCHRONIZE = 0x00100000
                    process = ctypes.windll.kernel32.OpenProcess(SYNCHRONIZE, False, parent_pid)
                    if not process:
                        os._exit(0)
                    else:
                        WAIT_TIMEOUT = 0x00000102
                        result = ctypes.windll.kernel32.WaitForSingleObject(process, 0)
                        ctypes.windll.kernel32.CloseHandle(process)
                        if result != WAIT_TIMEOUT:
                            os._exit(0)
                except Exception:
                    pass
            else:
                try:
                    os.kill(parent_pid, 0)
                except OSError:
                    os._exit(0)

    t = threading.Thread(target=watchdog_loop, daemon=True, name="ParentWatchdog")
    t.start()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="School Fee Manager Engine")
    parser.add_argument("--parent-pid", type=int, default=None, help="Process ID of launcher")
    parser.add_argument("--port", "-p", type=int, default=None, help="Port to bind backend server")
    parser.add_argument("--host", default=None, help="Host to bind backend server")
    args, _ = parser.parse_known_args()

    # If launcher passed its PID, activate watchdog immediately
    launcher_pid = args.parent_pid or os.environ.get("SFM_LAUNCHER_PID")
    if launcher_pid:
        try:
            start_parent_watchdog(int(launcher_pid))
        except Exception:
            pass

    data_dir = get_default_data_dir()
    log_dir = data_dir.parent / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)

    # Determine Host & Dynamic Port
    host = args.host or os.environ.get("SFM_BACKEND_HOST") or settings.HOST or "127.0.0.1"
    
    # Check if a specific port was requested via CLI or ENV
    requested_port = args.port
    if requested_port is None and os.environ.get("SFM_BACKEND_PORT"):
        try:
            requested_port = int(os.environ["SFM_BACKEND_PORT"])
        except ValueError:
            requested_port = None

    if requested_port is None and os.environ.get("PORT"):
        try:
            requested_port = int(os.environ["PORT"])
        except ValueError:
            requested_port = None

    # Dynamically select an available port
    actual_port = find_available_port(preferred_port=requested_port or 8000, host=host)

    # Record port descriptor and update settings
    settings.PORT = actual_port
    settings.HOST = host
    write_runtime_port_descriptor(host=host, port=actual_port, data_dir=data_dir)

    # Startup log
    startup_log = log_dir / "engine_startup.log"
    try:
        with open(startup_log, "a", encoding="utf-8") as f:
            f.write(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] Engine bound to http://{host}:{actual_port} (PID: {os.getpid()})\n")
    except Exception:
        pass

    try:
        uvicorn.run(
            app,
            host=host,
            port=actual_port,
            log_level="warning",
            access_log=False,
            log_config=SAFE_LOG_CONFIG,
            loop="asyncio",
            http="h11",
        )
    except Exception as e:
        import traceback
        try:
            err_file = log_dir / "engine_crash.log"
            with open(err_file, "w", encoding="utf-8") as f:
                traceback.print_exc(file=f)
        except Exception:
            pass
        raise



