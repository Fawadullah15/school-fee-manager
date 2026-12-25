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


def _client_ip(request):
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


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
    ("/api/v1/parent", 60, 300),
    ("/api/v1/admissions/public", 30, 3600),
    ("/api/", 900, 60),
]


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
