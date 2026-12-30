"""Super Admin centre (2026-12-30).

Schools gain demo-lead follow-up, explicit suspension and demo
conversion fields. New platform_payments (manual ledger of what a
school paid Quantum AI) and support_tickets tables. Payment/expiry
enforcement is untouched and stays OFF until approved.

Inspect-first and idempotent: existing columns/tables are skipped.
"""
from alembic import op
import sqlalchemy as sa

revision = "023_super_admin_centre"
down_revision = "022_demo_registration"
branch_labels = None
depends_on = None

SCHOOL_COLUMNS = [
    ("lead_status", sa.String(30)),
    ("lead_note", sa.Text()),
    ("converted_school_id", sa.Integer()),
    ("suspended_at", sa.DateTime()),
    ("suspend_reason", sa.Text()),
]


def _tables(bind):
    return set(sa.inspect(bind).get_table_names())


def _columns(bind, table):
    if table not in _tables(bind):
        return set()
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade():
    bind = op.get_bind()
    cols = _columns(bind, "schools")
    for name, type_ in SCHOOL_COLUMNS:
        if name not in cols:
            op.add_column("schools", sa.Column(name, type_, nullable=True))
    if "platform_payments" not in _tables(bind):
        op.create_table(
            "platform_payments",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(),
                      sa.ForeignKey("schools.id"), nullable=False),
            sa.Column("amount", sa.Numeric(12, 2), nullable=False),
            sa.Column("method", sa.String(30), nullable=False,
                      server_default="Cash"),
            sa.Column("plan", sa.String(20), nullable=True),
            sa.Column("period_start", sa.DateTime(), nullable=True),
            sa.Column("period_end", sa.DateTime(), nullable=True),
            sa.Column("reference", sa.String(120), nullable=True),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("recorded_by", sa.String(120), nullable=False,
                      server_default="super-admin"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_platform_payments_school_id",
                        "platform_payments", ["school_id"])
        op.create_index("ix_platform_payments_created_at",
                        "platform_payments", ["created_at"])
    if "support_tickets" not in _tables(bind):
        op.create_table(
            "support_tickets",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(),
                      sa.ForeignKey("schools.id"), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("priority", sa.String(20), nullable=False,
                      server_default="Normal"),
            sa.Column("status", sa.String(30), nullable=False,
                      server_default="Open"),
            sa.Column("resolution_note", sa.Text(), nullable=True),
            sa.Column("created_by", sa.String(120), nullable=False,
                      server_default="super-admin"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_support_tickets_school_id",
                        "support_tickets", ["school_id"])
        op.create_index("ix_support_tickets_status",
                        "support_tickets", ["status"])


def downgrade():
    bind = op.get_bind()
    if "support_tickets" in _tables(bind):
        op.drop_table("support_tickets")
    if "platform_payments" in _tables(bind):
        op.drop_table("platform_payments")
    cols = _columns(bind, "schools")
    for name, _type in reversed(SCHOOL_COLUMNS):
        if name in cols:
            op.drop_column("schools", name)
