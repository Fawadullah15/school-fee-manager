"""
Safe Hardware Fingerprint Diagnostic Utility for Windows.
Outputs hardware availability and composite SHA-256 fingerprint without raw identifiers.
"""

import sys
from pathlib import Path

# Set project root and desktop app in sys.path
desktop_dir = Path(__file__).resolve().parents[3]
if str(desktop_dir) not in sys.path:
    sys.path.insert(0, str(desktop_dir))

# Ensure current script folder doesn't shadow standard logging
core_dir = str(Path(__file__).resolve().parent)
if core_dir in sys.path:
    sys.path.remove(core_dir)

from backend.app.core.hardware_fingerprint import hardware_fingerprint_engine


def main():
    diag = hardware_fingerprint_engine.get_diagnostics(force_refresh=True)

    print("Hardware Fingerprint:")
    print(diag["fingerprint"])
    print("\nComponents:")
    print(f"Motherboard: {'Available' if diag['motherboard_available'] else 'Unavailable'}")
    print(f"CPU: {'Available' if diag['cpu_available'] else 'Unavailable'}")
    print(f"System Disk: {'Available' if diag['system_disk_available'] else 'Unavailable'}")
    print(f"Machine GUID: {'Available' if diag['machine_guid_available'] else 'Unavailable'}")
    print("\nConfidence:")
    print(diag["confidence"])


if __name__ == "__main__":
    main()
