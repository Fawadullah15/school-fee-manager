"""TOTP two-factor authentication (RFC 6238) using only the stdlib.

Secrets are base32 (authenticator-app compatible). Codes are 6 digits,
30-second step, HMAC-SHA1 as required by the TOTP standard / authenticator
apps. Verification accepts the previous, current and next step (+/-1 window)
to tolerate small clock drift. Secrets/codes are never logged.
"""
import base64
import hashlib
import hmac
import secrets
import struct
import time
import urllib.parse
from typing import Optional

STEP_SECONDS = 30
DIGITS = 6
ISSUER = "School Fee Manager"


def generate_secret() -> str:
    """160-bit random secret, base32 without padding (32 chars)."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def provisioning_uri(secret: str, account: str, issuer: str = ISSUER) -> str:
    label = urllib.parse.quote(f"{issuer}:{account}", safe="")
    params = urllib.parse.urlencode(
        {
            "secret": secret,
            "issuer": issuer,
            "algorithm": "SHA1",
            "digits": DIGITS,
            "period": STEP_SECONDS,
        }
    )
    return f"otpauth://totp/{label}?{params}"


def _hotp(secret: str, counter: int) -> str:
    padded = secret.strip().upper()
    padded += "=" * (-len(padded) % 8)
    key = base64.b32decode(padded)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    binary = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(binary % (10 ** DIGITS)).zfill(DIGITS)


def current_code(secret: str, for_time: Optional[float] = None) -> str:
    ts = time.time() if for_time is None else for_time
    return _hotp(secret, int(ts // STEP_SECONDS))


def verify_code(secret: Optional[str], code: Optional[str],
                for_time: Optional[float] = None, window: int = 1) -> bool:
    if not secret or not code:
        return False
    candidate = str(code).replace(" ", "").replace("-", "").strip()
    if len(candidate) != DIGITS or not candidate.isdigit():
        return False
    ts = time.time() if for_time is None else for_time
    counter = int(ts // STEP_SECONDS)
    try:
        return any(
            hmac.compare_digest(_hotp(secret, counter + delta), candidate)
            for delta in range(-window, window + 1)
        )
    except Exception:
        return False
