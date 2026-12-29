"""
Pydantic Schemas for Voucher Customization Templates
"""

import json
from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field, field_validator


# Standard paper size dimensions in millimeters (width x height in portrait)
PAPER_DIMENSIONS_MM: Dict[str, tuple[float, float]] = {
    "A4": (210.0, 297.0),
    "A5": (148.0, 210.0),
    "Letter": (215.9, 279.4),
    "Legal": (215.9, 355.6),
}


class FieldConfigItem(BaseModel):
    field_id: str = Field(..., description="Unique field identifier, e.g. student_name, total_payable")
    label: str = Field(..., description="Display label for the field")
    is_visible: bool = Field(True, description="Whether this field is displayed on the voucher")
    display_order: int = Field(0, description="Display sort order sequence")
    category: str = Field("general", description="Field category: student, fee, school, or general")


class StylingConfig(BaseModel):
    font_family: str = Field("Helvetica", description="Primary font family")
    font_size_base: float = Field(9.0, ge=6.0, le=24.0, description="Base text font size (pt)")
    title_font_size: float = Field(16.0, ge=8.0, le=36.0, description="School title font size (pt)")
    header_font_size: float = Field(12.0, ge=8.0, le=28.0, description="Document header font size (pt)")
    table_font_size: float = Field(8.5, ge=6.0, le=20.0, description="Fee table font size (pt)")
    primary_color: str = Field("#0F172A", description="Primary text color hex")
    accent_color: str = Field("#0284C7", description="Accent brand color hex")
    border_style: str = Field("solid", description="Border line style: solid, dashed, none")
    border_width_pt: float = Field(1.0, ge=0.0, le=10.0, description="Border line width (pt)")
    border_color: str = Field("#CBD5E1", description="Border color hex")
    show_student_box: bool = Field(True, description="Display student details container box")
    show_signature_section: bool = Field(True, description="Display cashier/parent signature section")
    show_footer_notice: bool = Field(True, description="Display footer notice / policy text")


class LayoutFitRequest(BaseModel):
    paper_size: str = Field("A4", description="A4, A5, Letter, Legal, Custom")
    orientation: str = Field("portrait", description="portrait, landscape")
    custom_paper_width_mm: Optional[float] = Field(None, ge=50.0, le=1000.0)
    custom_paper_height_mm: Optional[float] = Field(None, ge=50.0, le=1000.0)
    margin_top_mm: float = Field(10.0, ge=0.0, le=100.0)
    margin_bottom_mm: float = Field(10.0, ge=0.0, le=100.0)
    margin_left_mm: float = Field(10.0, ge=0.0, le=100.0)
    margin_right_mm: float = Field(10.0, ge=0.0, le=100.0)
    voucher_width_mm: float = Field(190.0, ge=20.0, le=1000.0)
    voucher_height_mm: float = Field(277.0, ge=20.0, le=1000.0)
    gap_horizontal_mm: float = Field(5.0, ge=0.0, le=100.0)
    gap_vertical_mm: float = Field(5.0, ge=0.0, le=100.0)
    vouchers_per_page: int = Field(1, ge=0, le=12, description="Target vouchers per page (0 = auto)")


class LayoutFitResponse(BaseModel):
    fits: bool
    paper_width_mm: float
    paper_height_mm: float
    printable_width_mm: float
    printable_height_mm: float
    required_width_mm: float
    required_height_mm: float
    suggested_columns: int
    suggested_rows: int
    max_possible_vouchers: int
    scale_factor: float = 1.0
    scaled_voucher_width_mm: Optional[float] = None
    scaled_voucher_height_mm: Optional[float] = None
    warnings: List[str] = Field(default_factory=list)


class VoucherTemplateBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, description="Template name")
    template_type: str = Field("FEE_VOUCHER", description="Template category: FEE_VOUCHER, PAYMENT_RECEIPT")
    is_default: bool = Field(False, description="Whether this is the default active template")
    is_active: bool = Field(True, description="Whether this template is enabled")
    school_identifier: str = Field("default", max_length=100)

    paper_size: str = Field("A4", description="A4, A5, Letter, Legal, Custom")
    orientation: str = Field("portrait", description="portrait, landscape")
    custom_paper_width_mm: Optional[float] = Field(None, ge=50.0, le=1000.0)
    custom_paper_height_mm: Optional[float] = Field(None, ge=50.0, le=1000.0)

    margin_top_mm: float = Field(10.0, ge=0.0, le=100.0)
    margin_bottom_mm: float = Field(10.0, ge=0.0, le=100.0)
    margin_left_mm: float = Field(10.0, ge=0.0, le=100.0)
    margin_right_mm: float = Field(10.0, ge=0.0, le=100.0)

    voucher_width_mm: float = Field(190.0, ge=20.0, le=1000.0)
    voucher_height_mm: float = Field(277.0, ge=20.0, le=1000.0)
    gap_horizontal_mm: float = Field(5.0, ge=0.0, le=100.0)
    gap_vertical_mm: float = Field(5.0, ge=0.0, le=100.0)
    vouchers_per_page: int = Field(1, ge=1, le=12)

    styling_config: Dict[str, Any] = Field(default_factory=dict)
    fields_config: List[FieldConfigItem] = Field(default_factory=list)

    header_text: Optional[str] = Field(None, max_length=255)
    footer_text: Optional[str] = None
    custom_notes: Optional[str] = None


    @field_validator("fields_config", "styling_config", mode="before")
    @classmethod
    def parse_json_columns(cls, v):
        # Restored/legacy rows may store JSON columns as JSON strings
        # (SQLite JSON affinity); parse instead of 500ing the response.
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (ValueError, TypeError):
                return [] if v.strip().startswith("[") else {}
        return v

    @field_validator("template_type")
    @classmethod
    def validate_template_type(cls, v: str) -> str:
        valid_types = {"FEE_VOUCHER", "PAYMENT_RECEIPT"}
        upper_v = v.upper() if v else "FEE_VOUCHER"
        if upper_v not in valid_types:
            raise ValueError(f"Invalid template_type '{v}'. Must be 'FEE_VOUCHER' or 'PAYMENT_RECEIPT'")
        return upper_v

    @field_validator("paper_size")
    @classmethod
    def validate_paper_size(cls, v: str) -> str:
        valid_sizes = {"A4", "A5", "Letter", "Legal", "Custom"}
        if v not in valid_sizes:
            raise ValueError(f"Invalid paper size '{v}'. Must be one of: {', '.join(sorted(valid_sizes))}")
        return v

    @field_validator("orientation")
    @classmethod
    def validate_orientation(cls, v: str) -> str:
        valid = {"portrait", "landscape"}
        if v.lower() not in valid:
            raise ValueError(f"Invalid orientation '{v}'. Must be 'portrait' or 'landscape'")
        return v.lower()


class VoucherTemplateCreate(VoucherTemplateBase):
    pass


class VoucherTemplateUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    template_type: Optional[str] = None
    is_default: Optional[bool] = None
    is_active: Optional[bool] = None
    school_identifier: Optional[str] = None

    paper_size: Optional[str] = None
    orientation: Optional[str] = None
    custom_paper_width_mm: Optional[float] = None
    custom_paper_height_mm: Optional[float] = None

    margin_top_mm: Optional[float] = None
    margin_bottom_mm: Optional[float] = None
    margin_left_mm: Optional[float] = None
    margin_right_mm: Optional[float] = None

    voucher_width_mm: Optional[float] = None
    voucher_height_mm: Optional[float] = None
    gap_horizontal_mm: Optional[float] = None
    gap_vertical_mm: Optional[float] = None
    vouchers_per_page: Optional[int] = None

    styling_config: Optional[Dict[str, Any]] = None
    fields_config: Optional[List[FieldConfigItem]] = None

    header_text: Optional[str] = None
    footer_text: Optional[str] = None
    custom_notes: Optional[str] = None

    @field_validator("fields_config", "styling_config", mode="before")
    @classmethod
    def parse_json_columns(cls, v):
        # Restored/legacy rows may store JSON columns as JSON strings
        # (SQLite JSON affinity); parse instead of 500ing the response.
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (ValueError, TypeError):
                return [] if v.strip().startswith("[") else {}
        return v


class VoucherTemplateResponse(VoucherTemplateBase):
    id: int
    template_type: str = "FEE_VOUCHER"
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class VoucherTemplateListResponse(BaseModel):
    items: List[VoucherTemplateResponse]
    total: int


class CustomVoucherPDFRequest(BaseModel):
    template_id: Optional[int] = None
    student_id: Optional[int] = None
    student_ids: Optional[List[int]] = None
    class_name: Optional[str] = None
    section: Optional[str] = None
    billing_month: Optional[str] = None
    is_sample_preview: bool = False
    lang: str = "en"  # PDF labels: en|ur, invalid -> en
    template_override: Optional[Dict[str, Any]] = None


class CustomVoucherPDFResponse(BaseModel):
    success: bool
    file_id: str
    filename: str
    download_url: str
    pages_count: int
    vouchers_per_page: int
    total_vouchers: int
    paper_size: str
    orientation: str

