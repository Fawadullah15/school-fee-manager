"""Hardening middleware: request IDs, structured timing logs + P95,
rate limiting, Brotli/gzip compression, cache headers.

All in-process and dependency-light by design: the deployment is a single
Vercel Hobby container + Neon free tier (zero budget), so Redis/external
APM would add cost and failure modes. State here is per-instance and
best-effort (documented in docs/PRODUCTION_HARDENING.md); correctness never
depends on it — auth lockout, tenancy and idempotency live in the database.
"""
import gzip
import json
import logging
import os
import secrets
import time
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

logger = logging.getLogger("sfm.request")

# --- P95 latency ring buffer (per instance, aggregate only) ----------------
_LATENCIES = deque(maxlen=2000)


def latency_summary():
    data = sorted(_LATENCIES)
    if not data:
        return {"samples": 0, "p50_ms": None, "p95_ms": None, "p99_ms": None}
    def pct(q):
        return round(data[min(len(data) - 1, int(q * len(data)))] * 1000, 1)
    return {"samples": len(data), "p50_ms": pct(0.50),
            "p95_ms": pct(0.95), "p99_ms": pct(0.99)}


def client_ip(request):
    """Real client IP. Forwarded headers are honoured only behind a
    trusted proxy (Vercel sets VERCEL=1 and overwrites X-Forwarded-For
    at the edge; SFM_TRUST_PROXY=1 for other reverse proxies). Directly
    exposed/desktop installs ignore them, so a client cannot spoof its
    IP to evade rate limits or the IP allow/block filter."""
    if os.getenv("VERCEL") or os.getenv("SFM_TRUST_PROXY") == "1":
        fwd = request.headers.get("x-forwarded-for", "")
        if fwd:
            return fwd.split(",")[0].strip()
        real = request.headers.get("x-real-ip", "")
        if real:
            return real.strip()
    return request.client.host if request.client else "unknown"


_client_ip = client_ip


class ObservabilityMiddleware(BaseHTTPMiddleware):
    """X-Request-Id on every response, one structured JSON log line per
    API request (method/path/status/duration/request_id — never bodies,
    tokens or query strings), latency samples for P95."""

    async def dispatch(self, request, call_next):
        request_id = request.headers.get("x-request-id") or secrets.token_hex(8)
        request.state.request_id = request_id
        start = time.perf_counter()
        response = await call_next(request)
        duration = time.perf_counter() - start
        response.headers["X-Request-Id"] = request_id
        response.headers["Server-Timing"] = f"app;dur={duration * 1000:.1f}"
        if request.url.path.startswith("/api/"):
            _LATENCIES.append(duration)
            logger.info(json.dumps({
                "event": "http_request", "request_id": request_id,
                "method": request.method, "path": request.url.path,
                "status": response.status_code,
                "duration_ms": round(duration * 1000, 1),
            }))
        return response


# --- Rate limiting (sliding window, per instance) ---------------------------
_BUCKETS = defaultdict(deque)
# (prefix, max requests, window seconds) — first match wins
_RULES = [
    ("/api/v1/auth/login", 30, 300),
    ("/api/v1/auth/bootstrap-admin", 10, 3600),
    ("/api/v1/auth/totp/", 20, 300),
    ("/api/v1/phase7a/teacher/login", 30, 300),
    ("/api/v1/phase7a/student/login", 30, 300),
    ("/api/v1/teacher/login", 30, 300),
    ("/api/v1/student/login", 30, 300),
    ("/api/v1/parent/login", 30, 300),
    ("/api/v1/parent-portal/login", 30, 300),
    ("/api/v1/parent", 60, 300),
    ("/api/v1/public/schools/", 60, 3600),
    ("/api/v1/public-api/", 300, 60),
    ("/api/v1/license/activate", 20, 3600),
    ("/api/", 900, 60),
]
_MAX_BUCKETS = 10000  # bound memory: prune idle buckets past this size


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        path = request.url.path
        if os.getenv("ENVIRONMENT") == "test" and not os.getenv("SFM_RATE_LIMIT_TEST"):
            return await call_next(request)
        for prefix, limit, window in _RULES:
            if path.startswith(prefix):
                key = f"{prefix}|{_client_ip(request)}"
                now = time.monotonic()
                bucket = _BUCKETS[key]
                while bucket and bucket[0] <= now - window:
                    bucket.popleft()
                if len(bucket) >= limit:
                    retry = max(1, int(window - (now - bucket[0])))
                    return JSONResponse(
                        {"detail": "Too many requests. Please wait a moment and try again."},
                        status_code=429, headers={"Retry-After": str(retry)})
                bucket.append(now)
                if len(_BUCKETS) > _MAX_BUCKETS:
                    for k in [k for k, b in _BUCKETS.items()
                              if not b or b[-1] <= now - 3600]:
                        del _BUCKETS[k]
                break
        return await call_next(request)


# --- Compression: Brotli preferred, gzip fallback ---------------------------
_COMPRESSIBLE = ("application/json", "text/html", "text/css",
                 "application/javascript", "text/javascript", "image/svg+xml")


class CompressionMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        accept = request.headers.get("accept-encoding", "")
        ctype = response.headers.get("content-type", "")
        if (response.headers.get("content-encoding")
                or not any(ctype.startswith(c) for c in _COMPRESSIBLE)
                or request.method == "HEAD"):
            return response
        body = b"".join([chunk async for chunk in response.body_iterator])
        if len(body) < 500:
            from starlette.responses import Response
            return Response(content=body, status_code=response.status_code,
                            headers=dict(response.headers), media_type=ctype.split(";")[0])
        encoding = None
        if "br" in accept:
            try:
                import brotli
                body = brotli.compress(body, quality=5)
                encoding = "br"
            except Exception:
                encoding = None
        if encoding is None and "gzip" in accept:
            body = gzip.compress(body, compresslevel=6)
            encoding = "gzip"
        from starlette.responses import Response
        headers = dict(response.headers)
        headers.pop("content-length", None)
        if encoding:
            headers["Content-Encoding"] = encoding
            headers["Vary"] = "Accept-Encoding"
        return Response(content=body, status_code=response.status_code,
                        headers=headers, media_type=ctype.split(";")[0])


# --- Module-toggle enforcement ---------------------------------------------
# Disabling a module in Customization must block its API, not just hide
# the menu. Prefix -> toggleable module key (phase7b TOGGLEABLE_MODULES).
_MODULE_PREFIXES = [
    ("/api/v1/attendance", "attendance"),
    ("/api/v1/staff-attendance", "attendance"),
    ("/api/v1/qr-attendance", "attendance"),
    ("/api/v1/exams", "exams"),
    ("/api/v1/exam-reports", "exams"),
    ("/api/v1/online-exams", "online_exams"),
    ("/api/v1/teacher/online-exams", "online_exams"),
    ("/api/v1/student/online-exams", "online_exams"),
    ("/api/v1/store", "store"),
    ("/api/v1/hostel", "hostel"),
    ("/api/v1/behaviour", "behaviour"),
    ("/api/v1/transport", "transport"),
    ("/api/v1/payroll", "payroll"),
    ("/api/v1/timetable", "timetable"),
    ("/api/v1/timetable-generator", "timetable"),
    ("/api/v1/library", "library"),
    ("/api/v1/inventory", "inventory"),
    ("/api/v1/homework", "homework"),
    ("/api/v1/homework-submissions", "homework"),
    ("/api/v1/parent-portal", "parent_portal"),
    ("/api/v1/parent", "parent_portal"),
    ("/api/v1/website-cms", "website"),
    ("/api/v1/admissions", "admissions"),
    ("/api/v1/enquiries", "enquiries"),
    ("/api/v1/certificates", "certificates"),
    ("/api/v1/id-cards", "id_cards"),
    ("/api/v1/admit-cards", "id_cards"),
    ("/api/v1/sms", "sms"),
    ("/api/v1/whatsapp", "whatsapp"),
]


class ModuleToggleMiddleware(BaseHTTPMiddleware):
    """403 when the caller's school has disabled the module for this
    path. Staff tokens resolve to their school (super-admin X-School-Id
    switch honoured); parent tokens to theirs; public/anonymous paths
    pass through (public admissions already checks its toggle)."""

    async def dispatch(self, request, call_next):
        path = request.url.path
        module = next((m for prefix, m in _MODULE_PREFIXES
                       if path == prefix or path.startswith(prefix + "/")),
                      None)
        if module is None:
            return await call_next(request)
        try:
            school_id = self._school_id(request)
            if school_id is not None and not self._enabled(school_id, module):
                return JSONResponse(
                    {"detail": f"The {module.replace('_', ' ')} module is "
                               "turned off for this school. An administrator "
                               "can turn it on in Customization."},
                    status_code=403)
        except Exception:
            logger.warning("module-toggle check failed; allowing request",
                           exc_info=True)
        return await call_next(request)

    @staticmethod
    def _school_id(request):
        from backend.app.core.security import decode_access_token
        auth = request.headers.get("authorization", "")
        token = auth[7:] if auth.startswith("Bearer ") else (
            request.query_params.get("token")
            or request.cookies.get("sfm_session"))
        payload = decode_access_token(token) if token else None
        if not payload:
            return None
        if payload.get("typ") in ("parent", "teacher", "student"):
            return payload.get("school_id")
        from backend.app.db.session import SessionLocal
        from backend.app.models.user import User
        db = SessionLocal()
        try:
            # uid is authoritative: usernames are per-school now.
            if payload.get("uid") is not None:
                user = db.query(User).filter(
                    User.id == payload["uid"]).first()
            else:
                matches = db.query(User).filter(
                    User.username == payload.get("sub")).all()
                user = matches[0] if len(matches) == 1 else None
            if user is None:
                return None
            if getattr(user, "is_super_admin", False):
                switched = request.headers.get("x-school-id")
                if switched and switched.isdigit():
                    return int(switched)
            return user.school_id or 1
        finally:
            db.close()

    @staticmethod
    def _enabled(school_id, module):
        from backend.app.db.session import SessionLocal
        from backend.app.models.phase7b import DEFAULT_OFF_MODULES, ModuleToggle
        db = SessionLocal()
        try:
            row = db.query(ModuleToggle).filter(
                ModuleToggle.school_id == school_id,
                ModuleToggle.module_key == module).first()
            return (module not in DEFAULT_OFF_MODULES) if row is None else bool(row.is_enabled)
        finally:
            db.close()
