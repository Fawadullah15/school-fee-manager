import os
import sys
import socket
import argparse
from pathlib import Path
import uvicorn

# Ensure the project root directory is in sys.path
root_dir = Path(__file__).resolve().parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.core.config import settings


def find_available_port(preferred_port: int = 8000, host: str = "127.0.0.1") -> int:
    if preferred_port and preferred_port > 0:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                s.bind((host, preferred_port))
                return preferred_port
        except OSError:
            pass

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="School Fee Manager Backend Runner")
    parser.add_argument("--port", "-p", type=int, default=None, help="Port to bind backend server")
    parser.add_argument("--host", default=None, help="Host to bind backend server")
    args, _ = parser.parse_known_args()

    host = args.host or os.environ.get("SFM_BACKEND_HOST") or settings.HOST or "127.0.0.1"
    requested_port = args.port
    if requested_port is None and os.environ.get("SFM_BACKEND_PORT"):
        try:
            requested_port = int(os.environ["SFM_BACKEND_PORT"])
        except ValueError:
            requested_port = None

    actual_port = find_available_port(preferred_port=requested_port or settings.PORT or 8000, host=host)
    settings.PORT = actual_port
    settings.HOST = host

    is_dev = settings.ENVIRONMENT == "development"
    uvicorn.run(
        "backend.app.main:app",
        host=host,
        port=actual_port,
        reload=is_dev,
        log_level="info",
    )

