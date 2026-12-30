"""Online Google Drive backup upload (per school, drive.file scope).

Zero-spend design: the platform owner creates one free Google Cloud
OAuth web client and sets GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET
in host secure settings. Each school admin then connects their own
Google account; only files this app creates are accessible
(drive.file). Refresh tokens are encrypted at rest with a key derived
from host secrets (never stored in DB/frontend/backup export) using
HMAC-SHA256 encrypt-then-MAC (stdlib only, no new dependency).
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.parse
from datetime import datetime, timezone

import httpx
from sqlalchemy.orm import Session

from backend.app.db.tenancy import scoped_setting_key
from backend.app.models.settings import SystemSetting

SETTING_BASE = "google_drive_token_settings"
SCOPE = "https://www.googleapis.com/auth/drive.file"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
DRIVE_API = "https://www.googleapis.com/drive/v3"
UPLOAD_API = "https://www.googleapis.com/upload/drive/v3"
FOLDER_NAME = "School Fee Manager Backups"
FOLDER_MIME = "application/vnd.google-apps.folder"


def _env(name):
    return (os.getenv(name) or "").strip()


def configured():
    return bool(_env("GOOGLE_OAUTH_CLIENT_ID") and _env("GOOGLE_OAUTH_CLIENT_SECRET"))


def public_app_url():
    return (_env("PUBLIC_APP_URL") or "https://school-fee-manager-one.vercel.app").rstrip("/")


def redirect_uri():
    return _env("GOOGLE_OAUTH_REDIRECT_URI") or (
        public_app_url() + "/api/v1/backup/drive/callback")


def _key_material():
    # Host-only secrets. Client secret is required for OAuth anyway;
    # a dedicated key can be set to rotate independently.
    material = _env("DRIVE_TOKEN_ENCRYPTION_KEY") or _env("GOOGLE_OAUTH_CLIENT_SECRET")
    if not material:
        raise RuntimeError("Google Drive is not configured on this server.")
    return hashlib.sha256(("sfm-drive-token-v1:" + material).encode()).digest()


def _b64e(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _b64d(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def encrypt_token(plaintext: str) -> str:
    key = _key_material()
    nonce = secrets.token_bytes(16)
    data = plaintext.encode()
    stream = b""
    counter = 0
    while len(stream) < len(data):
        stream += hmac.new(key, nonce + counter.to_bytes(4, "big"),
                           hashlib.sha256).digest()
        counter += 1
    cipher = bytes(a ^ b for a, b in zip(data, stream))
    tag = hmac.new(key, b"tag:" + nonce + cipher, hashlib.sha256).digest()
    return "v1." + _b64e(nonce) + "." + _b64e(cipher) + "." + _b64e(tag)


def decrypt_token(stored: str) -> str:
    key = _key_material()
    parts = (stored or "").split(".")
    if len(parts) != 4 or parts[0] != "v1":
        raise RuntimeError("Stored Google Drive connection is unreadable. Reconnect Drive.")
    nonce, cipher, tag = _b64d(parts[1]), _b64d(parts[2]), _b64d(parts[3])
    expected = hmac.new(key, b"tag:" + nonce + cipher, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected):
        raise RuntimeError("Stored Google Drive connection failed verification. Reconnect Drive.")
    stream = b""
    counter = 0
    while len(stream) < len(cipher):
        stream += hmac.new(key, nonce + counter.to_bytes(4, "big"),
                           hashlib.sha256).digest()
        counter += 1
    return bytes(a ^ b for a, b in zip(cipher, stream)).decode()


def make_state(school_id, user_id):
    payload = {"school_id": int(school_id or 1), "user_id": user_id,
               "exp": int(time.time()) + 600, "nonce": secrets.token_hex(8)}
    body = _b64e(json.dumps(payload).encode())
    sig = _b64e(hmac.new(_key_material(), body.encode(), hashlib.sha256).digest())
    return body + "." + sig


def parse_state(state):
    try:
        body, sig = state.split(".", 1)
        expected = _b64e(hmac.new(_key_material(), body.encode(),
                                  hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            raise ValueError
        payload = json.loads(_b64d(body))
        if int(payload["exp"]) < int(time.time()):
            raise ValueError
        return payload
    except Exception:
        raise RuntimeError("Google Drive connect link expired. Please try connecting again.")


def auth_url(school_id, user_id):
    if not configured():
        raise RuntimeError("Google Drive setup is not finished on this server yet.")
    params = {
        "client_id": _env("GOOGLE_OAUTH_CLIENT_ID"),
        "redirect_uri": redirect_uri(),
        "response_type": "code",
        "scope": SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": make_state(school_id, user_id),
    }
    return AUTH_URL + "?" + urllib.parse.urlencode(params)


def _setting_key(db, school_id):
    return scoped_setting_key(db, SETTING_BASE, school_id=school_id)


def load_connection(db: Session, school_id):
    row = db.query(SystemSetting).filter(
        SystemSetting.key == _setting_key(db, school_id)).first()
    if not row or not row.value:
        return None
    try:
        return json.loads(row.value)
    except Exception:
        return None


def save_connection(db: Session, school_id, data):
    key = _setting_key(db, school_id)
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    value = json.dumps(data)
    if row:
        row.value = value
    else:
        db.add(SystemSetting(key=key, value=value))
    db.commit()


def delete_connection(db: Session, school_id):
    db.query(SystemSetting).filter(
        SystemSetting.key == _setting_key(db, school_id)).delete(
            synchronize_session=False)
    db.commit()


def public_status(db: Session, school_id):
    conn = load_connection(db, school_id) or {}
    return {
        "configured": configured(),
        "connected": bool(conn.get("refresh_token_encrypted")),
        "account_email": conn.get("account_email"),
        "folder_name": FOLDER_NAME,
        "auto_upload": bool(conn.get("auto_upload")),
        "last_upload_at": conn.get("last_upload_at"),
        "last_upload_file": conn.get("last_upload_file"),
        "setup_message": None if configured() else
            "Google Drive setup is not finished on this server yet. "
            "The platform owner must add the Google OAuth keys in host settings.",
    }


def _post_form(url, data, transport=None):
    with httpx.Client(timeout=30, transport=transport) as client:
        res = client.post(url, data=data)
    if res.status_code >= 400:
        raise RuntimeError("Google rejected the request. Please reconnect Drive and try again.")
    return res.json() if res.content else {}


def exchange_code(db: Session, code, state, transport=None):
    payload = parse_state(state)
    school_id = int(payload["school_id"])
    tokens = _post_form(TOKEN_URL, {
        "code": code,
        "client_id": _env("GOOGLE_OAUTH_CLIENT_ID"),
        "client_secret": _env("GOOGLE_OAUTH_CLIENT_SECRET"),
        "redirect_uri": redirect_uri(),
        "grant_type": "authorization_code",
    }, transport=transport)
    refresh = tokens.get("refresh_token")
    existing = load_connection(db, school_id) or {}
    if not refresh:
        # Google may omit it on re-consent; keep the previous one.
        enc = existing.get("refresh_token_encrypted")
        if not enc:
            raise RuntimeError("Google did not return offline access. Please connect again and allow access.")
    else:
        enc = encrypt_token(refresh)
    conn = dict(existing)
    conn.update({
        "refresh_token_encrypted": enc,
        "connected_at": datetime.now(timezone.utc).isoformat(),
        "connected_by_user_id": payload.get("user_id"),
    })
    conn.setdefault("auto_upload", False)
    save_connection(db, school_id, conn)
    return school_id


def _access_token(db: Session, school_id, transport=None):
    conn = load_connection(db, school_id)
    if not conn or not conn.get("refresh_token_encrypted"):
        raise RuntimeError("Google Drive is not connected for this school.")
    refresh = decrypt_token(conn["refresh_token_encrypted"])
    tokens = _post_form(TOKEN_URL, {
        "refresh_token": refresh,
        "client_id": _env("GOOGLE_OAUTH_CLIENT_ID"),
        "client_secret": _env("GOOGLE_OAUTH_CLIENT_SECRET"),
        "grant_type": "refresh_token",
    }, transport=transport)
    token = tokens.get("access_token")
    if not token:
        raise RuntimeError("Google Drive session expired. Please reconnect Drive.")
    return token, conn


def _drive_request(method, url, token, transport=None, **kwargs):
    headers = dict(kwargs.pop("headers", {}) or {})
    headers["Authorization"] = "Bearer " + token
    with httpx.Client(timeout=60, transport=transport) as client:
        res = client.request(method, url, headers=headers, **kwargs)
    if res.status_code >= 400:
        raise RuntimeError("Google Drive upload failed. Please try again or reconnect Drive.")
    return res.json() if res.content else {}


def _ensure_folder(token, conn, transport=None):
    if conn.get("folder_id"):
        return conn["folder_id"]
    query = ("name = '%s' and mimeType = '%s' and trashed = false"
             % (FOLDER_NAME, FOLDER_MIME))
    found = _drive_request("GET", DRIVE_API + "/files", token,
                           transport=transport,
                           params={"q": query, "fields": "files(id,name)"})
    files = found.get("files") or []
    if files:
        return files[0]["id"]
    created = _drive_request("POST", DRIVE_API + "/files", token,
                             transport=transport,
                             json={"name": FOLDER_NAME, "mimeType": FOLDER_MIME})
    return created["id"]


def upload_backup(db: Session, school_id, filename, content: bytes,
                  transport=None):
    token, conn = _access_token(db, school_id, transport=transport)
    folder_id = _ensure_folder(token, conn, transport=transport)
    boundary = "sfm" + secrets.token_hex(12)
    metadata = json.dumps({"name": filename, "parents": [folder_id]})
    body = (
        ("--%s\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n%s\r\n"
         % (boundary, metadata)).encode()
        + ("--%s\r\nContent-Type: application/json\r\n\r\n" % boundary).encode()
        + content
        + ("\r\n--%s--\r\n" % boundary).encode()
    )
    result = _drive_request(
        "POST", UPLOAD_API + "/files?uploadType=multipart&fields=id,name",
        token, transport=transport, content=body,
        headers={"Content-Type": "multipart/related; boundary=" + boundary})
    conn = dict(conn)
    conn.update({
        "folder_id": folder_id,
        "last_upload_at": datetime.now(timezone.utc).isoformat(),
        "last_upload_file": result.get("name") or filename,
        "last_upload_file_id": result.get("id"),
    })
    save_connection(db, school_id, conn)
    return {"file_name": conn["last_upload_file"],
            "uploaded_at": conn["last_upload_at"],
            "folder_name": FOLDER_NAME}


def disconnect(db: Session, school_id, transport=None):
    conn = load_connection(db, school_id)
    if conn and conn.get("refresh_token_encrypted") and configured():
        try:
            refresh = decrypt_token(conn["refresh_token_encrypted"])
            with httpx.Client(timeout=15, transport=transport) as client:
                client.post(REVOKE_URL, data={"token": refresh})
        except Exception:
            pass  # local disconnect must still succeed
    delete_connection(db, school_id)


def set_auto_upload(db: Session, school_id, enabled: bool):
    conn = load_connection(db, school_id)
    if not conn or not conn.get("refresh_token_encrypted"):
        raise RuntimeError("Connect Google Drive first.")
    conn = dict(conn)
    conn["auto_upload"] = bool(enabled)
    save_connection(db, school_id, conn)
    return public_status(db, school_id)
