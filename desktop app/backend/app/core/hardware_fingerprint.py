"""
Secure Hardware Fingerprint Engine for School Fee Management System.
Generates an immutable, hardware-anchored device identity for license binding.
Collects and hashes Motherboard, CPU, System Disk, and Windows MachineGuid.
Never exposes or logs raw hardware identifiers.
"""

import os
import sys
import re
import hashlib
import logging
from typing import Dict, Any, Optional, Tuple

logger = logging.getLogger(__name__)

# Known placeholder / invalid strings reported by generic BIOS / VM / generic hardware
INVALID_PLACEHOLDERS = frozenset([
    "",
    "NONE",
    "NULL",
    "N/A",
    "NA",
    "UNKNOWN",
    "UNDEFINED",
    "NOT APPLICABLE",
    "NOT SPECIFIED",
    "NOT AVAILABLE",
    "TO BE FILLED BY O.E.M.",
    "TO BE FILLED BY OEM",
    "TO BE FILLED BY O.E.M",
    "DEFAULT STRING",
    "SYSTEM SERIAL NUMBER",
    "BASE BOARD SERIAL NUMBER",
    "SERIAL NUMBER",
    "CHASSIS SERIAL NUMBER",
    "MAINBOARD SERIAL NUMBER",
    "MOTHERBOARD SERIAL NUMBER",
    "ALL SERIES",
    "TYPE2 - BOARD VENDOR NAME1",
    "SYSTEM PRODUCT NAME",
    "0",
    "00000000",
    "000000000000",
    "0000000000000000",
    "FFFFFFFF",
    "FFFFFFFFFFFF",
    "FFFFFFFFFFFFFFFF",
    "12345678",
    "123456789",
    "1234567890",
    "123456789012",
    "INVALID",
    "TEMP",
])

# Regex pattern for repeated single-character noise (e.g. "000000", "XXXXXX", "??????")
REPEATED_CHAR_PATTERN = re.compile(r"^(.)\1{4,}$")


def normalize_identifier(raw_value: Optional[str]) -> Optional[str]:
    """
    Normalizes a raw hardware identifier.
    Converts to uppercase, strips whitespace, removes non-printable characters,
    and filters out obvious placeholder / generic strings.
    Returns normalized string or None if invalid/empty.
    """
    if raw_value is None:
        return None

    clean = str(raw_value).strip()
    clean = "".join(c for c in clean if c.isprintable())
    clean = clean.strip().upper()

    if not clean:
        return None

    # Check exact match against known generic placeholders
    if clean in INVALID_PLACEHOLDERS:
        return None

    # Check for repeated single-character placeholders (e.g., "0000000", "XXXXXXX")
    if REPEATED_CHAR_PATTERN.match(clean):
        return None

    # Minimum length requirement for legitimate hardware IDs
    if len(clean) < 3:
        return None

    return clean


def hash_component(normalized_value: Optional[str]) -> Optional[str]:
    """
    Calculates SHA-256 hex digest of a normalized hardware value.
    Returns lowercase 64-character hex string or None.
    """
    if not normalized_value:
        return None
    return hashlib.sha256(normalized_value.encode("utf-8")).hexdigest().lower()


class HardwareFingerprintEngine:
    """
    Core engine for collecting, normalizing, hashing, and comparing
    physical machine hardware components.
    """

    def __init__(self):
        self._cached_identity: Optional[Dict[str, Any]] = None

    @staticmethod
    def _query_registry_machine_guid() -> Optional[str]:
        """
        Reads HKLM\\SOFTWARE\\Microsoft\\Cryptography\\MachineGuid safely.
        """
        if sys.platform != "win32":
            return None

        try:
            import winreg
            for flags in (winreg.KEY_READ | winreg.KEY_WOW64_64KEY, winreg.KEY_READ):
                try:
                    with winreg.OpenKey(
                        winreg.HKEY_LOCAL_MACHINE,
                        r"SOFTWARE\Microsoft\Cryptography",
                        0,
                        flags,
                    ) as key:
                        guid, _ = winreg.QueryValueEx(key, "MachineGuid")
                        if guid:
                            return str(guid).strip()
                except OSError:
                    continue
        except Exception as e:
            logger.debug(f"MachineGuid registry query notice: {e}")
        return None

    @staticmethod
    def _query_system_drive_volume_serial() -> Optional[str]:
        """
        Queries volume serial number of the primary system drive via kernel32.
        """
        if sys.platform != "win32":
            return None

        try:
            import ctypes
            system_drive = os.environ.get("SystemDrive", "C:")
            root_path = f"{system_drive}\\" if not system_drive.endswith("\\") else system_drive
            
            vol_serial = ctypes.c_ulong()
            max_component_len = ctypes.c_ulong()
            file_system_flags = ctypes.c_ulong()
            
            res = ctypes.windll.kernel32.GetVolumeInformationW(
                ctypes.c_wchar_p(root_path),
                None,
                0,
                ctypes.byref(vol_serial),
                ctypes.byref(max_component_len),
                ctypes.byref(file_system_flags),
                None,
                0,
            )
            if res and vol_serial.value:
                val = vol_serial.value
                return f"{val:08X}"
        except Exception as e:
            logger.debug(f"Volume serial query notice: {e}")
        return None

    @staticmethod
    def _query_wmi_powershell() -> Tuple[Optional[str], Optional[str]]:
        """
        Queries Motherboard Serial and CPU ProcessorId via PowerShell CIM.
        Uses non-blocking subprocess with strict timeout and CREATE_NO_WINDOW flag.
        Returns (motherboard_serial, cpu_processor_id).
        """
        if sys.platform != "win32":
            return None, None

        import subprocess
        board_serial = None
        cpu_id = None

        ps_script = (
            "$ErrorActionPreference = 'SilentlyContinue'; "
            "$b = (Get-CimInstance Win32_BaseBoard | Select-Object -ExpandProperty SerialNumber -First 1); "
            "if (-not $b) { $b = (Get-CimInstance Win32_BaseBoard | Select-Object -ExpandProperty Tag -First 1) }; "
            "$c = (Get-CimInstance Win32_Processor | Select-Object -ExpandProperty ProcessorId -First 1); "
            "@{ Board = [string]$b; Cpu = [string]$c } | ConvertTo-Json -Compress"
        )

        creation_flags = 0x08000000  # CREATE_NO_WINDOW

        try:
            proc = subprocess.run(
                [
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy", "Bypass",
                    "-Command", ps_script,
                ],
                capture_output=True,
                text=True,
                timeout=3.5,
                creationflags=creation_flags,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                import json
                data = json.loads(proc.stdout.strip())
                board_serial = data.get("Board")
                cpu_id = data.get("Cpu")
        except Exception as e:
            logger.debug(f"PowerShell hardware query notice: {e}")

        # Fallback to WMIC if PowerShell returned nothing
        if not board_serial or not cpu_id:
            try:
                if not board_serial:
                    p_board = subprocess.run(
                        ["wmic", "baseboard", "get", "serialnumber"],
                        capture_output=True,
                        text=True,
                        timeout=2.0,
                        creationflags=creation_flags,
                    )
                    if p_board.returncode == 0:
                        lines = [l.strip() for l in p_board.stdout.strip().splitlines() if l.strip()]
                        if len(lines) > 1 and lines[0].lower() == "serialnumber":
                            board_serial = lines[1]

                if not cpu_id:
                    p_cpu = subprocess.run(
                        ["wmic", "cpu", "get", "processorid"],
                        capture_output=True,
                        text=True,
                        timeout=2.0,
                        creationflags=creation_flags,
                    )
                    if p_cpu.returncode == 0:
                        lines = [l.strip() for l in p_cpu.stdout.strip().splitlines() if l.strip()]
                        if len(lines) > 1 and lines[0].lower() == "processorid":
                            cpu_id = lines[1]
            except Exception:
                pass

        return board_serial, cpu_id

    def collect_raw_identifiers(self) -> Dict[str, Optional[str]]:
        """
        Collects raw hardware components from Windows subsystem.
        Never exposed outside of this module.
        """
        board_raw, cpu_raw = self._query_wmi_powershell()
        disk_raw = self._query_system_drive_volume_serial()
        guid_raw = self._query_registry_machine_guid()

        return {
            "board": board_raw,
            "cpu": cpu_raw,
            "disk": disk_raw,
            "machine_guid": guid_raw,
        }

    @staticmethod
    def build_identity_from_raw(raw_components: Dict[str, Optional[str]]) -> Dict[str, Any]:
        """
        Pure function: builds normalized hashes, composite fingerprint,
        and confidence rating from a dict of raw component strings.
        """
        norm_board = normalize_identifier(raw_components.get("board"))
        norm_cpu = normalize_identifier(raw_components.get("cpu"))
        norm_disk = normalize_identifier(raw_components.get("disk"))
        norm_guid = normalize_identifier(raw_components.get("machine_guid"))

        hash_board = hash_component(norm_board)
        hash_cpu = hash_component(norm_cpu)
        hash_disk = hash_component(norm_disk)
        hash_guid = hash_component(norm_guid)

        components_data = {
            "board": {
                "available": hash_board is not None,
                "hash": hash_board,
            },
            "cpu": {
                "available": hash_cpu is not None,
                "hash": hash_cpu,
            },
            "disk": {
                "available": hash_disk is not None,
                "hash": hash_disk,
            },
            "machine_guid": {
                "available": hash_guid is not None,
                "hash": hash_guid,
            },
        }

        available_count = sum(1 for c in components_data.values() if c["available"])

        if available_count == 4:
            confidence = "HIGH"
        elif available_count == 3:
            confidence = "MEDIUM"
        elif available_count == 2:
            confidence = "LOW"
        else:
            confidence = "UNSAFE"

        canonical_str = (
            f"BOARD:{hash_board or 'NONE'}|"
            f"CPU:{hash_cpu or 'NONE'}|"
            f"DISK:{hash_disk or 'NONE'}|"
            f"GUID:{hash_guid or 'NONE'}"
        )
        composite_fingerprint = hashlib.sha256(canonical_str.encode("utf-8")).hexdigest().lower()

        return {
            "fingerprint": composite_fingerprint,
            "confidence": confidence,
            "available_count": available_count,
            "total_count": 4,
            "components": components_data,
        }

    def get_hardware_identity(self, force_refresh: bool = False) -> Dict[str, Any]:
        """
        Returns the hardware identity dict with caching.
        """
        if self._cached_identity is None or force_refresh:
            raw = self.collect_raw_identifiers()
            self._cached_identity = self.build_identity_from_raw(raw)
        return self._cached_identity

    def get_fingerprint(self, force_refresh: bool = False) -> str:
        """
        Returns the 64-character hex composite fingerprint.
        """
        identity = self.get_hardware_identity(force_refresh=force_refresh)
        return identity["fingerprint"]

    def get_diagnostics(self, force_refresh: bool = False) -> Dict[str, Any]:
        """
        Returns sanitized diagnostic info.
        Never outputs raw serials.
        """
        identity = self.get_hardware_identity(force_refresh=force_refresh)
        return {
            "fingerprint": identity["fingerprint"],
            "confidence": identity["confidence"],
            "available_count": identity["available_count"],
            "total_count": identity["total_count"],
            "motherboard_available": identity["components"]["board"]["available"],
            "cpu_available": identity["components"]["cpu"]["available"],
            "system_disk_available": identity["components"]["disk"]["available"],
            "machine_guid_available": identity["components"]["machine_guid"]["available"],
            "platform": sys.platform,
        }

    @staticmethod
    def compare_identities(
        identity_a: Dict[str, Any],
        identity_b: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Compares two hardware identity dictionaries and returns detailed
        matching evidence. Does NOT enforce authorization policy.
        """
        comps_a = identity_a.get("components", {})
        comps_b = identity_b.get("components", {})

        board_a = comps_a.get("board", {}).get("hash")
        board_b = comps_b.get("board", {}).get("hash")
        board_match = bool(board_a and board_b and board_a == board_b)

        cpu_a = comps_a.get("cpu", {}).get("hash")
        cpu_b = comps_b.get("cpu", {}).get("hash")
        cpu_match = bool(cpu_a and cpu_b and cpu_a == cpu_b)

        disk_a = comps_a.get("disk", {}).get("hash")
        disk_b = comps_b.get("disk", {}).get("hash")
        disk_match = bool(disk_a and disk_b and disk_a == disk_b)

        guid_a = comps_a.get("machine_guid", {}).get("hash")
        guid_b = comps_b.get("machine_guid", {}).get("hash")
        guid_match = bool(guid_a and guid_b and guid_a == guid_b)

        matches = [board_match, cpu_match, disk_match, guid_match]
        matched_count = sum(1 for m in matches if m)

        avail_a = identity_a.get("available_count", sum(1 for c in comps_a.values() if c.get("available")))
        avail_b = identity_b.get("available_count", sum(1 for c in comps_b.values() if c.get("available")))
        
        comparable_count = sum(
            1 for k in ("board", "cpu", "disk", "machine_guid")
            if comps_a.get(k, {}).get("available") and comps_b.get(k, {}).get("available")
        )

        match_ratio = (matched_count / comparable_count) if comparable_count > 0 else 0.0

        return {
            "board_match": board_match,
            "cpu_match": cpu_match,
            "disk_match": disk_match,
            "machine_guid_match": guid_match,
            "matched_components": matched_count,
            "comparable_components": comparable_count,
            "available_in_a": avail_a,
            "available_in_b": avail_b,
            "match_ratio": round(match_ratio, 3),
            "fingerprints_identical": identity_a.get("fingerprint") == identity_b.get("fingerprint"),
        }


# Global singleton instance
hardware_fingerprint_engine = HardwareFingerprintEngine()
