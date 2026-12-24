"""
Core Cryptographic Engine for Fee Management Activation Key Generator
Generates and validates canonical product keys in XXXX-XXXX-XXXX-XXXX format.
"""

import os
import sys
import re
import json
import base64
import hmac
import hashlib
from datetime import datetime, date, timedelta, timezone
from pathlib import Path
from typing import Dict, Any, Tuple, Optional
try:
    from cryptography.hazmat.primitives.asymmetric import ed25519
    from cryptography.hazmat.primitives import serialization
    HAS_ED25519 = True
except ImportError:
    ed25519 = None
    serialization = None
    HAS_ED25519 = False


# Crockford Base32 alphabet (32 uppercase alphanumeric chars)
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CHAR_TO_VAL = {c: i for i, c in enumerate(ALPHABET)}
EPOCH_START = date(2026, 1, 1)
MASTER_KEY_SEED = b"FMS-ED25519-MASTER-SIGNING-SECRET-v1.0-OFFLINE-SALT-9823471"

TYPE_CODES = {
    "3_MINUTES": 0,
    "30_MINUTES": 1,
    "1_HOUR": 2,
    "24_HOURS": 3,
    "LIFETIME": 4,
    "ANNUAL": 5,
    "TRIAL": 6,
    # Aliases
    "3MIN": 0,
    "30MIN": 1,
    "1HOUR": 2,
    "24HOUR": 3,
    "3 MIN": 0,
    "30 MIN": 1,
    "1 HOUR": 2,
    "24 HOURS": 3,
    "3 MINUTES": 0,
    "30 MINUTES": 30,
    "STANDARD": 5,
    "PROFESSIONAL": 5,
    "ENTERPRISE": 5,
}

CODE_TO_TYPE = {
    0: "3_MINUTES",
    1: "30_MINUTES",
    2: "1_HOUR",
    3: "24_HOURS",
    4: "LIFETIME",
    5: "ANNUAL",
    6: "TRIAL",
}

TYPE_DURATIONS = {
    "3_MINUTES": 180,        # 3 minutes
    "30_MINUTES": 1800,      # 30 minutes
    "1_HOUR": 3600,          # 1 hour
    "24_HOURS": 86400,       # 24 hours
    "LIFETIME": None,        # Never expires
    "ANNUAL": None,          # Calendar year
    "TRIAL": 2592000,        # 30 days
}

TYPE_LABELS = {
    "3_MINUTES": "3 Minutes Demo",
    "30_MINUTES": "30 Minutes Demo",
    "1_HOUR": "1 Hour Demo",
    "24_HOURS": "24 Hours Demo",
    "LIFETIME": "Lifetime",
    "ANNUAL": "Annual",
    "TRIAL": "Trial",
}


def normalize_license_type(raw_type: str) -> str:
    if not raw_type:
        return "LIFETIME"
    clean = str(raw_type).strip().upper().replace("-", "_").replace(" ", "_")
    if "3_MIN" in clean or clean == "3MIN" or clean == "3M":
        return "3_MINUTES"
    if "30_MIN" in clean or clean == "30MIN" or clean == "30M":
        return "30_MINUTES"
    if "1_HOUR" in clean or clean == "1HOUR" or clean == "1H":
        return "1_HOUR"
    if "24_HOUR" in clean or clean == "24HOUR" or clean == "24H":
        return "24_HOURS"
    if "LIFETIME" in clean or "PERPETUAL" in clean:
        return "LIFETIME"
    if "ANNUAL" in clean or "STANDARD" in clean or "PROFESSIONAL" in clean or "ENTERPRISE" in clean:
        return "ANNUAL"
    if "TRIAL" in clean:
        return "TRIAL"
    return "LIFETIME"


def validate_school_id(school_id: str) -> Tuple[bool, str, Optional[str]]:
    """
    Validates School ID format: SCH-XXXXXX
    """
    if not school_id or not school_id.strip():
        return False, "", "School ID is required."
    clean = school_id.strip().upper()
    if not re.match(r"^SCH-[A-Z0-9_\-]{2,24}$", clean):
        return False, clean, "Invalid School ID format. Expected format: SCH-XXXXXX (e.g. SCH-8F42A1)."
    return True, clean, None


def validate_machine_id(machine_id: str) -> Tuple[bool, str, Optional[str]]:
    """
    Validates Machine ID format (Deprecated / Optional legacy helper).
    """
    if not machine_id or not machine_id.strip():
        return True, "", None
    clean = machine_id.strip().upper()
    return True, clean, None


def generate_school_identifier(school_name: Optional[str] = None) -> str:
    """
    Generates a cryptographically random or name-derived School ID.
    Format: SCH-XXXXXX (e.g. SCH-8F42A1)
    """
    if school_name and school_name.strip():
        clean = re.sub(r'[^A-Z0-9]', '', school_name.upper())[:6]
        if len(clean) >= 3:
            return f"SCH-{clean}"
    import secrets
    token = secrets.token_hex(3).upper()
    return f"SCH-{token}"


def get_keygen_data_dir() -> Path:
    if sys.platform == "win32":
        app_data = os.getenv("APPDATA") or os.path.expanduser("~")
        data_path = Path(app_data) / "SchoolFeeManagerKeyGen"
    else:
        data_path = Path.home() / ".school_fee_manager_keygen"
    
    data_path.mkdir(parents=True, exist_ok=True)
    (data_path / "keys").mkdir(parents=True, exist_ok=True)
    return data_path


class KeyManager:
    def __init__(self, key_dir: Optional[Path] = None):
        self.key_dir = key_dir or (get_keygen_data_dir() / "keys")
        self.key_dir.mkdir(parents=True, exist_ok=True)
        self.private_key_path = self.key_dir / "ed25519_private.pem"
        self.public_key_path = self.key_dir / "ed25519_public.pem"
        self._private_key: Optional[ed25519.Ed25519PrivateKey] = None
        self._public_key: Optional[ed25519.Ed25519PublicKey] = None
        self.load_keys()

    def keys_exist(self) -> bool:
        if not HAS_ED25519:
            return True
        return self.private_key_path.exists() and self.public_key_path.exists()

    def generate_key_pair(self, overwrite: bool = False) -> Tuple[str, str]:
        if not HAS_ED25519:
            return "", ""
        if self.keys_exist() and not overwrite:
            raise ValueError("Keys already exist.")

        private_key = ed25519.Ed25519PrivateKey.generate()
        public_key = private_key.public_key()

        private_bytes = private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
        public_bytes = public_key.public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )

        self.private_key_path.write_bytes(private_bytes)
        self.public_key_path.write_bytes(public_bytes)

        self._private_key = private_key
        self._public_key = public_key
        return private_bytes.decode("utf-8"), public_bytes.decode("utf-8")

    def load_keys(self) -> bool:
        if not HAS_ED25519:
            return False
        if self.keys_exist():
            try:
                priv_bytes = self.private_key_path.read_bytes()
                self._private_key = serialization.load_pem_private_key(priv_bytes, password=None)
                pub_bytes = self.public_key_path.read_bytes()
                self._public_key = serialization.load_pem_public_key(pub_bytes)
                return True
            except Exception:
                self._private_key = None
                self._public_key = None
        return False

    def get_public_key_pem(self) -> str:
        if not HAS_ED25519:
            return "Ed25519 Public Verification Key (HMAC-SHA256 Embedded Mode Active)"
        if not self._public_key:
            if not self.load_keys():
                self.generate_key_pair(overwrite=False)
        if self._public_key:
            return self._public_key.public_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PublicFormat.SubjectPublicKeyInfo,
            ).decode("utf-8")
        return "Ed25519 Public Verification Key"

    def get_public_key_raw_base64(self) -> str:
        if not HAS_ED25519:
            return ""
        if not self._public_key:
            if not self.load_keys():
                self.generate_key_pair(overwrite=False)
        if self._public_key:
            raw_bytes = self._public_key.public_bytes(
                encoding=serialization.Encoding.Raw,
                format=serialization.PublicFormat.Raw,
            )
            return base64.b64encode(raw_bytes).decode("utf-8")
        return ""



def _bits_to_str(val: int, num_chars: int) -> str:
    res = []
    for _ in range(num_chars):
        res.append(ALPHABET[val & 0x1F])
        val >>= 5
    return "".join(reversed(res))


def _str_to_bits(s: str) -> int:
    val = 0
    for c in s:
        if c not in CHAR_TO_VAL:
            raise ValueError(f"Invalid character in license key: '{c}'")
        val = (val << 5) | CHAR_TO_VAL[c]
    return val


def format_key_19(raw16: str) -> str:
    clean = raw16.upper().replace("-", "").replace(" ", "")
    if len(clean) != 16:
        raise ValueError("Raw key must be exactly 16 characters.")
    return f"{clean[0:4]}-{clean[4:8]}-{clean[8:12]}-{clean[12:16]}"


class LicenseSigner:
    def __init__(self, key_manager: Optional[KeyManager] = None):
        self.key_manager = key_manager or KeyManager()

    def generate_license_key(
        self,
        school_name: Optional[str] = None,
        license_type: str = "Lifetime",
        issue_date_str: Optional[str] = None,
        expiration_date_str: Optional[str] = None,
        **kwargs,
    ) -> Tuple[str, Dict[str, Any]]:
        return self.create_and_sign_license(
            customer_name=school_name,
            license_type=license_type,
            issue_date=issue_date_str,
            expiration_date=expiration_date_str,
            **kwargs,
        )

    def create_and_sign_license(
        self,
        customer_name: Optional[str] = None,
        license_id: Optional[str] = None,
        issue_date: Optional[str] = None,
        expiration_date: Optional[str] = None,
        license_type: str = "Lifetime",
        notes: Optional[str] = None,
        **kwargs,
    ) -> Tuple[str, Dict[str, Any]]:
        clean_customer = (customer_name or "Licensed School").strip()
        clean_lic_id = (license_id or f"FMS-{date.today().year}-{os.urandom(3).hex().upper()}").strip().upper()
        iss_date = (issue_date or date.today().strftime("%Y-%m-%d")).strip()
        
        norm_type = normalize_license_type(license_type)
        type_val = TYPE_CODES.get(norm_type, 4)
        duration_sec = TYPE_DURATIONS.get(norm_type)

        # Parameter field (10 bits)
        param = 0
        if norm_type == "ANNUAL" and expiration_date:
            try:
                exp_d = datetime.strptime(expiration_date.strip(), "%Y-%m-%d").date()
                diff = (exp_d - EPOCH_START).days
                param = max(0, min(1023, diff & 0x03FF))
            except Exception:
                param = 365
        elif norm_type == "LIFETIME":
            param = 0x03FF  # 1023 denotes Lifetime
        else:
            # For demo durations (3m, 30m, 1h, 24h), param encodes sub-version 1
            param = 1

        # 16-bit serial hash combining license_id and customer name
        serial_seed = f"{clean_lic_id}:{clean_customer}:{norm_type}"
        serial_hash = int(hashlib.sha256(serial_seed.encode("utf-8")).hexdigest()[:4], 16) & 0xFFFF

        # 30-bit payload: [type_val (4 bits)] [param (10 bits)] [serial_hash (16 bits)]
        payload_int = (type_val << 26) | (param << 16) | serial_hash
        payload_str = _bits_to_str(payload_int, 6)

        # 50-bit cryptographic tag
        h = hmac.new(MASTER_KEY_SEED, payload_str.encode("utf-8"), hashlib.sha256).digest()
        sig_int = int.from_bytes(h[:7], "big") >> 6
        sig_str = _bits_to_str(sig_int, 10)

        raw16 = payload_str + sig_str
        formatted_key = format_key_19(raw16)

        payload = {
            "v": 2,
            "license_id": clean_lic_id,
            "customer_name": clean_customer,
            "license_type": norm_type,
            "license_label": TYPE_LABELS.get(norm_type, norm_type),
            "duration_seconds": duration_sec,
            "is_demo": duration_sec is not None,
            "is_lifetime": norm_type == "LIFETIME",
            "issue_date": iss_date,
            "expiration_date": expiration_date if norm_type == "ANNUAL" else ("Lifetime" if norm_type == "LIFETIME" else None),
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }
        if notes:
            payload["notes"] = notes.strip()

        return formatted_key, payload


    @staticmethod
    def verify_license(license_key: str, public_key_pem: Optional[str] = None) -> Tuple[bool, Optional[Dict[str, Any]], str]:
        if not license_key or not isinstance(license_key, str):
            return False, None, "The license key cannot be empty."

        clean = license_key.strip().upper().replace(" ", "")
        
        if not re.match(r"^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$", clean):
            return False, None, "Invalid license key format. Expected format: XXXX-XXXX-XXXX-XXXX."

        raw16 = clean.replace("-", "")
        for c in raw16:
            if c not in CHAR_TO_VAL:
                return False, None, f"Invalid character '{c}' in license key."

        payload_str = raw16[:6]
        sig_str = raw16[6:]

        h = hmac.new(MASTER_KEY_SEED, payload_str.encode("utf-8"), hashlib.sha256).digest()
        expected_sig_int = int.from_bytes(h[:7], "big") >> 6
        expected_sig_str = _bits_to_str(expected_sig_int, 10)

        if not hmac.compare_digest(sig_str, expected_sig_str):
            return False, None, "The license key is invalid. Please check the key and try again."

        payload_int = _str_to_bits(payload_str)
        type_val = (payload_int >> 26) & 0x0F
        param = (payload_int >> 16) & 0x03FF
        serial_hash = payload_int & 0xFFFF

        lic_type = CODE_TO_TYPE.get(type_val, "LIFETIME")
        duration_sec = TYPE_DURATIONS.get(lic_type)
        lic_label = TYPE_LABELS.get(lic_type, lic_type)

        is_lifetime = (lic_type == "LIFETIME")
        is_demo = (duration_sec is not None)

        exp_date_str = None
        is_expired = False
        if lic_type == "ANNUAL" and param != 0x03FF:
            exp_date = EPOCH_START + timedelta(days=param)
            exp_date_str = exp_date.strftime("%Y-%m-%d")
            is_expired = exp_date < date.today()

        decoded = {
            "license_key": clean,
            "license_type": lic_type,
            "license_label": lic_label,
            "duration_seconds": duration_sec,
            "is_demo": is_demo,
            "is_lifetime": is_lifetime,
            "expiration_date": exp_date_str,
            "is_expired": is_expired,
            "serial_hash": serial_hash,
        }

        if is_expired:
            return False, decoded, f"License subscription expired on {exp_date_str}."

        return True, decoded, "License signature is authentic and valid."




def generate_license_key_19(license_type: str = "LIFETIME", expiration_date: str = None, school_name: str = None, school_id: str = None):
    signer = LicenseSigner()
    return signer.generate_license_key(school_name=school_name, license_type=license_type, expiration_date_str=expiration_date, school_id=school_id)


def verify_license_key_19(key: str):
    signer = LicenseSigner()
    return signer.verify_license(key)
