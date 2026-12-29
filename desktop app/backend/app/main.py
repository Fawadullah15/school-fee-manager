import os
import sys
import logging
from pathlib import Path

# Ensure project root is in sys.path so 'backend.app...' imports work from any working directory
_project_root = Path(__file__).resolve().parent.parent.parent
if str(_project_root) not in sys.path:
    sys.path.insert(0, str(_project_root))
_backend_dir = Path(__file__).resolve().parent.parent
if str(_backend_dir) not in sys.path:
    sys.path.insert(0, str(_backend_dir))

from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from backend.app.core.config import settings
from backend.app.core.logging import setup_logging
from backend.app.core.errors import register_exception_handlers
from backend.app.api.v1.api import api_router
from backend.app.api.v1.endpoints.pwa import router as pwa_router
from backend.app.db.session import init_db
from backend.app.core.middleware import (
    CompressionMiddleware, ModuleToggleMiddleware, ObservabilityMiddleware,
    RateLimitMiddleware, latency_summary,
)

setup_logging()

logger = logging.getLogger(__name__)


def _redacted_db_target(db_url: str) -> str:
    """Scheme/host/database only — never log credentials from DATABASE_URL."""
    from urllib.parse import urlparse

    try:
        parsed = urlparse(db_url)
        if parsed.scheme.startswith("sqlite"):
            return f"{parsed.scheme}:///{Path(parsed.path).name}"
        host = parsed.hostname or "unknown-host"
        port = f":{parsed.port}" if parsed.port else ""
        return f"{parsed.scheme}://{host}{port}{parsed.path}"
    except Exception:
        return "<database target redacted>"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application startup and shutdown lifespan context.
    Creates tables if not present on startup with detailed diagnostic logging.
    """
    db_url = settings.get_database_url()
    logger.info(f"FastAPI startup: initializing database connection against {_redacted_db_target(db_url)}")
    try:
        init_db()
        from backend.app.db import session as _session
        if getattr(_session, "last_migration_error", None):
            logger.error(
                "Database migration FAILED at startup; /health reports "
                "degraded until fixed: %s", _session.last_migration_error)
        else:
            logger.info("Database schema and migrations verified successfully.")
    except Exception as e:
        logger.error(f"Database initialization error during startup on {_redacted_db_target(db_url)}: {e}", exc_info=True)
    yield


is_dev = settings.ENVIRONMENT == "development"

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="Offline-first School Fee Management System API",
    openapi_url=f"{settings.API_V1_STR}/openapi.json" if is_dev else None,
    docs_url="/docs" if is_dev else None,
    redoc_url="/redoc" if is_dev else None,
    lifespan=lifespan if settings.ENVIRONMENT != "test" else None,
)

# Register safe global error handlers
register_exception_handlers(app)

# Security headers on every response (Phase 1 hardening).
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    # CSP: Next.js static export needs inline script/style; everything
    # else is locked to same-origin (logo data URIs + https images ok).
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'unsafe-inline'; "
        "style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; "
        "font-src 'self' data:; connect-src 'self'; media-src 'self' data:; "
        "worker-src 'self'; manifest-src 'self'; object-src 'none'; "
        "base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    )
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault(
        "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
    )
    if settings.ENVIRONMENT == "production":
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )
    # Hashed Next.js assets are immutable; HTML/API stay no-store/private.
    path = request.url.path
    if path.startswith("/_next/static/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path.startswith("/icons/"):
        response.headers.setdefault("Cache-Control", "public, max-age=86400")
    elif path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "private, no-store")
    return response


# CORS: same-origin in production (frontend is served by this app).
# Explicit methods/headers only; localhost regex only outside production
# so desktop/dev frontends keep working without opening production up.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=(
        r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
        if settings.ENVIRONMENT != "production"
        else None
    ),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.add_middleware(ModuleToggleMiddleware)
app.add_middleware(CompressionMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(ObservabilityMiddleware)

# Mount versioned API routes
app.include_router(api_router, prefix=settings.API_V1_STR)

# Phase 5 PWA icons at /icons/*.png (before the static frontend mount)
app.include_router(pwa_router)


@app.get("/health", tags=["Health"])
async def root_health():
    """Fast lightweight root health check endpoint for desktop launcher verification."""
    from backend.app.db import session as _session
    migrations_ok = getattr(_session, "last_migration_error", None) is None
    return {
        "status": "ok" if migrations_ok else "degraded",
        "migrations_ok": migrations_ok,
        "app_name": settings.APP_NAME,
        "version": settings.VERSION,
    }


@app.get("/health/metrics", tags=["Health"])
async def health_metrics():
    """Aggregate per-instance latency (P50/P95/P99). No user data."""
    return {"status": "ok", "latency": latency_summary()}


# Mount Next.js exported static GUI if present
if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
    static_dir = os.path.join(sys._MEIPASS, "frontend", "out")
else:
    candidates = [
        Path(__file__).resolve().parent.parent.parent.parent / "website" / "out",
        Path(__file__).resolve().parent.parent.parent / "website" / "out",
        Path.cwd() / "website" / "out",
        Path.cwd().parent / "website" / "out",
    ]
    static_dir = str(candidates[0])
    for c in candidates:
        if c.exists() and (c / "index.html").exists():
            static_dir = str(c)
            break

NO_CACHE_HEADERS = {
    "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}

if os.path.exists(static_dir):
    app.mount("/_next", StaticFiles(directory=os.path.join(static_dir, "_next")), name="_next")

    @app.get("/{full_path:path}", tags=["Frontend"])
    async def serve_frontend(full_path: str):
        # Don't intercept API, OpenAPI or doc routes
        if (
            full_path.startswith("api/")
            or full_path == "api"
            or full_path.startswith("docs")
            or full_path.startswith("redoc")
            or full_path.startswith("openapi")
        ):
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Resource not found.")

        # Immediate rejection of directory traversal indicators
        if ".." in full_path or "%2e" in full_path.lower() or "%2f" in full_path.lower() or "%5c" in full_path.lower():
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Resource not found.")

        canonical_static = os.path.abspath(static_dir)

        if full_path:
            # Normalize and resolve requested path safely
            raw_path = os.path.join(canonical_static, full_path)
            resolved_path = os.path.abspath(raw_path)

            # Strict boundary check: prevent escaping frontend/out
            if resolved_path != canonical_static and not resolved_path.startswith(canonical_static + os.sep):
                from fastapi import HTTPException
                raise HTTPException(status_code=404, detail="Resource not found.")

            if os.path.isfile(resolved_path):
                # Apply no-cache headers if it's an HTML file to prevent WebView2 stale asset retention
                if resolved_path.endswith(".html"):
                    return FileResponse(resolved_path, headers=NO_CACHE_HEADERS)
                return FileResponse(resolved_path)

            # Next.js static page HTML lookup (e.g. /students -> /students.html)
            html_raw = os.path.join(canonical_static, f"{full_path}.html")
            html_resolved = os.path.abspath(html_raw)
            if html_resolved.startswith(canonical_static + os.sep) and os.path.isfile(html_resolved):
                return FileResponse(html_resolved, headers=NO_CACHE_HEADERS)

            # If a specific static file with extension was requested but not found, 404 instead of SPA fallback
            if "." in os.path.basename(full_path):
                from fastapi import HTTPException
                raise HTTPException(status_code=404, detail="Static asset not found.")

        # SPA root fallback for client-side routing
        index_file = os.path.join(canonical_static, "index.html")
        if os.path.isfile(index_file):
            return FileResponse(index_file, headers=NO_CACHE_HEADERS)

        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Frontend static assets not found.")

else:
    @app.get("/", tags=["Root"])
    def read_root():
        return {
            "message": f"Welcome to {settings.APP_NAME} API",
            "version": settings.VERSION,
            "docs_url": "/docs",
            "health_check": f"{settings.API_V1_STR}/health",
        }
