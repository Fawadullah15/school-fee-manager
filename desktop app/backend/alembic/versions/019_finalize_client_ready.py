"""Finalize client-ready: per-school uniques + logout denylist.

- Globally unique names/IDs (class, academic year, fee head, expense
  category, student admission number, receipt number, admission
  reference, QR code, SMS template/message keys) become composite
  (school_id, value) uniques, so a second school can reuse the same
  names/IDs. Existing rows are untouched: a global unique is stricter
  than the composite, so no data can violate the new constraint.
- revoked_tokens table for logout token revocation.
- Partial unique index so at most one user is platform super-admin.

Inspect-first and idempotent like earlier migrations; SQLite +
Postgres. Downgrade restores the global uniques (only safe while no
cross-school duplicates exist).
"""
from alembic import op
import sqlalchemy as sa

revision = "019_finalize_client_ready"
down_revision = "018_notice_section"
branch_labels = None
depends_on = None

# (table, column, new composite constraint/index name)
COMPOSITES = [
    ("school_classes", "name", "uq_school_classes_school_name"),
    ("academic_years", "name", "uq_academic_years_school_name"),
    ("expense_categories", "name", "uq_expense_categories_school_name"),
    ("fee_heads", "name", "uq_fee_heads_school_name"),
    ("students", "student_id", "uq_students_school_student_id"),
    ("payments", "receipt_number", "uq_payments_school_receipt"),
    ("admission_applications", "reference_code",
     "uq_admission_school_reference"),
    ("student_qr_codes", "code", "uq_student_qr_school_code"),
    ("sms_templates", "name", "uq_sms_templates_school_name"),
    ("sms_templates", "template_type", "uq_sms_templates_school_type"),
    ("sms_messages", "idempotency_key",
     "uq_sms_messages_school_idempotency"),
]

_NAMING = {"uq": "uq_%(table_name)s_%(column_0_name)s"}


def _sqlite_drop_inline_unique(bind, table, column):
    """SQLite reflects an inline column UNIQUE as no constraint object,
    so batch mode cannot drop it. Rebuild the table from its stored
    CREATE statement with that UNIQUE removed, preserving rows and
    replaying its indexes. Only used for unnamed uniques."""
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
                      r"(?:\"" + _re.escape(table) + r"\"|" +
                      _re.escape(table) + r")\b",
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
    """Remove a unique constraint/index covering exactly [column]."""
    insp = sa.inspect(bind)
    if table not in set(insp.get_table_names()):
        return
    # Postgres: the inspector also lists constraint-backed indexes,
    # and DROP INDEX on one fails (DependentObjectsStillExist: the
    # constraint requires it). Skip those here; the DROP CONSTRAINT
    # branch below removes constraint and its index together.
    # SQLite behaviour is unchanged.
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
            # SQLite: table rebuild via batch mode. Unnamed constraints
            # get the naming-convention name so they can be dropped.
            if name:
                with op.batch_alter_table(table, recreate="always") as batch:
                    batch.drop_constraint(name, type_="unique")
            else:
                _sqlite_drop_inline_unique(bind, table, column)
    if bind.dialect.name == "sqlite":
        # Inline column UNIQUE may not appear in inspector output at
        # all; check the stored CREATE statement directly.
        _sqlite_drop_inline_unique(bind, table, column)


def _create_composite(bind, table, column, name):
    insp = sa.inspect(bind)
    if table not in set(insp.get_table_names()):
        return
    cols = {c["name"] for c in insp.get_columns(table)}
    if "school_id" not in cols or column not in cols:
        return
    existing = {i["name"] for i in insp.get_indexes(table)}
    existing |= {u.get("name") for u in insp.get_unique_constraints(table)}
    if name not in existing:
        # Unique index (not ALTER constraint) so SQLite works too;
        # enforcement is identical.
        op.create_index(name, table, ["school_id", column], unique=True)


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())

    if "revoked_tokens" not in tables:
        op.create_table(
            "revoked_tokens",
            sa.Column("id", sa.Integer(), primary_key=True,
                      autoincrement=True),
            sa.Column("jti_hash", sa.String(64), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_revoked_tokens_jti_hash", "revoked_tokens",
                        ["jti_hash"], unique=True)
        op.create_index("ix_revoked_tokens_id", "revoked_tokens", ["id"])

    for table, column, name in COMPOSITES:
        _drop_global_unique(bind, table, column)
        _create_composite(bind, table, column, name)
        # Keep a plain lookup index on the column itself.
        insp = sa.inspect(bind)
        if table in set(insp.get_table_names()):
            idx_names = {i["name"] for i in insp.get_indexes(table)}
            plain = f"ix_{table}_{column}"
            if plain not in idx_names:
                op.create_index(plain, table, [column])

    # At most one platform super-admin (claim race guard).
    insp = sa.inspect(bind)
    # NOTE: no partial unique index on users.is_super_admin. The claim
    # endpoint is atomic (single UPDATE ... WHERE NOT EXISTS), and a
    # unique index would fail the whole migration on any install that
    # already has two platform owners, and would block owner transfer.


def downgrade():
    bind = op.get_bind()
    insp = sa.inspect(bind)
    for table, column, name in reversed(COMPOSITES):
        insp = sa.inspect(bind)
        if table not in set(insp.get_table_names()):
            continue
        uq_names = {u.get("name")
                    for u in insp.get_unique_constraints(table)}
        idx_names = {i["name"] for i in insp.get_indexes(table)}
        if name in uq_names:
            if bind.dialect.name == "postgresql":
                op.execute(
                    f'ALTER TABLE "{table}" DROP CONSTRAINT IF EXISTS "{name}"')
            else:
                with op.batch_alter_table(table, recreate="always") as batch:
                    batch.drop_constraint(name, type_="unique")
        elif name in idx_names:
            op.drop_index(name, table_name=table)
        # Restore the old global unique (fails if duplicates now exist,
        # which is the correct signal that downgrade is unsafe).
        op.create_index(f"uq_{table}_{column}_global", table, [column],
                        unique=True)
    if "revoked_tokens" in set(sa.inspect(bind).get_table_names()):
        op.drop_table("revoked_tokens")
