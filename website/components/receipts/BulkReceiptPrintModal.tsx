"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { A4ReceiptTemplate } from "@/components/receipts/A4ReceiptTemplate";
import { ThermalReceiptTemplate } from "@/components/receipts/ThermalReceiptTemplate";
import { VoucherTileRenderer } from "@/components/settings/VoucherTileRenderer";
import {
  generateBulkReceiptsPDF,
  getBulkReceiptsPDFDownloadUrl,
  getActiveVoucherTemplate,
  getSchoolProfile,
} from "@/lib/api";
import { BulkPaymentReceiptsResponse, BulkReceiptsRequest, PaymentReceiptData } from "@/types/payment";
import { VoucherTemplate } from "@/types/voucher_template";
import { SchoolProfile } from "@/types/auth";
import {
  Printer,
  FileDown,
  FileText,
  AlertCircle,
  CheckCircle2,
  Layers,
  X,
  Smartphone,
} from "lucide-react";

export type ReceiptFormat = "a4" | "thermal80" | "thermal58";

export interface BulkReceiptPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  bulkData: BulkPaymentReceiptsResponse | null;
  requestPayload?: BulkReceiptsRequest | null;
  title?: string;
}

const PAPER_DIMENSIONS_MM: Record<string, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  Letter: { w: 215.9, h: 279.4 },
  Legal: { w: 215.9, h: 355.6 },
};

export const BulkReceiptPrintModal: React.FC<BulkReceiptPrintModalProps> = ({
  isOpen,
  onClose,
  bulkData,
  requestPayload,
  title = "Bulk Payment Receipts",
}) => {
  const { tl, tlf } = useLanguage();
  const [template, setTemplate] = useState<VoucherTemplate | null>(null);
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [format, setFormat] = useState<ReceiptFormat>("a4");
  const [isGeneratingPDF, setIsGeneratingPDF] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      Promise.all([
        getActiveVoucherTemplate("default", "PAYMENT_RECEIPT").catch(() => null),
        getSchoolProfile().catch(() => null),
      ]).then(([tmpl, prof]) => {
        if (tmpl) setTemplate(tmpl);
        if (prof) setProfile(prof);
      });
    }
  }, [isOpen]);

  // Compute physical paper dimensions
  const paperDim = React.useMemo(() => {
    if (!template) return { w: 210, h: 297 };
    let rawW = 210;
    let rawH = 297;
    if (template.paper_size === "Custom") {
      rawW = Number(template.custom_paper_width_mm || 210);
      rawH = Number(template.custom_paper_height_mm || 297);
    } else {
      const p = PAPER_DIMENSIONS_MM[template.paper_size] || { w: 210, h: 297 };
      rawW = p.w;
      rawH = p.h;
    }
    const isLandscape = (template.orientation || "portrait").toLowerCase() === "landscape";
    if (isLandscape) {
      return { w: Math.max(rawW, rawH), h: Math.min(rawW, rawH) };
    }
    return { w: Math.min(rawW, rawH), h: Math.max(rawW, rawH) };
  }, [template]);

  // Compute Grid Metrics: cols, rows, cell size, scaling factor
  const gridMetrics = React.useMemo(() => {
    if (!template) {
      return {
        receiptsPerPage: 1,
        cols: 1,
        rows: 1,
        scaleFactor: 1.0,
        marginTopMm: 10,
        marginRightMm: 10,
        marginBottomMm: 10,
        marginLeftMm: 10,
        gapHorizontalMm: 5,
        gapVerticalMm: 5,
        paperW: 210,
        paperH: 297,
        isLandscape: false,
      };
    }

    const receiptsPerPage = template.vouchers_per_page === 0 ? 1 : (Number(template.vouchers_per_page) || 1);
    const isLandscape = (template.orientation || "portrait").toLowerCase() === "landscape";

    let cols = 1;
    let rows = 1;
    if (receiptsPerPage === 1) {
      cols = 1;
      rows = 1;
    } else if (receiptsPerPage === 2) {
      cols = isLandscape ? 2 : 1;
      rows = isLandscape ? 1 : 2;
    } else if (receiptsPerPage === 3) {
      cols = isLandscape ? 3 : 1;
      rows = isLandscape ? 1 : 3;
    } else if (receiptsPerPage === 4) {
      cols = 2;
      rows = 2;
    } else if (receiptsPerPage <= 6) {
      cols = isLandscape ? 3 : 2;
      rows = isLandscape ? 2 : 3;
    } else {
      cols = Math.ceil(Math.sqrt(receiptsPerPage));
      rows = Math.ceil(receiptsPerPage / cols);
    }

    const ml = Number(template.margin_left_mm ?? 10);
    const mr = Number(template.margin_right_mm ?? 10);
    const mt = Number(template.margin_top_mm ?? 10);
    const mb = Number(template.margin_bottom_mm ?? 10);
    const gh = Number(template.gap_horizontal_mm ?? 5);
    const gv = Number(template.gap_vertical_mm ?? 5);

    const printableW = Math.max(10, paperDim.w - (ml + mr));
    const printableH = Math.max(10, paperDim.h - (mt + mb));

    const cellW = Math.max(10, (printableW - Math.max(0, cols - 1) * gh) / cols);
    const cellH = Math.max(10, (printableH - Math.max(0, rows - 1) * gv) / rows);

    const baseW = Math.max(10, Number(template.voucher_width_mm || 190));
    const baseH = Math.max(10, Number(template.voucher_height_mm || 277));

    const scaleX = cellW / baseW;
    const scaleY = cellH / baseH;
    const scaleFactor = Math.min(1.0, scaleX, scaleY);

    return {
      receiptsPerPage,
      cols,
      rows,
      scaleFactor,
      marginTopMm: mt,
      marginRightMm: mr,
      marginBottomMm: mb,
      marginLeftMm: ml,
      gapHorizontalMm: gh,
      gapVerticalMm: gv,
      paperW: paperDim.w,
      paperH: paperDim.h,
      isLandscape,
    };
  }, [template, paperDim]);

  const receipts = bulkData?.receipts || [];
  const total_receipts = bulkData?.total_receipts || 0;
  const formatted_total_amount = bulkData?.formatted_total_amount || tl("Rs. 0");
  const students_with_payments_count = bulkData?.students_with_payments_count;
  const students_without_payments_count = bulkData?.students_without_payments_count || 0;
  const selected_students_count = bulkData?.selected_students_count;

  // Split receipts into pages
  const receiptPages = React.useMemo(() => {
    if (!receipts || receipts.length === 0) return [];
    if (format !== "a4") {
      return [receipts]; // thermal formats render sequentially
    }
    const perPage = gridMetrics.receiptsPerPage;
    const pages: PaymentReceiptData[][] = [];
    for (let i = 0; i < receipts.length; i += perPage) {
      pages.push(receipts.slice(i, i + perPage));
    }
    return pages;
  }, [receipts, gridMetrics.receiptsPerPage, format]);

  if (!isOpen || !bulkData) return null;

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const handleDownloadPDF = async () => {
    if (!requestPayload) return;
    try {
      setIsGeneratingPDF(true);
      setPdfError(null);
      const res = await generateBulkReceiptsPDF(requestPayload);
      const url = getBulkReceiptsPDFDownloadUrl(res.file_id);
      window.open(url, "_blank");
    } catch (err: any) {
      console.error("Failed to generate bulk PDF:", err);
      setPdfError(err?.message || tl("Unable to generate bulk receipts PDF."));
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const pxPerMm = 3.7795;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      maxWidth="920px"
      footer={
        <div
          className="no-print"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          {/* Format Toggle Buttons */}
          <div style={{ display: "flex", gap: "0.35rem" }}>
            <button
              type="button"
              onClick={() => setFormat("a4")}
              style={{
                padding: "0.4rem 0.75rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid",
                borderColor: format === "a4" ? "var(--color-primary)" : "var(--color-border)",
                backgroundColor: format === "a4" ? "var(--color-secondary)" : "#FFFFFF",
                color: format === "a4" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
            >
              <FileText size={13} />
              <span>{tl("Standard A4 (")}{gridMetrics.receiptsPerPage}{tl("-Up)")}</span>
            </button>

            <button
              type="button"
              onClick={() => setFormat("thermal80")}
              style={{
                padding: "0.4rem 0.75rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid",
                borderColor: format === "thermal80" ? "var(--color-primary)" : "var(--color-border)",
                backgroundColor: format === "thermal80" ? "var(--color-secondary)" : "#FFFFFF",
                color: format === "thermal80" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
            >
              <Smartphone size={13} />
              <span>{tl("Thermal 80mm")}</span>
            </button>

            <button
              type="button"
              onClick={() => setFormat("thermal58")}
              style={{
                padding: "0.4rem 0.75rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid",
                borderColor: format === "thermal58" ? "var(--color-primary)" : "var(--color-border)",
                backgroundColor: format === "thermal58" ? "var(--color-secondary)" : "#FFFFFF",
                color: format === "thermal58" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
            >
              <Smartphone size={13} />
              <span>{tl("Thermal 58mm")}</span>
            </button>
          </div>

          {/* Action Buttons: Download PDF & Print Batch */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button
              variant="secondary"
              size="md"
              icon={<FileDown size={16} />}
              onClick={handleDownloadPDF}
              isLoading={isGeneratingPDF}
              disabled={isGeneratingPDF || total_receipts === 0}
            >
              Download PDF
            </Button>

            <Button
              variant="primary"
              size="md"
              icon={<Printer size={16} />}
              onClick={handlePrint}
              disabled={total_receipts === 0}
            >{tl("Print Batch (")}{total_receipts}{' '}{tl("receipts •")}{' '}{format === "a4" ? `${receiptPages.length} pages` : "thermal"})
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginTop: "-0.5rem" }}>
        
        {/* Modal Top Header */}
        <div
          className="no-print"
          style={{
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.75rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Layers size={20} color="var(--color-primary)" />
            <div>
              <h2 style={{ fontSize: "1.15rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                {title}
              </h2>
              <p style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)", margin: "0.15rem 0 0 0" }}>
                <strong>{total_receipts}</strong>{' '}{tl("receipts • Total Amount:")}{' '}<strong>{formatted_total_amount}</strong>
                {format === "a4" && (
                  <span>{' '}{tl("• Layout:")}{' '}<strong>{gridMetrics.receiptsPerPage}{' '}{tl("per page")}</strong> ({receiptPages.length}{' '}{tl("physical page")}{receiptPages.length === 1 ? "" : "s"})</span>
                )}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            {format === "a4" && (
              <Badge variant="info">
                {gridMetrics.paperW}×{gridMetrics.paperH}{' '}{tl("mm (")}{template?.paper_size || tl("A4")} {template?.orientation || tl("Portrait")})
              </Badge>
            )}
            <Badge variant="success">
              {total_receipts} Receipts
            </Badge>
          </div>
        </div>

        {/* Partial Selection Notice if some selected students had no payments */}
        {selected_students_count && students_without_payments_count > 0 && (
          <div
            className="no-print"
            style={{
              padding: "0.75rem 1rem",
              borderRadius: "6px",
              backgroundColor: "#FFFBEB",
              border: "1px solid #FDE68A",
              color: "#92400E",
              fontSize: "0.825rem",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>
              <strong>{tl("Notice:")}</strong> <strong>{students_with_payments_count}</strong>{' '}{tl("of the")}{' '}<strong>{selected_students_count}</strong>{' '}{tl("selected students made payments in this period.")}{' '}<strong>{students_without_payments_count}</strong>{' '}{tl("students had no payments and were excluded from receipt generation.")}</span>
          </div>
        )}

        {pdfError && (
          <div
            className="no-print"
            style={{
              padding: "0.75rem 1rem",
              borderRadius: "6px",
              backgroundColor: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#DC2626",
              fontSize: "0.825rem",
            }}
          >
            {pdfError}
          </div>
        )}

        {/* Scrollable Receipts Preview Area */}
        <div
          id="bulk-receipts-container"
          style={{
            maxHeight: "560px",
            overflowY: "auto",
            padding: "0.75rem",
            backgroundColor: "#E2E8F0",
            borderRadius: "6px",
            border: "1px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            gap: "1.5rem",
            alignItems: "center",
          }}
        >
          {receipts.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>{tl("No paid receipts found for the selected filter criteria.")}</div>
          ) : format === "a4" ? (
            /* Multi-Up Physical Sheet Rendering */
            receiptPages.map((pageReceipts, pageIdx) => (
              <div
                key={`page_${pageIdx}`}
                className="bulk-receipt-sheet-wrapper"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "0.5rem",
                  width: "100%",
                }}
              >
                {/* On-screen page indicator badge */}
                <div
                  className="no-print"
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: "#475569",
                    backgroundColor: "#FFFFFF",
                    padding: "3px 10px",
                    borderRadius: "12px",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                  }}
                >{tl("Physical Sheet")}{' '}{pageIdx + 1}{' '}{tl("of")}{' '}{receiptPages.length} ({pageReceipts.length}{' '}{tl("receipt")}{pageReceipts.length === 1 ? "" : "s"})
                </div>

                {/* The Physical Sheet */}
                <div
                  className="bulk-receipt-sheet"
                  style={{
                    width: `${gridMetrics.paperW * pxPerMm * 0.75}px`,
                    height: `${gridMetrics.paperH * pxPerMm * 0.75}px`,
                    minWidth: `${gridMetrics.paperW * pxPerMm * 0.75}px`,
                    minHeight: `${gridMetrics.paperH * pxPerMm * 0.75}px`,
                    backgroundColor: "#FFFFFF",
                    boxShadow: "0 4px 15px rgba(0,0,0,0.12)",
                    borderRadius: "4px",
                    boxSizing: "border-box",
                    paddingTop: `${gridMetrics.marginTopMm * pxPerMm * 0.75}px`,
                    paddingRight: `${gridMetrics.marginRightMm * pxPerMm * 0.75}px`,
                    paddingBottom: `${gridMetrics.marginBottomMm * pxPerMm * 0.75}px`,
                    paddingLeft: `${gridMetrics.marginLeftMm * pxPerMm * 0.75}px`,
                    overflow: "hidden",
                    display: "grid",
                    gridTemplateColumns: `repeat(${gridMetrics.cols}, 1fr)`,
                    gridTemplateRows: `repeat(${gridMetrics.rows}, 1fr)`,
                    columnGap: `${gridMetrics.gapHorizontalMm * pxPerMm * 0.75}px`,
                    rowGap: `${gridMetrics.gapVerticalMm * pxPerMm * 0.75}px`,
                  }}
                >
                  {pageReceipts.map((rec, recIdx) => {
                    const globalIdx = pageIdx * gridMetrics.receiptsPerPage + recIdx;
                    return (
                      <div
                        key={rec.payment_id || globalIdx}
                        style={{
                          width: "100%",
                          height: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          overflow: "hidden",
                        }}
                      >
                        {template && Array.isArray(template.styling_config?.canvas_elements) && template.styling_config.canvas_elements.length > 0 ? (
                          <VoucherTileRenderer
                            elements={template.styling_config.canvas_elements}
                            voucherWidthMm={template.voucher_width_mm || 190}
                            voucherHeightMm={template.voucher_height_mm || 277}
                            pxPerMm={pxPerMm * 0.75}
                            scaleFactor={gridMetrics.scaleFactor}
                            profile={profile}
                            template={template}
                            studentData={{
                              student_name: rec.student_name,
                              parent_name: rec.father_name,
                              father_name: rec.father_name,
                              class: rec.class_name,
                              class_section: `${rec.class_name || ""} ${rec.section && rec.section !== "—" ? tlf("- Sec {0}", rec.section) : ""}`.trim(),
                              section: rec.section,
                              student_id: rec.student_id_code,
                              student_id_str: rec.student_id_code,
                              roll_number: rec.roll_number || "—",
                              receipt_number: rec.receipt_number,
                              receipt_no: rec.receipt_number,
                              payment_date: rec.payment_date,
                              payment_time: rec.payment_time,
                              payment_method: rec.payment_method || tl("Cash"),
                              amount_paid: rec.amount_paid,
                              amount: rec.amount_paid,
                              previous_balance: rec.previous_balance,
                              previous_due: rec.previous_balance,
                              previous_dues: rec.previous_balance,
                              remaining_balance: rec.student_total_outstanding_remaining,
                              billing_month: rec.fee_month,
                              fee_month: rec.fee_month,
                              tuition_fee: rec.amount_paid,
                              allocations: rec.allocations,
                              total_payable: (rec.previous_balance || 0) + (rec.amount_paid || 0),
                            }}
                            tileIndex={globalIdx}
                            isMasterTile={false}
                            isViewer={true}
                          />
                        ) : (
                          <div style={{ transform: `scale(${gridMetrics.scaleFactor * 0.75})`, transformOrigin: "top left" }}>
                            <A4ReceiptTemplate receipt={rec} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          ) : (
            /* Thermal Formats */
            receipts.map((rec, idx) => (
              <div
                key={rec.payment_id || idx}
                className="bulk-receipt-page"
                style={{
                  backgroundColor: "#FFFFFF",
                  padding: "0.5rem",
                  borderRadius: "4px",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
                  pageBreakAfter: "always",
                  breakAfter: "page",
                }}
              >
                <ThermalReceiptTemplate
                  receipt={rec}
                  paperWidth={format === "thermal58" ? "58mm" : "80mm"}
                />
              </div>
            ))
          )}
        </div>

      </div>

      {/* Print CSS Styles */}
      <style jsx global>{`
        @media print {
          @page {
            size: ${gridMetrics.paperW}mm ${gridMetrics.paperH}mm;
            margin: 0;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #FFFFFF !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * {
            visibility: hidden !important;
          }
          #bulk-receipts-container,
          #bulk-receipts-container * {
            visibility: visible !important;
          }
          #bulk-receipts-container {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: transparent !important;
            border: none !important;
            overflow: visible !important;
            max-height: none !important;
          }
          .bulk-receipt-sheet-wrapper {
            margin: 0 !important;
            padding: 0 !important;
          }
          .bulk-receipt-sheet {
            page-break-after: always !important;
            page-break-inside: avoid !important;
            break-after: page !important;
            break-inside: avoid !important;
            width: ${gridMetrics.paperW}mm !important;
            height: ${gridMetrics.paperH}mm !important;
            min-width: ${gridMetrics.paperW}mm !important;
            min-height: ${gridMetrics.paperH}mm !important;
            max-height: ${gridMetrics.paperH}mm !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            padding-top: ${gridMetrics.marginTopMm}mm !important;
            padding-right: ${gridMetrics.marginRightMm}mm !important;
            padding-bottom: ${gridMetrics.marginBottomMm}mm !important;
            padding-left: ${gridMetrics.marginLeftMm}mm !important;
            overflow: hidden !important;
            box-shadow: none !important;
            border: none !important;
            display: grid !important;
            grid-template-columns: repeat(${gridMetrics.cols}, 1fr) !important;
            grid-template-rows: repeat(${gridMetrics.rows}, 1fr) !important;
            column-gap: ${gridMetrics.gapHorizontalMm}mm !important;
            row-gap: ${gridMetrics.gapVerticalMm}mm !important;
          }
          .bulk-receipt-page {
            page-break-after: always !important;
            page-break-inside: avoid !important;
            break-after: page !important;
            break-inside: avoid !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </Modal>
  );
};
