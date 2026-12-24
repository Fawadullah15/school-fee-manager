"""
Voucher PDF Generation & Temporary File Management Service

Generates clean, professional fee vouchers using ReportLab and manages
temporary local storage with automatic TTL-based cleanup.
"""

import os
import time
import uuid
import logging
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any

from sqlalchemy.orm import Session
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    HRFlowable,
    KeepTogether,
)

from backend.app.core.config import get_temp_vouchers_dir
from backend.app.core.errors import AppException
from backend.app.models.student import Student
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.services.school_profile_service import SchoolProfileService
from backend.app.services.fee_generation_service import fee_generation_service

logger = logging.getLogger(__name__)

# Temporary voucher retention TTL (1 hour default)
VOUCHER_RETENTION_SECONDS = 3600


class VoucherPDFService:
    @staticmethod
    def cleanup_old_vouchers(retention_seconds: int = VOUCHER_RETENTION_SECONDS) -> int:
        """
        Safely removes temporary voucher PDF files older than the retention threshold.
        Never crashes the application on individual file cleanup failures.
        """
        deleted_count = 0
        try:
            vouchers_dir = get_temp_vouchers_dir()
            now = time.time()
            for entry in vouchers_dir.glob("voucher_*.pdf"):
                try:
                    file_mtime = entry.stat().st_mtime
                    if now - file_mtime > retention_seconds:
                        entry.unlink(missing_ok=True)
                        deleted_count += 1
                except Exception as file_err:
                    logger.warning(f"Temporary voucher cleanup failed for file {entry.name}: {file_err}")
        except Exception as dir_err:
            logger.warning(f"Temporary voucher directory cleanup error: {dir_err}")
        return deleted_count

    @staticmethod
    def generate_fee_voucher_pdf(
        db: Session,
        student_id: int,
        billing_month: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Assembles authoritative student and fee records, generates a standard A4 fee voucher PDF,
        and saves it to the temporary vouchers directory.
        """
        # Run periodic cleanup of stale files
        VoucherPDFService.cleanup_old_vouchers()

        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        # 1. School Information
        try:
            profile = SchoolProfileService.get_profile(db)
            school_name = profile.school_name or "Institutional Fee Voucher"
            school_address = profile.campus_address or ""
            school_phone = profile.phone_number or ""
            receipt_footer = profile.receipt_footer_text or "Please retain this voucher for fee reconciliation records."
            currency_symbol = profile.currency_symbol or "Rs."
        except Exception:
            school_name = "Institutional Fee Voucher"
            school_address = ""
            school_phone = ""
            receipt_footer = "Please retain this voucher for fee reconciliation records."
            currency_symbol = "Rs."

        # 2. Authoritative Fee & Payment Resolution
        late_fee_settings = fee_generation_service.get_late_fee_settings(db)

        # Target fee voucher resolution: look for requested month or latest voucher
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
            target_month_label = target_fee.billing_period
            monthly_fee_val = float(target_fee.current_amount)
            previous_due_val = float(target_fee.previous_arrears)

            # If late fee is enabled and voucher is overdue past due date, ensure penalty is computed
            if late_fee_settings.is_enabled and not target_fee.is_penalty_waived and target_fee.status != "Paid":
                if getattr(target_fee, "late_fee", 0.0) == 0.0:
                    calc_penalty = fee_generation_service.calculate_voucher_penalty(target_fee, late_fee_settings)
                    if calc_penalty > 0:
                        target_fee.late_fee = calc_penalty
                        target_fee.total_due = round(target_fee.current_amount + target_fee.previous_arrears + calc_penalty, 2)
                        db.commit()

            late_penalty_val = float(getattr(target_fee, "late_fee", 0.0) or 0.0)
            is_waived = bool(getattr(target_fee, "is_penalty_waived", False))
            waived_late_fee_val = float(getattr(target_fee, "waived_late_fee", 0.0) or 0.0)
            total_target_fee = float(target_fee.total_due)
            total_paid = float(target_fee.paid_amount)
            remaining_amount = float(target_fee.remaining_balance)
        else:
            target_month_label = billing_month or datetime.now().strftime("%B %Y")
            monthly_fee_val = float(student.monthly_fee)
            previous_due_val = 0.0
            late_penalty_val = 0.0
            is_waived = False
            waived_late_fee_val = 0.0
            total_target_fee = monthly_fee_val
            total_paid = 0.0
            remaining_amount = monthly_fee_val

        # 3. Unique Voucher Reference & File Path
        voucher_id = f"vch_{uuid.uuid4().hex[:12]}"
        voucher_number = f"VCH-{datetime.now().strftime('%Y%m')}-{student.id:04d}"
        generation_date_str = datetime.now().strftime("%d %b %Y, %I:%M %p")

        filename = f"voucher_{voucher_id}.pdf"
        output_dir = get_temp_vouchers_dir()
        pdf_path = output_dir / filename

        # 4. Render PDF with ReportLab
        try:
            doc = SimpleDocTemplate(
                str(pdf_path),
                pagesize=A4,
                rightMargin=36,
                leftMargin=36,
                topMargin=36,
                bottomMargin=36,
            )

            styles = getSampleStyleSheet()

            # Custom typography styles
            title_style = ParagraphStyle(
                "SchoolTitle",
                parent=styles["Heading1"],
                fontSize=18,
                leading=22,
                textColor=colors.HexColor("#0F172A"),
                alignment=1,  # Centered
                fontName="Helvetica-Bold",
            )

            sub_title_style = ParagraphStyle(
                "SchoolSubTitle",
                parent=styles["Normal"],
                fontSize=9,
                leading=13,
                textColor=colors.HexColor("#64748B"),
                alignment=1,  # Centered
            )

            doc_title_style = ParagraphStyle(
                "DocTitle",
                parent=styles["Heading2"],
                fontSize=13,
                leading=16,
                textColor=colors.HexColor("#1E3A8A"),
                alignment=1,  # Centered
                fontName="Helvetica-Bold",
            )

            label_style = ParagraphStyle(
                "Label",
                parent=styles["Normal"],
                fontSize=9,
                leading=12,
                textColor=colors.HexColor("#64748B"),
                fontName="Helvetica-Bold",
            )

            val_style = ParagraphStyle(
                "Value",
                parent=styles["Normal"],
                fontSize=9,
                leading=12,
                textColor=colors.HexColor("#0F172A"),
            )

            val_bold = ParagraphStyle(
                "ValueBold",
                parent=styles["Normal"],
                fontSize=9,
                leading=12,
                textColor=colors.HexColor("#0F172A"),
                fontName="Helvetica-Bold",
            )

            story = []

            # ── Header ──
            story.append(Paragraph(school_name, title_style))
            if school_address or school_phone:
                contact_line = " • ".join(filter(None, [school_address, f"Tel: {school_phone}" if school_phone else ""]))
                story.append(Spacer(1, 3))
                story.append(Paragraph(contact_line, sub_title_style))

            story.append(Spacer(1, 10))
            story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#CBD5E1"), spaceAfter=10))

            # ── Title & Meta ──
            story.append(Paragraph("STUDENT FEE VOUCHER", doc_title_style))
            story.append(Spacer(1, 8))

            meta_data = [
                [
                    Paragraph("VOUCHER NO:", label_style),
                    Paragraph(voucher_number, val_bold),
                    Paragraph("DATE ISSUED:", label_style),
                    Paragraph(generation_date_str, val_style),
                ],
                [
                    Paragraph("BILLING PERIOD:", label_style),
                    Paragraph(target_month_label, val_bold),
                    Paragraph("GUARDIAN CONTACT:", label_style),
                    Paragraph(student.guardian_phone or "N/A", val_style),
                ],
            ]

            meta_table = Table(meta_data, colWidths=[100, 160, 100, 160])
            meta_table.setStyle(
                TableStyle([
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ])
            )
            story.append(meta_table)
            story.append(Spacer(1, 12))

            # ── Student Information Box ──
            class_section = f"{student.class_name} - {student.section}" if student.section else student.class_name
            student_box_data = [
                [
                    Paragraph("STUDENT NAME", label_style),
                    Paragraph(student.full_name, val_bold),
                    Paragraph("ADMISSION ID", label_style),
                    Paragraph(student.student_id, val_bold),
                ],
                [
                    Paragraph("FATHER / GUARDIAN", label_style),
                    Paragraph(student.father_name or "N/A", val_style),
                    Paragraph("CLASS / GRADE", label_style),
                    Paragraph(class_section, val_style),
                ],
            ]

            student_table = Table(student_box_data, colWidths=[110, 150, 110, 150])
            student_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                    ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#E2E8F0")),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ])
            )
            story.append(student_table)
            story.append(Spacer(1, 15))

            # ── Fee Breakdown Table ──
            fee_rows = [
                [
                    Paragraph("DESCRIPTION", label_style),
                    Paragraph("BILLING PERIOD", label_style),
                    Paragraph("AMOUNT DUE", ParagraphStyle("R_Label", parent=label_style, alignment=2)),
                ],
                [
                    Paragraph("Monthly Fee", val_style),
                    Paragraph(target_month_label, val_style),
                    Paragraph(f"{currency_symbol} {monthly_fee_val:,.2f}", ParagraphStyle("R_Val", parent=val_style, alignment=2)),
                ],
            ]

            # Late Penalty Line (rendered separately)
            if is_waived:
                fee_rows.append([
                    Paragraph("Late Penalty", val_style),
                    Paragraph("Waived", ParagraphStyle("WaivedLabel", parent=val_style, textColor=colors.HexColor("#059669"))),
                    Paragraph(f"{currency_symbol} 0.00 (Waived {currency_symbol} {waived_late_fee_val:,.2f})", ParagraphStyle("R_Val_Waived", parent=val_style, alignment=2, textColor=colors.HexColor("#059669"))),
                ])
            elif late_penalty_val > 0:
                fee_rows.append([
                    Paragraph("Late Penalty", val_style),
                    Paragraph("Overdue Surcharge", ParagraphStyle("LateLabel", parent=val_style, textColor=colors.HexColor("#B91C1C"))),
                    Paragraph(f"{currency_symbol} {late_penalty_val:,.2f}", ParagraphStyle("R_Val_Late", parent=val_style, alignment=2, textColor=colors.HexColor("#B91C1C"), fontName="Helvetica-Bold")),
                ])
            else:
                fee_rows.append([
                    Paragraph("Late Penalty", val_style),
                    Paragraph("—", val_style),
                    Paragraph(f"{currency_symbol} 0.00", ParagraphStyle("R_Val", parent=val_style, alignment=2)),
                ])

            # Previous Due Line (rendered separately)
            if previous_due_val > 0:
                fee_rows.append([
                    Paragraph("Previous Due", val_style),
                    Paragraph("Prior Unpaid Arrears", val_style),
                    Paragraph(f"{currency_symbol} {previous_due_val:,.2f}", ParagraphStyle("R_Val_Arr", parent=val_style, alignment=2, textColor=colors.HexColor("#B91C1C"))),
                ])

            fee_rows.append([
                Paragraph("Total Payable", val_bold),
                Paragraph("—", val_style),
                Paragraph(f"{currency_symbol} {total_target_fee:,.2f}", ParagraphStyle("R_Val_B", parent=val_bold, alignment=2)),
            ])

            if total_paid > 0:
                fee_rows.append([
                    Paragraph("Total Amount Paid", val_style),
                    Paragraph("—", val_style),
                    Paragraph(f"- {currency_symbol} {total_paid:,.2f}", ParagraphStyle("R_Val_Paid", parent=val_style, alignment=2, textColor=colors.HexColor("#059669"))),
                ])

            fee_rows.append([
                Paragraph("NET OUTSTANDING BALANCE", ParagraphStyle("NetLabel", parent=val_bold, fontSize=10, textColor=colors.HexColor("#B91C1C"))),
                Paragraph("PAYABLE", ParagraphStyle("Payable", parent=val_bold, fontSize=9, textColor=colors.HexColor("#B91C1C"))),
                Paragraph(f"{currency_symbol} {remaining_amount:,.2f}", ParagraphStyle("R_Net", parent=val_bold, fontSize=11, alignment=2, textColor=colors.HexColor("#B91C1C"))),
            ])

            fee_table = Table(fee_rows, colWidths=[240, 140, 140])
            fee_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                    ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#CBD5E1")),
                    ("LINEBELOW", (0, 0), (-1, 0), 1, colors.HexColor("#94A3B8")),
                    ("LINEBELOW", (0, 1), (-1, -2), 0.5, colors.HexColor("#E2E8F0")),
                    ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#FEF2F2")),
                    ("LINEABOVE", (0, -1), (-1, -1), 1, colors.HexColor("#FCA5A5")),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ])
            )
            story.append(fee_table)
            story.append(Spacer(1, 20))

            # ── Signatures & Instructions ──
            sig_data = [
                [
                    Paragraph("____________________________<br/>Accounts Officer / Cashier", val_style),
                    Paragraph("____________________________<br/>Parent / Depositor Signature", ParagraphStyle("SigR", parent=val_style, alignment=2)),
                ]
            ]
            sig_table = Table(sig_data, colWidths=[260, 260])
            sig_table.setStyle(
                TableStyle([
                    ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ])
            )
            story.append(KeepTogether([sig_table]))
            story.append(Spacer(1, 15))

            # ── Footer Notice ──
            story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#E2E8F0"), spaceAfter=6))
            story.append(Paragraph(receipt_footer, sub_title_style))

            # Build Document
            doc.build(story)

        except Exception as build_err:
            logger.error(f"Failed to generate fee voucher PDF: {build_err}", exc_info=True)
            raise AppException("We couldn't generate the fee voucher. Please try again.", status_code=500)

        file_size_bytes = pdf_path.stat().st_size

        return {
            "voucher_id": voucher_id,
            "voucher_number": voucher_number,
            "filename": filename,
            "student_id": student.id,
            "student_name": student.full_name,
            "student_id_code": student.student_id,
            "guardian_name": student.father_name or "Parent",
            "guardian_phone": student.guardian_phone,
            "class_name": class_section,
            "billing_month": target_month_label,
            "monthly_fee": monthly_fee_val,
            "late_penalty": late_penalty_val,
            "previous_due": previous_due_val,
            "is_penalty_waived": is_waived,
            "waived_late_fee": waived_late_fee_val,
            "total_fee": total_target_fee,
            "paid_amount": total_paid,
            "remaining_amount": remaining_amount,
            "currency_symbol": currency_symbol,
            "file_size_bytes": file_size_bytes,
            "created_at": datetime.now().isoformat(),
        }

    @staticmethod
    def get_voucher_file_path(voucher_id: str) -> Path:
        """
        Resolves the safe filesystem path for a generated temporary voucher PDF.
        """
        # Strict alphanumeric validation against path traversal
        clean_id = "".join(c for c in voucher_id if c.isalnum() or c in ("_", "-"))
        if not clean_id:
            raise AppException("Invalid voucher identifier provided.", status_code=400)

        filename = f"voucher_{clean_id}.pdf" if not clean_id.startswith("voucher_") else f"{clean_id}.pdf"
        target_path = get_temp_vouchers_dir() / filename

        if not target_path.exists():
            raise AppException("The requested fee voucher was not found or has expired.", status_code=404)

        return target_path


voucher_pdf_service = VoucherPDFService()
