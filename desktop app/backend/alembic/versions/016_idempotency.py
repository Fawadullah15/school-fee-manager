"""Hardening: payment idempotency keys, background jobs, backup snapshots.

Single head after 015_theme_tokens. Idempotent (inspect-first) like the
earlier phase migrations, so create_all-fresh and upgraded databases
both converge. Works on SQLite and Postgres (Neon).

Revision ID: 016_idempotency
Revises: 015_theme_tokens
"""
from alembic import op
import sqlalchemy as sa

revision = "016_idempotency"
down_revision = "015_theme_tokens"
branch_labels = None
depends_on = None


def _school_id():
    return sa.Column(
        "school_id", sa.Integer(), sa.ForeignKey("schools.id"),
        nullable=False, server_default="1", index=True)


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())

    if "payment_idempotency_keys" not in tables:
        op.create_table(
            "payment_idempotency_keys",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("idempotency_key", sa.String(200), nullable=False, index=True),
            sa.Column("request_hash", sa.String(64), nullable=False),
            sa.Column("payment_id", sa.Integer(),
                      sa.ForeignKey("payments.id", ondelete="CASCADE"),
                      nullable=False, index=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            _school_id(),
            sa.UniqueConstraint("school_id", "idempotency_key",
                                name="uq_payment_idempotency_school_key"),
        )
        op.create_index("ix_payment_idempotency_payment",
                        "payment_idempotency_keys", ["payment_id"])

    if "background_jobs" not in tables:
        op.create_table(
            "background_jobs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("job_type", sa.String(80), nullable=False, index=True),
            sa.Column("payload_json", sa.Text(), nullable=False, server_default="{}"),
            sa.Column("status", sa.String(20), nullable=False,
                      server_default="pending", index=True),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"),
            sa.Column("run_after", sa.String(40), nullable=True),
            sa.Column("locked_at", sa.String(40), nullable=True),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("result_json", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            _school_id(),
        )
        op.create_index("ix_background_jobs_due", "background_jobs",
                        ["school_id", "status", "run_after"])

    if "backup_snapshots" not in tables:
        op.create_table(
            "backup_snapshots",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("filename", sa.String(255), nullable=False),
            sa.Column("payload_json", sa.Text(), nullable=False),
            sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("checksum_sha256", sa.String(64), nullable=True),
            sa.Column("table_counts_json", sa.Text(), nullable=False, server_default="{}"),
            sa.Column("total_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("trigger", sa.String(30), nullable=False,
                      server_default="scheduled"),
            sa.Column("created_at", sa.DateTime(), nullable=False, index=True),
            _school_id(),
        )
        op.create_index("ix_backup_snapshots_school_created",
                        "backup_snapshots", ["school_id", "created_at"])


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    for name in ("backup_snapshots", "background_jobs",
                 "payment_idempotency_keys"):
        if name in tables:
            op.drop_table(name)
