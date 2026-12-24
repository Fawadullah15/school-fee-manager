"""
Voucher Customization Template Model

Persistent database model for customizable voucher templates.
Designed to be extensible for layout configurations, paper sizes,
field ordering, visibility, styling, and school branding preferences.
"""

from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    Text,
    JSON,
)
from backend.app.db.session import Base, TenantMixin


class VoucherTemplate(TenantMixin, Base):
    __tablename__ = "voucher_templates"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(100), nullable=False, index=True)
    template_type = Column(String(50), default="FEE_VOUCHER", nullable=False, index=True)  # FEE_VOUCHER, PAYMENT_RECEIPT
    is_default = Column(Boolean, default=False, nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    school_identifier = Column(String(100), default="default", nullable=False, index=True)

    # ── Paper Dimensions & Page Layout (in mm) ──
    paper_size = Column(String(20), default="A4", nullable=False)  # A4, A5, Letter, Legal, Custom
    orientation = Column(String(20), default="portrait", nullable=False)  # portrait, landscape
    custom_paper_width_mm = Column(Float, nullable=True)
    custom_paper_height_mm = Column(Float, nullable=True)

    # ── Page Margins (in mm) ──
    margin_top_mm = Column(Float, default=10.0, nullable=False)
    margin_bottom_mm = Column(Float, default=10.0, nullable=False)
    margin_left_mm = Column(Float, default=10.0, nullable=False)
    margin_right_mm = Column(Float, default=10.0, nullable=False)

    # ── Individual Voucher Layout & Grid (in mm) ──
    voucher_width_mm = Column(Float, default=190.0, nullable=False)
    voucher_height_mm = Column(Float, default=277.0, nullable=False)
    gap_horizontal_mm = Column(Float, default=5.0, nullable=False)
    gap_vertical_mm = Column(Float, default=5.0, nullable=False)
    vouchers_per_page = Column(Integer, default=1, nullable=False)

    # ── Styling & Typography Configuration (JSON) ──
    # Contains font_family, font sizes, colors, border styles, header/footer display toggles
    styling_config = Column(JSON, nullable=False, default=dict)

    # ── Field Visibility & Display Ordering Configuration (JSON) ──
    # Contains list of field definitions: [{field_id, label, is_visible, display_order, category}]
    fields_config = Column(JSON, nullable=False, default=list)

    # ── Header & Footer Text Overrides ──
    header_text = Column(String(255), nullable=True)
    footer_text = Column(Text, nullable=True)
    custom_notes = Column(Text, nullable=True)

    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

    def __repr__(self):
        return f"<VoucherTemplate id={self.id} name='{self.name}' is_default={self.is_default}>"

