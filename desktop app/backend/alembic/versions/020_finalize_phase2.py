"""Finalize Phase 2: per-school usernames, must-change-PIN, scoped settings.

- ``users.username`` stops being platform-unique and becomes unique
  per school (composite ``school_id + username``), so a second school
  can have its own "admin"/"cashier". Existing rows cannot violate the
  composite (a global unique is stricter), so no data moves. Login
  disambiguates identical usernames by PIN match and an optional
  school code (slug); see services/auth_service.authenticate.
- ``must_change_pin`` on staff/parent/teacher/student accounts,
  default False: existing users keep signing in exactly as before;
  only PINs issued/reset after this upgrade force a change at first
  sign-in.
- School-level ``system_settings`` keys (security, late fee, SMS,
  WhatsApp, support contact; profile/theme/receipt already scoped)
  are stored per school as ``"<base>:<school_id>"`` from this release.
  No rows move: the legacy bare ``"<base>"`` row IS the default
  school's (id 1) value, and other schools start from built-in
  defaults until they save their own -- never another school's values.
  Installation-global keys (auth secret, installation code, desktop
  backup settings, platform support fallback, TOTP counters) stay
  bare. The registry lives in app/db/tenancy.py.

Inspect-first and idempotent like earlier migrations; SQLite +
Postgres. Downgrade restores the global username unique (only safe
while no cross-school duplicate usernames exist) and drops the flag
columns; scoped settings rows for schools > 1 are left in place
(inert under old code, which reads only the bare keys).
"""
from alembic import op
import sqlalchemy as sa

revision = "020_finalize_phase2"
down_revision = "019_finalize_client_ready"
branch_labels = None
depends_on = None

MUST_CHANGE_TABLES = ("users", "parent_accounts",
                      "teacher_accounts", "student_accounts")


def _sqlite_drop_inline_unique(bind, table, column):
    """SQLite reflects an inline column UNIQUE as no constraint object,
    so batch mode cannot drop it. Rebuild the table from its stored
    CREATE statement with that UNIQUE removed (same approach as 019)."""
    import re as _re
    row = bind.execute(sa.text(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name=:t"),
        {"t": table}).first()
    if not row or not row[0]:
        return False
    create_sql = row[0]
    pattern = _re.compile(
        r"(\b" + _re.escape(column) + r"\b[^,]*?)\s+UNIQUE\b",
        _re.IGNORECASE)
    new_sql, n = pattern.subn(r"\1", create_sql, count=1)
    if n == 0:
        return False
    index_sqls = [r[0] for r in bind.execute(sa.text(
        "SELECT sql FROM sqlite_master WHERE type='index' "
        "AND tbl_name=:t AND sql IS NOT NULL"), {"t": table}).all()]
    tmp = f"__sfm_new_{table}"
    new_sql = _re.sub(r"(CREATE TABLE\s+)(?:IF NOT EXISTS\s+)?"
                      r"(?:\"" + _re.escape(table) + r"\"|"
                      + _re.escape(table) + r")\b",
                      r"\1" + tmp, new_sql, count=1, flags=_re.IGNORECASE)
    bind.execute(sa.text(f'DROP TABLE IF EXISTS "{tmp}"'))
    bind.execute(sa.text(new_sql))
    bind.execute(sa.text(
        f'INSERT INTO "{tmp}" SELECT * FROM "{table}"'))
    bind.execute(sa.text(f'DROP TABLE "{table}"'))
    bind.execute(sa.text(f'ALTER TABLE "{tmp}" RENAME TO "{table}"'))
    for sql in index_sqls:
        bind.execute(sa.text(sql.replace(
            "CREATE INDEX", "CREATE INDEX IF NOT EXISTS", 1).replace(
            "CREATE UNIQUE INDEX", "CREATE UNIQUE INDEX IF NOT EXISTS", 1)))
    return True


def _drop_global_unique(bind, table, column):
    insp = sa.inspect(bind)
    if table not in set(insp.get_table_names()):
        return
    # Postgres: skip constraint-backed indexes in DROP INDEX (it
    # fails with DependentObjectsStillExist); the DROP CONSTRAINT
    # branch below removes them. SQLite unchanged. Same fix as 019.
    constraint_names = set()
    if bind.dialect.name == "postgresql":
        constraint_names = {uq.get("name")
                            for uq in insp.get_unique_constraints(table)}
    for idx in insp.get_indexes(table):
        if idx.get("unique") and list(idx["column_names"]) == [column]:
            if idx["name"] in constraint_names:
                continue
            op.drop_index(idx["name"], table_name=table)
    insp = sa.inspect(bind)
    for uq in insp.get_unique_constraints(table):
        if list(uq["column_names"]) != [column]:
            continue
        name = uq.get("name")
        if bind.dialect.name == "postgresql":
            if name:
                op.execute(
                    f'ALTER TABLE "{table}" DROP CONSTRAINT IF EXISTS "{name}"')
        else:
            if name:
                with op.batch_alter_table(table, recreate="always") as batch:
                    batch.drop_constraint(name, type_="unique")
            else:
                _sqlite_drop_inline_unique(bind, table, column)
    if bind.dialect.name == "sqlite":
        _sqlite_drop_inline_unique(bind, table, column)


def upgrade():
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())

    for table in MUST_CHANGE_TABLES:
        if table not in tables:
            continue
        cols = {c["name"] for c in sa.inspect(bind).get_columns(table)}
        if "must_change_pin" not in cols:
            op.add_column(table, sa.Column(
                "must_change_pin", sa.Boolean(),
                nullable=False, server_default=sa.false()))

    if "users" in tables:
        _drop_global_unique(bind, "users", "username")
        insp = sa.inspect(bind)
        existing = {i["name"] for i in insp.get_indexes("users")}
        existing |= {u.get("name")
                     for u in insp.get_unique_constraints("users")}
        cols = {c["name"] for c in insp.get_columns("users")}
        if "school_id" in cols and "uq_users_school_username" not in existing:
            op.create_index("uq_users_school_username", "users",
                            ["school_id", "username"], unique=True)
        insp = sa.inspect(bind)
        idx_names = {i["name"] for i in insp.get_indexes("users")}
        if "ix_users_username" not in idx_names:
            op.create_index("ix_users_username", "users", ["username"])


def downgrade():
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())
    if "users" in tables:
        idx_names = {i["name"] for i in insp.get_indexes("users")}
        if "uq_users_school_username" in idx_names:
            op.drop_index("uq_users_school_username", table_name="users")
        # Fails if cross-school duplicate usernames now exist: correct
        # signal that downgrade is unsafe.
        op.create_index("uq_users_username_global", "users",
                        ["username"], unique=True)
    for table in MUST_CHANGE_TABLES:
        if table not in tables:
            continue
        cols = {c["name"] for c in sa.inspect(bind).get_columns(table)}
        if "must_change_pin" in cols:
            with op.batch_alter_table(table) as batch:
                batch.drop_column("must_change_pin")
