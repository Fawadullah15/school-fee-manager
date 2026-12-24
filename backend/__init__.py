import sys
from pathlib import Path

_desktop_backend = Path(__file__).resolve().parent.parent / "desktop app" / "backend"
if _desktop_backend.exists():
    __path__ = [str(_desktop_backend)]
    _desktop_dir = str(Path(__file__).resolve().parent.parent / "desktop app")
    if _desktop_dir not in sys.path:
        sys.path.insert(0, _desktop_dir)


