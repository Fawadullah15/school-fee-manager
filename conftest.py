import sys
from pathlib import Path

root_dir = Path(__file__).resolve().parent
server_dir = root_dir / "license-server"
desktop_dir = root_dir / "desktop app"

if str(server_dir) not in sys.path:
    sys.path.insert(0, str(server_dir))
if str(desktop_dir) not in sys.path:
    sys.path.insert(0, str(desktop_dir))
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))
