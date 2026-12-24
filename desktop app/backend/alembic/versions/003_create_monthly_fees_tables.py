"""create monthly fees, items, and batches tables

Revision ID: 003_monthly_fees
Revises: 002_fee_structures
Create Date: 2026-08-16 10:28:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '003_monthly_fees'
down_revision = '002_fee_structures'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Create fee_generation_batches table
    op.create_table(
        'fee_generation_batches',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('billing_year', sa.Integer(), nullable=False),
        sa.Column('billing_month', sa.Integer(), nullable=False),
        sa.Column('billing_period', sa.String(length=50), nullable=False),
        sa.Column('target_class', sa.String(length=50), nullable=False, server_default='All'),
        sa.Column('students_eligible', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('fees_generated', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('already_existed', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('exceptions_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('total_current_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('total_arrears_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('total_due_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('status', sa.String(length=30), nullable=False, server_default='Completed'),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_fee_generation_batches_id'), 'fee_generation_batches', ['id'], unique=False)
    op.create_index(op.f('ix_fee_generation_batches_billing_year'), 'fee_generation_batches', ['billing_year'], unique=False)
    op.create_index(op.f('ix_fee_generation_batches_billing_month'), 'fee_generation_batches', ['billing_month'], unique=False)

    # 2. Create monthly_fees table
    op.create_table(
        'monthly_fees',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('student_id', sa.Integer(), nullable=False),
        sa.Column('billing_year', sa.Integer(), nullable=False),
        sa.Column('billing_month', sa.Integer(), nullable=False),
        sa.Column('billing_period', sa.String(length=50), nullable=False),
        sa.Column('class_name', sa.String(length=50), nullable=False),
        sa.Column('due_date', sa.String(length=20), nullable=True),
        sa.Column('current_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('previous_arrears', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('total_due', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('paid_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('status', sa.String(length=30), nullable=False, server_default='Unpaid'),
        sa.Column('batch_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['batch_id'], ['fee_generation_batches.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['student_id'], ['students.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('student_id', 'billing_year', 'billing_month', name='uq_student_billing_month'),
    )
    op.create_index(op.f('ix_monthly_fees_id'), 'monthly_fees', ['id'], unique=False)
    op.create_index(op.f('ix_monthly_fees_student_id'), 'monthly_fees', ['student_id'], unique=False)
    op.create_index(op.f('ix_monthly_fees_billing_year'), 'monthly_fees', ['billing_year'], unique=False)
    op.create_index(op.f('ix_monthly_fees_billing_month'), 'monthly_fees', ['billing_month'], unique=False)
    op.create_index(op.f('ix_monthly_fees_billing_period'), 'monthly_fees', ['billing_period'], unique=False)
    op.create_index(op.f('ix_monthly_fees_status'), 'monthly_fees', ['status'], unique=False)
    op.create_index(op.f('ix_monthly_fees_batch_id'), 'monthly_fees', ['batch_id'], unique=False)

    # 3. Create monthly_fee_items table
    op.create_table(
        'monthly_fee_items',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('monthly_fee_id', sa.Integer(), nullable=False),
        sa.Column('fee_head_id', sa.Integer(), nullable=False),
        sa.Column('head_name', sa.String(length=100), nullable=False),
        sa.Column('fee_type', sa.String(length=30), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('concession_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('final_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['fee_head_id'], ['fee_heads.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['monthly_fee_id'], ['monthly_fees.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_monthly_fee_items_id'), 'monthly_fee_items', ['id'], unique=False)
    op.create_index(op.f('ix_monthly_fee_items_monthly_fee_id'), 'monthly_fee_items', ['monthly_fee_id'], unique=False)
    op.create_index(op.f('ix_monthly_fee_items_fee_head_id'), 'monthly_fee_items', ['fee_head_id'], unique=False)


def downgrade() -> None:
    op.drop_table('monthly_fee_items')
    op.drop_table('monthly_fees')
    op.drop_table('fee_generation_batches')
