"""
Receipt PDF Generation Service
Generates clean, professional payment receipt PDFs for single and bulk receipt printing.
Includes full institutional branding, student & payment details, allocation breakdowns,
and the protected QuantumAi company footer.
"""

import io
import time
import uuid
import base64
import logging
from pathlib import Path
from typing import List, Optional
from datetime import datetime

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
    PageBreak,
    Image,
)

from backend.app.core.config import get_temp_vouchers_dir
from backend.app.schemas.payment import (
    PaymentReceiptResponse,
    BulkReceiptsRequest,
    BulkReceiptPDFResponse,
)
from backend.app.services import pdf_i18n
from backend.app.services.payment_service import payment_service

logger = logging.getLogger(__name__)


class ReceiptPDFService:
    @staticmethod
    def generate_bulk_receipts_pdf(
        db: Session,
        request: BulkReceiptsRequest,
    ) -> BulkReceiptPDFResponse:
        """
        Generates a consolidated multi-page PDF containing all matching payment receipts,
        respecting the active Payment Receipt template's Paper & Grid layout and canvas styling.
        """
        from backend.app.services.voucher_template_service import VoucherTemplateService
        from backend.app.services.custom_voucher_pdf_service import CustomVoucherPDFService
        from backend.app.services.school_profile_service import SchoolProfileService

        bulk_data = payment_service.get_bulk_payment_receipts(db, request)
        if not bulk_data.receipts:
            raise ValueError("No payment receipts found matching the selected criteria.")

        temp_dir = get_temp_vouchers_dir()
        file_id = f"receipts_{uuid.uuid4().hex[:12]}"
        file_name = f"{file_id}.pdf"
        file_path = temp_dir / file_name

        # Try to load the active customized Payment Receipt template
        template = None
        try:
            template = VoucherTemplateService.get_active_template(db, "default", "PAYMENT_RECEIPT")
        except Exception:
            template = None

        if template:
            profile = SchoolProfileService.get_profile(db)
            receipt_records = []
            for rec in bulk_data.receipts:
                rec_dict = {
                    "school_name": rec.school_name or profile.school_name,
                    "school_address": rec.school_address or profile.address,
                    "school_phone": rec.school_phone or profile.phone,
                    "logo_data": rec.logo_data_url or profile.logo_data,
                    "student_name": rec.student_name,
                    "father_name": rec.father_name,
                    "class_name": rec.class_name,
                    "class_section": f"{rec.class_name or ''} {f'- Sec {rec.section}' if rec.section and rec.section != '—' else ''}".strip(),
                    "section": rec.section or "",
                    "student_id_str": rec.student_id_code or str(rec.student_id),
                    "roll_number": getattr(rec, "roll_number", "—") or "—",
                    "receipt_number": rec.receipt_number,
                    "receipt_no": rec.receipt_number,
                    "payment_date": rec.payment_date,
                    "payment_time": getattr(rec, "payment_time", "") or "",
                    "payment_method": rec.payment_method or "Cash",
                    "amount_paid": rec.amount_paid,
                    "amount": rec.amount_paid,
                    "previous_balance": rec.previous_balance or 0.0,
                    "previous_due": rec.previous_balance or 0.0,
                    "previous_dues": rec.previous_balance or 0.0,
                    "remaining_balance": rec.student_total_outstanding_remaining or 0.0,
                    "fee_month": getattr(rec, "fee_month", "") or "",
                    "billing_month": getattr(rec, "fee_month", "") or "",
                    "tuition_fee": rec.amount_paid,
                    "allocations": [a.dict() if hasattr(a, "dict") else a for a in rec.allocations],
                    "total_payable": (rec.previous_balance or 0.0) + (rec.amount_paid or 0.0),
                }
                receipt_records.append(rec_dict)

            meta = CustomVoucherPDFService.generate_custom_voucher_sheet_pdf(
                db=db,
                template=template,
                student_records=receipt_records,
                output_path=file_path,
                lang=getattr(request, "lang", "en"),
            )

            download_url = f"/api/v1/payments/bulk-receipts/download-pdf/{file_id}"
            return BulkReceiptPDFResponse(
                file_id=file_id,
                file_name=file_name,
                total_receipts=meta.get("total_vouchers", len(bulk_data.receipts)),
                download_url=download_url,
            )

        # PDF Document setup
        doc = SimpleDocTemplate(
            str(file_path),
            pagesize=A4,
            leftMargin=36,
            rightMargin=36,
            topMargin=36,
            bottomMargin=36,
        )

        styles = getSampleStyleSheet()

        # Custom Styles
        school_title_style = ParagraphStyle(
            "SchoolTitle",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=16,
            leading=19,
            textColor=colors.HexColor("#0F172A"),
        )

        school_sub_style = ParagraphStyle(
            "SchoolSub",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8,
            leading=11,
            textColor=colors.HexColor("#475569"),
        )

        badge_style = ParagraphStyle(
            "ReceiptBadge",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=12,
            textColor=colors.HexColor("#FFFFFF"),
            alignment=1,
        )

        meta_label_style = ParagraphStyle(
            "MetaLabel",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#64748B"),
        )

        meta_val_style = ParagraphStyle(
            "MetaVal",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=9,
            leading=12,
            textColor=colors.HexColor("#0F172A"),
        )

        meta_val_bold = ParagraphStyle(
            "MetaValBold",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=9,
            leading=12,
            textColor=colors.HexColor("#0F172A"),
        )

        table_header_style = ParagraphStyle(
            "TableHeader",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#0F172A"),
        )

        table_cell_style = ParagraphStyle(
            "TableCell",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#334155"),
        )

        table_cell_right = ParagraphStyle(
            "TableCellRight",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#334155"),
            alignment=2,
        )

        table_cell_right_bold = ParagraphStyle(
            "TableCellRightBold",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#0F172A"),
            alignment=2,
        )

        footer_notice_style = ParagraphStyle(
            "FooterNotice",
            parent=styles["Normal"],
            fontName="Helvetica",
            fontSize=7.5,
            leading=10,
            textColor=colors.HexColor("#64748B"),
        )

        company_footer_style = ParagraphStyle(
            "QuantumAiFooter",
            parent=styles["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8,
            leading=10,
            textColor=colors.HexColor("#475569"),
            alignment=1,
        )

        lang = getattr(request, "lang", "en")

        def P(text, style):
            return pdf_i18n.paragraph(text, style, lang)

        story = []

        for idx, rec in enumerate(bulk_data.receipts):
            if idx > 0:
                story.append(PageBreak())

            receipt_flowables = []

            # 1. Header (Logo & School details + Receipt Title)
            logo_elem = None
            if rec.logo_data_url and "base64," in rec.logo_data_url:
                try:
                    _, b64data = rec.logo_data_url.split("base64,", 1)
                    img_data = base64.b64decode(b64data)
                    img_stream = io.BytesIO(img_data)
                    logo_elem = Image(img_stream, width=50, height=50)
                except Exception:
                    logo_elem = None

            school_info_paras = [
                Paragraph(rec.school_name, school_title_style),
            ]
            if rec.school_address:
                school_info_paras.append(Paragraph(rec.school_address, school_sub_style))
            contact_parts = []
            if rec.school_phone:
                contact_parts.append(f"Phone: {rec.school_phone}")
            if rec.school_email:
                contact_parts.append(f"Email: {rec.school_email}")
            if contact_parts:
                school_info_paras.append(P(" • ".join(contact_parts), school_sub_style))

            right_header_paras = [
                P("PAYMENT RECEIPT", ParagraphStyle("HdrBadge", fontName="Helvetica-Bold", fontSize=11, leading=13, alignment=2, textColor=colors.HexColor("#0F172A"))),
                Spacer(1, 4),
                P(f"Receipt #: {rec.receipt_number}", ParagraphStyle("RcptNum", fontName="Helvetica", fontSize=9, leading=12, alignment=2, textColor=colors.HexColor("#0F172A"))),
                P(f"Date: {rec.payment_date}", ParagraphStyle("RcptDt", fontName="Helvetica", fontSize=8, leading=11, alignment=2, textColor=colors.HexColor("#64748B"))),
            ]

            if logo_elem:
                header_data = [[logo_elem, school_info_paras, right_header_paras]]
                col_widths = [60, 290, 170]
            else:
                header_data = [[school_info_paras, right_header_paras]]
                col_widths = [350, 170]

            header_table = Table(header_data, colWidths=col_widths)
            header_table.setStyle(TableStyle([
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]))
            receipt_flowables.append(header_table)
            receipt_flowables.append(Spacer(1, 6))
            receipt_flowables.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor("#0F172A"), spaceBefore=2, spaceAfter=8))

            # 2. Student and Payment Metadata Card
            student_sec = rec.section if rec.section and rec.section != "—" else ""
            class_sec_str = f"{rec.class_name} {f'- Sec {student_sec}' if student_sec else ''}"

            meta_data = [
                [
                    P("STUDENT INFORMATION", meta_label_style),
                    P("PAYMENT DETAILS", meta_label_style),
                ],
                [
                    P(f"Student: {rec.student_name}", meta_val_style),
                    P(f"Payment Mode: {rec.payment_method}", meta_val_style),
                ],
                [
                    P(f"Roll / ID: {rec.student_id_code} • Class: {class_sec_str}", meta_val_style),
                    P(f"Ref / Slip #: {rec.reference_number or '—'}", meta_val_style),
                ],
                [
                    P(f"Father's Name: {rec.father_name}", meta_val_style),
                    P(f"Contact: {rec.guardian_phone}", meta_val_style),
                ],
            ]
            meta_table = Table(meta_data, colWidths=[270, 250])
            meta_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#E2E8F0")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#F1F5F9")),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]))
            receipt_flowables.append(meta_table)
            receipt_flowables.append(Spacer(1, 10))

            # 3. Itemized Voucher Allocations Table
            alloc_header = [
                P("Fee Period", table_header_style),
                P("Current Fee", ParagraphStyle("ThR", parent=table_header_style, alignment=2)),
                P("Prior Arrears", ParagraphStyle("ThR", parent=table_header_style, alignment=2)),
                P("Total Due", ParagraphStyle("ThR", parent=table_header_style, alignment=2)),
                P("Amount Paid", ParagraphStyle("ThR", parent=table_header_style, alignment=2)),
                P("Remaining Bal", ParagraphStyle("ThR", parent=table_header_style, alignment=2)),
            ]
            alloc_rows = [alloc_header]

            for a in rec.allocations:
                alloc_rows.append([
                    Paragraph(a.billing_period, table_cell_style),
                    Paragraph(a.formatted_current_amount, table_cell_right),
                    Paragraph(a.formatted_previous_arrears, table_cell_right),
                    Paragraph(a.formatted_total_due, table_cell_right_bold),
                    Paragraph(a.formatted_allocated_amount, ParagraphStyle("AllocPaid", parent=table_cell_right_bold, textColor=colors.HexColor("#16A34A"))),
                    Paragraph(a.formatted_voucher_remaining_balance, table_cell_right),
                ])

            alloc_table = Table(alloc_rows, colWidths=[120, 80, 80, 80, 80, 80])
            alloc_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                ("LINEBELOW", (0, 0), (-1, 0), 1.25, colors.HexColor("#CBD5E1")),
                ("LINEBELOW", (0, 1), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]))
            receipt_flowables.append(alloc_table)
            receipt_flowables.append(Spacer(1, 10))

            # 4. Financial Summary Card
            summary_data = [
                [
                    P("PREVIOUS BALANCE", meta_label_style),
                    P("TOTAL AMOUNT RECEIVED", ParagraphStyle("RcptPaidLbl", parent=meta_label_style, alignment=1)),
                    P("REMAINING BALANCE", ParagraphStyle("RcptRemLbl", parent=meta_label_style, alignment=2)),
                ],
                [
                    Paragraph(f"<font size=12><b>{rec.formatted_previous_balance}</b></font>", ParagraphStyle("PrevAmt", fontName="Helvetica-Bold", fontSize=12, leading=14, textColor=colors.HexColor("#0F172A"))),
                    Paragraph(f"<font size=13 color='#15803D'><b>{rec.formatted_amount_paid}</b></font><br/><font size=7 color='#16A34A'>Verified & Committed</font>", ParagraphStyle("PaidAmt", fontName="Helvetica-Bold", fontSize=13, leading=15, alignment=1)),
                    Paragraph(f"<font size=12 color='{'#DC2626' if rec.student_total_outstanding_remaining > 0 else '#16A34A'}'><b>{rec.formatted_total_outstanding_remaining}</b></font>", ParagraphStyle("RemAmt", fontName="Helvetica-Bold", fontSize=12, leading=14, alignment=2)),
                ],
            ]
            summary_table = Table(summary_data, colWidths=[170, 180, 170])
            summary_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#CBD5E1")),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]))
            receipt_flowables.append(summary_table)
            receipt_flowables.append(Spacer(1, 12))

            # 5. Signatures and Notice
            sig_data = [
                [
                    P(f"Notice: {rec.receipt_footer}", footer_notice_style),
                    [Paragraph("__________________________", ParagraphStyle("SigLine", fontName="Helvetica", fontSize=8, leading=11, alignment=1)),
                     P("Authorized Signature", ParagraphStyle("SigBlk", fontName="Helvetica", fontSize=8, leading=11, alignment=1)),
                     P("Accounts Department", ParagraphStyle("SigDept", fontName="Helvetica", fontSize=7, leading=10, alignment=1, textColor=colors.HexColor("#64748B")))],
                ]
            ]
            sig_table = Table(sig_data, colWidths=[330, 190])
            sig_table.setStyle(TableStyle([
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ]))
            receipt_flowables.append(sig_table)
            receipt_flowables.append(Spacer(1, 14))

            # 6. Protected QuantumAi Company Footer
            receipt_flowables.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#CBD5E1"), spaceBefore=2, spaceAfter=6))
            receipt_flowables.append(Paragraph("Powered by QuantumAi | +92 314 1976210", company_footer_style))

            story.append(KeepTogether(receipt_flowables))

        doc.build(story)

        download_url = f"/api/v1/payments/bulk-receipts/download-pdf/{file_id}"

        return BulkReceiptPDFResponse(
            file_id=file_id,
            file_name=file_name,
            total_receipts=len(bulk_data.receipts),
            download_url=download_url,
        )


receipt_pdf_service = ReceiptPDFService()
