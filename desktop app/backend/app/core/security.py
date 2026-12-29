import os
import hmac
import hashlib
import base64
import json
import secrets
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any

logger = logging.getLogger(__name__)

PBKDF2_ITERATIONS = 100000
_cached_auth_secret_key: Optional[str] = None


def get_auth_secret_key() -> str:
    """
    Resolves the persistent cryptographic HMAC authentication secret key:
    1. If APP_AUTH_SECRET environment variable is configured, uses it directly.
    2. Reads from the persistent `system_settings` table (key: 'auth.hmac_secret_key').
    3. If not found in database, generates a cryptographically secure random 32-byte
       hex string (256-bit entropy) or uses cached key, persists it to `system_settings`, and caches it.
    """
    global _cached_auth_secret_key

    # 1. Environment variable override
    env_secret = os.getenv("APP_AUTH_SECRET")
    if env_secret and env_secret.strip():
        return env_secret.strip()

    # 2. Database persistent setting
    try:
        from backend.app.db.session import SessionLocal
        from backend.app.models.settings import SystemSetting

        db = SessionLocal()
        try:
            setting = db.query(SystemSetting).filter(SystemSetting.key == "auth.hmac_secret_key").first()
            if setting and setting.value and len(setting.value) >= 32:
                _cached_auth_secret_key = setting.value.strip()
                return _cached_auth_secret_key

            # If setting is not in database, generate or re-persist cached key
            new_secret = _cached_auth_secret_key if (_cached_auth_secret_key and len(_cached_auth_secret_key) >= 32) else secrets.token_hex(32)
            if not setting:
                setting = SystemSetting(key="auth.hmac_secret_key", value=new_secret)
                db.add(setting)
            else:
                setting.value = new_secret
            db.commit()
            _cached_auth_secret_key = new_secret
            logger.info("Persisted cryptographic authentication secret key to system_settings.")
            return _cached_auth_secret_key
        finally:
            db.close()
    except Exception as e:
        logger.warning(f"Could not load/persist auth secret from database ({e}); using secure ephemeral key.")
        if not _cached_auth_secret_key:
            _cached_auth_secret_key = secrets.token_hex(32)
        return _cached_auth_secret_key


# Argon2id parameters (OWASP minimum: m=19 MiB, t=2, p=1). PINs are short,
# so memory-hard hashing plus existing lockout/rate-limiting matters.
_ARGON2 = None

def _argon2_hasher():
    global _ARGON2
    if _ARGON2 is None:
        from argon2 import PasswordHasher
        from argon2.low_level import Type
        _ARGON2 = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1,
                                 hash_len=32, salt_len=16, type=Type.ID)
    return _ARGON2


def hash_pin(pin: str) -> str:
    """Hash a PIN/password with Argon2id (falls back to PBKDF2 only if the
    argon2 library is unavailable, e.g. minimal desktop build)."""
    try:
        return _argon2_hasher().hash(pin)
    except Exception:
        salt = secrets.token_hex(16)
        key = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"),
                                  salt.encode("utf-8"), PBKDF2_ITERATIONS)
        return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${key.hex()}"


def pin_needs_rehash(stored_hash: str) -> bool:
    """True for legacy PBKDF2 hashes or Argon2 hashes with old parameters."""
    if not stored_hash:
        return False
    if stored_hash.startswith("pbkdf2_sha256$"):
        return True
    if stored_hash.startswith("$argon2"):
        try:
            return _argon2_hasher().check_needs_rehash(stored_hash)
        except Exception:
            return False
    return False


def verify_pin(pin: str, stored_hash: str) -> bool:
    """
    Verifies a PIN against Argon2id (current) or legacy PBKDF2 hashes.
    """
    if not stored_hash:
        return False
    if stored_hash.startswith("$argon2"):
        try:
            from argon2.exceptions import VerifyMismatchError, VerificationError
            try:
                return _argon2_hasher().verify(stored_hash, pin)
            except (VerifyMismatchError, VerificationError):
                return False
        except Exception:
            return False
    if not stored_hash.startswith("pbkdf2_sha256$"):
        return False

    try:
        parts = stored_hash.split("$")
        if len(parts) != 4:
            return False
        iterations = int(parts[1])
        salt = parts[2]
        expected_hex = parts[3]

        derived = hashlib.pbkdf2_hmac(
            "sha256",
            pin.encode("utf-8"),
            salt.encode("utf-8"),
            iterations,
        )
        return secrets.compare_digest(derived.hex(), expected_hex)
    except Exception:
        return False


def pin_version(pin_hash: str) -> str:
    """Short fingerprint of the current PIN hash, embedded in session
    tokens as ``pv``. Resetting a PIN changes the hash, so every token
    issued before the reset stops validating (session revocation on
    credential reset) without a server-side session table. The
    fingerprint is of the Argon2 hash, never of the PIN itself."""
    return hashlib.sha256((pin_hash or "").encode("utf-8")).hexdigest()[:16]


def token_pin_current(payload, pin_hash: str) -> bool:
    """True only if the token's ``pv`` matches the current PIN hash.

    A token with no ``pv`` claim is rejected (fail closed): accepting
    claim-less tokens meant a PIN reset did not revoke them, defeating
    session revocation. ``create_access_token`` stamps ``pv`` from the
    account row when the caller did not, so legitimate minting paths
    (including tests) keep working; pre-``pv`` sessions simply sign in
    again."""
    pv = (payload or {}).get("pv")
    if pv is None:
        return False
    return secrets.compare_digest(str(pv), pin_version(pin_hash))


def _stamp_pin_version(data: Dict[str, Any]) -> None:
    """Fill ``pv`` from the account row when the caller omitted it."""
    if data.get("pv") is not None or not data.get("sub"):
        return
    sub = str(data["sub"])
    try:
        from backend.app.db.session import SessionLocal
        db = SessionLocal()
        try:
            account = None
            if ":" in sub:
                kind, _, raw_id = sub.partition(":")
                model = None
                if kind == "parent":
                    from backend.app.models.parent_portal import ParentAccount as model
                elif kind == "teacher":
                    from backend.app.models.phase7a import TeacherAccount as model
                elif kind == "student":
                    from backend.app.models.phase7a import StudentAccount as model
                if model is not None and raw_id.isdigit():
                    account = db.query(model).filter(model.id == int(raw_id)).first()
            else:
                from backend.app.models.user import User
                # Usernames are per-school: only stamp when unambiguous
                # (real minting passes pv explicitly from the account).
                matches = (db.query(User)
                           .filter(User.username == sub).all())
                account = matches[0] if len(matches) == 1 else None
            if account is not None and getattr(account, "pin_hash", None):
                data["pv"] = pin_version(account.pin_hash)
        finally:
            db.close()
    except Exception:
        logger.warning("Could not stamp pv on token", exc_info=True)


_DUMMY_HASH = None


def verify_pin_dummy(pin: str) -> None:
    """Run a real Argon2 verification against a throwaway hash so login
    timing does not reveal whether an account exists."""
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_pin(secrets.token_hex(16))
    verify_pin(pin or "", _DUMMY_HASH)


def create_access_token(payload: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """
    Generates a cryptographically signed session token for desktop client sessions.
    """
    secret_key = get_auth_secret_key()
    data = payload.copy()
    _stamp_pin_version(data)
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(hours=8)  # Phase 2: shorter-lived sessions
    data["exp"] = int(expire.timestamp())
    data.setdefault("jti", secrets.token_hex(16))
    data.setdefault("iat", int(now.timestamp()))

    payload_json = json.dumps(data, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(payload_json).decode("utf-8").rstrip("=")

    signature = hmac.new(
        secret_key.encode("utf-8"),
        payload_b64.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    sig_b64 = base64.urlsafe_b64encode(signature).decode("utf-8").rstrip("=")

    return f"{payload_b64}.{sig_b64}"


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """
    Validates signature and expiration of a session token.
    """
    if not token or "." not in token:
        return None

    try:
        parts = token.split(".")
        if len(parts) != 2:
            return None
        payload_b64, sig_b64 = parts

        secret_key = get_auth_secret_key()

        # Verify signature with constant-time comparison
        expected_sig = hmac.new(
            secret_key.encode("utf-8"),
            payload_b64.encode("utf-8"),
            hashlib.sha256,
        ).digest()
        expected_sig_b64 = base64.urlsafe_b64encode(expected_sig).decode("utf-8").rstrip("=")

        if not secrets.compare_digest(sig_b64, expected_sig_b64):
            return None

        # Decode payload
        padding = "=" * (4 - len(payload_b64) % 4) if len(payload_b64) % 4 else ""
        payload_bytes = base64.urlsafe_b64decode(payload_b64 + padding)
        data = json.loads(payload_bytes.decode("utf-8"))

        # Check expiration
        if "exp" in data:
            if datetime.now(timezone.utc).timestamp() > data["exp"]:
                return None

        # Logout denylist: a signed-out token must stop working even
        # though its signature and expiry are still fine.
        if data.get("jti") and _token_revoked(str(data["jti"])):
            return None

        return data
    except Exception:
        return None


def _jti_hash(jti: str) -> str:
    return hashlib.sha256(jti.encode("utf-8")).hexdigest()


def _token_revoked(jti: str) -> bool:
    """True if this token id was signed out. Fails open only when the
    denylist table is unreachable (pre-migration install), never when
    the row exists."""
    try:
        from backend.app.db.session import SessionLocal
        from backend.app.models.user import RevokedToken
        db = SessionLocal()
        try:
            return db.query(RevokedToken).filter(
                RevokedToken.jti_hash == _jti_hash(jti)).first() is not None
        finally:
            db.close()
    except Exception:
        logger.warning("Revoked-token check unavailable", exc_info=True)
        return False


def revoke_token(token: str, db=None) -> bool:
    """Denylist the presented token (logout). Returns True if stored."""
    if not token or "." not in token:
        return False
    try:
        payload_b64 = token.split(".")[0]
        padding = "=" * (4 - len(payload_b64) % 4) if len(payload_b64) % 4 else ""
        data = json.loads(base64.urlsafe_b64decode(payload_b64 + padding).decode("utf-8"))
    except Exception:
        return False
    jti = data.get("jti")
    if not jti:
        return False
    # Verify signature before writing anything (no unauthenticated writes).
    if decode_access_token(token) is None:
        return False
    from backend.app.models.user import RevokedToken
    own = db is None
    if own:
        from backend.app.db.session import SessionLocal
        db = SessionLocal()
    try:
        exp = data.get("exp")
        expires = (datetime.fromtimestamp(exp, tz=timezone.utc).replace(tzinfo=None)
                   if isinstance(exp, (int, float)) else None)
        # Prune rows whose tokens have expired anyway.
        db.query(RevokedToken).filter(
            RevokedToken.expires_at.isnot(None),
            RevokedToken.expires_at < datetime.now(timezone.utc).replace(tzinfo=None),
        ).delete(synchronize_session=False)
        if db.query(RevokedToken).filter(
                RevokedToken.jti_hash == _jti_hash(str(jti))).first() is None:
            db.add(RevokedToken(jti_hash=_jti_hash(str(jti)), expires_at=expires))
        db.commit()
        return True
    except Exception:
        db.rollback()
        logger.warning("Could not revoke token on logout", exc_info=True)
        return False
    finally:
        if own:
            db.close()
