import os
import sys
import time
import json
import hmac
import secrets
import hashlib
import logging
from pathlib import Path
from datetime import datetime, date, timezone, timedelta
from typing import Optional, Dict, Any, Tuple, List
from sqlalchemy.orm import Session

from backend.app.core.config import get_default_data_dir, settings
from backend.app.models.license import LicenseInfo
from backend.app.core.license_codec import (
    verify_license_key_19,
    generate_license_key_19,
    format_key_19,
    MASTER_KEY_SEED,
    TYPE_DURATIONS,
    TYPE_LABELS,
    normalize_license_type,
)
from backend.app.schemas.licensing import (
    LicenseStatusResponse,
    ActivationResponse,
    ActivationInfoResponse,
    ValidationDiagnosticResponse,
)

logger = logging.getLogger(__name__)

# Standard Licensing State Definitions
STATE_UNACTIVATED = "UNACTIVATED"
STATE_ACTIVE = "ACTIVE"
STATE_EXPIRED = "EXPIRED"
STATE_REVOKED = "REVOKED"
STATE_DEACTIVATED = "DEACTIVATED"
STATE_VALIDATION_FAILED = "VALIDATION_FAILED"


def format_remaining_time(remaining_seconds: Optional[float], is_lifetime: bool = False) -> str:
    if is_lifetime or remaining_seconds is None:
        return "Lifetime Access"
    if remaining_seconds <= 0:
        return "Expired"
    
    total_secs = max(0, int(remaining_seconds))
    hours = total_secs // 3600
    minutes = (total_secs % 3600) // 60
    seconds = total_secs % 60
    
    if hours > 0:
        if minutes > 0:
            return f"{hours}h {minutes}m remaining"
        return f"{hours}h remaining"
    elif minutes > 0:
        if seconds > 0 and minutes < 5:
            return f"{minutes}m {seconds}s remaining"
        return f"{minutes}m remaining"
    else:
        return f"{seconds}s remaining"


def get_candidate_data_dirs() -> List[Path]:
    dirs = [get_default_data_dir()]
    if sys.platform == "win32":
        app_data = os.getenv("APPDATA") or os.path.expanduser("~")
        p = Path(app_data) / "SchoolFeeManager" / "data"
        if p not in dirs:
            dirs.append(p)
    backend_p = Path(__file__).resolve().parent.parent.parent / "data"
    if backend_p not in dirs:
        dirs.append(backend_p)
    return dirs


def get_vault_path() -> Path:
    return get_default_data_dir() / "license.vault"


def get_installation_secret_path() -> Path:
    return get_default_data_dir() / ".installation_secret"


def mask_license_key(key: Optional[str]) -> Optional[str]:
    if not key:
        return None
    clean = key.strip().upper()
    if len(clean) == 19:  # XXXX-XXXX-XXXX-XXXX
        parts = clean.split("-")
        return f"{parts[0]}-****-****-{parts[3]}"
    return clean[:4] + "****" + clean[-4:] if len(clean) >= 8 else "****"


class LicensingService:
    """
    Installation-Bound Offline Licensing System.
    Supports Demo Licenses (3 Min, 30 Min, 1 Hour, 24 Hours) and Perpetual Lifetime Licenses.
    Tracks active usage time with monotonic clock precision, pauses when closed, survives restarts,
    detects clock rollbacks, and safely protects school data.
    """
    _last_monotonic: Optional[float] = None
    _last_save_time: float = 0.0

    @classmethod
    def _compute_verifier(
        cls,
        installation_secret: str,
        license_key: str,
        installation_id: str,
        status: str = STATE_ACTIVE,
        used_seconds: float = 0.0,
    ) -> str:
        seed = f"{license_key}:{installation_id}:{status}:{int(used_seconds)}"
        return hmac.new(installation_secret.encode("utf-8"), seed.encode("utf-8"), hashlib.sha256).hexdigest()

    @classmethod
    def _is_valid_verifier(
        cls,
        stored_verifier: str,
        installation_secret: str,
        license_key: str,
        installation_id: str,
        status: str = STATE_ACTIVE,
        used_seconds: float = 0.0,
    ) -> bool:
        if not stored_verifier:
            return False
        # Check current state-bound verifier
        expected_v2 = cls._compute_verifier(installation_secret, license_key, installation_id, status, used_seconds)
        if hmac.compare_digest(stored_verifier, expected_v2):
            return True
        # Check legacy/activation verifier
        expected_v1 = hmac.new(
            installation_secret.encode("utf-8"),
            f"{license_key}:{installation_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if hmac.compare_digest(stored_verifier, expected_v1):
            return True
        return False

    @classmethod
    def get_or_create_installation_secret(cls) -> str:
        """
        Retrieves or generates a cryptographically random 256-bit installation secret.
        """
        for d in get_candidate_data_dirs():
            secret_p = d / ".installation_secret"
            if secret_p.exists():
                try:
                    secret = secret_p.read_text(encoding="utf-8").strip()
                    if len(secret) == 64:
                        primary_p = get_installation_secret_path()
                        if not primary_p.exists():
                            try:
                                primary_p.parent.mkdir(parents=True, exist_ok=True)
                                primary_p.write_text(secret, encoding="utf-8")
                            except Exception:
                                pass
                        return secret
                except Exception as e:
                    logger.warning(f"Could not read installation secret from {secret_p}: {e}")

        new_secret = secrets.token_hex(32)
        for d in get_candidate_data_dirs():
            try:
                d.mkdir(parents=True, exist_ok=True)
                (d / ".installation_secret").write_text(new_secret, encoding="utf-8")
            except Exception as e:
                logger.error(f"Failed to persist installation secret in {d}: {e}")
        return new_secret

    @classmethod
    def get_installation_secret(cls) -> Optional[str]:
        for d in get_candidate_data_dirs():
            secret_p = d / ".installation_secret"
            if secret_p.exists():
                try:
                    secret = secret_p.read_text(encoding="utf-8").strip()
                    if len(secret) == 64:
                        return secret
                except Exception:
                    pass
        return None

    @classmethod
    def save_vault(cls, vault_data: Dict[str, Any]) -> bool:
        saved_any = False
        content = json.dumps(vault_data, indent=2)
        for d in get_candidate_data_dirs():
            try:
                d.mkdir(parents=True, exist_ok=True)
                target = d / "license.vault"
                temp_file = d / f".tmp_{secrets.token_hex(4)}.vault"
                temp_file.write_text(content, encoding="utf-8")
                temp_file.replace(target)
                saved_any = True
            except Exception as e:
                logger.error(f"Failed to save license vault in {d}: {e}")

        return saved_any

    @classmethod
    def _tick_usage(cls, vault_data: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
        """
        Updates active usage elapsed time using monotonic clock delta.
        Only ticks when status is ACTIVE and duration_seconds is specified (demo mode).
        Pauses when application is closed.
        Detects clock tampering or rollbacks.
        """
        if not vault_data:
            return vault_data, False

        duration_sec = vault_data.get("duration_seconds")
        if duration_sec is None:
            # Lifetime license: no usage ticking needed
            return vault_data, False

        current_mono = time.monotonic()
        current_wall = datetime.now(timezone.utc)
        changed = False

        # Clock rollback detection
        last_hb_str = vault_data.get("last_heartbeat_at")
        if last_hb_str:
            try:
                last_hb = datetime.fromisoformat(last_hb_str)
                if current_wall < last_hb - timedelta(seconds=120):
                    logger.warning("Suspicious clock rollback detected during licensing heartbeat.")
            except Exception:
                pass

        used_seconds = float(vault_data.get("used_seconds", 0.0))

        if cls._last_monotonic is None:
            cls._last_monotonic = current_mono
            vault_data["last_heartbeat_at"] = current_wall.isoformat()
            changed = True
        else:
            delta = current_mono - cls._last_monotonic
            cls._last_monotonic = current_mono

            if 0 < delta <= 60.0 and vault_data.get("status") == STATE_ACTIVE:
                used_seconds += delta
                vault_data["used_seconds"] = round(used_seconds, 2)
                remaining_seconds = max(0.0, float(duration_sec) - used_seconds)
                vault_data["remaining_seconds"] = round(remaining_seconds, 2)
                vault_data["last_heartbeat_at"] = current_wall.isoformat()
                changed = True

                if remaining_seconds <= 0:
                    vault_data["status"] = STATE_EXPIRED
                    vault_data["remaining_seconds"] = 0.0
                    logger.warning("Demo license usage duration has elapsed. Transitioned to EXPIRED state.")

        # Update installation secret verifier
        installation_secret = cls.get_installation_secret()
        if installation_secret:
            vault_data["installation_secret_verifier"] = cls._compute_verifier(
                installation_secret=installation_secret,
                license_key=vault_data.get("license_key", ""),
                installation_id=vault_data.get("installation_id", ""),
                status=vault_data.get("status", STATE_ACTIVE),
                used_seconds=vault_data.get("used_seconds", 0.0),
            )

        return vault_data, changed

    @classmethod
    def load_and_validate_vault(cls) -> Tuple[bool, Optional[Dict[str, Any]], str, str]:
        """
        Reads and cryptographically validates the local license vault and installation binding.
        Advances the monotonic usage timer for demo licenses.
        Returns (is_valid, vault_data, message, state).
        """
        vault_data = None
        for d in get_candidate_data_dirs():
            v_path = d / "license.vault"
            if v_path.exists():
                try:
                    vault_data = json.loads(v_path.read_text(encoding="utf-8"))
                    break
                except Exception as e:
                    logger.error(f"Failed to parse license vault JSON from {v_path}: {e}")

        if not vault_data:
            return False, None, "This software has not been activated. Please enter your activation key.", STATE_UNACTIVATED

        installation_secret = cls.get_installation_secret()
        if not installation_secret:
            return False, None, "The local installation secret is missing. Please activate the software again.", STATE_UNACTIVATED

        license_key = vault_data.get("license_key")
        installation_id = vault_data.get("installation_id")
        stored_verifier = vault_data.get("installation_secret_verifier")

        if not license_key or not installation_id or not stored_verifier:
            return False, None, "The local license information could not be verified. Please activate the software again.", STATE_VALIDATION_FAILED

        # Validate verifier
        used_seconds = float(vault_data.get("used_seconds", 0.0))
        status = vault_data.get("status", STATE_ACTIVE)
        if not cls._is_valid_verifier(stored_verifier, installation_secret, license_key, installation_id, status, used_seconds):
            logger.warning("Installation secret verifier mismatch: license vault was copied or tampered with.")
            return False, None, "The local license information could not be verified. Please activate the software again.", STATE_VALIDATION_FAILED

        # Verify cryptographic signature of the license key
        is_key_valid, decoded, key_msg = verify_license_key_19(license_key)
        if not is_key_valid:
            if decoded and decoded.get("is_expired"):
                return False, vault_data, "This license has expired. Please contact your software administrator for renewal.", STATE_EXPIRED
            return False, None, "The activation key is invalid. Please check the key and try again.", STATE_VALIDATION_FAILED

        # Check calendar expiration if applicable (for Annual)
        expires_at_str = vault_data.get("expires_at")
        if expires_at_str and expires_at_str != "Lifetime":
            try:
                exp_date = datetime.strptime(expires_at_str, "%Y-%m-%d").date()
                if exp_date < date.today():
                    vault_data["status"] = STATE_EXPIRED
                    cls.save_vault(vault_data)
                    return False, vault_data, "This license subscription has expired. Please enter a renewal key.", STATE_EXPIRED
            except Exception:
                pass

        # Check if already marked expired
        if vault_data.get("status") == STATE_EXPIRED:
            return False, vault_data, "This demo license has expired. Please enter an activation key to continue.", STATE_EXPIRED

        # Advance monotonic usage timer for demo licenses
        vault_data, changed = cls._tick_usage(vault_data)
        if changed:
            cls.save_vault(vault_data)
            cls._last_save_time = time.monotonic()


        if vault_data.get("status") == STATE_EXPIRED:
            return False, vault_data, "This demo license has expired. Please enter an activation key to continue.", STATE_EXPIRED

        return True, vault_data, "Software is licensed and active.", STATE_ACTIVE

    @classmethod
    def get_license_status(cls, db: Optional[Session] = None) -> LicenseStatusResponse:
        """
        Determines the authoritative licensing status for the application.
        Directly checks local license vault and installation binding.
        """
        if not settings.LICENSE_AUTH_ENABLED:
            # License auth disabled by configuration (reversible via
            # LICENSE_AUTH_ENABLED=true); report licensed so no activation
            # gate is shown. Licensing module and data are retained.
            return LicenseStatusResponse(
                is_licensed=True,
                status=STATE_ACTIVE,
                status_label="Active",
                plan=None,
                license_type=None,
                product_identifier="SCHOOL-FEE-MANAGER-DESKTOP",
                is_demo=False,
                is_lifetime=True,
                formatted_remaining_time="Lifetime Access",
                days_remaining=None,
                last_validated_at=datetime.now(timezone.utc),
                warning_message=None,
            )

        is_valid, vault_data, message, state = cls.load_and_validate_vault()

        if not is_valid:
            status_label = "Not Activated"
            if state == STATE_EXPIRED:
                status_label = "License Expired"
            elif state == STATE_VALIDATION_FAILED:
                status_label = "Verification Failed"

            expires_at = None
            if vault_data and vault_data.get("expires_at"):
                try:
                    expires_at = datetime.strptime(vault_data["expires_at"], "%Y-%m-%d")
                except Exception:
                    pass

            duration_sec = vault_data.get("duration_seconds") if vault_data else None
            is_demo = vault_data.get("is_demo", False) if vault_data else False
            is_lifetime = vault_data.get("is_lifetime", False) if vault_data else False
            used_sec = vault_data.get("used_seconds", 0.0) if vault_data else 0.0
            rem_sec = vault_data.get("remaining_seconds", 0.0) if vault_data else 0.0

            return LicenseStatusResponse(
                is_licensed=False,
                status=state,
                status_label=status_label,
                license_id=vault_data.get("license_id") if vault_data else None,
                license_key_masked=mask_license_key(vault_data.get("license_key")) if vault_data else None,
                plan=vault_data.get("license_label") or vault_data.get("license_type") if vault_data else None,
                license_type=vault_data.get("license_type") if vault_data else None,
                product_identifier="SCHOOL-FEE-MANAGER-DESKTOP",
                is_demo=is_demo,
                is_lifetime=is_lifetime,
                duration_seconds=duration_sec,
                used_seconds=used_sec,
                remaining_seconds=rem_sec,
                formatted_remaining_time="Expired" if state == STATE_EXPIRED else "Unactivated",
                expires_at=expires_at,
                grace_period_until=None,
                days_remaining=0,
                last_validated_at=datetime.now(timezone.utc),
                warning_message=message,
            )

        # Active License
        duration_sec = vault_data.get("duration_seconds")
        is_demo = vault_data.get("is_demo", duration_sec is not None)
        is_lifetime = vault_data.get("is_lifetime", duration_sec is None and vault_data.get("license_type") == "LIFETIME")
        used_sec = vault_data.get("used_seconds", 0.0)
        rem_sec = vault_data.get("remaining_seconds")
        if rem_sec is None and duration_sec is not None:
            rem_sec = max(0.0, float(duration_sec) - float(used_sec))

        formatted_time = format_remaining_time(rem_sec, is_lifetime=is_lifetime)

        expires_at = None
        days_remaining = None
        warning = None

        if vault_data.get("expires_at") and vault_data["expires_at"] != "Lifetime":
            try:
                exp_d = datetime.strptime(vault_data["expires_at"], "%Y-%m-%d").date()
                expires_at = datetime(exp_d.year, exp_d.month, exp_d.day, tzinfo=timezone.utc)
                days_remaining = max(0, (exp_d - date.today()).days)
                if days_remaining <= 30:
                    warning = f"Your subscription license will expire in {days_remaining} day(s)."
            except Exception:
                pass

        if is_demo and rem_sec is not None and rem_sec <= 300:
            warning = f"Demo license expiring soon: {formatted_time}"

        activated_at = None
        if vault_data.get("activated_at"):
            try:
                activated_at = datetime.fromisoformat(vault_data["activated_at"])
            except Exception:
                pass

        return LicenseStatusResponse(
            is_licensed=True,
            status=STATE_ACTIVE,
            status_label="Licensed & Active",
            license_id=vault_data.get("license_id", "FMS-LIC-0001"),
            license_key_masked=mask_license_key(vault_data.get("license_key")),
            plan=vault_data.get("license_label") or vault_data.get("license_type", "Lifetime"),
            license_type=vault_data.get("license_type", "LIFETIME"),
            product_identifier="SCHOOL-FEE-MANAGER-DESKTOP",
            is_demo=is_demo,
            is_lifetime=is_lifetime,
            duration_seconds=duration_sec,
            used_seconds=used_sec,
            remaining_seconds=rem_sec,
            formatted_remaining_time=formatted_time,
            expires_at=expires_at,
            activated_at=activated_at,
            grace_period_until=None,
            days_remaining=days_remaining,
            last_validated_at=datetime.now(timezone.utc),
            warning_message=warning,
        )

    @classmethod
    def get_activation_info(cls, db: Optional[Session] = None) -> ActivationInfoResponse:
        is_valid, vault_data, message, state = cls.load_and_validate_vault()
        inst_id = vault_data.get("installation_id") if vault_data else "UNACTIVATED"
        lic_id = vault_data.get("license_id") if vault_data else None
        masked_key = mask_license_key(vault_data.get("license_key")) if vault_data else None
        plan = vault_data.get("license_label") or vault_data.get("license_type") if vault_data else None

        issued_at = None
        if vault_data and vault_data.get("issued_at"):
            try:
                issued_at = datetime.fromisoformat(vault_data["issued_at"])
            except Exception:
                pass

        activated_at = None
        if vault_data and vault_data.get("activated_at"):
            try:
                activated_at = datetime.fromisoformat(vault_data["activated_at"])
            except Exception:
                pass

        expires_at = None
        if vault_data and vault_data.get("expires_at") and vault_data["expires_at"] != "Lifetime":
            try:
                exp_d = datetime.strptime(vault_data["expires_at"], "%Y-%m-%d").date()
                expires_at = datetime(exp_d.year, exp_d.month, exp_d.day, tzinfo=timezone.utc)
            except Exception:
                pass

        return ActivationInfoResponse(
            installation_id=inst_id,
            status=state,
            license_id=lic_id,
            license_key_masked=masked_key,
            product_identifier="SCHOOL-FEE-MANAGER-DESKTOP",
            plan=plan,
            issued_at=issued_at,
            activated_at=activated_at or issued_at,
            expires_at=expires_at,
            grace_period_until=None,
            max_devices=1,
            last_validated_at=datetime.now(timezone.utc),
            is_valid_signature=is_valid,
            offline_grace_active=False,
        )

    @classmethod
    def activate(
        cls,
        db: Optional[Session],
        license_key: str,
        school_id: Optional[str] = None,
    ) -> ActivationResponse:
        """
        Activates the software using a signed 16-character license key (XXXX-XXXX-XXXX-XXXX).
        Initializes the demo usage timer upon first activation.
        """
        if not license_key or not isinstance(license_key, str):
            return ActivationResponse(
                success=False,
                status=STATE_VALIDATION_FAILED,
                message="Please enter your activation key.",
            )

        clean_key = license_key.strip().upper().replace(" ", "")

        # 1. Verify cryptographic signature and decode key payload
        is_valid, decoded, err_msg = verify_license_key_19(clean_key)
        if not is_valid:
            if decoded and decoded.get("is_expired"):
                return ActivationResponse(
                    success=False,
                    status=STATE_EXPIRED,
                    message="This license has expired. Please contact your software administrator for renewal.",
                )
            return ActivationResponse(
                success=False,
                status=STATE_VALIDATION_FAILED,
                message="The activation key is invalid. Please check the key and try again.",
            )

        # 2. Check calendar expiration date if applicable
        exp_date_str = decoded.get("expiration_date")
        expires_at_dt = None
        if exp_date_str and exp_date_str != "Lifetime":
            try:
                exp_d = datetime.strptime(exp_date_str, "%Y-%m-%d").date()
                if exp_d < date.today():
                    return ActivationResponse(
                        success=False,
                        status=STATE_EXPIRED,
                        message=f"This license expired on {exp_date_str}. Please contact your software administrator.",
                    )
                expires_at_dt = datetime(exp_d.year, exp_d.month, exp_d.day, tzinfo=timezone.utc)
            except Exception:
                pass

        # 3. Generate or retrieve the installation secret
        installation_secret = cls.get_or_create_installation_secret()
        installation_id = f"inst_{secrets.token_hex(8)}"

        # 4. Extract duration and license metadata
        duration_sec = decoded.get("duration_seconds")
        is_demo = decoded.get("is_demo", duration_sec is not None)
        is_lifetime = decoded.get("is_lifetime", duration_sec is None and decoded.get("license_type") == "LIFETIME")
        lic_type = decoded.get("license_type", "LIFETIME")
        lic_label = decoded.get("license_label", TYPE_LABELS.get(lic_type, lic_type))

        now_iso = datetime.now(timezone.utc).isoformat()
        license_id = f"FMS-{date.today().year}-{secrets.token_hex(3).upper()}"

        # 5. Build and persist license vault
        vault_payload = {
            "version": 2,
            "license_id": license_id,
            "license_key": decoded["license_key"],
            "license_type": lic_type,
            "license_label": lic_label,
            "duration_seconds": duration_sec,
            "used_seconds": 0.0,
            "remaining_seconds": float(duration_sec) if duration_sec is not None else None,
            "is_demo": is_demo,
            "is_lifetime": is_lifetime,
            "activated_at": now_iso,
            "issued_at": now_iso,
            "last_heartbeat_at": now_iso,
            "expires_at": exp_date_str or ("Lifetime" if is_lifetime else None),
            "installation_id": installation_id,
            "status": STATE_ACTIVE,
        }

        vault_payload["installation_secret_verifier"] = cls._compute_verifier(
            installation_secret=installation_secret,
            license_key=vault_payload["license_key"],
            installation_id=vault_payload["installation_id"],
            status=STATE_ACTIVE,
            used_seconds=0.0,
        )

        cls._last_monotonic = time.monotonic()
        save_ok = cls.save_vault(vault_payload)
        if not save_ok:
            return ActivationResponse(
                success=False,
                status=STATE_VALIDATION_FAILED,
                message="Failed to write local license vault. Please check disk permissions.",
            )

        # 6. Non-authoritative sync to database
        if db:
            try:
                cls.sync_vault_and_db(db)
            except Exception as e:
                logger.warning(f"Non-authoritative DB license sync notice: {e}")

        logger.info(f"Software successfully activated with {lic_label} license (ID: {license_id}).")
        return ActivationResponse(
            success=True,
            status=STATE_ACTIVE,
            message=f"Software activated successfully with {lic_label} license.",
            license_id=license_id,
            plan=lic_label,
            expires_at=expires_at_dt,
        )

    @classmethod
    def deactivate(cls, db: Optional[Session] = None) -> Tuple[bool, str]:
        """Clears local license vault and installation secret."""
        vault_path = get_vault_path()
        secret_path = get_installation_secret_path()
        cls._last_monotonic = None
        try:
            vault_path.unlink(missing_ok=True)
            secret_path.unlink(missing_ok=True)
            for d in get_candidate_data_dirs():
                (d / "license.vault").unlink(missing_ok=True)
                (d / ".installation_secret").unlink(missing_ok=True)

            if db:
                try:
                    db.query(LicenseInfo).delete()
                    db.commit()
                except Exception:
                    pass
            logger.info("Local software license deactivated.")
            return True, "Software license deactivated successfully."
        except Exception as e:
            logger.error(f"Failed to deactivate license: {e}")
            return False, f"Deactivation failed: {str(e)}"

    @classmethod
    def sync_vault_and_db(cls, db: Session) -> bool:
        """
        Updates the local database LicenseInfo record as a non-authoritative read cache.
        The local filesystem vault remains the single source of truth.
        """
        try:
            is_valid, vault_data, message, state = cls.load_and_validate_vault()
            record = db.query(LicenseInfo).first()
            if not record:
                record = LicenseInfo(
                    installation_id=vault_data.get("installation_id") if vault_data else "UNACTIVATED",
                    status=state,
                )
                db.add(record)
            else:
                record.status = state
                if vault_data:
                    record.installation_id = vault_data.get("installation_id", record.installation_id)
            db.commit()
            return True
        except Exception as e:
            logger.warning(f"sync_vault_and_db notice: {e}")
            return False

    @classmethod
    def validate_diagnostics(cls, db: Optional[Session] = None) -> ValidationDiagnosticResponse:
        is_valid, vault_data, message, state = cls.load_and_validate_vault()
        is_expired = state == STATE_EXPIRED
        return ValidationDiagnosticResponse(
            status=state,
            is_valid=is_valid,
            signature_verified=is_valid or is_expired,
            is_expired=is_expired,
            in_grace_period=False,
            diagnostic_message=message,
        )

    @classmethod
    def get_hardware_diagnostics(cls) -> Dict[str, Any]:
        return {
            "machine_id": "INSTALLATION-BOUND",
            "detected_count": 1,
            "detected_components": ["installation_secret"],
            "missing_components": [],
            "platform": "windows",
            "architecture": "x64",
            "is_stable": True,
            "status_summary": "Installation-Bound Licensing Active (No hardware fingerprint required)",
        }


licensing_service = LicensingService()





