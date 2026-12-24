"""Phase 6 operations tables (certificates/cards, academics, library/inventory).
Idempotent create-missing from model metadata.
Revision ID: 012_phase6
Revises: 011_phase5
"""
from alembic import op
import sqlalchemy as sa

revision = "012_phase6"
down_revision = "011_phase5"
branch_labels = None
depends_on = None

TABLES = [
    "certificate_templates", "issued_certificates", "id_card_profiles", "admit_cards",
    "study_material_entries", "staff_attendance_records", "student_qr_codes",
    "exam_seat_plans", "exam_seat_assignments", "exam_attendance_records",
    "library_books", "library_members", "library_issues",
    "inventory_categories", "inventory_suppliers", "inventory_items", "inventory_movements",
]

def upgrade():
    from backend.app.db.base import Base
    bind = op.get_bind()
    existing = set(sa.inspect(bind).get_table_names())
    for name in TABLES:
        table = Base.metadata.tables.get(name)
        if table is not None and name not in existing:
            table.create(bind=bind, checkfirst=True)

def downgrade():
    bind = op.get_bind()
    existing = set(sa.inspect(bind).get_table_names())
    for name in reversed(TABLES):
        if name in existing:
            op.drop_table(name)
