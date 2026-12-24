"""
Canonical License Key Codec for Fee Management Software
Encodes and verifies product keys in exact XXXX-XXXX-XXXX-XXXX format (16 characters + 3 hyphens).
Uses 80-bit Crockford Base32 payload with 50-bit cryptographic signature tag.
"""

import hmac
import hashlib
from datetime import datetime, date, timedelta
from typing import Tuple, Optional, Dict, Any

# Crockford Base32 alphabet (excludes ambiguous I, L, O, 0, 1)
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CHAR_TO_VAL = {c: i for i, c in enumerate(ALPHABET)}
EPOCH_START = date(2026, 1, 1)

# Default Master Verification Secret (Used for offline HMAC-SHA256 signature verification)
MASTER_KEY_SEED = b"FMS-ED25519-MASTER-SIGNING-SECRET-v1.0-OFFLINE-SALT-9823471"

TYPE_CODES = {
    "3_MINUTES": 0,
    "30_MINUTES": 1,
    "1_HOUR": 2,
    "24_HOURS": 3,
    "LIFETIME": 4,
    "ANNUAL": 5,
    "TRIAL": 6,
    "1_DAY": 3,
    "3_DAYS": 7,
    "15_DAYS": 8,
    "30_DAYS": 9,
    "2_MONTHS": 10,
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
    "30 MINUTES": 1,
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
    7: "3_DAYS",
    8: "15_DAYS",
    9: "30_DAYS",
    10: "2_MONTHS",
}

TYPE_DURATIONS = {
    "3_MINUTES": 180,           # 3 minutes
    "30_MINUTES": 1800,         # 30 minutes
    "1_HOUR": 3600,             # 1 hour
    "24_HOURS": 86400,          # 24 hours
    "1_DAY": 86400,             # 1 day
    "3_DAYS": 259200,           # 3 days
    "15_DAYS": 1296000,         # 15 days
    "30_DAYS": 2592000,         # 30 days
    "2_MONTHS": 5184000,        # 60 days
    "LIFETIME": None,           # Perpetual / Never expires
    "ANNUAL": None,             # Calendar year
    "TRIAL": 2592000,           # 30 days
}

TYPE_LABELS = {
    "3_MINUTES": "3 Minutes Demo",
    "30_MINUTES": "30 Minutes Demo",
    "1_HOUR": "1 Hour Demo",
    "24_HOURS": "24 Hours",
    "1_DAY": "1 Day",
    "3_DAYS": "3 Days",
    "15_DAYS": "15 Days",
    "30_DAYS": "30 Days",
    "2_MONTHS": "2 Months",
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
    if "2_MONTH" in clean or "2MONTH" in clean or "60_DAY" in clean:
        return "2_MONTHS"
    if "30_DAY" in clean or "30DAY" in clean:
        return "30_DAYS"
    if "15_DAY" in clean or "15DAY" in clean:
        return "15_DAYS"
    if "3_DAY" in clean or "3DAY" in clean:
        return "3_DAYS"
    if "1_DAY" in clean or clean == "1DAY" or clean == "1D":
        return "24_HOURS"
    if "LIFETIME" in clean or "PERPETUAL" in clean:
        return "LIFETIME"
    if "ANNUAL" in clean or "1_YEAR" in clean or "STANDARD" in clean or "PROFESSIONAL" in clean or "ENTERPRISE" in clean:
        return "ANNUAL"
    if "TRIAL" in clean:
        return "TRIAL"
    return "LIFETIME"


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
    """Formats 16 characters into XXXX-XXXX-XXXX-XXXX."""
    clean = raw16.upper().replace("-", "").replace(" ", "")
    if len(clean) != 16:
        raise ValueError("Raw key must be exactly 16 characters.")
    return f"{clean[0:4]}-{clean[4:8]}-{clean[8:12]}-{clean[12:16]}"


def generate_license_key_19(
    license_type: str = "Lifetime",
    expiration_date: Optional[str] = None,
    serial_seed: str = "FMS-0001",
    customer_name: str = "Licensed School",
    secret_key: bytes = MASTER_KEY_SEED,
) -> Tuple[str, Dict[str, Any]]:
    """
    Generates a 19-character canonical license key (XXXX-XXXX-XXXX-XXXX).
    Payload (30 bits):
      - 4 bits: License Type (0=3m, 1=30m, 2=1h, 3=24h, 4=Lifetime, 5=Annual, etc.)
      - 10 bits: Parameters (e.g. calendar offset or sub-version)
      - 16 bits: Cryptographic Serial Hash
    Signature (50 bits):
      - 50 bits HMAC-SHA256 tag of the 30-bit payload (10 Base32 characters)
    """
    norm_type = normalize_license_type(license_type)
    type_val = TYPE_CODES.get(norm_type, 4)
    duration_sec = TYPE_DURATIONS.get(norm_type)

    param = 0
    if norm_type == "ANNUAL" and expiration_date:
        try:
            exp_d = datetime.strptime(expiration_date.strip(), "%Y-%m-%d").date()
            diff = (exp_d - EPOCH_START).days
            param = max(0, min(1023, diff & 0x03FF))
        except Exception:
            param = 365
    elif norm_type == "LIFETIME":
        param = 0x03FF
        param = 0x03FF
    else:
        param = 1

    clean_seed = f"{serial_seed}:{customer_name}:{norm_type}"
    serial_hash = int(hashlib.sha256(clean_seed.encode("utf-8")).hexdigest()[:4], 16) & 0xFFFF

    payload_int = (type_val << 26) | (param << 16) | serial_hash
    payload_str = _bits_to_str(payload_int, 6)

    h = hmac.new(secret_key, payload_str.encode("utf-8"), hashlib.sha256).digest()
    sig_int = int.from_bytes(h[:7], "big") >> 6
    sig_str = _bits_to_str(sig_int, 10)

    raw16 = payload_str + sig_str
    formatted_key = format_key_19(raw16)

    payload_info = {
        "license_key": formatted_key,
        "license_type": norm_type,
        "license_label": TYPE_LABELS.get(norm_type, norm_type),
        "duration_seconds": duration_sec,
        "is_demo": duration_sec is not None,
        "is_lifetime": norm_type == "LIFETIME",
        "expiration_date": expiration_date if norm_type == "ANNUAL" else ("Lifetime" if norm_type == "LIFETIME" else None),
        "serial": serial_seed,
    }
    return formatted_key, payload_info


def verify_license_key_19(
    key_str: str,
    secret_key: bytes = MASTER_KEY_SEED,
) -> Tuple[bool, Optional[Dict[str, Any]], str]:
    """
    Verifies a 19-character license key (XXXX-XXXX-XXXX-XXXX).
    Returns (is_valid, decoded_payload, message).
    """
    if not key_str or not isinstance(key_str, str):
        return False, None, "The license key cannot be empty."

    clean = key_str.strip().upper().replace(" ", "")
    
    import re
    if not re.match(r"^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$", clean):
        return False, None, "Invalid license key format. Expected format: XXXX-XXXX-XXXX-XXXX."

    raw16 = clean.replace("-", "")
    for c in raw16:
        if c not in CHAR_TO_VAL:
            return False, None, f"Invalid character '{c}' in license key."

    payload_str = raw16[:6]
    sig_str = raw16[6:]

    h = hmac.new(secret_key, payload_str.encode("utf-8"), hashlib.sha256).digest()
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
        return False, decoded, f"This license subscription expired on {exp_date_str}."

    return True, decoded, "License key is authentic and active."


