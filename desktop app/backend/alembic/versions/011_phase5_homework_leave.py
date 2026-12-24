"""Phase 5: homework diary + leave applications tables.

Idempotent: creates only missing tables (safe on create_all databases
and on production stamped at 010). All tables are tenant-scoped
(school_id FK to schools).

Revision ID: 011_phase5
Revises: 010_phase4c
"""
import sqlalchemy as sa
from alembic import op

revision = "011_phase5"
down_revision = "010_phase4c"
branch_labels = None
depends_on = None


def _tenant_cols():
    return [sa.Column("school_id", sa.Integer, sa.ForeignKey("schools.id"),
                      nullable=False, server_default="1", index=True)]


def _ts():
    return [sa.Column("created_at", sa.DateTime, nullable=False),
            sa.Column("updated_at", sa.DateTime, nullable=False)]


def upgrade():
    bind = op.get_bind()
    existing = set(sa.inspect(bind).get_table_names())

    if "homework_entries" not in existing:
        op.create_table(
            "homework_entries",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("class_name", sa.String(50), nullable=False, index=True),
            sa.Column("section", sa.String(20), index=True),
            sa.Column("subject", sa.String(100), nullable=False, index=True),
            sa.Column("title", sa.String(200)),
            sa.Column("description", sa.Text, nullable=False),
            sa.Column("homework_date", sa.String(20), nullable=False, index=True),
            sa.Column("due_date", sa.String(20)),
            sa.Column("is_published", sa.Boolean, nullable=False,
                      server_default=sa.true(), index=True),
            sa.Column("created_by_user_id", sa.Integer,
                      sa.ForeignKey("users.id", ondelete="SET NULL")),
            *_tenant_cols(), *_ts(),
        )
        op.create_index("ix_homework_class_date", "homework_entries",
                        ["class_name", "homework_date"])

    if "leave_applications" not in existing:
        op.create_table(
            "leave_applications",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("parent_account_id", sa.Integer,
                      sa.ForeignKey("parent_accounts.id", ondelete="CASCADE"),
                      nullable=False, index=True),
            sa.Column("student_id", sa.Integer,
                      sa.ForeignKey("students.id", ondelete="CASCADE"),
                      nullable=False, index=True),
            sa.Column("start_date", sa.String(20), nullable=False, index=True),
            sa.Column("end_date", sa.String(20), nullable=False),
            sa.Column("reason", sa.Text, nullable=False),
            sa.Column("status", sa.String(20), nullable=False,
                      server_default="Pending", index=True),
            sa.Column("admin_note", sa.Text),
            sa.Column("reviewed_by_user_id", sa.Integer,
                      sa.ForeignKey("users.id", ondelete="SET NULL")),
            sa.Column("reviewed_at", sa.DateTime),
            *_tenant_cols(), *_ts(),
        )
        op.create_index("ix_leave_student_status", "leave_applications",
                        ["student_id", "status"])
        op.create_index("ix_leave_parent_status", "leave_applications",
                        ["parent_account_id", "status"])


def downgrade():
    for table in ("leave_applications", "homework_entries"):
        op.drop_table(table)
