"""Phase 3 multi-school tenancy enforcement at the session level.

How it works
------------
* ``apply_tenant_context(db, user, requested_school_id)`` is called by the
  auth dependency after the user is resolved. It stamps
  ``db.info["tenant_school_id"]``:
    - normal user  -> their own ``user.school_id`` (header ignored)
    - super-admin  -> the ``X-School-Id`` header if given (school
      switcher), otherwise their own ``user.school_id``. Core lists are
      therefore NEVER unfiltered for a signed-in user (Phase 2 fix: a
      super-admin without the header used to see every school merged).
      Platform-wide views (school management, cron) clear the tenant
      explicitly in those endpoints only.
* A ``do_orm_execute`` listener adds ``with_loader_criteria`` for every
  tenant model, so *every* ORM select (including relationship loads and
  ``db.get``) is filtered to the active school. Cross-school rows are
  invisible: list endpoints omit them, detail endpoints 404.
* A ``before_flush`` listener stamps ``school_id`` on new tenant rows
  from the active tenant and refuses writes that explicitly target a
  different school, or that move a row between schools.

Global (non-tenant) tables by design: ``schools``, ``license_info``,
``system_settings``, ``receipt_sequences`` (global receipt counter;
receipt numbers stay globally unique).

``system_settings`` is a key/value table, so scoping is by KEY (see
``SCHOOL_SCOPED_SETTING_BASES`` / ``GLOBAL_SETTING_KEYS`` below): a
school-level setting for school N is stored under ``"<base>:<N>"``,
except the default school (id 1) which keeps the legacy bare ``"<base>"``
row -- that is exactly how pre-multi-school values migrate: they become
the default school's values and every other school reads its own row
or the built-in defaults, never another school's values. Truly
installation-global keys (auth secret, installation code, desktop
backup paths/schedule, per-user TOTP counters, the Quantum AI support
fallback) stay bare for every school and are listed explicitly.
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
        tenant = getattr(user, "school_id", None) or 1
        if requested_school_id:
            try:
                tenant = int(requested_school_id)
            except (TypeError, ValueError):
                pass  # malformed header: stay on own school, never unfiltered
    else:
        tenant = getattr(user, "school_id", None) or 1
    if tenant is None:
        db.info.pop(TENANT_INFO_KEY, None)
    else:
        db.info[TENANT_INFO_KEY] = tenant
    return tenant


def active_tenant(db):
    return db.info.get(TENANT_INFO_KEY)


# --- system_settings key scoping (single source of truth) -------------
# School-level settings: stored per school as "<base>:<school_id>",
# with the default school (id 1) keeping the legacy bare "<base>" row.
SCHOOL_SCOPED_SETTING_BASES = (
    "school_profile",
    "theme_settings",
    "receipt_settings",
    "security_settings",
    "late_fee_settings",
    "sms_settings",
    "whatsapp_settings",
    "support_contact",
    "google_drive_token_settings",
)
# Installation-global keys: one value for the whole installation,
# never school-scoped. Documented in docs/ONLINE_SAAS_RUNBOOK.md.
GLOBAL_SETTING_KEYS = (
    "auth.hmac_secret_key",   # session signing secret
    "installation_code",      # licence/installation identity
    "backup_settings",        # desktop backup paths/schedule/retention
    "support_contact_global",  # Quantum AI support fallback (super-admin)
)
# Prefixes that are global by construction (per-account, not per-school).
GLOBAL_SETTING_PREFIXES = ("totp_last_counter:",)


def scoped_setting_key(db, base_key, school_id=None):
    """Storage key for a school-level setting.

    ``school_id`` defaults to the session's active tenant; with no
    tenant (platform/cron session) the default school's legacy bare
    key is used, matching the pre-scoping behaviour for school 1.
    """
    tenant = school_id if school_id is not None else active_tenant(db)
    if tenant is None or int(tenant) == 1:
        return base_key
    return f"{base_key}:{int(tenant)}"


def setting_key_school_id(key):
    """School a stored settings key belongs to.

    Returns the school id for school-scoped keys (bare base = default
    school 1), or ``None`` for installation-global/unknown keys.
    """
    if not isinstance(key, str):
        return None
    if key in GLOBAL_SETTING_KEYS or key.startswith(GLOBAL_SETTING_PREFIXES):
        return None
    for base in SCHOOL_SCOPED_SETTING_BASES:
        if key == base:
            return 1
        prefix = base + ":"
        if key.startswith(prefix) and key[len(prefix):].isdigit():
            return int(key[len(prefix):])
    return None


def setting_belongs_to_school(key, school_id):
    return setting_key_school_id(key) == int(school_id)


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
