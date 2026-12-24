"""Phase 3: multi-school tenancy.

Creates ``schools``, inserts the default school (id=1), adds
``school_id`` to every school-owned table and backfills existing rows
to the default school, and adds ``users.is_super_admin``.

Idempotent: checks the live schema first, safe on create_all databases
(which may already have the new table/columns) and on restored backups.
Existing data is never deleted or moved between schools.

Revision ID: 007_phase3_tenancy
Revises: 006_phase2
"""
import sqlalchemy as sa
from alembic import op

revision = "007_phase3_tenancy"
down_revision = "006_phase2"
branch_labels = None
depends_on = None

TENANT_TABLES = [
    "students", "school_classes", "school_sections", "academic_years",
    "student_enrollments", "fee_heads", "fee_structures",
    "fee_structure_items", "student_concessions", "fee_generation_batches",
    "monthly_fees", "monthly_fee_items", "payments", "payment_allocations",
    "expense_categories", "expenses", "student_siblings",
    "voucher_templates", "audit_logs", "users", "sms_messages",
    "sms_templates",
]


def _tables(inspector):
    return set(inspector.get_table_names())


def _columns(inspector, table):
    if table not in _tables(inspector):
        return set()
    return {c["name"] for c in inspector.get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "schools" not in _tables(inspector):
        op.create_table(
            "schools",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("slug", sa.String(80), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False,
                      server_default=sa.true()),
            sa.Column("plan", sa.String(20), nullable=False,
                      server_default="Trial"),
            sa.Column("plan_expires_at", sa.DateTime(), nullable=True),
            sa.Column("logo_url", sa.String(500), nullable=True),
            sa.Column("primary_color", sa.String(20), nullable=True),
            sa.Column("contact_phone", sa.String(30), nullable=True),
            sa.Column("address", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("slug", name="uq_schools_slug"),
        )
        op.create_index("ix_schools_slug", "schools", ["slug"])
        op.create_index("ix_schools_is_active", "schools", ["is_active"])

    # Default school (id=1) owns all pre-Phase-3 data.
    count = bind.execute(sa.text("SELECT COUNT(*) FROM schools")).scalar()
    if not count:
        bind.execute(sa.text(
            "INSERT INTO schools (id, name, slug, is_active, plan,"
            " created_at, updated_at) VALUES (1, 'Default School',"
            " 'default', :active, 'Trial', CURRENT_TIMESTAMP,"
            " CURRENT_TIMESTAMP)"
        ), {"active": True})

    inspector = sa.inspect(bind)
    for table in TENANT_TABLES:
        cols = _columns(inspector, table)
        if not cols:
            continue
        if "school_id" not in cols:
            op.add_column(
                table,
                sa.Column("school_id", sa.Integer(), nullable=True),
            )
        bind.execute(sa.text(
            f"UPDATE {table} SET school_id = 1 WHERE school_id IS NULL"
        ))
        try:
            op.create_index(f"ix_{table}_school_id", table, ["school_id"])
        except Exception:
            pass  # index may already exist (create_all path)

    user_cols = _columns(sa.inspect(bind), "users")
    if user_cols and "is_super_admin" not in user_cols:
        op.add_column(
            "users",
            sa.Column("is_super_admin", sa.Boolean(), nullable=False,
                      server_default=sa.false()),
        )


def downgrade() -> None:
    # Non-destructive by policy: tenancy columns/table are retained so a
    # downgrade can never lose school assignment data.
    pass
