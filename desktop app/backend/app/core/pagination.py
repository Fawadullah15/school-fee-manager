"""Shared pagination bounds (hardening stream).

Every list endpoint is bounded: ``page_size``/``limit`` never exceed
``MAX_PAGE_SIZE`` (200) for paginated responses, and plain-list endpoints
cap at ``MAX_LIST_LIMIT`` rows while keeping their list response shape.
"""

MAX_PAGE_SIZE = 200
MAX_LIST_LIMIT = 500


def clamp_page_size(page_size, default: int = 50) -> int:
    try:
        value = int(page_size)
    except (TypeError, ValueError):
        value = default
    return max(1, min(value, MAX_PAGE_SIZE))


def clamp_limit(limit, default: int = MAX_LIST_LIMIT,
                maximum: int = MAX_LIST_LIMIT) -> int:
    try:
        value = int(limit)
    except (TypeError, ValueError):
        value = default
    return max(1, min(value, maximum))


def clamp_offset(offset) -> int:
    try:
        return max(0, int(offset))
    except (TypeError, ValueError):
        return 0
