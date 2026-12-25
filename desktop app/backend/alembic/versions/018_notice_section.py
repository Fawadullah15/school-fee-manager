"""Notice section: teacher section notices stay in their section.

Additive nullable column, inspect-first/idempotent like earlier
migrations. Existing notices keep section NULL = whole class/school,
so no existing visibility changes. SQLite + Postgres.

Revision ID: 018_notice_section
Revises: 017_role_separation
"""
from alembic import op
import sqlalchemy as sa

revision = "018_notice_section"
down_revision = "017_role_separation"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    if "notices" not in set(sa.inspect(bind).get_table_names()):
        return
    cols = {c["name"] for c in sa.inspect(bind).get_columns("notices")}
    if "section" not in cols:
        op.add_column("notices", sa.Column("section", sa.String(20),
                                           nullable=True))
        op.create_index("ix_notices_section", "notices", ["section"])


def downgrade():
    bind = op.get_bind()
    if "notices" not in set(sa.inspect(bind).get_table_names()):
        return
    cols = {c["name"] for c in sa.inspect(bind).get_columns("notices")}
    if "section" in cols:
        op.drop_index("ix_notices_section", table_name="notices")
        op.drop_column("notices", "section")
