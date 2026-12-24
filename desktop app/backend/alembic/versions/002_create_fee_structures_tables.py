"""create fee heads, fee structures, items, and concessions tables

Revision ID: 002_fee_structures
Revises: 001_students
Create Date: 2026-08-16 09:03:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '002_fee_structures'
down_revision = '001_students'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Create fee_heads table
    op.create_table(
        'fee_heads',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('fee_type', sa.String(length=30), nullable=False, server_default='Recurring'),
        sa.Column('default_amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_fee_heads_id'), 'fee_heads', ['id'], unique=False)
    op.create_index(op.f('ix_fee_heads_name'), 'fee_heads', ['name'], unique=True)
    op.create_index(op.f('ix_fee_heads_fee_type'), 'fee_heads', ['fee_type'], unique=False)
    op.create_index(op.f('ix_fee_heads_is_active'), 'fee_heads', ['is_active'], unique=False)

    # 2. Create fee_structures table
    op.create_table(
        'fee_structures',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('class_name', sa.String(length=50), nullable=False),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('effective_from', sa.String(length=20), nullable=False),
        sa.Column('effective_to', sa.String(length=20), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_fee_structures_id'), 'fee_structures', ['id'], unique=False)
    op.create_index(op.f('ix_fee_structures_class_name'), 'fee_structures', ['class_name'], unique=False)
    op.create_index(op.f('ix_fee_structures_is_active'), 'fee_structures', ['is_active'], unique=False)

    # 3. Create fee_structure_items table
    op.create_table(
        'fee_structure_items',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('fee_structure_id', sa.Integer(), nullable=False),
        sa.Column('fee_head_id', sa.Integer(), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['fee_head_id'], ['fee_heads.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['fee_structure_id'], ['fee_structures.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_fee_structure_items_id'), 'fee_structure_items', ['id'], unique=False)
    op.create_index(op.f('ix_fee_structure_items_fee_structure_id'), 'fee_structure_items', ['fee_structure_id'], unique=False)
    op.create_index(op.f('ix_fee_structure_items_fee_head_id'), 'fee_structure_items', ['fee_head_id'], unique=False)

    # 4. Create student_concessions table
    op.create_table(
        'student_concessions',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('student_id', sa.Integer(), nullable=False),
        sa.Column('fee_head_id', sa.Integer(), nullable=False),
        sa.Column('concession_type', sa.String(length=20), nullable=False, server_default='Percentage'),
        sa.Column('value', sa.Float(), nullable=False),
        sa.Column('effective_from', sa.String(length=20), nullable=False),
        sa.Column('effective_to', sa.String(length=20), nullable=True),
        sa.Column('reason', sa.Text(), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['fee_head_id'], ['fee_heads.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['student_id'], ['students.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_student_concessions_id'), 'student_concessions', ['id'], unique=False)
    op.create_index(op.f('ix_student_concessions_student_id'), 'student_concessions', ['student_id'], unique=False)
    op.create_index(op.f('ix_student_concessions_fee_head_id'), 'student_concessions', ['fee_head_id'], unique=False)
    op.create_index(op.f('ix_student_concessions_is_active'), 'student_concessions', ['is_active'], unique=False)


def downgrade() -> None:
    op.drop_table('student_concessions')
    op.drop_table('fee_structure_items')
    op.drop_table('fee_structures')
    op.drop_table('fee_heads')
