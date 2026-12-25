"""Phase 7 platform tables. Idempotent create-missing.
Revision ID: 013_phase7
Revises: 012_phase6
"""
from alembic import op
import sqlalchemy as sa
revision = "013_phase7"
down_revision = "012_phase6"
branch_labels = None
depends_on = None
TABLES = ['teacher_accounts', 'student_accounts', 'teacher_class_assignments', 'custom_roles', 'user_custom_roles', 'login_attempt_logs', 'ip_filter_settings', 'ip_access_rules', 'theme_settings', 'report_layout_settings', 'module_toggles', 'website_profiles', 'website_sections', 'custom_field_definitions', 'custom_field_values', 'admission_applications', 'enquiries', 'enquiry_follow_ups', 'timetable_generation_runs', 'behaviour_records', 'question_bank_items', 'generated_papers', 'online_exams', 'online_exam_attempts', 'chart_accounts', 'journal_entries', 'journal_lines', 'email_templates', 'email_queue', 'chat_channels', 'chat_messages', 'front_office_logs', 'store_products', 'store_sales', 'store_sale_items', 'hostel_dorms', 'hostel_rooms', 'hostel_allocations', 'report_definitions', 'backup_schedules', 'api_keys', 'help_articles']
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
