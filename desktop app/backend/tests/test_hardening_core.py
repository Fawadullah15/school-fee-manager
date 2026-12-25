"""Production hardening: Argon2id, cookies, rate limit, compression,
request IDs, P95 metrics, cache headers."""
import hashlib
import os

from backend.app.core.security import hash_pin, verify_pin, pin_needs_rehash


def test_argon2id_hash_and_verify():
    h = hash_pin("1234")
    assert h.startswith("$argon2id$")
    assert verify_pin("1234", h)
    assert not verify_pin("9999", h)
    assert not pin_needs_rehash(h)


def test_legacy_pbkdf2_still_verifies_and_needs_rehash():
    salt = "abcd1234"
    key = hashlib.pbkdf2_hmac("sha256", b"1234", salt.encode(), 100000)
    legacy = f"pbkdf2_sha256$100000${salt}${key.hex()}"
    assert verify_pin("1234", legacy)
    assert not verify_pin("0000", legacy)
    assert pin_needs_rehash(legacy)


def test_login_sets_httponly_cookie_and_rehashes(client, db_session):
    from backend.app.models.user import User
    salt = "legacy01"
    key = hashlib.pbkdf2_hmac("sha256", b"1234", salt.encode(), 100000)
    import uuid
    uname = "legacy_" + uuid.uuid4().hex[:8]
    user = User(name="Legacy Admin", username=uname,
                pin_hash=f"pbkdf2_sha256$100000${salt}${key.hex()}",
                role="Administrator", is_active=True)
    db_session.add(user)
    db_session.commit()
    r = client.post("/api/v1/auth/login",
                    json={"username": uname, "pin": "1234"})
    assert r.status_code == 200, r.text
    cookie = r.headers.get("set-cookie", "")
    assert "sfm_session=" in cookie and "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    db_session.refresh(user)
    assert user.pin_hash.startswith("$argon2id$"), "legacy hash upgraded on login"
    # cookie alone authenticates /me
    token = r.json()["access_token"]
    r2 = client.get("/api/v1/auth/me", cookies={"sfm_session": token})
    assert r2.status_code == 200


def test_request_id_and_cache_headers(client):
    r = client.get("/health")
    assert r.headers.get("x-request-id")
    r = client.get("/api/v1/auth/setup-status")
    assert "no-store" in r.headers.get("cache-control", "")


def test_brotli_and_gzip_compression(client):
    # setup-status body is small; use a larger JSON via openapi-free route:
    # health/metrics is small too, so test middleware directly instead.
    import asyncio
    from starlette.applications import Starlette
    from starlette.responses import JSONResponse
    from starlette.routing import Route
    from httpx import ASGITransport, AsyncClient
    from backend.app.core.middleware import CompressionMiddleware

    async def big(request):
        return JSONResponse({"rows": [{"name": "Student " + str(i),
                                       "fee": 5500} for i in range(200)]})

    app = Starlette(routes=[Route("/big", big)])
    app.add_middleware(CompressionMiddleware)

    async def run():
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://t") as c:
            br = await c.get("/big", headers={"Accept-Encoding": "br"})
            gz = await c.get("/big", headers={"Accept-Encoding": "gzip"})
            plain = await c.get("/big", headers={"Accept-Encoding": "identity"})
            return br, gz, plain

    br, gz, plain = asyncio.run(run())
    assert br.headers.get("content-encoding") == "br"
    assert gz.headers.get("content-encoding") == "gzip"
    # httpx auto-decompresses .content; encoding headers above prove wire format
    assert br.json()["rows"][0]["name"] == "Student 0"


def test_rate_limit_login(client, monkeypatch):
    monkeypatch.setenv("SFM_RATE_LIMIT_TEST", "1")
    from backend.app.core import middleware
    middleware._BUCKETS.clear()
    codes = []
    for _ in range(32):
        r = client.post("/api/v1/auth/login",
                        json={"username": "nobody_xyz", "pin": "0000"})
        codes.append(r.status_code)
    assert 429 in codes
    middleware._BUCKETS.clear()


def test_p95_metrics_endpoint(client):
    client.get("/api/v1/auth/setup-status")
    r = client.get("/health/metrics")
    assert r.status_code == 200
    lat = r.json()["latency"]
    assert lat["samples"] >= 1 and lat["p95_ms"] is not None
