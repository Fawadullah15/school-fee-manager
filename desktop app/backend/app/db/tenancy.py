"""Phase 3 multi-school tenancy enforcement at the session level.

How it works
------------
* ``apply_tenant_context(db, user, requested_school_id)`` is called by the
  auth dependency after the user is resolved. It stamps
  ``db.info["tenant_school_id"]``:
    - normal user  -> their own ``user.school_id`` (header ignored)
    - super-admin  -> the ``X-School-Id`` header if given (school
      switcher), otherwise ``None`` = platform view (unfiltered, used by
      school management endpoints only in practice)
* A ``do_orm_execute`` listener adds ``with_loader_criteria`` for every
  tenant model, so *every* ORM select (including relationship loads and
  ``db.get``) is filtered to the active school. Cross-school rows are
  invisible: list endpoints omit them, detail endpoints 404.
* A ``before_flush`` listener stamps ``school_id`` on new tenant rows
  from the active tenant and refuses writes that explicitly target a
  different school, or that move a row between schools.

Global (non-tenant) tables by design: ``schools``, ``license_info``,
``system_settings`` (installation-wide settings; per-school branding
lives on the School row), ``receipt_sequences`` (global receipt counter;
receipt numbers stay globally unique).
"""
import logging

from sqlalchemy import event
from sqlalchemy.orm import Session, with_loader_criteria

logger = logging.getLogger(__name__)

TENANT_INFO_KEY = "tenant_school_id"
_tenant_models = None
_registered = False


def tenant_models():
    """All mapped classes carrying TenantMixin (lazy to avoid cycles)."""
    global _tenant_models
    if _tenant_models is None:
        import backend.app.db.base  # noqa: F401  (registers all models)
        from backend.app.db.session import Base, TenantMixin

        _tenant_models = [
            mapper.class_
            for mapper in Base.registry.mappers
            if issubclass(mapper.class_, TenantMixin)
        ]
    return _tenant_models


def apply_tenant_context(db, user, requested_school_id=None):
    """Set the active tenant on the session for this request."""
    if user is None:
        db.info.pop(TENANT_INFO_KEY, None)
        return None
    if getattr(user, "is_super_admin", False):
        tenant = None
        if requested_school_id:
            try:
                tenant = int(requested_school_id)
            except (TypeError, ValueError):
                tenant = None
    else:
        tenant = getattr(user, "school_id", None) or 1
    if tenant is None:
        db.info.pop(TENANT_INFO_KEY, None)
    else:
        db.info[TENANT_INFO_KEY] = tenant
    return tenant


def active_tenant(db):
    return db.info.get(TENANT_INFO_KEY)


def register_tenancy_events():
    global _registered
    if _registered:
        return
    _registered = True

    @event.listens_for(Session, "do_orm_execute")
    def _filter_tenant(execute_state):
        if not execute_state.is_select:
            return
        tenant = execute_state.session.info.get(TENANT_INFO_KEY)
        if tenant is None:
            return
        options = [
            with_loader_criteria(
                model,
                model.school_id == tenant,
                include_aliases=True,
            )
            for model in tenant_models()
        ]
        execute_state.statement = execute_state.statement.options(*options)

    @event.listens_for(Session, "before_flush")
    def _stamp_tenant(session, flush_context, instances):
        tenant = session.info.get(TENANT_INFO_KEY)
        if tenant is None:
            return
        from backend.app.db.session import TenantMixin

        for obj in session.new:
            if isinstance(obj, TenantMixin):
                current = getattr(obj, "school_id", None)
                if current is None:
                    obj.school_id = tenant
                elif current != tenant:
                    raise ValueError(
                        "Cross-school write refused: row targets school "
                        f"{current} while active school is {tenant}."
                    )
        for obj in session.dirty:
            if isinstance(obj, TenantMixin):
                current = getattr(obj, "school_id", None)
                if current is not None and current != tenant:
                    raise ValueError(
                        "Cross-school write refused: cannot move a row "
                        "to another school."
                    )


def ensure_default_school(db):
    """Create the default school (id=1) if the schools table is empty."""
    from backend.app.models.school import DEFAULT_SCHOOL_ID, School

    try:
        existing = db.query(School).first()
        if existing is None:
            db.add(
                School(
                    id=DEFAULT_SCHOOL_ID,
                    name="Default School",
                    slug="default",
                    plan="Trial",
                    is_active=True,
                )
            )
            db.commit()
    except Exception:
        db.rollback()
        logger.warning("ensure_default_school skipped", exc_info=True)
