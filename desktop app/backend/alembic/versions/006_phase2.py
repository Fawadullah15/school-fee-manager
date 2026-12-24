"""Phase 2: TOTP columns on users + performance indexes.

Idempotent: every change checks the live schema first (inspector), so it is
safe on databases that were created by ``create_all`` (which may already
have some of these indexes from the SQLite init path or the models) and on
databases restored from older backups.

Revision ID: 006_phase2
Revises: 005_student_archival
"""
import sqlalchemy as sa
from alembic import op

revision = "006_phase2"
down_revision = "005_student_archival"
branch_labels = None
depends_on = None

# (index name, table, columns)
INDEXES = [
    ("ix_monthly_fees_student_period_status", "monthly_fees",
     ["student_id", "billing_year", "billing_month", "status"]),
    ("ix_payments_student_date", "payments", ["student_id", "payment_date"]),
    ("ix_students_class_status", "students", ["class_name", "status"]),
    ("ix_audit_logs_created_module", "audit_logs", ["created_at", "module"]),
]


def _columns(inspector, table):
    if table not in inspector.get_table_names():
        return set()
    return {c["name"] for c in inspector.get_columns(table)}


def _index_names(inspector, table):
    if table not in inspector.get_table_names():
        return set()
    return {ix["name"] for ix in inspector.get_indexes(table) if ix.get("name")}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    user_cols = _columns(inspector, "users")
    if user_cols:
        if "totp_secret" not in user_cols:
            op.add_column("users", sa.Column("totp_secret", sa.String(64), nullable=True))
        if "totp_enabled" not in user_cols:
            op.add_column(
                "users",
                sa.Column(
                    "totp_enabled",
                    sa.Boolean(),
                    nullable=False,
                    server_default=sa.false(),
                ),
            )

    # Refresh inspector after DDL above.
    inspector = sa.inspect(bind)
    for name, table, columns in INDEXES:
        table_cols = _columns(inspector, table)
        if not table_cols or not set(columns).issubset(table_cols):
            continue
        if name in _index_names(inspector, table):
            continue
        op.create_index(name, table, columns)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    for name, table, _columns_list in INDEXES:
        if name in _index_names(inspector, table):
            op.drop_index(name, table_name=table)

    user_cols = _columns(inspector, "users")
    if "totp_enabled" in user_cols:
        op.drop_column("users", "totp_enabled")
    if "totp_secret" in user_cols:
        op.drop_column("users", "totp_secret")
