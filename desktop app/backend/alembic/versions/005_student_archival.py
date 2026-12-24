"""add student archival columns (archive_reason, archived_at)

Revision ID: 005_student_archival
Revises: 004_payments
Create Date: 2026-08-18 08:00:00.000000

Adds two nullable columns to the students table to support the
Graduated / Left School archival workflow:

  - archive_reason  VARCHAR(20)  NULL  — "Graduated" | "LeftSchool"
  - archived_at     DATETIME     NULL  — timestamp of archival action

The existing `status` column (String(20)) is preserved and gains a
third allowed value: "Archived".  Existing "Active" / "Inactive" rows
are not touched.
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '005_student_archival'
down_revision = '004_payments'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add archive_reason column — stores "Graduated" or "LeftSchool"
    op.add_column(
        'students',
        sa.Column('archive_reason', sa.String(length=20), nullable=True),
    )

    # Add archived_at column — timestamp when student was archived
    op.add_column(
        'students',
        sa.Column('archived_at', sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column('students', 'archived_at')
    op.drop_column('students', 'archive_reason')
