"""Phase 4: parent-portal authentication dependency.

Parent tokens carry ``typ='parent'`` and ``sub='parent:<id>'`` so they
can never be used as staff tokens (staff lookup by username fails) and
staff tokens can never be used here (typ check). After resolving the
account, the session tenant is pinned to the parent's school, so every
ORM query in the request is school-scoped by the Phase 3 tenancy events.
"""
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.app.core.security import decode_access_token, token_pin_current
from backend.app.db.session import get_db
from backend.app.db.tenancy import apply_tenant_context
from backend.app.models.parent_portal import ParentAccount


def _extract_token(authorization: Optional[str]) -> Optional[str]:
    if authorization:
        if authorization.startswith("Bearer "):
            return authorization.split(" ", 1)[1]
        return authorization
    return None


def get_current_parent(
    request: Request = None,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
) -> ParentAccount:
    token = _extract_token(authorization)
    payload = decode_access_token(token) if token else None
    if not payload or payload.get("typ") != "parent" or (
            payload.get("role") not in (None, "Parent")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Parent sign-in required. Please sign in with your phone and PIN.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    sub = str(payload.get("sub", ""))
    if not sub.startswith("parent:"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )
    try:
        parent_id = int(sub.split(":", 1)[1])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )
    # No tenant is set yet, so this lookup is unfiltered; the account row
    # itself decides which school the rest of the request is scoped to.
    parent = db.query(ParentAccount).filter(ParentAccount.id == parent_id).first()
    if parent is None or payload.get("school_id") != parent.school_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Parent account not found. Please sign in again.",
        )
    if not token_pin_current(payload, parent.pin_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your PIN was reset. Please sign in again with the new PIN.",
        )
    if not parent.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This parent account has been disabled. Please contact the school office.",
        )
    apply_tenant_context(db, parent)
    from backend.app.core.auth_deps import enforce_must_change_pin
    enforce_must_change_pin(request, parent)
    return parent
