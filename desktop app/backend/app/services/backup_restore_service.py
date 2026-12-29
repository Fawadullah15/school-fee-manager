"""Restore a Phase 1 JSON backup bundle (``json-bundle-v1``).

Safety rules:
- Administrator-only endpoint, explicit ``confirm="RESTORE"`` required.
- ``users`` and ``license_info`` are never restored (staff PINs / licence
  state on this installation stay untouched), nor are backup bookkeeping
  tables or the Alembic version table.
- Redacted/secret columns are never inserted; sensitive ``system_settings``
  rows (auth secret etc.) already on this installation are preserved.
- School-scoped restore (``target_school_id`` set, the school-admin
  path): only that school's rows/settings are replaced. Other schools'
  data, settings and parent-child links, installation-global settings
  and secrets, and the schools/plan rows are never touched. Bundle
  record ids that collide with another school's rows are remapped to
  fresh ids (references rewritten), never deleted from that school.
  Parent-child links are preserved and restored: existing links to
  replaced students plus the bundle's links (for parent accounts that
  exist on this installation) are re-inserted after the restore.
- Full restore (``full_restore=True``, super-admin only at the
  endpoint) replaces every school in the bundle as before, still
  preserving users/licence/secrets.
- A bundle without ``system_settings`` (or with an empty list) never
  wipes existing settings.
- Real restore runs in one transaction: any error rolls everything back.
- ``dry_run`` validates and reports counts without touching data rows.
"""
import logging
from datetime import date, datetime
from typing import Any, Dict

from sqlalchemy import Boolean, Date, DateTime, Float, Integer, String, Text, text
from sqlalchemy.orm import Session

from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)

EXPECTED_APP = "School Fee Management System"
EXPECTED_FORMAT = "json-bundle-v1"

SKIP_TABLES = {"users", "license_info", "alembic_version", "backup_records", "audit_logs",
               # Credential-bearing tables are preserved on restore,
               # exactly like staff users (their hashes/secrets are
               # redacted in exports, so re-inserting them would both
               # fail NOT NULL and destroy working logins/keys).
               "parent_accounts", "parent_student_links",
               "teacher_accounts", "student_accounts",
               "api_keys", "push_subscriptions"}
REDACTED_COLUMNS = {
    "pin_hash", "license_key", "activation_key", "secret", "token", "totp_secret",
    "key_hash", "endpoint_hash", "endpoint", "p256dh", "auth",
    "signed_license_data",
}
# Hard ceiling so a huge/corrupt file fails fast with an easy message
# instead of exhausting memory (demo bundle is ~0.25 MB; 25 MB is ample).
MAX_BUNDLE_BYTES = 25 * 1024 * 1024
# system_settings keys that must never be overwritten/removed by a restore.
SENSITIVE_SETTING_MARKERS = ("secret", "token", "password", "pin",
                             "private_key", "totp", "api_key", "apikey",
                             "credential", "auth", "installation",
                             "salt", "hash")


def _is_sensitive_setting_key(key: Any) -> bool:
    return isinstance(key, str) and any(m in key.lower() for m in SENSITIVE_SETTING_MARKERS)


def _parse_value(column, value):
    if value is None:
        return None
    if isinstance(column.type, DateTime) and isinstance(value, str):
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    if isinstance(column.type, Date) and isinstance(value, str):
        return date.fromisoformat(value[:10])
    if isinstance(column.type, Boolean):
        if isinstance(value, bool):
            return value
        if isinstance(value, int) and value in (0, 1):
            return bool(value)
        if isinstance(value, str) and value.strip().lower() in (
                "0", "1", "true", "false", "yes", "no"):
            return value.strip().lower() in ("1", "true", "yes")
        raise ValueError(f"expected boolean, got {type(value).__name__}")
    # Corrupt bundles must fail in dry-run too: a string in an integer /
    # money column would otherwise be stored verbatim by SQLite type
    # affinity and poison later calculations.
    if isinstance(column.type, Integer):
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError(f"expected integer, got {type(value).__name__}")
        return value
    # Money (Numeric TypeDecorator) is not a Float subclass: without
    # this branch money would fall through unvalidated on restore.
    from backend.app.core.money import Money, q2 as _q2
    if isinstance(column.type, Money):
        if isinstance(value, bool) or not isinstance(value, (int, float, str)):
            raise ValueError(f"expected money number, got {type(value).__name__}")
        return _q2(value)  # rejects NaN/Inf/non-numeric strings
    if isinstance(column.type, Float):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"expected number, got {type(value).__name__}")
        return float(value)
    if isinstance(column.type, (String, Text)):
        if not isinstance(value, str):
            raise ValueError(f"expected text, got {type(value).__name__}")
        return value
    return value


def restore_json_bundle(
    db: Session,
    bundle: Any,
    confirm: str,
    dry_run: bool = False,
    username: str = "Administrator",
    user_id=None,
    target_school_id=None,
    full_restore: bool = False,
) -> Dict[str, Any]:
    import backend.app.db.base  # noqa: F401  (registers all models)
    from backend.app.db.base import Base as AppBase

    if confirm != "RESTORE":
        raise AppException(
            'Restore not confirmed. Type RESTORE to confirm replacing current data.',
            status_code=400,
        )
    if not isinstance(bundle, dict):
        raise AppException("Backup bundle must be a JSON object.", status_code=400)
    try:
        import json as _json
        approx_bytes = len(_json.dumps(bundle, default=str).encode("utf-8"))
    except Exception:
        approx_bytes = 0
    if approx_bytes > MAX_BUNDLE_BYTES:
        raise AppException(
            "This backup file is too large to restore here "
            f"({approx_bytes // (1024 * 1024)} MB, limit 25 MB). "
            "Nothing was changed.",
            status_code=413,
        )
    if bundle.get("app") != EXPECTED_APP or bundle.get("backup_format") != EXPECTED_FORMAT:
        raise AppException(
            "This file is not a School Fee Manager JSON backup (json-bundle-v1).",
            status_code=400,
        )
    tables_in = bundle.get("tables")
    if not isinstance(tables_in, dict):
        raise AppException("Backup bundle has no tables data.", status_code=400)

    metadata = AppBase.metadata
    target = int(target_school_id) if target_school_id else None
    scoped = target is not None and not full_restore
    # Parent-child links are restored separately (parent accounts
    # themselves are preserved, so bundle links only land where the
    # parent account exists here).
    bundle_links = []
    if isinstance(tables_in.get("parent_student_links"), list):
        bundle_links = [r for r in tables_in["parent_student_links"]
                        if isinstance(r, dict)]
    # Phase 3: old bundles have no schools table; guarantee default
    # school row so restored rows (school_id=1) satisfy the FK.
    try:
        from backend.app.db.tenancy import ensure_default_school
        ensure_default_school(db)
    except Exception:
        pass
    restorable = []          # Table objects, FK-safe insert order
    skipped = []
    prepared: Dict[str, list] = {}
    bundle_school_ids = set()

    for table in metadata.sorted_tables:
        name = table.name
        if scoped and name == "schools":
            # School identity/plan is platform-managed; a school
            # admin restore must not rename/re-plan any school.
            if name in tables_in:
                skipped.append(name)
            continue
        if scoped and "school_id" not in table.c \
                and name != "system_settings":
            # Installation-global tables (receipt sequences, licence,
            # revoked tokens...) are not a school admin's to replace.
            if name in tables_in:
                skipped.append(name)
            continue
        if name in SKIP_TABLES or "backup" in name:
            if name in tables_in:
                skipped.append(name)
            continue
        if name not in tables_in:
            skipped.append(name)  # absent from bundle: left untouched
            continue
        rows = tables_in[name]
        if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
            raise AppException(
                f"Backup table '{name}' is damaged (expected a list of records).",
                status_code=400,
            )
        required = [
            c.name for c in table.columns
            if not c.nullable and c.default is None and c.server_default is None
            and not c.autoincrement
        ]
        cleaned_rows = []
        seen_ids = set()
        for idx, row in enumerate(rows):
            if name == "system_settings":
                if _is_sensitive_setting_key(row.get("key")):
                    continue  # never import secrets from a bundle
                if scoped:
                    from backend.app.db.tenancy import (
                        setting_key_school_id, scoped_setting_key)
                    owner = setting_key_school_id(row.get("key"))
                    if owner is None:
                        continue  # global keys: not a school's to set
                    # A bundle exported from another school carries
                    # that school's keys; they land as THIS school's
                    # values under this school's key, never overwriting
                    # the exporting school's row on this installation.
                    base = row["key"].rsplit(":", 1)[0] \
                        if owner != 1 else row["key"]
                    row = dict(row)
                    row["key"] = scoped_setting_key(
                        db, base, school_id=target)
                    row["_sfm_owner"] = owner
            cleaned = {}
            for col in table.columns:
                if col.name in REDACTED_COLUMNS or col.name not in row:
                    continue
                try:
                    cleaned[col.name] = _parse_value(col, row[col.name])
                except (ValueError, TypeError):
                    raise AppException(
                        f"Backup table '{name}' record {idx + 1} has an unreadable "
                        f"value in column '{col.name}'. Restore cancelled; no data changed.",
                        status_code=400,
                    )
            if cleaned.get("school_id") is not None:
                bundle_school_ids.add(cleaned["school_id"])
            if target is not None and "school_id" in table.c:
                # Restored rows must belong to the restoring admin's
                # school, else tenancy hides them (demo bundle school 1
                # vs admin's own school).
                cleaned["school_id"] = target
            if cleaned.get("id") is not None:
                if cleaned["id"] in seen_ids:
                    raise AppException(
                        f"Backup table '{name}' has duplicate record id "
                        f"{cleaned['id']}. Restore cancelled; no data changed.",
                        status_code=400)
                seen_ids.add(cleaned["id"])
            if name == "system_settings" and "_sfm_owner" in row:
                cleaned["_sfm_owner"] = row["_sfm_owner"]
            missing = [c for c in required if cleaned.get(c) is None]
            if missing:
                raise AppException(
                    f"Backup table '{name}' record {idx + 1} is missing required "
                    f"field(s): {', '.join(missing)}. Restore cancelled; no data changed.",
                    status_code=400,
                )
            cleaned_rows.append(cleaned)
        # Duplicate values for a unique constraint inside the bundle
        # (e.g. two timetable rows for one slot) must fail here with a
        # clear message, in dry-run too, not as a generic rollback.
        for constraint in table.constraints:
            cols = [c.name for c in constraint.columns] \
                if hasattr(constraint, "columns") else []
            if constraint.__class__.__name__ != "UniqueConstraint" or not cols:
                continue
            seen_keys = set()
            for row in cleaned_rows:
                key = tuple(row.get(c) for c in cols)
                if any(v is None for v in key):
                    continue
                if key in seen_keys:
                    raise AppException(
                        f"Backup table '{name}' has duplicate records "
                        f"for {', '.join(cols)} ({key}). Restore "
                        "cancelled; no data changed. Please use a "
                        "fresh backup file.",
                        status_code=400)
                seen_keys.add(key)
        restorable.append(table)
        prepared[name] = cleaned_rows

    # Tables in the bundle that we do not recognise are ignored, not fatal.
    for name in tables_in:
        if name not in metadata.tables and name not in skipped:
            skipped.append(name)

    if scoped and len(bundle_school_ids) > 1:
        raise AppException(
            "This backup contains more than one school. A full "
            "multi-school restore needs the super administrator; "
            "nothing was changed.", status_code=403)
    if scoped and prepared.get("system_settings"):
        # One row per final key; this school's own exported values win
        # over another school's remapped values.
        by_key = {}
        for row in prepared["system_settings"]:
            owner = row.pop("_sfm_owner", None)
            existing = by_key.get(row["key"])
            if existing is None or owner == target:
                by_key[row["key"]] = row
        prepared["system_settings"] = list(by_key.values())
    elif prepared.get("system_settings"):
        for row in prepared["system_settings"]:
            row.pop("_sfm_owner", None)

    counts = {name: len(rows) for name, rows in prepared.items()}
    result = {
        "success": True,
        "dry_run": bool(dry_run),
        "restored_counts": counts,
        "total_rows": sum(counts.values()),
        "skipped_tables": sorted(skipped),
        "message": (
            "Dry run only — no data was changed."
            if dry_run
            else "Backup restored successfully."
        ),
    }

    if dry_run:
        _audit(db, username, user_id, "BACKUP_RESTORE_DRY_RUN", counts)
        return result

    try:
        # Snapshot current parent-child links before clearing: links
        # to students the bundle replaces are deleted by the FK
        # closure, then re-inserted below (union with bundle links).
        links_table = metadata.tables.get("parent_student_links")
        existing_links = []
        if links_table is not None:
            stmt = links_table.select()
            if scoped:
                stmt = stmt.where(links_table.c.school_id == target)
            existing_links = [dict(r) for r in
                              db.execute(stmt).mappings().all()]
        if scoped:
            _remap_colliding_ids(db, metadata, prepared, bundle_links,
                                 target)
        _clear_rows_for_restore(db, metadata, restorable, prepared,
                                target, scoped=scoped)
        for table in restorable:
            rows = prepared[table.name]
            if not rows:
                continue
            if table.name == "schools":
                existing_ids = set(db.execute(
                    text("SELECT id FROM schools")).scalars().all())
                for row in rows:
                    # Match by id first (multi-school round-trip). Only a
                    # single-school bundle whose school is not present
                    # maps onto the restoring admin's school (demo
                    # bundle into an existing install); mapping every
                    # row onto the target collided on slug and broke
                    # round-trip restore of a multi-school export.
                    if row.get("id") in existing_ids:
                        dest_id = row["id"]
                    elif (len(rows) == 1 and target_school_id
                            and int(target_school_id) in existing_ids):
                        dest_id = int(target_school_id)
                    else:
                        db.execute(table.insert(), [row])
                        continue
                    values = {k: v for k, v in row.items() if k != "id"}
                    if dest_id != row.get("id"):
                        # Keep the destination school's identity.
                        values.pop("slug", None)
                    if values:
                        db.execute(table.update().where(
                            table.c.id == dest_id).values(**values))
            else:
                db.execute(table.insert(), rows)
        restored_links = _restore_parent_links(
            db, metadata, existing_links, bundle_links,
            target if scoped else None)
        if restored_links:
            result["restored_counts"]["parent_student_links"] = \
                restored_links
            result["total_rows"] += restored_links
        _reset_postgres_sequences(db, restorable)
        db.commit()
        db.expire_all()
    except AppException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        logger.exception("JSON backup restore failed; transaction rolled back.")
        raise AppException(
            "Restore failed and was rolled back — your existing data is unchanged. "
            "Please check the backup file and try again.",
            status_code=400,
        )

    _audit(db, username, user_id, "BACKUP_RESTORED_JSON", counts)
    return result


def _chunks(values, size=500):
    values = list(values)
    for i in range(0, len(values), size):
        yield values[i:i + size]



def _remap_colliding_ids(db, metadata, prepared, bundle_links, target):
    """Scoped restore: bundle ids owned by ANOTHER school get fresh ids.

    Restoring a demo/other-school bundle into this school must never
    delete or overwrite the other school's rows that happen to share
    record ids. Colliding ids are remapped above the current maximum
    and every foreign-key reference in the prepared rows (and bundle
    parent links) is rewritten to match.
    """
    from sqlalchemy import func as _func

    remap = {}  # (table_name, old_id) -> new_id
    for name, rows in prepared.items():
        table = metadata.tables[name]
        if "id" not in table.c or "school_id" not in table.c or not rows:
            continue
        bundle_ids = [r["id"] for r in rows if r.get("id") is not None]
        if not bundle_ids:
            continue
        foreign = set()
        for chunk in _chunks(bundle_ids):
            foreign |= set(db.execute(
                table.select().with_only_columns(table.c.id).where(
                    table.c.id.in_(chunk),
                    table.c.school_id != target)).scalars().all())
        if not foreign:
            continue
        next_id = (db.execute(
            _func.max(table.c.id)).scalar() or 0) + 1
        # Also stay above every id the bundle itself uses.
        next_id = max(next_id, max(bundle_ids) + 1)
        for old_id in sorted(foreign):
            remap[(name, old_id)] = next_id
            next_id += 1
    if not remap:
        return
    for name, rows in prepared.items():
        table = metadata.tables[name]
        fk_cols = []
        for col in table.columns:
            for fk in col.foreign_keys:
                fk_cols.append((col.name, fk.column.table.name))
        for row in rows:
            if (name, row.get("id")) in remap:
                row["id"] = remap[(name, row["id"])]
            for col_name, parent in fk_cols:
                key = (parent, row.get(col_name))
                if key in remap:
                    row[col_name] = remap[key]
    for link in bundle_links:
        key = ("students", link.get("student_id"))
        if key in remap:
            link["student_id"] = remap[key]


def _restore_parent_links(db, metadata, existing_links, bundle_links,
                          target):
    """Re-insert parent-child links after a restore.

    Union of links that existed before the restore and links carried
    by the bundle, kept only where both the parent account (preserved
    on this installation) and the student exist after the restore.
    In scoped mode links land in the target school only.
    """
    links_table = metadata.tables.get("parent_student_links")
    if links_table is None:
        return 0
    candidates = {}
    for link in list(existing_links) + list(bundle_links):
        parent_id = link.get("parent_account_id")
        student_id = link.get("student_id")
        if not isinstance(parent_id, int) or not isinstance(student_id, int):
            continue
        candidates.setdefault((parent_id, student_id), link)
    if not candidates:
        return 0
    parents_table = metadata.tables["parent_accounts"]
    students_table = metadata.tables["students"]
    parent_ids = {pid for pid, _ in candidates}
    student_ids = {sid for _, sid in candidates}
    live_parents = {}
    for chunk in _chunks(parent_ids):
        for row in db.execute(parents_table.select().where(
                parents_table.c.id.in_(chunk))).mappings().all():
            live_parents[row["id"]] = row["school_id"]
    live_students = {}
    for chunk in _chunks(student_ids):
        for row in db.execute(students_table.select().where(
                students_table.c.id.in_(chunk))).mappings().all():
            live_students[row["id"]] = row["school_id"]
    # Links that survived the clear (student not replaced) stay as-is.
    surviving = set()
    for chunk in _chunks(student_ids):
        for row in db.execute(links_table.select().where(
                links_table.c.student_id.in_(chunk))).mappings().all():
            surviving.add((row["parent_account_id"], row["student_id"]))
    to_insert = []
    for (parent_id, student_id), link in candidates.items():
        if (parent_id, student_id) in surviving:
            continue
        if parent_id not in live_parents or student_id not in live_students:
            continue
        school_id = live_students[student_id]
        if live_parents[parent_id] != school_id:
            continue  # never link across schools
        if target is not None and school_id != target:
            continue
        to_insert.append({
            "school_id": school_id,
            "parent_account_id": parent_id,
            "student_id": student_id,
            "relationship": link.get("relationship"),
        })
    if to_insert:
        db.execute(links_table.insert(), to_insert)
    return len(to_insert) + len(surviving & set(candidates))


def _clear_rows_for_restore(db, metadata, restorable, prepared,
                            target_school_id, scoped=False) -> None:
    """Delete existing rows the bundle replaces, FK-safely.

    A bundle may contain only some tables (partial restore), and rows in
    tables absent from the bundle can still reference rows being replaced
    (e.g. payments.student_id is ON DELETE RESTRICT, so wiping students
    alone fails). Clearing is therefore scoped and closed over dependents:

    - With a target school, only that school's rows in bundle tables are
      replaced (other schools are untouched), plus any row whose primary
      key collides with a bundle row (the bundle is authoritative for
      those ids). Without a target, bundle tables are fully replaced
      (legacy full-restore behaviour).
    - Rows in other tables referencing a replaced row are deleted too,
      transitively, except preserved tables (users, licence, parent
      accounts, audit/backup bookkeeping). Nullable references are
      nullified instead of deleting the referencing row where the FK
      does not already cascade. Parent-student links to replaced
      students are removed (the parent account itself is preserved).
    - Deletes run children-before-parents (reverse FK order).
    """
    from sqlalchemy import or_

    target = int(target_school_id) if target_school_id else None
    deleted: Dict[str, set] = {}
    nullify = []  # (table, column, parent_table)

    for table in restorable:
        if table.name in ("schools", "system_settings"):
            continue
        if "id" not in table.c:
            # Keyed by a natural key (receipt_sequences.series): replace
            # only rows whose key the bundle carries.
            pk = list(table.primary_key.columns)[0]
            keys = [r[pk.name] for r in prepared[table.name]
                    if r.get(pk.name) is not None]
            for chunk in _chunks(keys):
                db.execute(table.delete().where(pk.in_(chunk)))
            continue
        bundle_ids = [r["id"] for r in prepared[table.name]
                      if r.get("id") is not None]
        stmt = table.select().with_only_columns(table.c.id)
        if scoped and "school_id" in table.c:
            # Only this school's rows are replaced. Bundle ids that
            # collided with another school were remapped beforehand,
            # so nothing of another school is ever deleted here.
            stmt = stmt.where(table.c.school_id == target)
        elif target is not None and "school_id" in table.c:
            cond = table.c.school_id == target
            if bundle_ids:
                cond = or_(cond, table.c.id.in_(bundle_ids))
            stmt = stmt.where(cond)
        elif target is not None:
            if not bundle_ids:
                deleted[table.name] = set()
                continue
            stmt = stmt.where(table.c.id.in_(bundle_ids))
        deleted[table.name] = set(db.execute(stmt).scalars().all())

    # Close over dependent rows (transitively) before deleting anything,
    # so RESTRICT grandchildren are known before their parents go.
    changed = True
    while changed:
        changed = False
        for table in metadata.tables.values():
            if table.name in ("schools", "system_settings"):
                continue
            if (table.name in SKIP_TABLES
                    and table.name != "parent_student_links"):
                continue
            if "backup" in table.name or "id" not in table.c:
                continue
            for col in table.columns:
                for fk in col.foreign_keys:
                    parent = fk.column.table.name
                    if parent not in deleted or not deleted[parent]:
                        continue
                    if col.nullable and fk.ondelete != "CASCADE":
                        if (table.name, col.name, parent) not in [
                                (t, c, p) for t, c, p in nullify]:
                            nullify.append((table.name, col.name, parent))
                        continue
                    known = deleted.setdefault(table.name, set())
                    for chunk in _chunks(deleted[parent]):
                        stmt = (table.select()
                                .with_only_columns(table.c.id)
                                .where(col.in_(chunk)))
                        if scoped and "school_id" in table.c:
                            stmt = stmt.where(
                                table.c.school_id == target)
                        found = set(db.execute(stmt).scalars().all())
                        if not found <= known:
                            known |= found
                            changed = True

    # Nullify nullable references first, then delete children first.
    for table_name, col_name, parent in nullify:
        table = metadata.tables[table_name]
        for chunk in _chunks(deleted[parent]):
            stmt = (table.update()
                    .where(table.c[col_name].in_(chunk))
                    .values(**{col_name: None}))
            if scoped and "school_id" in table.c:
                stmt = stmt.where(table.c.school_id == target)
            db.execute(stmt)
    for table in reversed(metadata.sorted_tables):
        if table.name == "system_settings":
            # Only replace settings when the bundle actually carries
            # some; a partial/old bundle must not wipe settings.
            if not prepared.get("system_settings"):
                continue
            existing = db.execute(
                text("SELECT key FROM system_settings")
            ).scalars().all()
            if scoped:
                from backend.app.db.tenancy import (
                    setting_belongs_to_school)
                drop = [k for k in existing
                        if setting_belongs_to_school(k, target)
                        and not _is_sensitive_setting_key(k)]
            else:
                drop = [k for k in existing
                        if not _is_sensitive_setting_key(k)]
            if drop:
                db.execute(table.delete().where(table.c.key.in_(drop)))
            continue
        ids = deleted.get(table.name)
        if not ids:
            continue
        for chunk in _chunks(ids):
            db.execute(table.delete().where(table.c.id.in_(chunk)))


def _reset_postgres_sequences(db: Session, tables) -> None:
    """Explicit-id inserts don't advance Postgres sequences; realign them."""
    if db.bind is None or db.bind.dialect.name != "postgresql":
        return
    import re as _re
    for table in tables:
        if "id" not in table.c:
            continue
        # Identifiers cannot be bind parameters. table.name comes from
        # SQLAlchemy metadata (never user input); still validate it as
        # a plain identifier before quoting it into the statement.
        if not _re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", table.name):
            continue
        db.execute(
            text(
                "SELECT setval(pg_get_serial_sequence(:tbl, 'id'), "
                f'COALESCE((SELECT MAX(id) FROM "{table.name}"), 1), '
                f'(SELECT MAX(id) IS NOT NULL FROM "{table.name}")) '
                "WHERE pg_get_serial_sequence(:tbl, 'id') IS NOT NULL"
            ),
            {"tbl": table.name},
        )


def _audit(db, username, user_id, action, counts) -> None:
    try:
        from backend.app.services.audit_service import audit_service

        audit_service.log_event(
            db=db,
            user_id=user_id,
            username=username,
            action=action,
            module="BACKUP",
            details=(
                f"{'Checked (dry run)' if 'DRY_RUN' in action else 'Restored'} "
                f"JSON backup bundle: {sum(counts.values())} records across "
                f"{len(counts)} tables (users/licence untouched)."
            ),
            metadata={"table_counts": counts},
            status="SUCCESS",
        )
    except Exception:
        logger.warning("Could not write restore audit event.", exc_info=True)
