"""
Voucher Customization Template Service

Manages customizable voucher templates, paper layout calculations,
default template generation, field configurations, and school-specific styling.
"""

import json
import math
import logging
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from backend.app.models.voucher_template import VoucherTemplate
from backend.app.schemas.voucher_template import (
    VoucherTemplateCreate,
    VoucherTemplateUpdate,
    LayoutFitRequest,
    LayoutFitResponse,
    PAPER_DIMENSIONS_MM,
)
from backend.app.core.errors import AppException
from backend.app.services.audit_service import audit_service

logger = logging.getLogger(__name__)


QUANTUMAI_FOOTER_TEXT = "Powered by QuantumAi | +92 314 1976210"

def _as_dict(value):
    """Restored/legacy rows may store JSON columns as strings or lists;
    dict(value) on those raises ValueError (the voucher-customization 500)."""
    if isinstance(value, dict):
        return dict(value)
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except (ValueError, TypeError):
            return {}
        return dict(parsed) if isinstance(parsed, dict) else {}
    return {}


def _as_float(value, default):
    try:
        return float(value)
    except (TypeError, ValueError):
        return float(default)



class VoucherTemplateService:
    @staticmethod
    def get_default_fields_config(template_type: str = "FEE_VOUCHER") -> List[Dict[str, Any]]:
        """
        Returns the standard default list of customizable fields
        mirroring the institutional fee voucher or payment receipt data model.
        """
        t_type = (template_type or "FEE_VOUCHER").upper()
        if t_type == "PAYMENT_RECEIPT":
            return [
                # School Branding Fields
                {"field_id": "school_logo", "label": "School Logo", "is_visible": True, "display_order": 1, "category": "school"},
                {"field_id": "school_name", "label": "School Name", "is_visible": True, "display_order": 2, "category": "school"},
                {"field_id": "school_address", "label": "Campus Address", "is_visible": True, "display_order": 3, "category": "school"},
                {"field_id": "school_phone", "label": "Contact Phone", "is_visible": True, "display_order": 4, "category": "school"},
                {"field_id": "school_email", "label": "Email Address", "is_visible": False, "display_order": 5, "category": "school"},

                # Payment & Receipt Meta
                {"field_id": "receipt_title", "label": "Receipt Title", "is_visible": True, "display_order": 6, "category": "other"},
                {"field_id": "receipt_number", "label": "Receipt Number", "is_visible": True, "display_order": 7, "category": "other"},
                {"field_id": "payment_date", "label": "Payment Date", "is_visible": True, "display_order": 8, "category": "other"},
                {"field_id": "payment_time", "label": "Payment Time", "is_visible": False, "display_order": 9, "category": "other"},
                {"field_id": "payment_method", "label": "Payment Method", "is_visible": True, "display_order": 10, "category": "other"},

                # Student Information Fields
                {"field_id": "student_name", "label": "Student Name", "is_visible": True, "display_order": 11, "category": "student"},
                {"field_id": "student_id", "label": "Admission / Student ID", "is_visible": True, "display_order": 12, "category": "student"},
                {"field_id": "father_name", "label": "Father / Guardian Name", "is_visible": True, "display_order": 13, "category": "student"},
                {"field_id": "class_section", "label": "Class & Section", "is_visible": True, "display_order": 14, "category": "student"},
                {"field_id": "roll_number", "label": "Registration / Roll Number", "is_visible": False, "display_order": 15, "category": "student"},

                # Financial Information Fields
                {"field_id": "amount_paid", "label": "Amount Paid", "is_visible": True, "display_order": 16, "category": "fee"},
                {"field_id": "previous_balance", "label": "Previous Balance", "is_visible": True, "display_order": 17, "category": "fee"},
                {"field_id": "concession", "label": "Concession / Discount", "is_visible": False, "display_order": 18, "category": "fee"},
                {"field_id": "late_penalty", "label": "Late Fee / Penalty", "is_visible": False, "display_order": 19, "category": "fee"},
                {"field_id": "remaining_balance", "label": "Remaining Balance", "is_visible": True, "display_order": 20, "category": "fee"},
                {"field_id": "billing_month", "label": "Fee Month / Period", "is_visible": True, "display_order": 21, "category": "fee"},
                {"field_id": "fee_heads", "label": "Itemized Fee Heads", "is_visible": True, "display_order": 22, "category": "fee"},
            ]

        # Standard Fee Voucher fields
        return [
            # School Branding Fields
            {"field_id": "school_logo", "label": "School Logo", "is_visible": True, "display_order": 1, "category": "school"},
            {"field_id": "school_name", "label": "School Name", "is_visible": True, "display_order": 2, "category": "school"},
            {"field_id": "school_address", "label": "Campus Address", "is_visible": True, "display_order": 3, "category": "school"},
            {"field_id": "school_phone", "label": "Contact Phone", "is_visible": True, "display_order": 4, "category": "school"},
            {"field_id": "school_email", "label": "Email Address", "is_visible": False, "display_order": 5, "category": "school"},

            # Student Information Fields
            {"field_id": "student_name", "label": "Student Name", "is_visible": True, "display_order": 6, "category": "student"},
            {"field_id": "student_id", "label": "Admission / Student ID", "is_visible": True, "display_order": 7, "category": "student"},
            {"field_id": "father_name", "label": "Father / Guardian Name", "is_visible": True, "display_order": 8, "category": "student"},
            {"field_id": "class_section", "label": "Class & Section", "is_visible": True, "display_order": 9, "category": "student"},
            {"field_id": "roll_number", "label": "Roll Number", "is_visible": False, "display_order": 10, "category": "student"},

            # Fee & Financial Fields
            {"field_id": "billing_month", "label": "Billing Month / Period", "is_visible": True, "display_order": 11, "category": "fee"},
            {"field_id": "due_date", "label": "Payment Due Date", "is_visible": True, "display_order": 12, "category": "fee"},
            {"field_id": "tuition_fee", "label": "Monthly Tuition Fee", "is_visible": True, "display_order": 13, "category": "fee"},
            {"field_id": "other_fees", "label": "Itemized Fee Heads", "is_visible": True, "display_order": 14, "category": "fee"},
            {"field_id": "concession", "label": "Fee Concession / Discount", "is_visible": True, "display_order": 15, "category": "fee"},
            {"field_id": "late_penalty", "label": "Late Fee / Penalty", "is_visible": True, "display_order": 16, "category": "fee"},
            {"field_id": "previous_dues", "label": "Previous Due / Arrears", "is_visible": True, "display_order": 17, "category": "fee"},
            {"field_id": "total_payable", "label": "Total Net Payable", "is_visible": True, "display_order": 18, "category": "fee"},
            {"field_id": "payment_status", "label": "Payment Status", "is_visible": True, "display_order": 19, "category": "fee"},
        ]

    @staticmethod
    def get_default_canvas_elements(template_type: str = "FEE_VOUCHER") -> List[Dict[str, Any]]:
        """
        Returns the standard default visual canvas elements with physical mm positions.
        """
        t_type = (template_type or "FEE_VOUCHER").upper()
        if t_type == "PAYMENT_RECEIPT":
            return [
                {"id": "el_school_logo", "element_type": "school_logo", "label": "School Logo", "category": "school", "x": 10.0, "y": 10.0, "width": 30.0, "height": 25.0, "is_visible": True, "is_locked": False, "z_index": 1},
                {"id": "el_school_name", "element_type": "school_name", "label": "School Name", "category": "school", "x": 45.0, "y": 12.0, "width": 135.0, "height": 10.0, "is_visible": True, "is_locked": False, "z_index": 2, "style": {"font_size_pt": 14.0, "font_weight": "bold", "color": "#0F172A"}},
                {"id": "el_school_address", "element_type": "school_address", "label": "Campus Address", "category": "school", "x": 45.0, "y": 23.0, "width": 135.0, "height": 7.0, "is_visible": True, "is_locked": False, "z_index": 3, "style": {"font_size_pt": 7.5, "color": "#64748B"}},
                {"id": "el_school_phone", "element_type": "school_phone", "label": "Contact Phone", "category": "school", "x": 45.0, "y": 31.0, "width": 135.0, "height": 7.0, "is_visible": True, "is_locked": False, "z_index": 4, "style": {"font_size_pt": 7.5, "color": "#64748B"}},
                {"id": "el_receipt_title", "element_type": "receipt_title", "label": "Receipt Title", "category": "other", "x": 10.0, "y": 42.0, "width": 170.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 5, "style": {"font_size_pt": 10.0, "font_weight": "bold", "color": "#0284C7", "custom_content": "PAYMENT RECEIPT"}},
                {"id": "el_receipt_number", "element_type": "receipt_number", "label": "Receipt Number", "category": "other", "x": 10.0, "y": 54.0, "width": 82.0, "height": 8.0, "is_visible": True, "is_locked": False, "is_protected": True, "z_index": 6, "style": {"font_size_pt": 8.5, "font_weight": "bold"}},
                {"id": "el_payment_date", "element_type": "payment_date", "label": "Payment Date", "category": "other", "x": 98.0, "y": 54.0, "width": 82.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 7, "style": {"font_size_pt": 8.5}},

                {"id": "el_student_name", "element_type": "student_name", "label": "Student Name", "category": "student", "x": 10.0, "y": 64.0, "width": 82.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 8, "style": {"font_size_pt": 8.5, "font_weight": "bold"}},
                {"id": "el_student_id", "element_type": "student_id", "label": "Student ID", "category": "student", "x": 98.0, "y": 64.0, "width": 82.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 9, "style": {"font_size_pt": 8.5}},
                {"id": "el_parent_name", "element_type": "parent_name", "label": "Father Name", "category": "student", "x": 10.0, "y": 74.0, "width": 82.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 10, "style": {"font_size_pt": 8.5}},
                {"id": "el_class", "element_type": "class", "label": "Class", "category": "student", "x": 98.0, "y": 74.0, "width": 40.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 11, "style": {"font_size_pt": 8.5}},
                {"id": "el_section", "element_type": "section", "label": "Section", "category": "student", "x": 140.0, "y": 74.0, "width": 40.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 12, "style": {"font_size_pt": 8.5}},
                {"id": "el_payment_method", "element_type": "payment_method", "label": "Payment Method", "category": "other", "x": 10.0, "y": 84.0, "width": 82.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 13, "style": {"font_size_pt": 8.5}},
                {"id": "el_fee_table", "element_type": "fee_table", "label": "Fee Allocations Table", "category": "fee", "x": 10.0, "y": 95.0, "width": 170.0, "height": 60.0, "is_visible": True, "is_locked": False, "z_index": 14, "style": {"border_mode": "full", "border_style": "solid", "border_width_pt": 1.0, "border_color": "#CBD5E1", "background_color": "#FFFFFF"}},
                {"id": "el_previous_balance", "element_type": "previous_balance", "label": "Previous Balance", "category": "fee", "x": 10.0, "y": 158.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 15, "style": {"font_size_pt": 8.5}},
                {"id": "el_amount_paid", "element_type": "amount_paid", "label": "Amount Paid", "category": "fee", "x": 98.0, "y": 158.0, "width": 82.0, "height": 10.0, "is_visible": True, "is_locked": False, "z_index": 16, "style": {"font_size_pt": 10.0, "font_weight": "bold", "color": "#16A34A"}},
                {"id": "el_remaining_balance", "element_type": "remaining_balance", "label": "Remaining Balance", "category": "fee", "x": 10.0, "y": 171.0, "width": 170.0, "height": 10.0, "is_visible": True, "is_locked": False, "z_index": 17, "style": {"font_size_pt": 9.0, "font_weight": "bold", "color": "#0F172A", "background_color": "#F8FAFC", "border_mode": "full", "border_color": "#CBD5E1", "border_width_pt": 1.0}},
                {"id": "el_custom_text", "element_type": "custom_text", "label": "Custom Text", "category": "other", "x": 10.0, "y": 184.0, "width": 170.0, "height": 8.0, "is_visible": True, "is_locked": False, "z_index": 18, "style": {"font_size_pt": 8.0, "text_align": "center", "custom_content": "Thank you for your payment."}},
                {"id": "el_footer", "element_type": "footer", "label": "Footer Notice", "category": "other", "x": 10.0, "y": 255.0, "width": 170.0, "height": 10.0, "is_visible": True, "is_locked": False, "z_index": 19, "style": {"font_size_pt": 7.0, "color": "#94A3B8", "text_align": "center"}},
                {
                    "id": "el_quantumai_footer",
                    "element_type": "quantumai_footer",
                    "label": "🔒 QuantumAi Footer",
                    "category": "other",
                    "x": 10.0,
                    "y": 268.0,
                    "width": 170.0,
                    "height": 6.0,
                    "is_visible": True,
                    "is_locked": False,
                    "is_protected": True,
                    "z_index": 20,
                    "style": {
                        "custom_content": QUANTUMAI_FOOTER_TEXT,
                        "font_family": "Helvetica",
                        "font_size_pt": 7.0,
                        "font_weight": "normal",
                        "is_italic": False,
                        "is_underline": False,
                        "text_align": "center",
                        "color": "#64748B",
                    },
                },
            ]

        # Default Fee Voucher canvas elements
        return [
            {"id": "el_school_logo", "element_type": "school_logo", "label": "School Logo", "category": "school", "x": 10.0, "y": 10.0, "width": 30.0, "height": 25.0, "is_visible": True, "is_locked": False, "z_index": 1},
            {"id": "el_school_name", "element_type": "school_name", "label": "School Name", "category": "school", "x": 45.0, "y": 12.0, "width": 135.0, "height": 10.0, "is_visible": True, "is_locked": False, "z_index": 2},
            {"id": "el_school_address", "element_type": "school_address", "label": "Campus Address", "category": "school", "x": 45.0, "y": 23.0, "width": 135.0, "height": 7.0, "is_visible": True, "is_locked": False, "z_index": 3},
            {"id": "el_school_phone", "element_type": "school_phone", "label": "Contact Phone", "category": "school", "x": 45.0, "y": 31.0, "width": 135.0, "height": 7.0, "is_visible": True, "is_locked": False, "z_index": 4},
            {"id": "el_voucher_title", "element_type": "voucher_title", "label": "Voucher Title", "category": "other", "x": 10.0, "y": 42.0, "width": 170.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 5},
            {"id": "el_student_name", "element_type": "student_name", "label": "Student Name", "category": "student", "x": 10.0, "y": 54.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 6},
            {"id": "el_student_id", "element_type": "student_id", "label": "Student ID", "category": "student", "x": 98.0, "y": 54.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 7},
            {"id": "el_parent_name", "element_type": "parent_name", "label": "Father Name", "category": "student", "x": 10.0, "y": 65.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 8},
            {"id": "el_class", "element_type": "class", "label": "Class", "category": "student", "x": 98.0, "y": 65.0, "width": 40.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 9},
            {"id": "el_section", "element_type": "section", "label": "Section", "category": "student", "x": 140.0, "y": 65.0, "width": 40.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 10},
            {"id": "el_roll_number", "element_type": "roll_number", "label": "Roll Number", "category": "student", "x": 10.0, "y": 76.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 11},
            {"id": "el_fee_table", "element_type": "fee_table", "label": "Fee Table", "category": "fee", "x": 10.0, "y": 88.0, "width": 170.0, "height": 65.0, "is_visible": True, "is_locked": False, "z_index": 12},
            {"id": "el_concession", "element_type": "concession", "label": "Concession", "category": "fee", "x": 10.0, "y": 156.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 13},
            {"id": "el_late_penalty", "element_type": "late_penalty", "label": "Late Penalty", "category": "fee", "x": 98.0, "y": 156.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 14},
            {"id": "el_previous_due", "element_type": "previous_due", "label": "Previous Due", "category": "fee", "x": 10.0, "y": 167.0, "width": 82.0, "height": 9.0, "is_visible": True, "is_locked": False, "z_index": 15},
            {"id": "el_total_payable", "element_type": "total_payable", "label": "Total Payable", "category": "fee", "x": 10.0, "y": 179.0, "width": 170.0, "height": 12.0, "is_visible": True, "is_locked": False, "z_index": 16},
            {"id": "el_footer", "element_type": "footer", "label": "Footer Notice", "category": "other", "x": 10.0, "y": 255.0, "width": 170.0, "height": 10.0, "is_visible": True, "is_locked": False, "z_index": 17},
            {
                "id": "el_quantumai_footer",
                "element_type": "quantumai_footer",
                "label": "🔒 QuantumAi Footer",
                "category": "other",
                "x": 10.0,
                "y": 268.0,
                "width": 170.0,
                "height": 6.0,
                "is_visible": True,
                "is_locked": False,
                "is_protected": True,
                "z_index": 18,
                "style": {
                    "custom_content": QUANTUMAI_FOOTER_TEXT,
                    "font_family": "Helvetica",
                    "font_size_pt": 7.0,
                    "font_weight": "normal",
                    "is_italic": False,
                    "is_underline": False,
                    "text_align": "center",
                    "color": "#64748B",
                },
            },
        ]

    @classmethod
    def sanitize_canvas_elements(
        cls,
        canvas_elements: Optional[List[Dict[str, Any]]],
        voucher_width_mm: float = 190.0,
        voucher_height_mm: float = 277.0,
        template_type: str = "FEE_VOUCHER",
    ) -> List[Dict[str, Any]]:
        """
        Guarantees that protected required system elements are always present,
        visible, bounded within voucher dimensions, and protected:
        1. QuantumAi Company Footer (all templates)
        2. Receipt Number (on PAYMENT_RECEIPT templates)
        """
        t_type = (template_type or "FEE_VOUCHER").upper()
        if not canvas_elements or not isinstance(canvas_elements, list):
            canvas_elements = cls.get_default_canvas_elements(t_type)

        vch_w = _as_float(voucher_width_mm, 190.0) or 190.0
        vch_h = _as_float(voucher_height_mm, 277.0) or 277.0

        cleaned_elements = []
        found_quantumai_footer = False
        found_receipt_number = False

        for el in canvas_elements:
            if not isinstance(el, dict):
                continue
            el_type = el.get("element_type")
            el_id = el.get("id")

            if el_type == "quantumai_footer" or el_id == "el_quantumai_footer":
                found_quantumai_footer = True
                cur_style = _as_dict(el.get("style"))
                cur_style["custom_content"] = QUANTUMAI_FOOTER_TEXT

                raw_w = _as_float(el.get("width"), 170.0)
                raw_h = _as_float(el.get("height"), 6.0)
                bounded_w = max(20.0, min(vch_w, raw_w))
                bounded_h = max(4.0, min(vch_h, raw_h))

                raw_x = _as_float(el.get("x"), 10.0)
                raw_y = float(el.get("y", vch_h - 8.0))
                bounded_x = max(0.0, min(vch_w - bounded_w, raw_x))
                bounded_y = max(0.0, min(vch_h - bounded_h, raw_y))

                protected_el = {
                    **el,
                    "id": el.get("id") or "el_quantumai_footer",
                    "element_type": "quantumai_footer",
                    "label": "🔒 QuantumAi Footer",
                    "category": "other",
                    "x": round(bounded_x, 1),
                    "y": round(bounded_y, 1),
                    "width": round(bounded_w, 1),
                    "height": round(bounded_h, 1),
                    "is_visible": True,  # CANNOT BE HIDDEN
                    "is_protected": True,  # PROTECTED SYSTEM ELEMENT
                    "style": cur_style,
                }
                cleaned_elements.append(protected_el)

            elif t_type == "PAYMENT_RECEIPT" and (el_type == "receipt_number" or el_id == "el_receipt_number"):
                found_receipt_number = True
                cur_style = _as_dict(el.get("style"))

                raw_w = _as_float(el.get("width"), 82.0)
                raw_h = _as_float(el.get("height"), 8.0)
                bounded_w = max(20.0, min(vch_w, raw_w))
                bounded_h = max(4.0, min(vch_h, raw_h))

                raw_x = _as_float(el.get("x"), 10.0)
                raw_y = _as_float(el.get("y"), 54.0)
                bounded_x = max(0.0, min(vch_w - bounded_w, raw_x))
                bounded_y = max(0.0, min(vch_h - bounded_h, raw_y))

                protected_rec = {
                    **el,
                    "id": el.get("id") or "el_receipt_number",
                    "element_type": "receipt_number",
                    "label": "Receipt Number",
                    "category": "other",
                    "x": round(bounded_x, 1),
                    "y": round(bounded_y, 1),
                    "width": round(bounded_w, 1),
                    "height": round(bounded_h, 1),
                    "is_visible": True,  # CANNOT BE HIDDEN
                    "is_protected": True,  # PROTECTED SYSTEM ELEMENT
                    "style": cur_style,
                }
                cleaned_elements.append(protected_rec)
            else:
                cleaned_elements.append(el)

        # Ensure receipt_number is present for PAYMENT_RECEIPT
        if t_type == "PAYMENT_RECEIPT" and not found_receipt_number:
            el_w = min(82.0, max(30.0, vch_w - 20.0))
            cleaned_elements.append({
                "id": "el_receipt_number",
                "element_type": "receipt_number",
                "label": "Receipt Number",
                "category": "other",
                "x": 10.0,
                "y": min(54.0, max(10.0, vch_h - 30.0)),
                "width": el_w,
                "height": 8.0,
                "is_visible": True,
                "is_locked": False,
                "is_protected": True,
                "z_index": len(cleaned_elements) + 1,
                "style": {"font_size_pt": 8.5, "font_weight": "bold"},
            })

        # Ensure quantumai_footer is present
        if not found_quantumai_footer:
            el_w = min(170.0, max(40.0, vch_w - 20.0))
            cleaned_elements.append({
                "id": "el_quantumai_footer",
                "element_type": "quantumai_footer",
                "label": "🔒 QuantumAi Footer",
                "category": "other",
                "x": round((vch_w - el_w) / 2.0, 1),
                "y": max(0.0, round(vch_h - 8.0, 1)),
                "width": el_w,
                "height": 6.0,
                "is_visible": True,
                "is_locked": False,
                "is_protected": True,
                "z_index": len(cleaned_elements) + 1,
                "style": {
                    "custom_content": QUANTUMAI_FOOTER_TEXT,
                    "font_family": "Helvetica",
                    "font_size_pt": 7.0,
                    "font_weight": "normal",
                    "is_italic": False,
                    "is_underline": False,
                    "text_align": "center",
                    "color": "#64748B",
                },
            })

        return cleaned_elements


    @staticmethod
    def get_default_styling_config(template_type: str = "FEE_VOUCHER") -> Dict[str, Any]:
        """
        Returns the default typography, styling, and structural container toggles.
        """
        t_type = (template_type or "FEE_VOUCHER").upper()
        return {
            "font_family": "Helvetica",
            "font_size_base": 9.0,
            "title_font_size": 16.0,
            "header_font_size": 12.0,
            "table_font_size": 8.5,
            "primary_color": "#0F172A",
            "accent_color": "#0284C7",
            "border_style": "solid",
            "border_width_pt": 1.0,
            "border_color": "#CBD5E1",
            "show_student_box": True,
            "show_signature_section": True,
            "show_footer_notice": True,
            "canvas_elements": VoucherTemplateService.get_default_canvas_elements(t_type),
        }

    @staticmethod
    def calculate_layout_fit(req: LayoutFitRequest) -> LayoutFitResponse:
        """
        Calculates whether the requested voucher dimensions and grid layout
        can physically fit within the printable boundaries of the selected paper size.
        """
        # 1. Determine raw physical paper dimensions (mm)
        if req.paper_size == "Custom":
            if not req.custom_paper_width_mm or not req.custom_paper_height_mm:
                raise AppException("Custom paper size requires valid width and height dimensions.", status_code=400)
            raw_w = req.custom_paper_width_mm
            raw_h = req.custom_paper_height_mm
        else:
            raw_w, raw_h = PAPER_DIMENSIONS_MM.get(req.paper_size, (210.0, 297.0))

        # Adjust for orientation
        if req.orientation.lower() == "landscape":
            paper_w = max(raw_w, raw_h)
            paper_h = min(raw_w, raw_h)
        else:
            paper_w = min(raw_w, raw_h)
            paper_h = max(raw_w, raw_h)

        # 2. Printable area
        printable_w = max(0.0, paper_w - (req.margin_left_mm + req.margin_right_mm))
        printable_h = max(0.0, paper_h - (req.margin_top_mm + req.margin_bottom_mm))

        # Calculate max possible columns and rows that can physically fit
        max_cols = max(1, int((printable_w + req.gap_horizontal_mm) / (req.voucher_width_mm + req.gap_horizontal_mm)))
        max_rows = max(1, int((printable_h + req.gap_vertical_mm) / (req.voucher_height_mm + req.gap_vertical_mm)))
        max_possible = max_cols * max_rows

        # 3. Calculate grid arrangement
        if req.vouchers_per_page == 0:
            cols, rows = max_cols, max_rows
        elif req.vouchers_per_page == 1:
            cols, rows = 1, 1
        elif req.vouchers_per_page == 2:
            cols, rows = (1, 2) if req.orientation.lower() == "portrait" else (2, 1)
        elif req.vouchers_per_page == 3:
            cols, rows = (1, 3) if req.orientation.lower() == "portrait" else (3, 1)
        elif req.vouchers_per_page == 4:
            cols, rows = 2, 2
        elif req.vouchers_per_page <= 6:
            cols, rows = (2, 3) if req.orientation.lower() == "portrait" else (3, 2)
        else:
            cols = math.ceil(math.sqrt(req.vouchers_per_page))
            rows = math.ceil(req.vouchers_per_page / cols)

        # 4. Available cell space & Proportional Scaling
        cell_w = max(1.0, (printable_w - max(0, cols - 1) * req.gap_horizontal_mm) / cols)
        cell_h = max(1.0, (printable_h - max(0, rows - 1) * req.gap_vertical_mm) / rows)

        scale_x = cell_w / max(1.0, req.voucher_width_mm)
        scale_y = cell_h / max(1.0, req.voucher_height_mm)
        scale_factor = min(1.0, scale_x, scale_y)

        scaled_w = round(req.voucher_width_mm * scale_factor, 2)
        scaled_h = round(req.voucher_height_mm * scale_factor, 2)

        req_w = (cols * scaled_w) + max(0, cols - 1) * req.gap_horizontal_mm
        req_h = (rows * scaled_h) + max(0, rows - 1) * req.gap_vertical_mm

        # With proportional scaling, the multi-up vouchers always fit within printable area
        fits = True
        warnings = []

        if scale_factor < 0.95:
            pct = round(scale_factor * 100)
            target_n = "Auto" if req.vouchers_per_page == 0 else str(req.vouchers_per_page)
            warnings.append(
                f"These vouchers have been automatically scaled down to {pct}% to fit {target_n} complete vouchers without cropping on {req.paper_size} {req.orientation}."
            )

        return LayoutFitResponse(
            fits=fits,
            paper_width_mm=round(paper_w, 2),
            paper_height_mm=round(paper_h, 2),
            printable_width_mm=round(printable_w, 2),
            printable_height_mm=round(printable_h, 2),
            required_width_mm=round(req_w, 2),
            required_height_mm=round(req_h, 2),
            suggested_columns=cols,
            suggested_rows=rows,
            max_possible_vouchers=max_possible,
            scale_factor=round(scale_factor, 4),
            scaled_voucher_width_mm=scaled_w,
            scaled_voucher_height_mm=scaled_h,
            warnings=warnings,
        )

    @staticmethod
    def ensure_default_template_exists(
        db: Session,
        school_identifier: str = "default",
        template_type: str = "FEE_VOUCHER",
    ) -> VoucherTemplate:
        """
        Ensures a safe default customization template exists for the given school and template type.
        Never resets or overrides existing custom templates.
        """
        t_type = (template_type or "FEE_VOUCHER").upper()
        existing_default = (
            db.query(VoucherTemplate)
            .filter(
                VoucherTemplate.school_identifier == school_identifier,
                VoucherTemplate.template_type == t_type,
                VoucherTemplate.is_default == True,
            )
            .first()
        )
        if existing_default:
            return existing_default

        if t_type == "PAYMENT_RECEIPT":
            default_tmpl = VoucherTemplate(
                name="Standard Payment Receipt",
                template_type="PAYMENT_RECEIPT",
                is_default=True,
                is_active=True,
                school_identifier=school_identifier,
                paper_size="A4",
                orientation="portrait",
                custom_paper_width_mm=None,
                custom_paper_height_mm=None,
                margin_top_mm=10.0,
                margin_bottom_mm=10.0,
                margin_left_mm=10.0,
                margin_right_mm=10.0,
                voucher_width_mm=190.0,
                voucher_height_mm=277.0,
                gap_horizontal_mm=5.0,
                gap_vertical_mm=5.0,
                vouchers_per_page=1,
                styling_config=VoucherTemplateService.get_default_styling_config("PAYMENT_RECEIPT"),
                fields_config=VoucherTemplateService.get_default_fields_config("PAYMENT_RECEIPT"),
                header_text="PAYMENT RECEIPT",
                footer_text="Thank you for your payment. Please retain this receipt for your records.",
                custom_notes="Official Payment Receipt",
            )
        else:
            default_tmpl = VoucherTemplate(
                name="Standard Institutional Voucher",
                template_type="FEE_VOUCHER",
                is_default=True,
                is_active=True,
                school_identifier=school_identifier,
                paper_size="A4",
                orientation="portrait",
                custom_paper_width_mm=None,
                custom_paper_height_mm=None,
                margin_top_mm=10.0,
                margin_bottom_mm=10.0,
                margin_left_mm=10.0,
                margin_right_mm=10.0,
                voucher_width_mm=190.0,
                voucher_height_mm=277.0,
                gap_horizontal_mm=5.0,
                gap_vertical_mm=5.0,
                vouchers_per_page=1,
                styling_config=VoucherTemplateService.get_default_styling_config("FEE_VOUCHER"),
                fields_config=VoucherTemplateService.get_default_fields_config("FEE_VOUCHER"),
                header_text="STUDENT FEE VOUCHER",
                footer_text="Please retain this voucher for fee reconciliation records.",
                custom_notes="Thank you for your timely payment.",
            )

        db.add(default_tmpl)
        db.commit()
        db.refresh(default_tmpl)
        return default_tmpl

    @classmethod
    def _hydrate_and_sanitize_template(cls, template: Optional[VoucherTemplate]) -> Optional[VoucherTemplate]:
        if not template:
            return template
        st = _as_dict(template.styling_config)
        raw_elems = st.get("canvas_elements")
        sanitized = cls.sanitize_canvas_elements(
            raw_elems,
            template.voucher_width_mm,
            template.voucher_height_mm,
            template_type=template.template_type,
        )
        st["canvas_elements"] = sanitized
        template.styling_config = st
        return template

    @staticmethod
    def get_templates(
        db: Session,
        school_identifier: str = "default",
        template_type: Optional[str] = None,
    ) -> List[VoucherTemplate]:
        """
        Lists all voucher or receipt templates defined for a school.
        """
        if template_type:
            t_type = template_type.upper()
            VoucherTemplateService.ensure_default_template_exists(db, school_identifier, t_type)
            tmpls = (
                db.query(VoucherTemplate)
                .filter(
                    VoucherTemplate.school_identifier == school_identifier,
                    VoucherTemplate.template_type == t_type,
                )
                .order_by(VoucherTemplate.is_default.desc(), VoucherTemplate.name.asc())
                .all()
            )
            return [VoucherTemplateService._hydrate_and_sanitize_template(t) for t in tmpls]

        VoucherTemplateService.ensure_default_template_exists(db, school_identifier, "FEE_VOUCHER")
        VoucherTemplateService.ensure_default_template_exists(db, school_identifier, "PAYMENT_RECEIPT")
        tmpls = (
            db.query(VoucherTemplate)
            .filter(VoucherTemplate.school_identifier == school_identifier)
            .order_by(VoucherTemplate.template_type.asc(), VoucherTemplate.is_default.desc(), VoucherTemplate.name.asc())
            .all()
        )
        return [VoucherTemplateService._hydrate_and_sanitize_template(t) for t in tmpls]

    @staticmethod
    def get_template_by_id(db: Session, template_id: int) -> VoucherTemplate:
        template = db.query(VoucherTemplate).filter(VoucherTemplate.id == template_id).first()
        if not template:
            raise AppException(f"Customization template #{template_id} not found.", status_code=404)
        return VoucherTemplateService._hydrate_and_sanitize_template(template)

    @staticmethod
    def get_active_template(
        db: Session,
        school_identifier: str = "default",
        template_type: str = "FEE_VOUCHER",
    ) -> VoucherTemplate:
        """
        Retrieves the currently active default template for the school and template type.
        """
        t_type = (template_type or "FEE_VOUCHER").upper()
        active = (
            db.query(VoucherTemplate)
            .filter(
                VoucherTemplate.school_identifier == school_identifier,
                VoucherTemplate.template_type == t_type,
                VoucherTemplate.is_default == True,
                VoucherTemplate.is_active == True,
            )
            .first()
        )
        if active:
            return VoucherTemplateService._hydrate_and_sanitize_template(active)
        new_default = VoucherTemplateService.ensure_default_template_exists(db, school_identifier, t_type)
        return VoucherTemplateService._hydrate_and_sanitize_template(new_default)


    @staticmethod
    def create_template(
        db: Session,
        data: VoucherTemplateCreate,
        created_by: str = "Administrator",
    ) -> VoucherTemplate:
        """
        Creates a new voucher or receipt customization template.
        """
        t_type = (data.template_type or "FEE_VOUCHER").upper()

        # If this new template is marked default, unset default on existing templates of the same type
        if data.is_default:
            db.query(VoucherTemplate).filter(
                VoucherTemplate.school_identifier == data.school_identifier,
                VoucherTemplate.template_type == t_type,
            ).update({"is_default": False})

        fields_dict = [
            f.model_dump() if hasattr(f, "model_dump") else _as_dict(f)
            for f in (data.fields_config or VoucherTemplateService.get_default_fields_config(t_type))
        ]
        styling_dict = _as_dict(
            data.styling_config if data.styling_config else VoucherTemplateService.get_default_styling_config(t_type)
        )
        styling_dict["canvas_elements"] = VoucherTemplateService.sanitize_canvas_elements(
            styling_dict.get("canvas_elements"),
            data.voucher_width_mm,
            data.voucher_height_mm,
            template_type=t_type,
        )

        template = VoucherTemplate(
            name=data.name.strip(),
            template_type=t_type,
            is_default=data.is_default,
            is_active=data.is_active,
            school_identifier=data.school_identifier,
            paper_size=data.paper_size,
            orientation=data.orientation,
            custom_paper_width_mm=data.custom_paper_width_mm,
            custom_paper_height_mm=data.custom_paper_height_mm,
            margin_top_mm=data.margin_top_mm,
            margin_bottom_mm=data.margin_bottom_mm,
            margin_left_mm=data.margin_left_mm,
            margin_right_mm=data.margin_right_mm,
            voucher_width_mm=data.voucher_width_mm,
            voucher_height_mm=data.voucher_height_mm,
            gap_horizontal_mm=data.gap_horizontal_mm,
            gap_vertical_mm=data.gap_vertical_mm,
            vouchers_per_page=data.vouchers_per_page,
            styling_config=styling_dict,
            fields_config=fields_dict,
            header_text=data.header_text,
            footer_text=data.footer_text,
            custom_notes=data.custom_notes,
        )
        db.add(template)
        db.commit()
        db.refresh(template)

        mod_name = "RECEIPTS" if t_type == "PAYMENT_RECEIPT" else "VOUCHERS"
        action_name = "RECEIPT_TEMPLATE_CREATED" if t_type == "PAYMENT_RECEIPT" else "VOUCHER_TEMPLATE_CREATED"
        audit_service.log_event(
            db=db,
            action=action_name,
            module=mod_name,
            username=created_by,
            details=f"Created custom {t_type} design template '{template.name}' ({template.paper_size}, {template.vouchers_per_page} per page).",
            entity_type="VoucherTemplate",
            entity_id=template.id,
            new_value={
                "name": template.name,
                "type": template.template_type,
                "paper_size": template.paper_size,
                "vouchers_per_page": template.vouchers_per_page,
            },
            status="SUCCESS",
        )
        return template

    @staticmethod
    def update_template(
        db: Session,
        template_id: int,
        data: VoucherTemplateUpdate,
        updated_by: str = "Administrator",
    ) -> VoucherTemplate:
        """
        Updates an existing template.
        """
        template = VoucherTemplateService.get_template_by_id(db, template_id)
        update_dict = data.model_dump(exclude_unset=True)

        if update_dict.get("is_default") is True:
            db.query(VoucherTemplate).filter(
                VoucherTemplate.school_identifier == template.school_identifier,
                VoucherTemplate.template_type == template.template_type,
                VoucherTemplate.id != template.id,
            ).update({"is_default": False})

        if "fields_config" in update_dict and update_dict["fields_config"] is not None:
            raw_fields = update_dict["fields_config"]
            update_dict["fields_config"] = [
                f.model_dump() if hasattr(f, "model_dump") else _as_dict(f) for f in raw_fields
            ]

        if "styling_config" in update_dict and update_dict["styling_config"] is not None:
            st = _as_dict(update_dict["styling_config"])
            v_w = update_dict.get("voucher_width_mm") or template.voucher_width_mm
            v_h = update_dict.get("voucher_height_mm") or template.voucher_height_mm
            st["canvas_elements"] = VoucherTemplateService.sanitize_canvas_elements(
                st.get("canvas_elements"),
                v_w,
                v_h,
                template_type=template.template_type,
            )
            update_dict["styling_config"] = st


        for k, v in update_dict.items():
            if v is not None:
                setattr(template, k, v)

        db.commit()
        db.refresh(template)

        mod_name = "RECEIPTS" if template.template_type == "PAYMENT_RECEIPT" else "VOUCHERS"
        action_name = "RECEIPT_TEMPLATE_UPDATED" if template.template_type == "PAYMENT_RECEIPT" else "VOUCHER_TEMPLATE_UPDATED"
        audit_service.log_event(
            db=db,
            action=action_name,
            module=mod_name,
            username=updated_by,
            details=f"Updated {template.template_type} design & Paper & Grid configuration for '{template.name}' ({template.paper_size}, {template.vouchers_per_page} per page).",
            entity_type="VoucherTemplate",
            entity_id=template.id,
            new_value={
                "name": template.name,
                "type": template.template_type,
                "paper_size": template.paper_size,
                "vouchers_per_page": template.vouchers_per_page,
            },
            status="SUCCESS",
        )
        return template


    @staticmethod
    def set_active_template(
        db: Session,
        template_id: int,
        updated_by: str = "Administrator",
    ) -> VoucherTemplate:
        """
        Designates a template as the default active template for its school and template type.
        """
        template = VoucherTemplateService.get_template_by_id(db, template_id)
        db.query(VoucherTemplate).filter(
            VoucherTemplate.school_identifier == template.school_identifier,
            VoucherTemplate.template_type == template.template_type,
        ).update({"is_default": False})

        template.is_default = True
        template.is_active = True
        db.commit()
        db.refresh(template)

        audit_service.log_event(
            db=db,
            action="VOUCHER_TEMPLATE_ACTIVATED",
            module="SETTINGS",
            username=updated_by,
            details=f"Set {template.template_type} template '{template.name}' as default active template.",
            status="SUCCESS",
        )
        return template

    @staticmethod
    def reset_template(
        db: Session,
        template_id: int,
        updated_by: str = "Administrator",
    ) -> VoucherTemplate:
        """
        Resets a template back to its standard institutional defaults.
        """
        template = VoucherTemplateService.get_template_by_id(db, template_id)
        t_type = (template.template_type or "FEE_VOUCHER").upper()

        if t_type == "PAYMENT_RECEIPT":
            template.name = "Standard Payment Receipt"
            template.paper_size = "A4"
            template.orientation = "portrait"
            template.custom_paper_width_mm = None
            template.custom_paper_height_mm = None
            template.margin_top_mm = 10.0
            template.margin_bottom_mm = 10.0
            template.margin_left_mm = 10.0
            template.margin_right_mm = 10.0
            template.voucher_width_mm = 190.0
            template.voucher_height_mm = 277.0
            template.gap_horizontal_mm = 5.0
            template.gap_vertical_mm = 5.0
            template.vouchers_per_page = 1
            template.styling_config = VoucherTemplateService.get_default_styling_config("PAYMENT_RECEIPT")
            template.fields_config = VoucherTemplateService.get_default_fields_config("PAYMENT_RECEIPT")
            template.header_text = "PAYMENT RECEIPT"
            template.footer_text = "Thank you for your payment. Please retain this receipt for your records."
            template.custom_notes = "Official Payment Receipt"
        else:
            template.name = "Standard Institutional Voucher"
            template.paper_size = "A4"
            template.orientation = "portrait"
            template.custom_paper_width_mm = None
            template.custom_paper_height_mm = None
            template.margin_top_mm = 10.0
            template.margin_bottom_mm = 10.0
            template.margin_left_mm = 10.0
            template.margin_right_mm = 10.0
            template.voucher_width_mm = 190.0
            template.voucher_height_mm = 277.0
            template.gap_horizontal_mm = 5.0
            template.gap_vertical_mm = 5.0
            template.vouchers_per_page = 1
            template.styling_config = VoucherTemplateService.get_default_styling_config("FEE_VOUCHER")
            template.fields_config = VoucherTemplateService.get_default_fields_config("FEE_VOUCHER")
            template.header_text = "STUDENT FEE VOUCHER"
            template.footer_text = "Please retain this voucher for fee reconciliation records."
            template.custom_notes = "Thank you for your timely payment."

        db.commit()
        db.refresh(template)

        audit_service.log_event(
            db=db,
            action="VOUCHER_TEMPLATE_RESET",
            module="SETTINGS",
            username=updated_by,
            details=f"Reset {t_type} template '{template.name}' (ID: {template.id}) to default settings.",
            status="SUCCESS",
        )
        return template

    @staticmethod
    def delete_template(
        db: Session,
        template_id: int,
        deleted_by: str = "Administrator",
    ) -> bool:
        """
        Deletes a template. Prevents deletion of the last default template of that type.
        """
        template = VoucherTemplateService.get_template_by_id(db, template_id)
        if template.is_default:
            # Check if other templates of the same type exist
            other_template = (
                db.query(VoucherTemplate)
                .filter(
                    VoucherTemplate.school_identifier == template.school_identifier,
                    VoucherTemplate.template_type == template.template_type,
                    VoucherTemplate.id != template.id,
                )
                .first()
            )
            if other_template:
                other_template.is_default = True
            else:
                raise AppException(f"Cannot delete the only {template.template_type} template. Reset it to defaults instead.", status_code=400)

        name = template.name
        t_type = template.template_type
        db.delete(template)
        db.commit()

        audit_service.log_event(
            db=db,
            action="VOUCHER_TEMPLATE_DELETED",
            module="SETTINGS",
            username=deleted_by,
            details=f"Deleted {t_type} template '{name}' (ID: {template_id}).",
            status="SUCCESS",
        )
        return True


voucher_template_service = VoucherTemplateService()
