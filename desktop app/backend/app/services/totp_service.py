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


def _matching_counter(secret, code, for_time=None, window=1):
    if not secret or not code:
        return None
    candidate = str(code).replace(" ", "").replace("-", "").strip()
    if len(candidate) != DIGITS or not candidate.isdigit():
        return None
    ts = time.time() if for_time is None else for_time
    counter = int(ts // STEP_SECONDS)
    try:
        for delta in range(-window, window + 1):
            if hmac.compare_digest(_hotp(secret, counter + delta), candidate):
                return counter + delta
    except Exception:
        return None
    return None


def verify_and_consume(db, user, code, burn=True) -> bool:
    """Verify a TOTP code and burn its time-step: the same code can
    never be replayed (login, enable, or disable) within its validity
    window. Last-used counter is kept in system_settings under a
    sensitive key (redacted from backups, preserved on restore)."""
    counter = _matching_counter(getattr(user, "totp_secret", None), code)
    if counter is None:
        return False
    from backend.app.models.settings import SystemSetting
    key = f"totp_last_counter:{user.id}"
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    try:
        last = int(row.value) if row and row.value else -1
    except (TypeError, ValueError):
        last = -1
    if counter <= last:
        return False
    if not burn:
        # Setup confirmation only proves possession; the same code may
        # still be used for the first real login in this window.
        return True
    if row is None:
        db.add(SystemSetting(key=key, value=str(counter)))
    else:
        row.value = str(counter)
    db.commit()
    return True
