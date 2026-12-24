"""Phase 4B: attendance + exams/results tables.

Idempotent: creates tables only if missing (create_all databases may
already have them). All tables tenant-scoped via school_id.

Revision ID: 008_phase4b_attendance_exams
Revises: 007_phase3_tenancy
"""
import sqlalchemy as sa
from alembic import op

revision = "008_phase4b_attendance_exams"
down_revision = "007_phase3_tenancy"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())

    if "attendance_records" not in tables:
        op.create_table(
            "attendance_records",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("student_id", sa.Integer(),
                      sa.ForeignKey("students.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("class_name", sa.String(50), nullable=False),
            sa.Column("section", sa.String(20), nullable=True),
            sa.Column("attendance_date", sa.String(20), nullable=False),
            sa.Column("status", sa.String(20), nullable=False,
                      server_default="Present"),
            sa.Column("remarks", sa.Text(), nullable=True),
            sa.Column("marked_by", sa.String(100), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("student_id", "attendance_date",
                                name="uq_attendance_student_date"),
        )
        op.create_index("ix_attendance_class_date", "attendance_records",
                        ["class_name", "attendance_date"])
        op.create_index("ix_attendance_records_school_id",
                        "attendance_records", ["school_id"])

    if "exam_terms" not in tables:
        op.create_table(
            "exam_terms",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("academic_year", sa.String(30), nullable=True),
            sa.Column("start_date", sa.String(20), nullable=True),
            sa.Column("end_date", sa.String(20), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False,
                      server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_exam_terms_school_id", "exam_terms", ["school_id"])

    if "exam_subjects" not in tables:
        op.create_table(
            "exam_subjects",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("exam_term_id", sa.Integer(),
                      sa.ForeignKey("exam_terms.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("class_name", sa.String(50), nullable=False),
            sa.Column("section", sa.String(20), nullable=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("total_marks", sa.Float(), nullable=False, server_default="100"),
            sa.Column("pass_marks", sa.Float(), nullable=False, server_default="40"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_exam_subject_term_class", "exam_subjects",
                        ["exam_term_id", "class_name"])
        op.create_index("ix_exam_subjects_school_id", "exam_subjects",
                        ["school_id"])

    if "exam_marks" not in tables:
        op.create_table(
            "exam_marks",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("school_id", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("exam_subject_id", sa.Integer(),
                      sa.ForeignKey("exam_subjects.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("student_id", sa.Integer(),
                      sa.ForeignKey("students.id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("marks_obtained", sa.Float(), nullable=True),
            sa.Column("is_absent", sa.Boolean(), nullable=False,
                      server_default=sa.false()),
            sa.Column("remarks", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("exam_subject_id", "student_id",
                                name="uq_exam_mark_subject_student"),
        )
        op.create_index("ix_exam_marks_school_id", "exam_marks", ["school_id"])


def downgrade() -> None:
    for table in ("exam_marks", "exam_subjects", "exam_terms",
                  "attendance_records"):
        op.drop_table(table)
