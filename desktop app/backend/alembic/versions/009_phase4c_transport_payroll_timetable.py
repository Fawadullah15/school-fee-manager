"""Phase 4C: transport, staff payroll, timetable tables.

Idempotent: creates only missing tables (safe on create_all databases).
All tables are tenant-scoped (school_id FK to schools).

Revision ID: 009_phase4c
Revises: 008_phase4b_attendance_exams
"""
import sqlalchemy as sa
from alembic import op

revision = "009_phase4c"
down_revision = "008_phase4b_attendance_exams"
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

    if "transport_vehicles" not in existing:
        op.create_table("transport_vehicles",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("registration_number", sa.String(30), nullable=False, index=True),
            sa.Column("vehicle_type", sa.String(50), nullable=False, server_default="Van"),
            sa.Column("capacity", sa.Integer, nullable=False, server_default="0"),
            sa.Column("driver_name", sa.String(120)), sa.Column("driver_phone", sa.String(30)),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true()),
            *_tenant_cols(), *_ts())
    if "transport_routes" not in existing:
        op.create_table("transport_routes",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String(120), nullable=False, index=True),
            sa.Column("start_point", sa.String(150)), sa.Column("end_point", sa.String(150)),
            sa.Column("stops", sa.Text),
            sa.Column("monthly_fee", sa.Float, nullable=False, server_default="0"),
            sa.Column("vehicle_id", sa.Integer, sa.ForeignKey("transport_vehicles.id", ondelete="SET NULL"), index=True),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true()),
            *_tenant_cols(), *_ts())
    if "student_transport_assignments" not in existing:
        op.create_table("student_transport_assignments",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("student_id", sa.Integer, sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("route_id", sa.Integer, sa.ForeignKey("transport_routes.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("pickup_stop", sa.String(150)),
            sa.Column("monthly_fee_override", sa.Float),
            sa.Column("effective_from", sa.Date, nullable=False),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true(), index=True),
            sa.UniqueConstraint("student_id", name="uq_student_transport"),
            *_tenant_cols(), *_ts())
    if "staff_members" not in existing:
        op.create_table("staff_members",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String(150), nullable=False, index=True),
            sa.Column("designation", sa.String(100), nullable=False, server_default="Teacher"),
            sa.Column("phone", sa.String(30)), sa.Column("email", sa.String(150)),
            sa.Column("joining_date", sa.Date),
            sa.Column("basic_salary", sa.Float, nullable=False, server_default="0"),
            sa.Column("allowances", sa.Float, nullable=False, server_default="0"),
            sa.Column("deductions", sa.Float, nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true(), index=True),
            *_tenant_cols(), *_ts())
    if "payroll_runs" not in existing:
        op.create_table("payroll_runs",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("payroll_year", sa.Integer, nullable=False, index=True),
            sa.Column("payroll_month", sa.Integer, nullable=False, index=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="Draft"),
            sa.Column("total_amount", sa.Float, nullable=False, server_default="0"),
            sa.Column("expense_id", sa.Integer, sa.ForeignKey("expenses.id", ondelete="SET NULL")),
            sa.Column("created_by", sa.Integer, sa.ForeignKey("users.id", ondelete="SET NULL")),
            sa.UniqueConstraint("school_id", "payroll_year", "payroll_month", name="uq_payroll_month"),
            *_tenant_cols(), *_ts())
    if "payslips" not in existing:
        op.create_table("payslips",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("payroll_run_id", sa.Integer, sa.ForeignKey("payroll_runs.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("staff_id", sa.Integer, sa.ForeignKey("staff_members.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("basic_salary", sa.Float, nullable=False, server_default="0"),
            sa.Column("allowances", sa.Float, nullable=False, server_default="0"),
            sa.Column("deductions", sa.Float, nullable=False, server_default="0"),
            sa.Column("bonus", sa.Float, nullable=False, server_default="0"),
            sa.Column("net_pay", sa.Float, nullable=False, server_default="0"),
            sa.Column("payment_method", sa.String(50), nullable=False, server_default="Cash"),
            sa.Column("is_paid", sa.Boolean, nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime, nullable=False),
            sa.UniqueConstraint("payroll_run_id", "staff_id", name="uq_payslip_staff_run"),
            *_tenant_cols())
    if "timetable_entries" not in existing:
        op.create_table("timetable_entries",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("class_name", sa.String(50), nullable=False, index=True),
            sa.Column("section", sa.String(20), nullable=False, server_default="A"),
            sa.Column("day_of_week", sa.String(10), nullable=False, index=True),
            sa.Column("period_number", sa.Integer, nullable=False),
            sa.Column("start_time", sa.String(10)), sa.Column("end_time", sa.String(10)),
            sa.Column("subject", sa.String(100), nullable=False),
            sa.Column("teacher_name", sa.String(150), index=True),
            sa.Column("room", sa.String(50)),
            sa.UniqueConstraint("school_id", "class_name", "section", "day_of_week",
                                "period_number", name="uq_timetable_slot"),
            *_tenant_cols(), *_ts())


def downgrade():
    for table in ("timetable_entries", "payslips", "payroll_runs", "staff_members",
                  "student_transport_assignments", "transport_routes", "transport_vehicles"):
        op.drop_table(table)
