"""Whole-site theme tokens + Mono Pastel defaults.

Adds theme_settings.tokens_json (extended Appearance & Theme tokens)
and resets rows still carrying the old blue/teal/amber factory
defaults to the Mono Pastel reference design. Customised rows
(any colour changed from the old defaults) are left untouched.

Revision ID: 015_theme_tokens
Revises: 014_phase8
"""
from alembic import op
import sqlalchemy as sa

revision = "015_theme_tokens"
down_revision = "014_phase8"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "theme_settings" not in insp.get_table_names():
        return
    cols = {c["name"] for c in insp.get_columns("theme_settings")}
    if "tokens_json" not in cols:
        with op.batch_alter_table("theme_settings") as batch:
            batch.add_column(sa.Column(
                "tokens_json", sa.Text(), nullable=False,
                server_default="{}"))
    # Old factory defaults -> Mono Pastel (only untouched rows).
    bind.execute(sa.text(
        "UPDATE theme_settings SET primary_color='#101114',"
        " secondary_color='#eef0f3', accent_color='#93c5fd',"
        " background_color='#f6f7f9', text_color='#141519'"
        " WHERE lower(primary_color)='#1d4ed8'"
        " AND lower(secondary_color)='#0f766e'"
        " AND lower(accent_color)='#f59e0b'"))


def downgrade():
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "theme_settings" not in insp.get_table_names():
        return
    cols = {c["name"] for c in insp.get_columns("theme_settings")}
    if "tokens_json" in cols:
        with op.batch_alter_table("theme_settings") as batch:
            batch.drop_column("tokens_json")
