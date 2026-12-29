"""
Custom Voucher PDF Generation Service (Prompt 3)

Generates physical millimeter-accurate, multi-up fee voucher sheets (A4, A5, Letter, Legal, Custom)
using ReportLab based on customizable VoucherTemplate configurations.

Features:
- Completely decoupled from the legacy single-up voucher system.
- Supports 1, 2, 3, 4, 6 or N vouchers per sheet in automatic grid layouts (C x R).
- Millimeter-accurate margins, voucher dimensions, and spacing gaps.
- Renders school branding, student details, custom fee lines in exact ordered sequence,
  separate Late Penalty line item, net payable, signatures, and footer notices.
- Single student, batch class students, and realistic sample preview generation with clean pagination.
"""

import os
import time
import uuid
import logging
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple

from sqlalchemy.orm import Session
from reportlab.lib import colors
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader

from backend.app.core.config import get_temp_vouchers_dir
from backend.app.core.errors import AppException
from backend.app.models.voucher_template import VoucherTemplate
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.services.school_profile_service import SchoolProfileService
from backend.app.services.fee_generation_service import fee_generation_service
from backend.app.services import pdf_i18n
from backend.app.services.voucher_template_service import VoucherTemplateService
from backend.app.schemas.voucher_template import PAPER_DIMENSIONS_MM

MM_TO_PT = 72.0 / 25.4

logger = logging.getLogger(__name__)

# Temporary retention TTL (1 hour default)
CUSTOM_VOUCHER_RETENTION_SECONDS = 3600


class CustomVoucherPDFService:
    @staticmethod
    def cleanup_old_vouchers(retention_seconds: int = CUSTOM_VOUCHER_RETENTION_SECONDS) -> int:
        """
        Safely removes temporary custom voucher PDF files older than the retention threshold.
        """
        deleted_count = 0
        try:
            vouchers_dir = get_temp_vouchers_dir()
            now = time.time()
            for entry in vouchers_dir.glob("custom_vch_*.pdf"):
                try:
                    file_mtime = entry.stat().st_mtime
                    if now - file_mtime > retention_seconds:
                        entry.unlink(missing_ok=True)
                        deleted_count += 1
                except Exception as file_err:
                    logger.warning(f"Temporary custom voucher cleanup failed for {entry.name}: {file_err}")
        except Exception as dir_err:
            logger.warning(f"Temporary custom voucher directory cleanup error: {dir_err}")
        return deleted_count

    @staticmethod
    def get_custom_voucher_file_path(file_id: str) -> Path:
        """
        Resolves and validates the local path of a generated custom voucher PDF.
        """
        safe_id = "".join(c for c in file_id if c.isalnum() or c in ("-", "_"))
        if not safe_id:
            raise AppException("Invalid file identifier.", status_code=400)

        filename = f"custom_vch_{safe_id}.pdf"
        target_path = (get_temp_vouchers_dir() / filename).resolve()

        if not target_path.exists():
            raise AppException("Custom voucher PDF not found or expired.", status_code=404)

        return target_path

    @staticmethod
    def get_paper_dimensions_pt(
        paper_size: str,
        orientation: str,
        custom_w_mm: Optional[float] = None,
        custom_h_mm: Optional[float] = None,
    ) -> Tuple[float, float]:
        """
        Returns paper width and height in ReportLab points (pt).
        """
        size_key = paper_size.upper() if paper_size else "A4"
        if size_key in PAPER_DIMENSIONS_MM:
            w_mm, h_mm = PAPER_DIMENSIONS_MM[size_key]
        else:
            w_mm = float(custom_w_mm or 210.0)
            h_mm = float(custom_h_mm or 297.0)

        if orientation.lower() == "landscape":
            w_mm, h_mm = max(w_mm, h_mm), min(w_mm, h_mm)
        else:
            w_mm, h_mm = min(w_mm, h_mm), max(w_mm, h_mm)

        return (w_mm * MM_TO_PT, h_mm * MM_TO_PT)

    @staticmethod
    def _get_sample_voucher_data(profile_data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Constructs safe sample preview record for both fee vouchers and payment receipts.
        """
        return {
            "student_id_str": "STU-001",
            "student_name": "Muhammad Ahmed",
            "father_name": "Ahmed Khan",
            "class_name": "Grade 8",
            "section": "A",
            "roll_number": "14",
            "billing_month": datetime.now().strftime("%B %Y"),
            "due_date": "10 " + datetime.now().strftime("%b %Y"),
            "tuition_fee": 5000.0,
            "transport_fee": 1000.0,
            "other_fees": 0.0,
            "concession": 500.0,
            "late_penalty": 250.0,
            "previous_dues": 1000.0,
            "total_payable": 6750.0,
            "payment_status": "Paid",
            "receipt_number": "REC-000001",
            "receipt_no": "REC-000001",
            "payment_date": datetime.now().strftime("%d %b %Y"),
            "payment_time": datetime.now().strftime("%I:%M %p"),
            "payment_method": "Cash",
            "amount_paid": 5000.0,
            "previous_balance": 8000.0,
            "remaining_balance": 3000.0,
            "school_name": profile_data.get("school_name", "Institutional Model School"),
            "school_address": profile_data.get("address", "Main Campus, Education City"),
            "school_phone": profile_data.get("phone", "+92 42 35789123"),
            "school_email": profile_data.get("email", "accounts@school.edu.pk"),
            "logo_data": profile_data.get("logo_data"),
        }

    @staticmethod
    def _get_real_student_voucher_data(
        db: Session,
        student_id: int,
        billing_month: Optional[str],
        profile_data: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Gathers authoritative student, monthly fee, concession, and late penalty records.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException(f"Student ID {student_id} not found.", status_code=404)

        target_month = billing_month or datetime.now().strftime("%B %Y")
        
        target_fee = None
        if billing_month and billing_month.strip():
            target_fee = (
                db.query(MonthlyFee)
                .filter(
                    MonthlyFee.student_id == student.id,
                    MonthlyFee.billing_period.ilike(f"%{billing_month.strip()}%"),
                )
                .first()
            )

        if not target_fee:
            target_fee = (
                db.query(MonthlyFee)
                .filter(MonthlyFee.student_id == student.id)
                .order_by(MonthlyFee.billing_year.desc(), MonthlyFee.billing_month.desc())
                .first()
            )

        if target_fee:
            tuition_fee = float(target_fee.current_amount or 0.0)
            concession = float(student.discount or 0.0)
            late_penalty = float(target_fee.late_fee or 0.0)
            previous_dues = float(target_fee.previous_arrears or 0.0)
            total_payable = float(target_fee.total_due or 0.0)
            due_date_str = target_fee.due_date or ("10 " + datetime.now().strftime("%b %Y"))
            payment_status = target_fee.status or "Unpaid"
            billing_month_str = target_fee.billing_period or target_month
        else:
            tuition_fee = float(student.monthly_fee or 0.0)
            concession = float(student.discount or 0.0)
            late_penalty = 0.0
            previous_dues = 0.0
            total_payable = max(0.0, tuition_fee - concession)
            due_date_str = "10 " + datetime.now().strftime("%b %Y")
            payment_status = "Unpaid"
            billing_month_str = target_month

        student_name_str = f"{student.first_name} {student.last_name or ''}".strip()
        student_id_val = student.student_id or f"STU-{student.id:04d}"

        return {
            "student_id_str": student_id_val,
            "student_name": student_name_str,
            "father_name": student.father_name or "N/A",
            "class_name": student.class_name or "N/A",
            "section": student.section or "-",
            "roll_number": getattr(student, "roll_number", "-") or "-",
            "billing_month": billing_month_str,
            "due_date": due_date_str,
            "tuition_fee": tuition_fee,
            "transport_fee": 0.0,
            "other_fees": 0.0,
            "concession": concession,
            "late_penalty": late_penalty,
            "previous_dues": previous_dues,
            "total_payable": total_payable,
            "payment_status": payment_status,
            "school_name": profile_data.get("school_name", "Institutional School"),
            "school_address": profile_data.get("address", ""),
            "school_phone": profile_data.get("phone", ""),
            "school_email": profile_data.get("email", ""),
            "logo_data": profile_data.get("logo_data"),
        }

    @classmethod
    def _draw_aligned_text(
        cls,
        c: canvas.Canvas,
        text: str,
        x: float,
        y: float,
        w: float,
        h: float,
        font_size: float,
        align: str,
        is_underline: bool = False,
        pad_l: float = 2.0,
        pad_r: float = 2.0,
        font_name: str = "Helvetica",
        lang: str = "en",
    ):
        if not text:
            return
        text = pdf_i18n.translate_label(str(text), lang)
        lines = str(text).split("\n")
        num_lines = len(lines)
        line_height = font_size * (2.2 if pdf_i18n.has_arabic(text) else 1.25)
        total_text_h = num_lines * line_height
        start_y = y + (h / 2.0) + (total_text_h / 2.0) - (font_size * 0.9)
        effective_w = max(1.0, w - pad_l - pad_r)

        for i, line in enumerate(lines):
            cur_baseline_y = start_y - (i * line_height)
            if pdf_i18n.has_arabic(line):
                # Shaped Nastaliq image; template geometry/alignment
                # is preserved, only the glyphs change.
                eff_align = align if align in ("center", "right") else "right" \
                    if pdf_i18n.normalize_lang(lang) == "ur" else "left"
                if eff_align == "center":
                    draw_x = x + pad_l + (effective_w / 2.0)
                elif eff_align == "right":
                    draw_x = x + w - pad_r
                else:
                    draw_x = x + pad_l
                pdf_i18n.draw_text(
                    c, line, draw_x, cur_baseline_y,
                    font_name=font_name, font_size=font_size,
                    align=eff_align, bold="Bold" in font_name,
                    color=getattr(c, "_fillColor", None))
                continue
            if align == "center":
                draw_x = x + pad_l + (effective_w / 2.0)
                c.drawCentredString(draw_x, cur_baseline_y, line)
                if is_underline:
                    str_w = c.stringWidth(line, font_name, font_size)
                    ul_x = draw_x - (str_w / 2.0)
                    c.setLineWidth(max(0.5, font_size * 0.08))
                    c.line(ul_x, cur_baseline_y - 1.5, ul_x + str_w, cur_baseline_y - 1.5)
            elif align == "right":
                draw_x = x + w - pad_r
                c.drawRightString(draw_x, cur_baseline_y, line)
                if is_underline:
                    str_w = c.stringWidth(line, font_name, font_size)
                    c.setLineWidth(max(0.5, font_size * 0.08))
                    c.line(draw_x - str_w, cur_baseline_y - 1.5, draw_x, cur_baseline_y - 1.5)
            else:
                draw_x = x + pad_l
                c.drawString(draw_x, cur_baseline_y, line)
                if is_underline:
                    str_w = c.stringWidth(line, font_name, font_size)
                    c.setLineWidth(max(0.5, font_size * 0.08))
                    c.line(draw_x, cur_baseline_y - 1.5, draw_x + str_w, cur_baseline_y - 1.5)

    @classmethod
    def _draw_canvas_fee_table(cls, c: canvas.Canvas, x: float, y: float, w: float, h: float, data: Dict[str, Any], font_family: str, font_size: float, lang: str = "en"):
        header_h = min(14.0, max(8.0, h * 0.25))
        c.setFillColor(colors.HexColor("#F1F5F9"))
        c.rect(x, y + h - header_h, w, header_h, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.setFont(f"{font_family}-Bold" if font_family in ("Helvetica", "Times-Roman", "Courier") else "Helvetica-Bold", max(6.0, font_size - 1.0))
        ur = pdf_i18n.normalize_lang(lang) == "ur"
        hdr_sz = max(6.0, font_size - 1.0)
        if ur:
            pdf_i18n.draw_text(c, pdf_i18n.translate_label("Description", lang),
                               x + w - 3.0, y + h - header_h + 3.0,
                               font_size=hdr_sz, align="right", bold=True,
                               color=colors.HexColor("#0F172A"))
            pdf_i18n.draw_text(c, pdf_i18n.translate_label("Amount", lang),
                               x + 3.0, y + h - header_h + 3.0,
                               font_size=hdr_sz, align="left", bold=True,
                               color=colors.HexColor("#0F172A"))
        else:
            c.drawString(x + 3.0, y + h - header_h + 3.0, "Description")
            c.drawRightString(x + w - 3.0, y + h - header_h + 3.0, "Amount")

        lines = [("Tuition Fee", f"Rs. {float(data.get('tuition_fee', 0)):,.0f}")]
        if float(data.get("concession", 0)) > 0:
            lines.append(("Concession", f"-Rs. {float(data.get('concession', 0)):,.0f}"))
        if float(data.get("late_penalty", 0)) > 0:
            lines.append(("Late Penalty", f"+Rs. {float(data.get('late_penalty', 0)):,.0f}"))
        if float(data.get("previous_dues", 0)) > 0:
            lines.append(("Previous Due", f"Rs. {float(data.get('previous_dues', 0)):,.0f}"))

        line_h = (h - header_h) / max(1, len(lines))
        curr_y = y + h - header_h
        c.setFont(font_family if font_family in ("Helvetica", "Times-Roman", "Courier") else "Helvetica", max(6.0, font_size - 1.5))
        for label, val in lines:
            curr_y -= line_h
            if "Concession" in label:
                c.setFillColor(colors.HexColor("#16A34A"))
            elif "Penalty" in label or "Previous" in label:
                c.setFillColor(colors.HexColor("#DC2626"))
            else:
                c.setFillColor(colors.HexColor("#334155"))
            if ur:
                lbl = pdf_i18n.translate_label(label, lang)
                pdf_i18n.draw_text(c, lbl, x + w - 3.0, curr_y + 2.0,
                                   font_size=max(6.0, font_size - 1.5),
                                   align="right",
                                   color=getattr(c, "_fillColor", None))
                c.drawString(x + 3.0, curr_y + 2.0, val)
            else:
                c.drawString(x + 3.0, curr_y + 2.0, label)
                c.drawRightString(x + w - 3.0, curr_y + 2.0, val)

    @classmethod
    def _draw_canvas_custom_table(
        cls,
        c: canvas.Canvas,
        x: float,
        y: float,
        w: float,
        h: float,
        elem: Dict[str, Any],
        data: Dict[str, Any],
        font_family: str,
        base_font_size: float,
        lang: str = "en",
    ):
        """
        Renders a fully customized Canva Table element into the ReportLab PDF Canvas.
        Respects custom cell content with dynamic variable interpolation, header styling,
        border modes (all/outer/inner/none), border styles/colors/widths, cell alignments,
        font weights/styles, background colors, and repeating fee row items.
        """
        el_style = elem.get("style", {}) or {}
        table_config = el_style.get("table_config") or {}
        raw_cells = table_config.get("cells", [])

        if not raw_cells:
            raw_cells = [
                [
                    {"id": "c_0_0", "content": "Fee Head", "is_header": True},
                    {"id": "c_0_1", "content": "Amount", "is_header": True, "style": {"text_align": "right"}},
                    {"id": "c_0_2", "content": "Discount", "is_header": True, "style": {"text_align": "right"}},
                ],
                [
                    {"id": "c_1_0", "content": "Tuition Fee"},
                    {"id": "c_1_1", "content": "{{tuition_fee}}", "style": {"text_align": "right"}},
                    {"id": "c_1_2", "content": "{{concession}}", "style": {"text_align": "right", "color": "#16A34A"}},
                ],
                [
                    {"id": "c_2_0", "content": "Transport / Lab"},
                    {"id": "c_2_1", "content": "Rs. 1,500", "style": {"text_align": "right"}},
                    {"id": "c_2_2", "content": "Rs. 0", "style": {"text_align": "right"}},
                ],
                [
                    {"id": "c_3_0", "content": "Total Net Payable", "style": {"font_weight": "bold"}},
                    {"id": "c_3_1", "content": "{{total_payable}}", "style": {"font_weight": "bold", "text_align": "right", "color": "#0284C7"}},
                    {"id": "c_3_2", "content": "-", "style": {"text_align": "right"}},
                ],
            ]

        def resolve_vars(txt: str) -> str:
            if not txt or not isinstance(txt, str):
                return ""
            tuition = float(data.get("tuition_fee", 5000))
            concession = float(data.get("concession", 0))
            penalty = float(data.get("late_penalty", 0))
            prev_due = float(data.get("previous_dues", 0))
            total = float(data.get("total_payable", 0))
            paid = float(data.get("amount_paid", data.get("amount", 0)))
            rem = float(data.get("remaining_balance", 0))

            replacements = {
                "{{student_name}}": str(data.get("student_name", "Student")),
                "{{parent_name}}": str(data.get("father_name", "")),
                "{{father_name}}": str(data.get("father_name", "")),
                "{{class}}": str(data.get("class_name", "")),
                "{{section}}": str(data.get("section", "")),
                "{{student_id}}": str(data.get("student_id_str", "")),
                "{{roll_number}}": str(data.get("roll_number", "")),
                "{{billing_month}}": str(data.get("billing_month", "")),
                "{{fee_month}}": str(data.get("billing_month", "")),
                "{{due_date}}": str(data.get("due_date", "")),
                "{{tuition_fee}}": f"Rs. {tuition:,.0f}",
                "{{amount}}": f"Rs. {tuition:,.0f}",
                "{{concession}}": f"Rs. {concession:,.0f}",
                "{{late_penalty}}": f"Rs. {penalty:,.0f}",
                "{{penalty}}": f"Rs. {penalty:,.0f}",
                "{{previous_due}}": f"Rs. {prev_due:,.0f}",
                "{{previous_balance}}": f"Rs. {prev_due:,.0f}",
                "{{total_payable}}": f"Rs. {total:,.0f}",
                "{{total}}": f"Rs. {total:,.0f}",
                "{{amount_paid}}": f"Rs. {paid:,.0f}",
                "{{paid}}": f"Rs. {paid:,.0f}",
                "{{remaining_balance}}": f"Rs. {rem:,.0f}",
                "{{remaining}}": f"Rs. {rem:,.0f}",
                "{{receipt_number}}": str(data.get("receipt_number", data.get("receipt_no", ""))),
                "{{payment_date}}": str(data.get("payment_date", "")),
                "{{payment_time}}": str(data.get("payment_time", "")),
                "{{payment_method}}": str(data.get("payment_method", "Cash")),
                "{{school_name}}": str(data.get("school_name", "")),
                "{{school_address}}": str(data.get("school_address", "")),
                "{{school_phone}}": str(data.get("school_phone", "")),
            }
            res = txt
            for k, v in replacements.items():
                if k in res:
                    res = res.replace(k, v)
            return res

        expanded_rows = []
        fee_items = data.get("fee_heads") or data.get("fee_items") or data.get("allocations")
        for row in raw_cells:
            is_repeating = any(bool(c.get("is_repeating_fee_row")) for c in row if isinstance(c, dict))
            if is_repeating and isinstance(fee_items, list) and len(fee_items) > 0:
                for item in fee_items:
                    row_copy = []
                    item_desc = item.get("head_name") or item.get("name") or "Tuition Fee"
                    item_amt = float(item.get("amount") or item.get("amount_paid") or 0)
                    for cell in row:
                        cell_copy = dict(cell)
                        c_text = cell_copy.get("content", "")
                        c_text = c_text.replace("Tuition Fee", item_desc).replace("{{tuition_fee}}", f"Rs. {item_amt:,.0f}")
                        cell_copy["content"] = c_text
                        row_copy.append(cell_copy)
                    expanded_rows.append(row_copy)
            else:
                expanded_rows.append(row)

        if not expanded_rows:
            return

        num_rows = len(expanded_rows)
        num_cols = max(len(r) for r in expanded_rows) if num_rows > 0 else 1

        col_widths_pct = table_config.get("column_widths_pct") or [100.0 / num_cols] * num_cols
        if len(col_widths_pct) != num_cols:
            col_widths_pct = [100.0 / num_cols] * num_cols
        total_pct = sum(col_widths_pct) or 100.0
        col_widths_pt = [(p / total_pct) * w for p in col_widths_pct]

        row_height_pt = h / max(1, num_rows)
        pad_pt = float(table_config.get("cell_padding_mm", 1.5)) * MM_TO_PT

        b_mode = table_config.get("border_mode", "all")
        b_width = float(table_config.get("border_width_pt", 1.0))
        b_color_hex = table_config.get("border_color", "#CBD5E1")
        b_color = colors.HexColor(b_color_hex) if b_color_hex.startswith("#") else colors.HexColor("#CBD5E1")
        b_style = table_config.get("border_style", "solid")

        has_header = bool(table_config.get("has_header_row", True))
        header_bg_hex = table_config.get("header_background_color", "#F1F5F9")
        header_txt_hex = table_config.get("header_text_color", "#0F172A")

        # Outer border
        if b_mode in ("all", "outer"):
            c.saveState()
            c.setStrokeColor(b_color)
            c.setLineWidth(b_width)
            if b_style == "dashed":
                c.setDash(4, 3)
            elif b_style == "dotted":
                c.setDash(2, 2)
            c.rect(x, y, w, h, fill=0, stroke=1)
            c.restoreState()

        for r_idx, row in enumerate(expanded_rows):
            is_header_row = (r_idx == 0 and has_header)
            cell_y = y + h - (r_idx + 1) * row_height_pt

            curr_x = x
            for c_idx, cell in enumerate(row):
                cell_w = col_widths_pt[c_idx] if c_idx < len(col_widths_pt) else (w / num_cols)
                c_style = cell.get("style", {}) if isinstance(cell, dict) else {}

                cell_bg_hex = c_style.get("background_color") or (header_bg_hex if is_header_row else None)
                if cell_bg_hex and cell_bg_hex != "transparent" and str(cell_bg_hex).startswith("#"):
                    c.saveState()
                    c.setFillColor(colors.HexColor(cell_bg_hex))
                    c.rect(curr_x, cell_y, cell_w, row_height_pt, fill=1, stroke=0)
                    c.restoreState()

                if b_mode in ("all", "inner"):
                    c.saveState()
                    c.setStrokeColor(b_color)
                    c.setLineWidth(b_width)
                    if b_style == "dashed":
                        c.setDash(4, 3)
                    elif b_style == "dotted":
                        c.setDash(2, 2)
                    c.rect(curr_x, cell_y, cell_w, row_height_pt, fill=0, stroke=1)
                    c.restoreState()

                raw_content = cell.get("content", "") if isinstance(cell, dict) else str(cell)
                resolved_text = resolve_vars(raw_content)

                if resolved_text:
                    cell_font_sz = float(c_style.get("font_size_pt", max(6.0, base_font_size * 0.9)))
                    is_cell_bold = c_style.get("font_weight") == "bold" or (is_header_row and table_config.get("header_font_weight") != "normal")
                    is_cell_italic = bool(c_style.get("is_italic", False))
                    is_cell_under = bool(c_style.get("is_underline", False))

                    f_family = c_style.get("font_family") or font_family
                    if f_family not in ("Helvetica", "Times-Roman", "Courier"):
                        f_family = "Helvetica"

                    if f_family in ("Helvetica", "Courier"):
                        if is_cell_bold and is_cell_italic:
                            cell_font_name = f"{f_family}-BoldOblique"
                        elif is_cell_bold:
                            cell_font_name = f"{f_family}-Bold"
                        elif is_cell_italic:
                            cell_font_name = f"{f_family}-Oblique"
                        else:
                            cell_font_name = f_family
                    elif f_family == "Times-Roman":
                        if is_cell_bold and is_cell_italic:
                            cell_font_name = "Times-BoldItalic"
                        elif is_cell_bold:
                            cell_font_name = "Times-Bold"
                        elif is_cell_italic:
                            cell_font_name = "Times-Italic"
                        else:
                            cell_font_name = "Times-Roman"
                    else:
                        cell_font_name = f"{f_family}-Bold" if is_cell_bold else f_family

                    cell_color_hex = c_style.get("color") or (header_txt_hex if is_header_row else el_style.get("color", "#0F172A"))
                    cell_color = colors.HexColor(cell_color_hex) if cell_color_hex and str(cell_color_hex).startswith("#") else colors.HexColor("#0F172A")
                    cell_align = c_style.get("text_align", "left")

                    c.saveState()
                    c.setFillColor(cell_color)
                    c.setFont(cell_font_name, cell_font_sz)
                    cls._draw_aligned_text(
                        c=c,
                        text=resolved_text,
                        x=curr_x,
                        y=cell_y,
                        w=cell_w,
                        h=row_height_pt,
                        font_size=cell_font_sz,
                        align=cell_align,
                        is_underline=is_cell_under,
                        pad_l=pad_pt,
                        pad_r=pad_pt,
                        font_name=cell_font_name,
                        lang=lang,
                    )
                    c.restoreState()

                curr_x += cell_w

    @classmethod
    def _render_canvas_elements(
        cls,

        c: canvas.Canvas,
        x: float,
        y: float,
        w: float,
        h: float,
        canvas_elements: List[Dict[str, Any]],
        data: Dict[str, Any],
        styling: Dict[str, Any],
        header_text: str,
        footer_text: str,
        lang: str = "en",
    ):
        border_style = styling.get("border_style", "solid")
        border_width = float(styling.get("border_width_pt", 1.0))
        border_hex = styling.get("border_color", "#94A3B8")
        if border_style != "none":
            border_col = colors.HexColor(border_hex) if border_hex.startswith("#") else colors.HexColor("#94A3B8")
            c.setStrokeColor(border_col)
            c.setLineWidth(border_width)
            if border_style == "dashed":
                c.setDash(4, 3)
        # Enforce protected QuantumAi Company Footer presence
        elements_copy = list(canvas_elements)
        if not any(e.get("element_type") == "quantumai_footer" or e.get("id") == "el_quantumai_footer" for e in elements_copy if isinstance(e, dict)):
            vch_w_mm = w / MM_TO_PT
            vch_h_mm = h / MM_TO_PT
            el_w_mm = min(170.0, max(40.0, vch_w_mm - 20.0))
            elements_copy.append({
                "id": "el_quantumai_footer",
                "element_type": "quantumai_footer",
                "label": "🔒 QuantumAi Footer",
                "category": "other",
                "x": round((vch_w_mm - el_w_mm) / 2.0, 1),
                "y": max(0.0, round(vch_h_mm - 8.0, 1)),
                "width": el_w_mm,
                "height": 6.0,
                "is_visible": True,
                "is_locked": False,
                "is_protected": True,
                "z_index": len(elements_copy) + 1,
                "style": {
                    "custom_content": "Powered by QuantumAi | +92 314 1976210",
                    "font_family": "Helvetica",
                    "font_size_pt": 7.0,
                    "font_weight": "normal",
                    "is_italic": False,
                    "is_underline": False,
                    "text_align": "center",
                    "color": "#64748B",
                },
            })

        sorted_elements = sorted(elements_copy, key=lambda el: el.get("z_index", 1) if isinstance(el, dict) else 1)

        for elem in sorted_elements:
            if not isinstance(elem, dict) or not elem.get("is_visible", True):
                continue

            el_type = elem.get("element_type", "custom_text")
            el_style = elem.get("style", {}) or {}

            el_x = x + (float(elem.get("x", 0.0)) * MM_TO_PT)
            el_y = y + h - ((float(elem.get("y", 0.0)) + float(elem.get("height", 10.0))) * MM_TO_PT)
            el_w = float(elem.get("width", 50.0)) * MM_TO_PT
            el_h = float(elem.get("height", 10.0)) * MM_TO_PT

            radius_pt = float(el_style.get("border_radius_mm", 0.0)) * MM_TO_PT
            pad_l = float(el_style.get("padding_left_mm", 1.0)) * MM_TO_PT
            pad_r = float(el_style.get("padding_right_mm", 1.0)) * MM_TO_PT

            bg_color = el_style.get("background_color")
            if bg_color and bg_color != "transparent" and bg_color.startswith("#"):
                c.setFillColor(colors.HexColor(bg_color))
                c.roundRect(el_x, el_y, el_w, el_h, max(0.0, radius_pt), fill=1, stroke=0)

            b_mode = el_style.get("border_mode", "none")
            b_width = float(el_style.get("border_width_pt", 1.0))
            b_color_hex = el_style.get("border_color", "#CBD5E1")
            b_color = colors.HexColor(b_color_hex) if b_color_hex.startswith("#") else colors.HexColor("#CBD5E1")

            if b_mode == "full":
                c.setStrokeColor(b_color)
                c.setLineWidth(b_width)
                c.roundRect(el_x, el_y, el_w, el_h, max(0.0, radius_pt), fill=0, stroke=1)
            elif b_mode == "custom":
                c.setStrokeColor(b_color)
                c.setLineWidth(b_width)
                if el_style.get("border_top"):
                    c.line(el_x, el_y + el_h, el_x + el_w, el_y + el_h)
                if el_style.get("border_bottom"):
                    c.line(el_x, el_y, el_x + el_w, el_y)
                if el_style.get("border_left"):
                    c.line(el_x, el_y, el_x, el_y + el_h)
                if el_style.get("border_right"):
                    c.line(el_x + el_w, el_y, el_x + el_w, el_y + el_h)

            font_family = el_style.get("font_family", "Helvetica")
            if font_family not in ("Helvetica", "Times-Roman", "Courier"):
                font_family = "Helvetica"

            is_bold = el_style.get("font_weight") == "bold"
            is_italic = bool(el_style.get("is_italic", False))
            is_underline = bool(el_style.get("is_underline", False))

            if font_family in ("Helvetica", "Courier"):
                if is_bold and is_italic:
                    font_name = f"{font_family}-BoldOblique"
                elif is_bold:
                    font_name = f"{font_family}-Bold"
                elif is_italic:
                    font_name = f"{font_family}-Oblique"
                else:
                    font_name = font_family
            elif font_family == "Times-Roman":
                if is_bold and is_italic:
                    font_name = "Times-BoldItalic"
                elif is_bold:
                    font_name = "Times-Bold"
                elif is_italic:
                    font_name = "Times-Italic"
                else:
                    font_name = "Times-Roman"
            else:
                font_name = f"{font_family}-Bold" if is_bold else font_family

            font_size = float(el_style.get("font_size_pt", 9.0))
            text_color_hex = el_style.get("color", "#0F172A")
            text_color = colors.HexColor(text_color_hex) if text_color_hex.startswith("#") else colors.HexColor("#0F172A")
            c.setFillColor(text_color)
            c.setFont(font_name, font_size)

            align = el_style.get("text_align", "left")

            if el_type == "school_logo":
                logo_data = data.get("logo_data")
                if logo_data and logo_data.startswith("data:image"):
                    try:
                        import base64, io
                        header_str, b64_str = logo_data.split(",", 1)
                        img_bytes = base64.b64decode(b64_str)
                        img_stream = io.BytesIO(img_bytes)
                        c.drawImage(ImageReader(img_stream), el_x, el_y, el_w, el_h, preserveAspectRatio=True, mask='auto')
                    except Exception:
                        pass
            elif el_type == "school_name":
                txt = data.get("school_name", "")
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "school_address":
                txt = data.get("school_address", "")
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "school_phone":
                txt = f"Tel: {data.get('school_phone', '')}" if data.get("school_phone") else ""
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "voucher_title" or el_type == "receipt_title":
                default_title = "PAYMENT RECEIPT" if el_type == "receipt_title" else "STUDENT FEE VOUCHER"
                txt = (el_style.get("custom_content") or header_text or default_title).upper()
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "receipt_number":
                rec_num = data.get("receipt_number", data.get("receipt_no", "REC-2026-XXXXXXXX-000125"))
                txt = f"Receipt #: {rec_num}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)

            elif el_type == "payment_date":
                p_date = data.get("payment_date", datetime.now().strftime("%d %b %Y"))
                txt = f"Date: {p_date}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "payment_time":
                p_time = data.get("payment_time", "")
                txt = f"Time: {p_time}" if p_time else ""
                if txt:
                    cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "payment_method":
                p_method = data.get("payment_method", data.get("payment_mode", "Cash"))
                txt = f"Payment Mode: {p_method}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "amount_paid":
                paid = float(data.get("amount_paid", data.get("amount", 0.0)))
                txt = f"Amount Paid: Rs. {paid:,.0f}"
                c.setFont(f"{font_family}-Bold" if font_family in ("Helvetica", "Times-Roman", "Courier") else "Helvetica-Bold", font_size)
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "previous_balance":
                prev_bal = float(data.get("previous_balance", data.get("previous_dues", 0.0)))
                txt = f"Previous Balance: Rs. {prev_bal:,.0f}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "remaining_balance":
                rem_bal = float(data.get("remaining_balance", 0.0))
                txt = f"Remaining Balance: Rs. {rem_bal:,.0f}"
                c.setFont(f"{font_family}-Bold" if font_family in ("Helvetica", "Times-Roman", "Courier") else "Helvetica-Bold", font_size)
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "fee_heads":
                cls._draw_canvas_fee_table(c, el_x, el_y, el_w, el_h, data, font_family, font_size, lang=lang)
            elif el_type == "student_name":
                txt = f"Student: {data.get('student_name', '')}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "parent_name":
                txt = f"Father: {data.get('father_name', '')}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "class":
                txt = f"Class: {data.get('class_name', '')}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "section":
                txt = f"Sec: {data.get('section', '')}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "student_id":
                txt = f"ID: {data.get('student_id_str', '')}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "roll_number":
                txt = f"Roll: {data.get('roll_number', '')}"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "fee_table":
                cls._draw_canvas_fee_table(c, el_x, el_y, el_w, el_h, data, font_family, font_size, lang=lang)
            elif el_type == "concession":
                conc = float(data.get("concession", 0.0))
                txt = f"Concession: -Rs. {conc:,.0f}" if conc > 0 else ""
                if txt:
                    c.setFillColor(colors.HexColor("#16A34A"))
                    cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "late_penalty":
                pen = float(data.get("late_penalty", 0.0))
                txt = f"Late Penalty: +Rs. {pen:,.0f}" if pen > 0 else ""
                if txt:
                    c.setFillColor(colors.HexColor("#DC2626"))
                    cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "previous_due":
                arr = float(data.get("previous_dues", 0.0))
                txt = f"Previous Due: Rs. {arr:,.0f}" if arr > 0 else ""
                if txt:
                    c.setFillColor(colors.HexColor("#DC2626"))
                    cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "total_payable":
                tot = float(data.get("total_payable", 0.0))
                txt = f"Total Net Payable: Rs. {tot:,.0f}"
                c.setFont(f"{font_family}-Bold" if font_family in ("Helvetica", "Times-Roman", "Courier") else "Helvetica-Bold", font_size)
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "footer":
                txt = el_style.get("custom_content") or footer_text or "Please retain for fee records."
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "custom_text":
                txt = el_style.get("custom_content") or elem.get("label", "Custom Text")
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)
            elif el_type == "table":
                cls._draw_canvas_custom_table(c, el_x, el_y, el_w, el_h, elem, data, font_family, font_size, lang=lang)
            elif el_type == "quantumai_footer":
                txt = "Powered by QuantumAi | +92 314 1976210"
                cls._draw_aligned_text(c, txt, el_x, el_y, el_w, el_h, font_size, align, is_underline, pad_l, pad_r, font_name, lang=lang)

    @classmethod
    def render_voucher_tile(
        cls,
        c: canvas.Canvas,
        x: float,
        y: float,
        w: float,
        h: float,
        data: Dict[str, Any],
        styling: Dict[str, Any],
        fields_config: List[Dict[str, Any]],
        header_text: str,
        footer_text: str,
        custom_notes: str,
        base_w: Optional[float] = None,
        base_h: Optional[float] = None,
        lang: str = "en",
    ):
        """
        Renders a single customized voucher within a bounding box (x, y, w, h) in points.
        Scales proportionally from base unscaled dimensions (base_w, base_h) preserving 100% of Canva elements.
        """
        c.saveState()

        orig_w = base_w or w
        orig_h = base_h or h

        scale_factor = min(w / max(1.0, orig_w), h / max(1.0, orig_h))

        c.translate(x, y)
        if abs(scale_factor - 1.0) > 1e-4:
            c.scale(scale_factor, scale_factor)

        # If Canva master elements are present, render them directly at unscaled base coordinates
        if styling.get("canvas_elements"):
            cls._render_canvas_elements(
                c=c,
                x=0,
                y=0,
                w=orig_w,
                h=orig_h,
                canvas_elements=styling["canvas_elements"],
                data=data,
                styling=styling,
                header_text=header_text,
                footer_text=footer_text,
                lang=lang,
            )
            c.restoreState()
            return

        # 1. Outer Box Border
        border_style = styling.get("border_style", "solid")
        border_width = float(styling.get("border_width_pt", 1.0))
        border_hex = styling.get("border_color", "#94A3B8")
        primary_hex = styling.get("primary_color", "#0F172A")
        accent_hex = styling.get("accent_color", "#0284C7")

        border_col = colors.HexColor(border_hex) if border_hex.startswith("#") else colors.HexColor("#94A3B8")
        primary_col = colors.HexColor(primary_hex) if primary_hex.startswith("#") else colors.HexColor("#0F172A")
        accent_col = colors.HexColor(accent_hex) if accent_hex.startswith("#") else colors.HexColor("#0284C7")

        if border_style != "none":
            c.setStrokeColor(border_col)
            c.setLineWidth(border_width)
            if border_style == "dashed":
                c.setDash(4, 3)
            c.roundRect(0, 0, orig_w, orig_h, 4, fill=0, stroke=1)
            c.setDash()

        pad = 8.0  # Internal padding in points
        inner_x = pad
        inner_w = orig_w - (2 * pad)
        top_y = orig_h - pad

        font_name = styling.get("font_family", "Helvetica")
        if font_name not in ("Helvetica", "Times-Roman", "Courier"):
            font_name = "Helvetica"

        bold_font = f"{font_name}-Bold" if font_name in ("Helvetica", "Times-Roman", "Courier") else "Helvetica-Bold"

        field_map = {f["field_id"]: f for f in fields_config}
        ur = pdf_i18n.normalize_lang(lang) == "ur"

        def draw_line(txt, dx, dy, size, align="left", bold=False):
            txt = pdf_i18n.translate_label(str(txt), lang)
            pdf_i18n.draw_text(
                c, txt, dx, dy,
                font_name=bold_font if bold else font_name,
                font_size=size, align=align, bold=bold,
                color=getattr(c, "_fillColor", None))

        # 2. Header & Branding Section
        curr_y = top_y

        show_logo = field_map.get("school_logo", {}).get("is_visible", True)
        show_school_name = field_map.get("school_name", {}).get("is_visible", True)
        show_addr = field_map.get("school_address", {}).get("is_visible", True)
        show_phone = field_map.get("school_phone", {}).get("is_visible", True)

        if show_school_name:
            c.setFillColor(primary_col)
            title_sz = min(14.0, max(8.0, float(styling.get("title_font_size", 14.0))))
            c.setFont(bold_font, title_sz)
            c.drawCentredString(orig_w / 2, curr_y - title_sz, data.get("school_name", ""))
            curr_y -= (title_sz + 3)

        if show_addr or show_phone:
            c.setFillColor(colors.HexColor("#64748B"))
            c.setFont(font_name, 7.0)
            sub_parts = []
            if show_addr and data.get("school_address"):
                sub_parts.append(data["school_address"])
            if show_phone and data.get("school_phone"):
                sub_parts.append(f"Tel: {data['school_phone']}")
            if sub_parts:
                c.drawCentredString(orig_w / 2, curr_y - 7.0, " • ".join(sub_parts))
                curr_y -= 10.0

        # Divider line below branding
        c.setStrokeColor(colors.HexColor("#E2E8F0"))
        c.setLineWidth(0.75)
        c.line(inner_x, curr_y - 2, inner_x + inner_w, curr_y - 2)
        curr_y -= 8.0

        # 3. Voucher Title & Billing Cycle Bar
        vch_title = header_text or "STUDENT FEE VOUCHER"
        c.setFillColor(accent_col)
        c.setFont(bold_font, 9.5)
        draw_line(vch_title.upper(), inner_x + inner_w if ur else inner_x, curr_y - 8, 9.5, align="right" if ur else "left", bold=True)

        show_month = field_map.get("billing_month", {}).get("is_visible", True)
        if show_month:
            c.setFillColor(colors.HexColor("#0284C7"))
            c.setFont(bold_font, 8.5)
            c.drawString(inner_x, curr_y - 8, data.get("billing_month", "")) if ur else c.drawRightString(inner_x + inner_w, curr_y - 8, data.get("billing_month", ""))

        curr_y -= 15.0

        # 4. Student Information Box
        show_student_box = styling.get("show_student_box", True)
        if show_student_box:
            box_h = 42.0 if ur else 32.0
            box_y = curr_y - box_h
            c.setFillColor(colors.HexColor("#F8FAFC"))
            c.setStrokeColor(colors.HexColor("#E2E8F0"))
            c.setLineWidth(0.5)
            c.roundRect(inner_x, box_y, inner_w, box_h, 3, fill=1, stroke=1)

            c.setFillColor(colors.HexColor("#0F172A"))
            c.setFont(font_name, 7.5)

            # Left column
            s_name_lbl = field_map.get("student_name", {}).get("label", "Student")
            s_id_lbl = field_map.get("student_id", {}).get("label", "ID")
            f_name_lbl = field_map.get("father_name", {}).get("label", "Father")
            cls_lbl = field_map.get("class_section", {}).get("label", "Class")

            if ur:
                # RTL: each column right-aligned within its half.
                draw_line(f"{s_name_lbl}: {data.get('student_name', '')}", inner_x + inner_w - 6, box_y + 27, 7.5, align="right")
                draw_line(f"{f_name_lbl}: {data.get('father_name', '')}", inner_x + inner_w - 6, box_y + 10, 7.5, align="right")
                draw_line(f"{s_id_lbl}: {data.get('student_id_str', '')}", inner_x + (inner_w / 2) - 6, box_y + 27, 7.5, align="right")
                draw_line(f"{cls_lbl}: {data.get('class_section', '')}", inner_x + (inner_w / 2) - 6, box_y + 10, 7.5, align="right")
            else:
                c.drawString(inner_x + 6, box_y + 20, f"{s_name_lbl}: {data.get('student_name', '')}")
                c.drawString(inner_x + 6, box_y + 8, f"{f_name_lbl}: {data.get('father_name', '')}")
                c.drawString(inner_x + (inner_w / 2) + 6, box_y + 20, f"{s_id_lbl}: {data.get('student_id_str', '')}")
                c.drawString(inner_x + (inner_w / 2) + 6, box_y + 8, f"{cls_lbl}: {data.get('class_section', '')}")

            curr_y = box_y - 8.0

        # 5. Fee Breakdown Table
        fee_rows = []
        if data.get("tuition_fee", 0) > 0 and field_map.get("tuition_fee", {}).get("is_visible", True):
            fee_rows.append((field_map.get("tuition_fee", {}).get("label", "Tuition Fee"), f"Rs. {data['tuition_fee']:,.0f}"))
        if data.get("transport_fee", 0) > 0 and field_map.get("transport_fee", {}).get("is_visible", True):
            fee_rows.append((field_map.get("transport_fee", {}).get("label", "Transport Fee"), f"Rs. {data['transport_fee']:,.0f}"))
        if data.get("concession", 0) > 0 and field_map.get("concession", {}).get("is_visible", True):
            fee_rows.append((f"- {field_map.get('concession', {}).get('label', 'Fee Concession')}", f"-Rs. {data['concession']:,.0f}"))
        if data.get("late_penalty", 0) > 0 and field_map.get("late_penalty", {}).get("is_visible", True):
            fee_rows.append((field_map.get("late_penalty", {}).get("label", "Late Payment Surcharge"), f"+Rs. {data['late_penalty']:,.0f}"))
        if data.get("previous_dues", 0) > 0 and field_map.get("previous_dues", {}).get("is_visible", True):
            fee_rows.append((field_map.get("previous_dues", {}).get("label", "Previous Arrears / Dues"), f"+Rs. {data['previous_dues']:,.0f}"))

        if not fee_rows:
            fee_rows.append(("Monthly Tuition Fee", f"Rs. {data.get('total_payable', 0):,.0f}"))

        tbl_header_h = 19.0 if ur else 14.0
        tbl_row_h = 17.0 if ur else 12.0
        tbl_h = tbl_header_h + (len(fee_rows) * tbl_row_h)
        tbl_y = curr_y - tbl_h

        # Table header background
        c.setFillColor(colors.HexColor("#F1F5F9"))
        c.rect(inner_x, tbl_y + (len(fee_rows) * tbl_row_h), inner_w, tbl_header_h, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#475569"))
        c.setFont(bold_font, 7.0)
        if ur:
            draw_line("FEE PARTICULARS", inner_x + inner_w - 6, tbl_y + (len(fee_rows) * tbl_row_h) + 4, 7.0, align="right", bold=True)
            draw_line("AMOUNT (PKR)", inner_x + 6, tbl_y + (len(fee_rows) * tbl_row_h) + 4, 7.0, align="left", bold=True)
        else:
            c.drawString(inner_x + 6, tbl_y + (len(fee_rows) * tbl_row_h) + 4, "FEE PARTICULARS")
            c.drawRightString(inner_x + inner_w - 6, tbl_y + (len(fee_rows) * tbl_row_h) + 4, "AMOUNT (PKR)")

        # Table rows
        for i, (item_lbl, item_val) in enumerate(fee_rows):
            row_y = tbl_y + ((len(fee_rows) - 1 - i) * tbl_row_h)
            if i % 2 == 1:
                c.setFillColor(colors.HexColor("#F8FAFC"))
                c.rect(inner_x, row_y, inner_w, tbl_row_h, fill=1, stroke=0)

            c.setStrokeColor(colors.HexColor("#E2E8F0"))
            c.setLineWidth(0.5)
            c.line(inner_x, row_y, inner_x + inner_w, row_y)

            c.setFont(font_name, 7.0)
            if item_lbl.startswith("-"):
                c.setFillColor(colors.HexColor("#16A34A"))
            elif item_lbl.startswith("+"):
                c.setFillColor(colors.HexColor("#DC2626"))
            else:
                c.setFillColor(colors.HexColor("#334155"))

            if ur:
                draw_line(item_lbl, inner_x + inner_w - 6, row_y + 3.5, 7.0, align="right")
                c.drawString(inner_x + 6, row_y + 3.5, item_val)
            else:
                c.drawString(inner_x + 6, row_y + 3.5, item_lbl)
                c.drawRightString(inner_x + inner_w - 6, row_y + 3.5, item_val)

        curr_y = tbl_y - 6.0

        # 6. Total Payable Banner Box
        show_total = field_map.get("total_payable", {}).get("is_visible", True)
        if show_total:
            tot_h = 26.0 if ur else 20.0
            tot_box_y = curr_y - tot_h
            c.setFillColor(colors.HexColor("#EFF6FF"))
            c.setStrokeColor(colors.HexColor("#BFDBFE"))
            c.setLineWidth(0.75)
            c.roundRect(inner_x, tot_box_y, inner_w, tot_h, 3, fill=1, stroke=1)

            c.setFillColor(primary_col)
            c.setFont(bold_font, 8.5)
            draw_line("TOTAL AMOUNT PAYABLE:", inner_x + inner_w - 6 if ur else inner_x + 6, tot_box_y + 6.0, 8.5, align="right" if ur else "left", bold=True)

            if data.get("due_date"):
                c.setFont(font_name, 7.0)
                c.setFillColor(colors.HexColor("#64748B"))
                draw_line(f"(Due: {data['due_date']})", inner_x + inner_w - 105 if ur else inner_x + 70, tot_box_y + 5.5, 7.0, align="right" if ur else "left")

            c.setFillColor(accent_col)
            c.setFont(bold_font, 10.5)
            if ur:
                c.drawString(inner_x + 6, tot_box_y + 4.5, f"Rs. {data['total_payable']:,.0f}")
            else:
                c.drawRightString(inner_x + inner_w - 6, tot_box_y + 4.5, f"Rs. {data['total_payable']:,.0f}")
            curr_y -= (tot_h + 8.0)

        # 7. Signatures Section
        show_sigs = styling.get("show_signature_section", True)
        if show_sigs:
            sig_y = pad + 18.0
            c.setStrokeColor(colors.HexColor("#CBD5E1"))
            c.setLineWidth(0.5)
            c.line(inner_x + 4, sig_y + 8, inner_x + 60, sig_y + 8)
            c.line(inner_x + inner_w - 60, sig_y + 8, inner_x + inner_w - 4, sig_y + 8)

            c.setFillColor(colors.HexColor("#64748B"))
            c.setFont(font_name, 6.5)
            draw_line("Cashier Signature", inner_x + 60 if ur else inner_x + 4, sig_y, 6.5, align="right" if ur else "left")
            draw_line("Parent Signature", inner_x + inner_w - 4, sig_y, 6.5, align="right")

        # 8. Footer & Policy Notes
        show_footer = styling.get("show_footer_notice", True)
        if show_footer and (footer_text or custom_notes):
            ftr_y = pad + (12.0 if ur else 6.0)
            c.setFillColor(colors.HexColor("#94A3B8"))
            c.setFont(font_name, 6.0)
            note_str = footer_text or custom_notes
            draw_line(note_str[:85], orig_w / 2, ftr_y, 6.0, align="center")

        # 9. Protected QuantumAi Company Footer
        c.setFillColor(colors.HexColor("#64748B"))
        c.setFont("Helvetica", 5.5)
        c.drawCentredString(orig_w / 2, pad + 1.0, "Powered by QuantumAi | +92 314 1976210")

        c.restoreState()

    @classmethod
    def generate_custom_voucher_sheet_pdf(
        cls,
        db: Session,
        template: VoucherTemplate,
        student_records: List[Dict[str, Any]],
        output_path: Path,
        lang: str = "en",
    ) -> Dict[str, Any]:
        """
        Builds physical PDF pages placing N vouchers per page in an automatic,
        proportionally scaled grid (C x R) with 100% aspect ratio fidelity and zero cropping.
        """
        # 1. Paper Geometry
        paper_w_pt, paper_h_pt = cls.get_paper_dimensions_pt(
            paper_size=template.paper_size,
            orientation=template.orientation,
            custom_w_mm=template.custom_paper_width_mm,
            custom_h_mm=template.custom_paper_height_mm,
        )

        margin_top_pt = float(template.margin_top_mm if template.margin_top_mm is not None else 10.0) * MM_TO_PT
        margin_bottom_pt = float(template.margin_bottom_mm if template.margin_bottom_mm is not None else 10.0) * MM_TO_PT
        margin_left_pt = float(template.margin_left_mm if template.margin_left_mm is not None else 10.0) * MM_TO_PT
        margin_right_pt = float(template.margin_right_mm if template.margin_right_mm is not None else 10.0) * MM_TO_PT

        base_vch_w_pt = float(template.voucher_width_mm if template.voucher_width_mm is not None else 190.0) * MM_TO_PT
        base_vch_h_pt = float(template.voucher_height_mm if template.voucher_height_mm is not None else 277.0) * MM_TO_PT
        gap_h_pt = float(template.gap_horizontal_mm if template.gap_horizontal_mm is not None else 0.0) * MM_TO_PT
        gap_v_pt = float(template.gap_vertical_mm if template.gap_vertical_mm is not None else 5.0) * MM_TO_PT

        printable_w = max(10.0, paper_w_pt - (margin_left_pt + margin_right_pt))
        printable_h = max(10.0, paper_h_pt - (margin_top_pt + margin_bottom_pt))

        # Target vouchers per page (0 = auto-fit default to 1)
        vouchers_per_page = template.vouchers_per_page if template.vouchers_per_page > 0 else 1

        # Derive optimal grid arrangement (cols x rows)
        is_landscape = paper_w_pt >= paper_h_pt
        if vouchers_per_page == 1:
            actual_cols, actual_rows = 1, 1
        elif vouchers_per_page == 2:
            actual_cols, actual_rows = (2, 1) if is_landscape else (1, 2)
        elif vouchers_per_page == 3:
            actual_cols, actual_rows = (3, 1) if is_landscape else (1, 3)
        elif vouchers_per_page == 4:
            actual_cols, actual_rows = 2, 2
        elif vouchers_per_page <= 6:
            actual_cols, actual_rows = (3, 2) if is_landscape else (2, 3)
        else:
            actual_cols = math.ceil(math.sqrt(vouchers_per_page))
            actual_rows = math.ceil(vouchers_per_page / actual_cols)

        # Available space per cell
        cell_w_pt = max(10.0, (printable_w - max(0, actual_cols - 1) * gap_h_pt) / actual_cols)
        cell_h_pt = max(10.0, (printable_h - max(0, actual_rows - 1) * gap_v_pt) / actual_rows)

        # Proportional scale factor
        scale_x = cell_w_pt / max(1.0, base_vch_w_pt)
        scale_y = cell_h_pt / max(1.0, base_vch_h_pt)
        scale_factor = min(1.0, scale_x, scale_y)

        scaled_w_pt = base_vch_w_pt * scale_factor
        scaled_h_pt = base_vch_h_pt * scale_factor

        c = canvas.Canvas(str(output_path), pagesize=(paper_w_pt, paper_h_pt))

        styling = template.styling_config or {}
        fields_config = template.fields_config or []

        # Split students into pages
        total_students = len(student_records)
        total_pages = max(1, (total_students + vouchers_per_page - 1) // vouchers_per_page)

        for page_idx in range(total_pages):
            page_students = student_records[page_idx * vouchers_per_page : (page_idx + 1) * vouchers_per_page]

            for vch_idx, student_data in enumerate(page_students):
                col_idx = vch_idx % actual_cols
                row_idx = vch_idx // actual_cols

                # Cell coordinates
                cell_left_x = margin_left_pt + col_idx * (cell_w_pt + gap_h_pt)
                cell_top_y = paper_h_pt - margin_top_pt - row_idx * (cell_h_pt + gap_v_pt)

                # Center scaled voucher inside cell
                offset_x = (cell_w_pt - scaled_w_pt) / 2.0
                offset_y = (cell_h_pt - scaled_h_pt) / 2.0

                vch_x = cell_left_x + offset_x
                vch_y = cell_top_y - cell_h_pt + offset_y

                cls.render_voucher_tile(
                    c=c,
                    x=vch_x,
                    y=vch_y,
                    w=scaled_w_pt,
                    h=scaled_h_pt,
                    data=student_data,
                    styling=styling,
                    fields_config=fields_config,
                    header_text=template.header_text or "STUDENT FEE VOUCHER",
                    footer_text=template.footer_text or "",
                    custom_notes=template.custom_notes or "",
                    base_w=base_vch_w_pt,
                    base_h=base_vch_h_pt,
                    lang=lang,
                )

            c.showPage()

        c.save()

        file_size = output_path.stat().st_size if output_path.exists() else 0
        return {
            "pages_count": total_pages,
            "vouchers_per_page": vouchers_per_page,
            "total_vouchers": total_students,
            "paper_size": template.paper_size,
            "orientation": template.orientation,
            "file_size_bytes": file_size,
        }

    @classmethod
    def generate_preview_pdf(
        cls,
        db: Session,
        template_id: Optional[int] = None,
        template_override: Optional[Dict[str, Any]] = None,
        lang: str = "en",
    ) -> Dict[str, Any]:
        """
        Generates sample preview PDF with realistic mock data reflecting current/unsaved template.
        """
        cls.cleanup_old_vouchers()

        if template_id:
            template = VoucherTemplateService.get_template_by_id(db, template_id)
        else:
            template = VoucherTemplateService.get_active_template(db, "default")

        # Apply in-memory overrides if provided (for live preview before saving)
        if template_override:
            for k, v in template_override.items():
                if v is not None and hasattr(template, k):
                    setattr(template, k, v)

        profile = SchoolProfileService.get_profile(db)
        profile_dict = {
            "school_name": profile.school_name,
            "address": profile.address,
            "phone": profile.phone,
            "email": profile.email,
            "logo_data": profile.logo_data,
        }

        sample_students = [
            cls._get_sample_voucher_data(profile_dict),
            {**cls._get_sample_voucher_data(profile_dict), "student_name": "Ayesha Tariq", "student_id_str": "STU-002", "roll_number": "15"},
            {**cls._get_sample_voucher_data(profile_dict), "student_name": "Hamza Farooq", "student_id_str": "STU-003", "roll_number": "16"},
            {**cls._get_sample_voucher_data(profile_dict), "student_name": "Zainab Bibi", "student_id_str": "STU-004", "roll_number": "17"},
        ][: template.vouchers_per_page]

        file_id = uuid.uuid4().hex[:12]
        output_filename = f"custom_vch_preview_{file_id}.pdf"
        output_path = get_temp_vouchers_dir() / output_filename

        meta = cls.generate_custom_voucher_sheet_pdf(
            db=db,
            template=template,
            student_records=sample_students,
            output_path=output_path,
            lang=lang,
        )

        return {
            "success": True,
            "file_id": f"preview_{file_id}",
            "filename": output_filename,
            "download_url": f"/api/v1/voucher-templates/download-pdf/preview_{file_id}",
            **meta,
        }

    @classmethod
    def generate_real_vouchers_pdf(
        cls,
        db: Session,
        student_ids: Optional[List[int]] = None,
        class_name: Optional[str] = None,
        section: Optional[str] = None,
        billing_month: Optional[str] = None,
        template_id: Optional[int] = None,
        template_override: Optional[Dict[str, Any]] = None,
        lang: str = "en",
    ) -> Dict[str, Any]:
        """
        Generates physical customized PDF sheets for real enrolled student records.
        """
        cls.cleanup_old_vouchers()

        if template_id:
            template = VoucherTemplateService.get_template_by_id(db, template_id)
        else:
            template = VoucherTemplateService.get_active_template(db, "default")

        # Apply in-memory overrides if provided
        if template_override:
            for k, v in template_override.items():
                if v is not None and hasattr(template, k):
                    setattr(template, k, v)

        profile = SchoolProfileService.get_profile(db)
        profile_dict = {
            "school_name": profile.school_name,
            "address": profile.address,
            "phone": profile.phone,
            "email": profile.email,
            "logo_data": profile.logo_data,
        }

        # Resolve student IDs with predictable, stable sorting
        if student_ids and len(student_ids) > 0:
            target_ids = [s for s in student_ids if s is not None]
        else:
            query = db.query(Student).filter(Student.status == "Active")
            if class_name and class_name != "All":
                query = query.filter(Student.class_name == class_name)
            if section and section != "All":
                query = query.filter(Student.section == section)
            students = query.order_by(
                Student.class_name.asc(),
                Student.section.asc(),
                Student.id.asc(),
            ).all()
            target_ids = [s.id for s in students]

        student_records = []
        for sid in target_ids:
            try:
                rec = cls._get_real_student_voucher_data(
                    db=db,
                    student_id=sid,
                    billing_month=billing_month,
                    profile_data=profile_dict,
                )
                student_records.append(rec)
            except Exception as ex:
                logger.warning(f"Could not prepare custom voucher data for student {sid}: {ex}")

        if not student_records:
            raise AppException("No valid student records found to generate vouchers.", status_code=400)

        file_id = uuid.uuid4().hex[:12]
        output_filename = f"custom_vch_{file_id}.pdf"
        output_path = get_temp_vouchers_dir() / output_filename

        meta = cls.generate_custom_voucher_sheet_pdf(
            db=db,
            template=template,
            student_records=student_records,
            output_path=output_path,
            lang=lang,
        )

        return {
            "success": True,
            "file_id": file_id,
            "filename": output_filename,
            "download_url": f"/api/v1/voucher-templates/download-pdf/{file_id}",
            **meta,
        }


custom_voucher_pdf_service = CustomVoucherPDFService()
