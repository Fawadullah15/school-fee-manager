"""Online Google Drive backup: mocked Google APIs, no real account."""
import json
import sys
from pathlib import Path

import httpx
import pytest

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.db.session import SessionLocal, init_db
from backend.app.models.settings import SystemSetting
from backend.app.modules.backup import google_drive_oauth as drive


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "test-client-id")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "test-client-secret")
    init_db()
    session = SessionLocal()
    for sid in (9101, 9102):
        drive.delete_connection(session, sid)
    yield session
    for sid in (9101, 9102):
        drive.delete_connection(session, sid)
    session.close()


def _transport(calls):
    def handler(request):
        calls.append((request.method, str(request.url)))
        url = str(request.url)
        if "oauth2.googleapis.com/token" in url:
            body = request.content.decode()
            if "authorization_code" in body:
                return httpx.Response(200, json={
                    "access_token": "access-1", "refresh_token": "refresh-secret-1"})
            assert "refresh-secret-1" in body
            return httpx.Response(200, json={"access_token": "access-2"})
        if "oauth2.googleapis.com/revoke" in url:
            return httpx.Response(200, json={})
        if url.startswith(drive.DRIVE_API + "/files") and request.method == "GET":
            return httpx.Response(200, json={"files": []})
        if url.startswith(drive.DRIVE_API + "/files") and request.method == "POST":
            return httpx.Response(200, json={"id": "folder-1"})
        if "upload/drive/v3/files" in url:
            assert b"school-fee-backup-test.json" in request.content
            assert b"folder-1" in request.content
            return httpx.Response(200, json={
                "id": "file-1", "name": "school-fee-backup-test.json"})
        return httpx.Response(404, json={})
    return httpx.MockTransport(handler)


def test_connect_upload_refresh_disconnect_isolation(db):
    calls = []
    transport = _transport(calls)
    url = drive.auth_url(9101, 7)
    assert "drive.file" in url and "access_type=offline" in url
    state = drive.make_state(9101, 7)
    assert drive.exchange_code(db, "code-1", state, transport=transport) == 9101

    # Token encrypted at rest, never plaintext, status hides it.
    conn = drive.load_connection(db, 9101)
    assert "refresh-secret-1" not in json.dumps(conn)
    assert drive.decrypt_token(conn["refresh_token_encrypted"]) == "refresh-secret-1"
    status = drive.public_status(db, 9101)
    assert status["connected"] and "refresh" not in json.dumps(status)
    # Other school isolated.
    assert drive.public_status(db, 9102)["connected"] is False

    result = drive.upload_backup(db, 9101, "school-fee-backup-test.json",
                                 b'{"tables":{}}', transport=transport)
    assert result["file_name"] == "school-fee-backup-test.json"
    status = drive.public_status(db, 9101)
    assert status["last_upload_file"] == "school-fee-backup-test.json"
    assert status["last_upload_at"]

    drive.set_auto_upload(db, 9101, True)
    assert drive.public_status(db, 9101)["auto_upload"] is True

    drive.disconnect(db, 9101, transport=transport)
    assert drive.public_status(db, 9101)["connected"] is False
    assert any("revoke" in u for _, u in calls)


def test_unconfigured_and_bad_state(db, monkeypatch):
    monkeypatch.delenv("GOOGLE_OAUTH_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_OAUTH_CLIENT_SECRET", raising=False)
    status = drive.public_status(db, 9101)
    assert status["configured"] is False
    assert "not finished" in status["setup_message"]
    with pytest.raises(RuntimeError):
        drive.auth_url(9101, 7)


def test_token_setting_key_is_sensitive_for_export():
    # Export redacts system_settings values whose key contains a
    # sensitive marker; our key must carry the token marker.
    from backend.app.services.backup_restore_service import (
        SENSITIVE_SETTING_MARKERS)
    assert any(m in drive.SETTING_BASE for m in SENSITIVE_SETTING_MARKERS)
    from backend.app.db.tenancy import setting_belongs_to_school
    assert setting_belongs_to_school(drive.SETTING_BASE, 1)
    assert setting_belongs_to_school(drive.SETTING_BASE + ":9101", 9101)
    assert not setting_belongs_to_school(drive.SETTING_BASE + ":9101", 9102)
