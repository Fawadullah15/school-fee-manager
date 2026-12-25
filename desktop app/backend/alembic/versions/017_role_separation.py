"""Role separation: notice read receipts + parent-office chat.

Additive only, inspect-first/idempotent like earlier migrations, so
create_all-fresh and upgraded databases converge. Works on SQLite and
Postgres (Neon). No existing table is altered.

Revision ID: 017_role_separation
Revises: 016_idempotency
"""
from alembic import op
import sqlalchemy as sa

revision = "017_role_separation"
down_revision = "016_idempotency"
branch_labels = None
depends_on = None


def _school_id():
    return sa.Column(
        "school_id", sa.Integer(), sa.ForeignKey("schools.id"),
        nullable=False, server_default="1", index=True)


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())

    if "notice_reads" not in tables:
        op.create_table(
            "notice_reads",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("notice_id", sa.Integer(),
                      sa.ForeignKey("notices.id", ondelete="CASCADE"),
                      nullable=False, index=True),
            sa.Column("reader_type", sa.String(20), nullable=False, index=True),
            sa.Column("reader_id", sa.Integer(), nullable=False, index=True),
            sa.Column("read_at", sa.DateTime(), nullable=False),
            _school_id(),
            sa.UniqueConstraint("notice_id", "reader_type", "reader_id",
                                name="uq_notice_read_once"),
        )
        op.create_index("ix_notice_read_reader", "notice_reads",
                        ["reader_type", "reader_id"])

    if "office_chat_threads" not in tables:
        op.create_table(
            "office_chat_threads",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("parent_account_id", sa.Integer(),
                      sa.ForeignKey("parent_accounts.id", ondelete="CASCADE"),
                      nullable=False, index=True),
            sa.Column("student_id", sa.Integer(),
                      sa.ForeignKey("students.id", ondelete="SET NULL"),
                      nullable=True, index=True),
            sa.Column("subject", sa.String(200), nullable=True),
            sa.Column("status", sa.String(20), nullable=False,
                      server_default="open", index=True),
            sa.Column("last_message_at", sa.DateTime(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            _school_id(),
        )
        op.create_index("ix_office_chat_parent", "office_chat_threads",
                        ["parent_account_id", "status"])
        op.create_index("ix_office_chat_school_status", "office_chat_threads",
                        ["school_id", "status"])

    if "office_chat_messages" not in tables:
        op.create_table(
            "office_chat_messages",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("thread_id", sa.Integer(),
                      sa.ForeignKey("office_chat_threads.id",
                                    ondelete="CASCADE"),
                      nullable=False, index=True),
            sa.Column("sender_type", sa.String(20), nullable=False, index=True),
            sa.Column("sender_id", sa.Integer(), nullable=False, index=True),
            sa.Column("sender_name", sa.String(200), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("read_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            _school_id(),
        )
        op.create_index("ix_office_chat_msg_thread", "office_chat_messages",
                        ["thread_id", "id"])


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    for table in ("office_chat_messages", "office_chat_threads",
                  "notice_reads"):
        if table in tables:
            op.drop_table(table)
