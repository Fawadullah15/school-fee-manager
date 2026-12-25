"""In-process TTL cache (hardening stream).

Why not Redis: the product runs on a zero budget (Vercel Hobby serverless
+ Neon free tier, and a single-process desktop build). A paid/always-on
cache service is out of scope, and on serverless each warm container
simply keeps its own small cache -- a miss just recomputes from Neon.
Entries are short-lived, so cross-container staleness is bounded by TTL.

Rules for callers:
* Keys MUST include the school id (``school:{id}:...``) so one school's
  data can never be served to another. ``school_key`` builds such keys.
* Never cache auth data, tokens, PINs or per-user payloads.
* Invalidate on writes where feasible (``invalidate_prefix``); TTL is the
  backstop for writes that happen elsewhere.
"""
import threading
import time
from collections import OrderedDict
from typing import Any, Callable, Optional

_MISS = object()


class TTLCache:
    """Thread-safe TTL cache with a hard entry cap (LRU eviction)."""

    def __init__(self, max_entries: int = 512, default_ttl: float = 60.0):
        self.max_entries = max(1, int(max_entries))
        self.default_ttl = float(default_ttl)
        self._lock = threading.Lock()
        self._store: "OrderedDict[str, tuple]" = OrderedDict()  # key -> (expires_at, value)
        self.hits = 0
        self.misses = 0

    def get(self, key: str, default: Any = None) -> Any:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                self.misses += 1
                return default
            expires_at, value = entry
            if expires_at <= now:
                del self._store[key]
                self.misses += 1
                return default
            self._store.move_to_end(key)
            self.hits += 1
            return value

    def set(self, key: str, value: Any, ttl: Optional[float] = None) -> Any:
        ttl = self.default_ttl if ttl is None else float(ttl)
        if ttl <= 0:
            return value
        with self._lock:
            self._store[key] = (time.monotonic() + ttl, value)
            self._store.move_to_end(key)
            while len(self._store) > self.max_entries:
                self._store.popitem(last=False)
        return value

    def get_or_set(self, key: str, factory: Callable[[], Any],
                   ttl: Optional[float] = None) -> Any:
        value = self.get(key, _MISS)
        if value is not _MISS:
            return value
        # Compute outside the lock; a duplicate compute under a race is
        # harmless (same school-scoped key, same source data).
        return self.set(key, factory(), ttl=ttl)

    def invalidate(self, key: str) -> bool:
        with self._lock:
            return self._store.pop(key, None) is not None

    def invalidate_prefix(self, prefix: str) -> int:
        with self._lock:
            keys = [k for k in self._store if k.startswith(prefix)]
            for k in keys:
                del self._store[k]
            return len(keys)

    def invalidate_contains(self, needle: str) -> int:
        """Drop keys containing ``needle`` (e.g. every school's copy of
        an installation-global profile)."""
        with self._lock:
            keys = [k for k in self._store if needle in k]
            for k in keys:
                del self._store[k]
            return len(keys)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
            self.hits = 0
            self.misses = 0

    def __len__(self) -> int:
        with self._lock:
            return len(self._store)


# Shared process-wide instance. Small on purpose (serverless memory).
cache = TTLCache(max_entries=512, default_ttl=60.0)


def school_key(school_id, *parts) -> str:
    """School-scoped cache key. ``school_id=None`` (platform/super-admin
    unfiltered view) gets its own namespace, never a school's."""
    scope = f"school:{int(school_id)}" if school_id else "school:platform"
    return ":".join([scope, *(str(p) for p in parts)])


def invalidate_school(school_id, *parts) -> int:
    """Drop every entry under school:{id}:<parts...> (prefix match)."""
    return cache.invalidate_prefix(school_key(school_id, *parts))


def invalidate_dashboard_cache(db) -> int:
    """Drop cached dashboard aggregates for the session's active school
    (and the platform namespace, whose unfiltered view includes it)."""
    try:
        from backend.app.db.tenancy import active_tenant
        school_id = active_tenant(db)
    except Exception:
        school_id = None
    dropped = invalidate_school(school_id, "dashboard")
    if school_id:
        dropped += invalidate_school(None, "dashboard")
    return dropped
