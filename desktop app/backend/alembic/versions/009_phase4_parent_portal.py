"""Phase 4: parent portal + notices.

Creates ``parent_accounts``, ``parent_student_links`` and ``notices``
(all school-scoped via school_id). Idempotent: checks the live schema
first, safe on create_all databases and restored backups. No existing
data is touched.

Revision ID: 009_phase4_parent_portal
Revises: 008_phase4b_attendance_exams
"""
import sqlalchemy as sa
from alembic import op

revision = "009_phase4_parent_portal"
down_revision = "008_phase4b_attendance_exams"
branch_labels = None
depends_on = None


def _tables(inspector):
    return set(inspector.get_table_names())


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = _tables(inspector)

    if "parent_accounts" not in existing:
        op.create_table(
            "parent_accounts",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(),
                      sa.ForeignKey("schools.id"), nullable=False,
                      server_default="1"),
            sa.Column("name", sa.String(150), nullable=False),
            sa.Column("phone", sa.String(30), nullable=False),
            sa.Column("pin_hash", sa.String(255), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False,
                      server_default=sa.true()),
            sa.Column("failed_attempts", sa.Integer(), nullable=False,
                      server_default="0"),
            sa.Column("locked_until", sa.DateTime(), nullable=True),
            sa.Column("last_login_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("school_id", "phone",
                                name="uq_parent_school_phone"),
        )
        op.create_index("ix_parent_accounts_school_id", "parent_accounts",
                        ["school_id"])
        op.create_index("ix_parent_accounts_phone", "parent_accounts",
                        ["phone"])

    if "parent_student_links" not in existing:
        op.create_table(
            "parent_student_links",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(),
                      sa.ForeignKey("schools.id"), nullable=False,
                      server_default="1"),
            sa.Column("parent_account_id", sa.Integer(),
                      sa.ForeignKey("parent_accounts.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("student_id", sa.Integer(),
                      sa.ForeignKey("students.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("relationship", sa.String(50), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("parent_account_id", "student_id",
                                name="uq_parent_student_link"),
        )
        op.create_index("ix_parent_student_links_school_id",
                        "parent_student_links", ["school_id"])
        op.create_index("ix_parent_student_links_parent_account_id",
                        "parent_student_links", ["parent_account_id"])
        op.create_index("ix_parent_student_links_student_id",
                        "parent_student_links", ["student_id"])

    if "notices" not in existing:
        op.create_table(
            "notices",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(),
                      sa.ForeignKey("schools.id"), nullable=False,
                      server_default="1"),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("audience", sa.String(20), nullable=False,
                      server_default="school"),
            sa.Column("class_name", sa.String(50), nullable=True),
            sa.Column("is_published", sa.Boolean(), nullable=False,
                      server_default=sa.true()),
            sa.Column("published_at", sa.DateTime(), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=True),
            sa.Column("created_by_user_id", sa.Integer(),
                      sa.ForeignKey("users.id", ondelete="SET NULL"),
                      nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_notices_school_id", "notices", ["school_id"])


def downgrade() -> None:
    bind = op.get_bind()
    existing = _tables(sa.inspect(bind))
    for table in ("notices", "parent_student_links", "parent_accounts"):
        if table in existing:
            op.drop_table(table)
