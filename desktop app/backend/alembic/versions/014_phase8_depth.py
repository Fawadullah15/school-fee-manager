"""Phase 8 depth tables. Idempotent.
Revision ID: 014_phase8
Revises: 013_phase7
"""
from alembic import op
import sqlalchemy as sa
revision="014_phase8";down_revision="013_phase7";branch_labels=None;depends_on=None
TABLES=['homework_submissions', 'staff_birthdays', 'app_notifications', 'notification_reads', 'push_subscriptions', 'academic_sessions', 'holidays', 'student_categories', 'student_category_members', 'student_groups', 'student_group_members', 'student_documents', 'subject_chapters', 'chapter_topics', 'departments', 'job_letters', 'date_sheet_entries', 'challan_settings', 'reminder_rules', 'reminder_logs']
def upgrade():
    from backend.app.db.base import Base
    bind=op.get_bind();existing=set(sa.inspect(bind).get_table_names())
    for name in TABLES:
        table=Base.metadata.tables.get(name)
        if table is not None and name not in existing: table.create(bind=bind,checkfirst=True)
def downgrade():
    bind=op.get_bind();existing=set(sa.inspect(bind).get_table_names())
    for name in reversed(TABLES):
        if name in existing: op.drop_table(name)
