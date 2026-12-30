"""Self-service demo registration (2026-12-29).

Schools gain demo-tenant fields (is_demo, demo_expires_at,
demo_contact_name/email) so a visitor who registers from the landing
page gets an isolated demo school that expires after 14 days. Demo
expiry applies only to is_demo tenants; real schools and the licence
gate (OFF) are untouched. users.username / audit_logs.username widen
to 120 because demo admins sign in with their email address.

Inspect-first: columns already present are skipped, so re-running is
a no-op. SQLite varchar lengths are unenforced, so only Postgres
needs the type widening.
"""
from alembic import op
import sqlalchemy as sa

revision = "022_demo_registration"
down_revision = "021_money_numeric"
branch_labels = None
depends_on = None

NEW_COLUMNS = [
    ("is_demo", sa.Boolean(), "0"),
    ("demo_expires_at", sa.DateTime(), None),
    ("demo_contact_name", sa.String(100), None),
    ("demo_contact_email", sa.String(120), None),
]


def _columns(bind, table):
    insp = sa.inspect(bind)
    if table not in insp.get_table_names():
        return {}
    return {c["name"]: c for c in insp.get_columns(table)}


def upgrade():
    bind = op.get_bind()
    cols = _columns(bind, "schools")
    for name, type_, default in NEW_COLUMNS:
        if name not in cols:
            kwargs = {"nullable": True}
            if default is not None:
                # Postgres boolean rejects integer default 0.
                if bind.dialect.name == "postgresql" and default == "0":
                    default = "false"
                kwargs = {"nullable": False,
                          "server_default": sa.text(default)}
            op.add_column("schools", sa.Column(name, type_, **kwargs))
    # Active fee structure unique must be per school, not global:
    # a second (demo) school also has an active "Grade 1".
    if "fee_structures" in sa.inspect(bind).get_table_names():
        op.execute("DROP INDEX IF EXISTS uq_fee_structures_active_class")
        if bind.dialect.name == "postgresql":
            op.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS "
                "uq_fee_structures_active_school_class ON fee_structures "
                "(school_id, class_name) WHERE is_active = true")
        else:
            op.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS "
                "uq_fee_structures_active_school_class ON fee_structures "
                "(school_id, class_name) WHERE is_active = 1")
    if bind.dialect.name == "postgresql":
        for table in ("users", "audit_logs"):
            col = _columns(bind, table).get("username")
            if col is not None and getattr(col["type"], "length", 0) \
                    and col["type"].length < 120:
                op.alter_column(table, "username",
                                type_=sa.String(120),
                                existing_nullable=False)


def downgrade():
    bind = op.get_bind()
    cols = _columns(bind, "schools")
    for name, _type, _default in reversed(NEW_COLUMNS):
        if name in cols:
            op.drop_column("schools", name)
    # Username width is not narrowed back: demo emails may exceed 50
    # chars and truncating them would destroy sign-ins.
