"use client";
import { useLanguage } from "@/lib/i18n-context";

import React from "react";
import {
  VoucherDesignElement,
  VoucherTemplate,
  TableConfig,
  TableCellConfig,
} from "@/types/voucher_template";
import { SchoolProfile } from "@/types/auth";
import { Lock } from "lucide-react";

// Standard Sample Student Data (used for realistic voucher preview)
export const DEFAULT_SAMPLE_STUDENT = {
  student_name: "Muhammad Ahmed",
  parent_name: "Ahmed Khan",
  class: "Grade 8",
  section: "A",
  student_id: "STU-001",
  roll_number: "14",
  billing_month: "August 2026",
  due_date: "10 Aug 2026",
  tuition_fee: 5000,
  concession: 500,
  late_penalty: 250,
  previous_due: 1000,
  total_payable: 6750,
};

// Standard Sample Payment Receipt Data (used for realistic receipt preview)
export const DEFAULT_SAMPLE_PAYMENT_RECEIPT = {
  student_name: "Muhammad Ahmed",
  parent_name: "Ahmed Khan",
  class: "Grade 8",
  section: "A",
  student_id: "STU-001",
  roll_number: "14",
  receipt_number: "REC-000001",
  receipt_no: "REC-000001",
  payment_date: "25 Aug 2026",
  payment_time: "10:30 AM",
  payment_method: "Cash",
  amount_paid: 5000,
  previous_balance: 8000,
  remaining_balance: 3000,
  billing_month: "August 2026",
  tuition_fee: 5000,
  concession: 500,
  late_penalty: 250,
  previous_due: 1000,
  total_payable: 6750,
};

// Dynamic Variable Resolution Helper
export function resolveVariableContent(
  rawText: string,
  studentData: Record<string, any> = DEFAULT_SAMPLE_STUDENT,
  profile?: SchoolProfile | null
): string {
  if (!rawText) return "";
  let text = rawText;
  const replacements: Record<string, string> = {
    "{{student_name}}": String(studentData.student_name || "Muhammad Ahmed"),
    "{{parent_name}}": String(studentData.parent_name || studentData.father_name || "Ahmed Khan"),
    "{{father_name}}": String(studentData.parent_name || studentData.father_name || "Ahmed Khan"),
    "{{class}}": String(studentData.class || studentData.class_name || studentData.class_section || "Grade 8"),
    "{{section}}": String(studentData.section || "A"),
    "{{student_id}}": String(studentData.student_id || studentData.student_id_str || "STU-001"),
    "{{roll_number}}": String(studentData.roll_number || "14"),
    "{{billing_month}}": String(studentData.billing_month || studentData.fee_month || "August 2026"),
    "{{fee_month}}": String(studentData.billing_month || studentData.fee_month || "August 2026"),
    "{{due_date}}": String(studentData.due_date || "10 Aug 2026"),
    "{{tuition_fee}}": `Rs. ${Number(studentData.tuition_fee || 5000).toLocaleString()}`,
    "{{amount}}": `Rs. ${Number(studentData.tuition_fee || studentData.amount || 5000).toLocaleString()}`,
    "{{concession}}": `Rs. ${Number(studentData.concession || 500).toLocaleString()}`,
    "{{late_penalty}}": `Rs. ${Number(studentData.late_penalty || 250).toLocaleString()}`,
    "{{penalty}}": `Rs. ${Number(studentData.late_penalty || 250).toLocaleString()}`,
    "{{previous_due}}": `Rs. ${Number(studentData.previous_due || studentData.previous_dues || 1000).toLocaleString()}`,
    "{{previous_balance}}": `Rs. ${Number(studentData.previous_balance || studentData.previous_due || 8000).toLocaleString()}`,
    "{{total_payable}}": `Rs. ${Number(studentData.total_payable || 6750).toLocaleString()}`,
    "{{total}}": `Rs. ${Number(studentData.total_payable || 6750).toLocaleString()}`,
    "{{amount_paid}}": `Rs. ${Number(studentData.amount_paid || studentData.amount || 5000).toLocaleString()}`,
    "{{paid}}": `Rs. ${Number(studentData.amount_paid || studentData.amount || 5000).toLocaleString()}`,
    "{{remaining_balance}}": `Rs. ${Number(studentData.remaining_balance || 3000).toLocaleString()}`,
    "{{remaining}}": `Rs. ${Number(studentData.remaining_balance || 3000).toLocaleString()}`,
    "{{receipt_number}}": String(studentData.receipt_number || studentData.receipt_no || "REC-000001"),
    "{{payment_date}}": String(studentData.payment_date || "25 Aug 2026"),
    "{{payment_time}}": String(studentData.payment_time || "10:30 AM"),
    "{{payment_method}}": String(studentData.payment_method || studentData.payment_mode || "Cash"),
    "{{school_name}}": String(profile?.school_name || "Institutional School Name"),
    "{{school_address}}": String(profile?.address || "Campus Address"),
    "{{school_phone}}": String(profile?.phone || ""),
  };

  for (const [key, val] of Object.entries(replacements)) {
    if (text.includes(key)) {
      text = text.split(key).join(val);
    }
  }
  return text;
}

// Default Table Config Factory
export function createDefaultTableConfig(): TableConfig {
  return {
    rows_count: 4,
    cols_count: 3,
    has_header_row: true,
    header_background_color: "#F1F5F9",
    header_text_color: "#0F172A",
    header_font_weight: "bold",
    border_mode: "all",
    border_style: "solid",
    border_width_pt: 1,
    border_color: "#CBD5E1",
    cell_padding_mm: 1.5,
    column_widths_pct: [45, 30, 25],
    cells: [
      [
        { id: "c_0_0", content: "Fee Head", is_header: true },
        { id: "c_0_1", content: "Amount", is_header: true, style: { text_align: "right" } },
        { id: "c_0_2", content: "Discount", is_header: true, style: { text_align: "right" } },
      ],
      [
        { id: "c_1_0", content: "Tuition Fee", is_repeating_fee_row: true },
        { id: "c_1_1", content: "{{tuition_fee}}", style: { text_align: "right" } },
        { id: "c_1_2", content: "{{concession}}", style: { text_align: "right", color: "#16A34A" } },
      ],
      [
        { id: "c_2_0", content: "Transport / Lab" },
        { id: "c_2_1", content: "Rs. 1,500", style: { text_align: "right" } },
        { id: "c_2_2", content: "Rs. 0", style: { text_align: "right" } },
      ],
      [
        { id: "c_3_0", content: "Total Net Payable", style: { font_weight: "bold" } },
        { id: "c_3_1", content: "{{total_payable}}", style: { font_weight: "bold", text_align: "right", color: "#0284C7" } },
        { id: "c_3_2", content: "-", style: { text_align: "right" } },
      ],
    ],
  };
}

export interface VoucherTileRendererProps {
  elements: VoucherDesignElement[];
  voucherWidthMm: number;
  voucherHeightMm: number;
  pxPerMm: number;
  scaleFactor?: number;
  profile: SchoolProfile | null;
  template?: VoucherTemplate | null;
  studentData?: Record<string, any>;
  tileIndex?: number;
  isMasterTile?: boolean;
  selectedIds?: string[];
  selectedCell?: { elemId: string; row: number; col: number } | null;
  isViewer?: boolean;
  isSnapEnabled?: boolean;
  gridSizeMm?: number;
  activeGuideX?: number | null;
  activeGuideY?: number | null;
  onElementPointerDown?: (e: React.PointerEvent, elem: VoucherDesignElement, handle?: string | null) => void;
  onElementClick?: (e: React.MouseEvent, elem: VoucherDesignElement) => void;
  onCellClick?: (e: React.MouseEvent, elem: VoucherDesignElement, row: number, col: number) => void;
  onCanvasClick?: (e: React.MouseEvent) => void;
}

export function VoucherTileRenderer({
  elements,
  voucherWidthMm,
  voucherHeightMm,
  pxPerMm,
  scaleFactor = 1.0,
  profile,
  template,
  studentData = DEFAULT_SAMPLE_STUDENT,
  tileIndex = 0,
  isMasterTile = false,
  selectedIds = [],
  selectedCell = null,
  isViewer = false,
  isSnapEnabled = false,
  gridSizeMm = 2,
  activeGuideX = null,
  activeGuideY = null,
  onElementPointerDown,
  onElementClick,
  onCellClick,
  onCanvasClick,
}: VoucherTileRendererProps) {
  const { tl, tlf, language, dir } = useLanguage();

  const vchW = voucherWidthMm || 190;
  const vchH = voucherHeightMm || 277;
  const effectiveScale = Math.max(0.05, Math.min(1.0, scaleFactor || 1.0));

  // Scale zoom factor relative to base 100% (BASE_PX_PER_MM = 3.7795)
  const zoomScale = pxPerMm / 3.7795;

  return (
    <div
      dir={dir}
      className="print-document"
      key={`vch_tile_${tileIndex}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && onCanvasClick) {
          onCanvasClick(e);
        }
      }}
      style={{
        width: `${vchW * pxPerMm * effectiveScale}px`,
        height: `${vchH * pxPerMm * effectiveScale}px`,
        minWidth: `${vchW * pxPerMm * effectiveScale}px`,
        minHeight: `${vchH * pxPerMm * effectiveScale}px`,
        backgroundColor: "#FFFFFF",
        boxShadow: isMasterTile ? "0 10px 25px rgba(0,0,0,0.15)" : "0 2px 8px rgba(0,0,0,0.08)",
        borderRadius: "4px",
        border: isMasterTile ? "1px solid #94A3B8" : "1px dashed #CBD5E1",
        position: "relative",
        overflow: isMasterTile ? "visible" : "hidden",
        boxSizing: "border-box",
      }}
    >
      {/* Inner Scaled Canvas Container */}
      <div
        style={{
          width: `${vchW * pxPerMm}px`,
          height: `${vchH * pxPerMm}px`,
          transform: effectiveScale !== 1.0 ? `scale(${effectiveScale})` : "none",
          transformOrigin: "top left",
          position: "absolute",
          top: 0,
          left: 0,
          backgroundImage:
            isMasterTile && isSnapEnabled
              ? `linear-gradient(to right, #E2E8F0 1px, transparent 1px), linear-gradient(to bottom, #E2E8F0 1px, transparent 1px)`
              : "none",
          backgroundSize: `${gridSizeMm * pxPerMm}px ${gridSizeMm * pxPerMm}px`,
        }}
      >
      {/* Dynamic Alignment Guide Lines */}
      {isMasterTile && activeGuideX !== null && (
        <div
          style={{
            position: "absolute",
            left: `${activeGuideX * pxPerMm}px`,
            top: 0,
            bottom: 0,
            width: "1px",
            borderLeft: "1px dashed #2563EB",
            zIndex: 999,
            pointerEvents: "none",
          }}
        />
      )}
      {isMasterTile && activeGuideY !== null && (
        <div
          style={{
            position: "absolute",
            top: `${activeGuideY * pxPerMm}px`,
            left: 0,
            right: 0,
            height: "1px",
            borderTop: "1px dashed #2563EB",
            zIndex: 999,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Render All Designed Elements on the Master Voucher Design */}
      {elements.map((elem) => {
        const isSelected = isMasterTile && selectedIds.includes(elem.id);
        const isGrouped = !!elem.group_id;
        const leftPx = elem.x * pxPerMm;
        const topPx = elem.y * pxPerMm;
        const widthPx = elem.width * pxPerMm;
        const heightPx = elem.height * pxPerMm;

        if (!elem.is_visible) return null;

        const style = elem.style || {};
        const radiusPx = (style.border_radius_mm || 0) * pxPerMm;
        const padTopPx = (style.padding_top_mm ?? 1) * pxPerMm;
        const padRightPx = (style.padding_right_mm ?? 2) * pxPerMm;
        const padBottomPx = (style.padding_bottom_mm ?? 1) * pxPerMm;
        const padLeftPx = (style.padding_left_mm ?? 2) * pxPerMm;

        const bWidth = Math.max(1, (style.border_width_pt || 1) * zoomScale * 0.8);
        const bStyle = style.border_style || "solid";
        const bColor = style.border_color || "#CBD5E1";

        let borderTopStyle = "none";
        let borderRightStyle = "none";
        let borderBottomStyle = "none";
        let borderLeftStyle = "none";

        if (style.border_mode === "full") {
          borderTopStyle = `${bWidth}px ${bStyle} ${bColor}`;
          borderRightStyle = `${bWidth}px ${bStyle} ${bColor}`;
          borderBottomStyle = `${bWidth}px ${bStyle} ${bColor}`;
          borderLeftStyle = `${bWidth}px ${bStyle} ${bColor}`;
        } else if (style.border_mode === "custom") {
          if (style.border_top) borderTopStyle = `${bWidth}px ${bStyle} ${bColor}`;
          if (style.border_right) borderRightStyle = `${bWidth}px ${bStyle} ${bColor}`;
          if (style.border_bottom) borderBottomStyle = `${bWidth}px ${bStyle} ${bColor}`;
          if (style.border_left) borderLeftStyle = `${bWidth}px ${bStyle} ${bColor}`;
        }

        // Phase 4 print Urdu: Nastaliq for Urdu glyphs; stored custom
        // text/names/amounts are unchanged (exact-match labels only).
        const fontFam = language === "ur"
          ? 'var(--font-nastaliq), "Noto Nastaliq Urdu", "Noto Naskh Arabic", "Geeza Pro", sans-serif'
          : style.font_family || "Helvetica, sans-serif";
        const fontSz = Math.max(6, (style.font_size_pt || 9) * zoomScale * 1.33);
        const fontWt = style.font_weight === "bold" ? 700 : 400;
        const fontItalic = style.is_italic ? "italic" : "normal";
        const textUnderline = style.is_underline ? "underline" : "none";
        const textColor = style.color || "#0F172A";
        const textAlign = style.text_align || "left";
        const bgColor = style.background_color || "transparent";

        return (
          <div
            key={`${elem.id}_${tileIndex}`}
            onPointerDown={(e) => {
              if (isMasterTile && onElementPointerDown) {
                onElementPointerDown(e, elem);
              }
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (isMasterTile && onElementClick) {
                onElementClick(e, elem);
              }
            }}
            style={{
              position: "absolute",
              left: `${leftPx}px`,
              top: `${topPx}px`,
              width: `${widthPx}px`,
              height: `${heightPx}px`,
              zIndex: elem.z_index || 1,
              borderTop: isSelected ? "2px solid #2563EB" : borderTopStyle,
              borderRight: isSelected ? "2px solid #2563EB" : borderRightStyle,
              borderBottom: isSelected ? "2px solid #2563EB" : borderBottomStyle,
              borderLeft: isSelected ? "2px solid #2563EB" : borderLeftStyle,
              outline:
                isMasterTile && !isSelected && style.border_mode !== "full" && style.border_mode !== "custom"
                  ? "1px dashed #E2E8F0"
                  : "none",
              backgroundColor: bgColor,
              borderRadius: `${radiusPx}px`,
              paddingTop: `${padTopPx}px`,
              paddingRight: `${padRightPx}px`,
              paddingBottom: `${padBottomPx}px`,
              paddingLeft: `${padLeftPx}px`,
              cursor: isMasterTile ? (elem.is_locked ? "not-allowed" : "move") : "default",
              // Phase 3: finger drags move the element instead of
              // scrolling the page (master editor only; sheet/print
              // tiles keep normal touch scrolling).
              touchAction: isMasterTile && !isViewer ? "none" : undefined,
              boxSizing: "border-box",
              fontFamily: fontFam,
              fontSize: `${fontSz}px`,
              fontWeight: fontWt,
              fontStyle: fontItalic,
              textDecoration: textUnderline,
              color: textColor,
              textAlign: textAlign as any,
              display: "flex",
              alignItems: "center",
              justifyContent:
                textAlign === "center" ? "center" : textAlign === "right" ? "flex-end" : "flex-start",
              // Selected master element: resize handles sit outside
              // the box and must not be clipped by overflow hidden.
              overflow: isSelected ? "visible" : "hidden",
              wordBreak: "break-word",
              userSelect: "none",
              boxShadow: isSelected ? "0 0 0 1px #2563EB" : "none",
            }}
          >
            {isMasterTile && isGrouped && (
              <span
                style={{
                  position: "absolute",
                  top: "2px",
                  right: "2px",
                  fontSize: "8px",
                  background: "#EFF6FF",
                  color: "#2563EB",
                  padding: "1px 3px",
                  borderRadius: "2px",
                }}
              >{tl("G")}</span>
            )}
            {isMasterTile && elem.is_locked && (
              <div style={{ position: "absolute", top: "2px", right: "2px" }}>
                <Lock size={10} color="#64748B" />
              </div>
            )}

            {/* Element Real-Time Content Rendering */}
            <div
              style={{
                width: "100%",
                height: "100%",
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                justifyContent:
                  textAlign === "center" ? "center" : textAlign === "right" ? "flex-end" : "flex-start",
              }}
            >
              {elem.element_type === "school_logo" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {profile?.logo_data ? (
                    <img
                      src={profile.logo_data}
                      alt={tl("Logo")} loading="lazy" decoding="async" width={80} height={80}
                      style={{ maxHeight: "100%", maxWidth: "100%", objectFit: "contain" }}
                    />
                  ) : (
                    <span style={{ fontSize: `${Math.max(7, fontSz * 0.8)}px`, color: "#64748B" }}>{tl("[Logo]")}</span>
                  )}
                </div>
              )}
              {elem.element_type === "school_name" && (
                <span>{profile?.school_name || tl("Institutional School Name")}</span>
              )}
              {elem.element_type === "school_address" && (
                <span>{profile?.address || tl("Campus Address")}</span>
              )}
              {elem.element_type === "school_phone" && (
                profile?.phone ? <span>{tl("Tel:")}{' '}{profile.phone}</span> : null
              )}
              {elem.element_type === "voucher_title" && (
                <span style={{ textTransform: "uppercase" }}>
                  {tl(String(style.custom_content || template?.header_text || "STUDENT FEE VOUCHER"))}
                </span>
              )}
              {elem.element_type === "receipt_title" && (
                <span style={{ textTransform: "uppercase" }}>
                  {tl(String(style.custom_content || template?.header_text || "PAYMENT RECEIPT"))}
                </span>
              )}
              {elem.element_type === "student_name" && (
                <span>
                  <strong>{tl("Student:")}</strong> {studentData.student_name}
                </span>
              )}
              {elem.element_type === "parent_name" && (
                <span>
                  <strong>{tl("Father:")}</strong> {studentData.parent_name || studentData.father_name}
                </span>
              )}
              {elem.element_type === "class" && (
                <span>
                  <strong>{tl("Class:")}</strong> {studentData.class || studentData.class_section}
                </span>
              )}
              {elem.element_type === "section" && (
                <span>
                  <strong>{tl("Sec:")}</strong> {studentData.section || tl("A")}
                </span>
              )}
              {elem.element_type === "student_id" && (
                <span>
                  <strong>{tl("ID:")}</strong> {studentData.student_id || studentData.student_id_str}
                </span>
              )}
              {elem.element_type === "roll_number" && (
                <span>
                  <strong>{tl("Roll:")}</strong> {studentData.roll_number}
                </span>
              )}
              {elem.element_type === "fee_table" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    fontSize: `${Math.max(6.5, fontSz * 0.9)}px`,
                  }}
                >
                  <div
                    style={{
                      backgroundColor: "#F1F5F9",
                      padding: "2px 4px",
                      fontWeight: 700,
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>{tl("Description")}</span>
                    <span>{tl("Amount")}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "1px 4px" }}>
                    <span>{tl("Tuition Fee")}</span>
                    <span>{tl("Rs.")}{' '}{Number(studentData.tuition_fee || 5000).toLocaleString()}</span>
                  </div>
                  {Number(studentData.concession || 0) > 0 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "1px 4px",
                        color: "#16A34A",
                      }}
                    >
                      <span>{tl("Concession")}</span>
                      <span>{tl("-Rs.")}{' '}{Number(studentData.concession).toLocaleString()}</span>
                    </div>
                  )}
                  {Number(studentData.late_penalty || 0) > 0 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "1px 4px",
                        color: "#DC2626",
                        fontWeight: 600,
                      }}
                    >
                      <span>{tl("Late Penalty")}</span>
                      <span>{tl("+Rs.")}{' '}{Number(studentData.late_penalty).toLocaleString()}</span>
                    </div>
                  )}
                  {Number(studentData.previous_due || studentData.previous_dues || 0) > 0 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "1px 4px",
                        color: "#DC2626",
                      }}
                    >
                      <span>{tl("Previous Due")}</span>
                      <span>{tl("Rs.")}{' '}{Number(studentData.previous_due || studentData.previous_dues).toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {elem.element_type === "concession" && (
                <span>
                  <strong>{tl("Concession:")}</strong>{' '}{tl("-Rs.")}{' '}{Number(studentData.concession || 500).toLocaleString()}
                </span>
              )}
              {elem.element_type === "late_penalty" && (
                <span>
                  <strong>{tl("Late Penalty:")}</strong>{' '}{tl("+Rs.")}{' '}{Number(studentData.late_penalty || 250).toLocaleString()}
                </span>
              )}
              {elem.element_type === "previous_due" && (
                <span>
                  <strong>{tl("Previous Due:")}</strong>{' '}{tl("Rs.")}{" "}
                  {Number(studentData.previous_due || studentData.previous_dues || 1000).toLocaleString()}
                </span>
              )}
              {elem.element_type === "receipt_number" && (
                <span>
                  <strong>{tl("Receipt #:")}</strong> {studentData.receipt_number || studentData.receipt_no || tl("REC-2026-XXXXXXXX-000125")}
                </span>
              )}

              {elem.element_type === "payment_date" && (
                <span>
                  <strong>{tl("Date:")}</strong> {studentData.payment_date || tl("25 Aug 2026")}
                </span>
              )}
              {elem.element_type === "payment_time" && (
                <span>
                  <strong>{tl("Time:")}</strong> {studentData.payment_time || tl("10:30 AM")}
                </span>
              )}
              {elem.element_type === "payment_method" && (
                <span>
                  <strong>{tl("Method:")}</strong> {tl(String(studentData.payment_method || studentData.payment_mode || "Cash"))}
                </span>
              )}
              {elem.element_type === "billing_month" && (
                <span>
                  <strong>{tl("Fee Month:")}</strong> {studentData.billing_month || studentData.fee_month || tl("August 2026")}
                </span>
              )}
              {elem.element_type === "amount_paid" && (
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <strong>{tl("Amount Paid:")}</strong>
                  <strong>{tl("Rs.")}{' '}{Number(studentData.amount_paid ?? (studentData.amount || 5000)).toLocaleString()}</strong>
                </div>
              )}
              {elem.element_type === "previous_balance" && (
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span>{tl("Previous Balance:")}</span>
                  <span>{tl("Rs.")}{' '}{Number(studentData.previous_balance ?? (studentData.previous_due || studentData.previous_dues || 8000)).toLocaleString()}</span>
                </div>
              )}
              {elem.element_type === "remaining_balance" && (
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <strong>{tl("Remaining Balance:")}</strong>
                  <strong>{tl("Rs.")}{' '}{Number(studentData.remaining_balance ?? 3000).toLocaleString()}</strong>
                </div>
              )}
              {elem.element_type === "fee_heads" && (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    fontSize: `${Math.max(6.5, fontSz * 0.9)}px`,
                  }}
                >
                  <div
                    style={{
                      backgroundColor: "#F1F5F9",
                      padding: "2px 4px",
                      fontWeight: 700,
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>{tl("Allocated Fee Head")}</span>
                    <span>{tl("Paid Portion")}</span>
                  </div>
                  {Array.isArray(studentData.allocations) && studentData.allocations.length > 0 ? (
                    studentData.allocations.map((alloc: any, i: number) => (
                      <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "1px 4px" }}>
                        <span>{tl(String(alloc.head_name || "Tuition Fee"))}</span>
                        <span>{tl("Rs.")}{' '}{Number(alloc.amount_paid || alloc.amount || 0).toLocaleString()}</span>
                      </div>
                    ))
                  ) : (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "1px 4px" }}>
                        <span>{tl("Tuition Fee")}</span>
                        <span>{tl("Rs.")}{' '}{Number(studentData.tuition_fee || 5000).toLocaleString()}</span>
                      </div>
                      {Number(studentData.concession || 0) > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "1px 4px", color: "#16A34A" }}>
                          <span>{tl("Concession")}</span>
                          <span>{tl("-Rs.")}{' '}{Number(studentData.concession).toLocaleString()}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
              {elem.element_type === "total_payable" && (
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <strong>{tl("Total Net Payable:")}</strong>
                  <strong>{tl("Rs.")}{' '}{Number(studentData.total_payable || 6750).toLocaleString()}</strong>
                </div>
              )}
              {elem.element_type === "footer" && (
                <span style={{ whiteSpace: "pre-wrap", width: "100%" }}>
                  {tl(resolveVariableContent(
                    style.custom_content || template?.footer_text || "Please retain for fee records.",
                    studentData,
                    profile
                  ))}
                </span>
              )}
              {elem.element_type === "custom_text" && (
                <span style={{ whiteSpace: "pre-wrap", width: "100%" }}>
                  {style.custom_content !== undefined && style.custom_content !== ""
                    ? tl(resolveVariableContent(style.custom_content, studentData, profile))
                    : tl(String(elem.label || "Custom Text"))}
                </span>
              )}
              {elem.element_type === "table" && (() => {
                const tableConfig: TableConfig = elem.style?.table_config || createDefaultTableConfig();
                const rows = tableConfig.cells || [];
                const colCount = Math.max(1, tableConfig.cols_count || (rows[0]?.length || 3));
                const colWidths = tableConfig.column_widths_pct && tableConfig.column_widths_pct.length === colCount
                  ? tableConfig.column_widths_pct
                  : Array(colCount).fill(100 / colCount);
                const bMode = tableConfig.border_mode || "all";
                const bColor = tableConfig.border_color || "#CBD5E1";
                const bWidth = `${tableConfig.border_width_pt || 1}px`;
                const bStyle = tableConfig.border_style || "solid";
                const borderCss = `${bWidth} ${bStyle} ${bColor}`;
                const padPx = (tableConfig.cell_padding_mm ?? 1.5) * pxPerMm * effectiveScale;

                return (
                  <table
                    style={{
                      width: "100%",
                      height: "100%",
                      borderCollapse: "collapse",
                      tableLayout: "fixed",
                      border: (bMode === "all" || bMode === "outer") ? borderCss : "none",
                      fontSize: `${Math.max(6, fontSz * 0.9)}px`,
                    }}
                  >
                    <colgroup>
                      {colWidths.map((w, ci) => (
                        <col key={ci} style={{ width: `${w}%` }} />
                      ))}
                    </colgroup>
                    <tbody>
                      {rows.map((rowCells, ri) => {
                        const isHeader = ri === 0 && tableConfig.has_header_row;
                        return (
                          <tr key={ri}>
                            {rowCells.map((cell, ci) => {
                              const isSelectedCell =
                                selectedCell &&
                                selectedCell.elemId === elem.id &&
                                selectedCell.row === ri &&
                                selectedCell.col === ci;
                              const cellBg =
                                cell.style?.background_color ||
                                (isHeader ? tableConfig.header_background_color || "#F1F5F9" : "transparent");
                              const cellColor =
                                cell.style?.color ||
                                (isHeader ? tableConfig.header_text_color || "#0F172A" : style.color || "#0F172A");
                              const cellAlign = cell.style?.text_align || (isHeader ? "left" : "left");
                              const cellVAlign = cell.style?.vertical_align || "middle";
                              const isCellBold =
                                cell.style?.font_weight === "bold" ||
                                (isHeader && tableConfig.header_font_weight !== "normal");
                              const isCellItalic = !!cell.style?.is_italic;
                              const isCellUnderline = !!cell.style?.is_underline;
                              const rawContent = cell.content || "";
                              const displayContent = tl(resolveVariableContent(rawContent, studentData, profile));
                              const cellBorder = (bMode === "all" || bMode === "inner") ? borderCss : "none";

                              return (
                                <td
                                  key={cell.id || `c_${ri}_${ci}`}
                                  colSpan={cell.colSpan || 1}
                                  rowSpan={cell.rowSpan || 1}
                                  onClick={(e) => {
                                    if (onCellClick) {
                                      e.stopPropagation();
                                      onCellClick(e, elem, ri, ci);
                                    }
                                  }}
                                  style={{
                                    padding: `${Math.max(1, padPx)}px`,
                                    backgroundColor: isSelectedCell ? "#DBEAFE" : cellBg,
                                    color: cellColor,
                                    textAlign: cellAlign as any,
                                    verticalAlign: cellVAlign as any,
                                    fontWeight: isCellBold ? 700 : 400,
                                    fontStyle: isCellItalic ? "italic" : "normal",
                                    textDecoration: isCellUnderline ? "underline" : "none",
                                    border: cellBorder,
                                    outline: isSelectedCell ? "2px solid #2563EB" : "none",
                                    outlineOffset: "-2px",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    cursor: isMasterTile && !isViewer ? "pointer" : "default",
                                    userSelect: isMasterTile ? "none" : "auto",
                                  }}
                                  title={rawContent}
                                >
                                  {displayContent}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
              {elem.element_type === "quantumai_footer" && (
                <span style={{ whiteSpace: "pre-wrap", width: "100%", userSelect: "none" }}>{tl("Powered by QuantumAi | +92 314 1976210")}</span>
              )}
            </div>


            {/* Resize Handles on Master Tile Selection.
                Phase 3: 30px transparent hit area around the same
                small visual square, Pointer Events + touch-action
                none, so handles are usable by finger on phones. */}
            {isMasterTile && isSelected && selectedIds.length === 1 && !elem.is_locked && !isViewer && onElementPointerDown && (
              <>
                {([
                  { id: "nw", cursor: "nw-resize", pos: { top: "-15px", left: "-15px" }, size: 7 },
                  { id: "ne", cursor: "ne-resize", pos: { top: "-15px", right: "-15px" }, size: 7 },
                  { id: "sw", cursor: "sw-resize", pos: { bottom: "-15px", left: "-15px" }, size: 7 },
                  { id: "se", cursor: "se-resize", pos: { bottom: "-15px", right: "-15px" }, size: 7 },
                  { id: "n", cursor: "n-resize", pos: { top: "-15px", left: "calc(50% - 15px)" }, size: 6 },
                  { id: "s", cursor: "s-resize", pos: { bottom: "-15px", left: "calc(50% - 15px)" }, size: 6 },
                  { id: "w", cursor: "w-resize", pos: { top: "calc(50% - 15px)", left: "-15px" }, size: 6 },
                  { id: "e", cursor: "e-resize", pos: { top: "calc(50% - 15px)", right: "-15px" }, size: 6 },
                ] as const).map((h) => (
                  <div
                    key={h.id}
                    data-resize-handle={h.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onElementPointerDown(e, elem, h.id);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      ...h.pos,
                      width: "30px",
                      height: "30px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: h.cursor,
                      touchAction: "none",
                      zIndex: 1000,
                    }}
                  >
                    <span
                      style={{
                        width: `${h.size}px`,
                        height: `${h.size}px`,
                        backgroundColor: "#2563EB",
                        border: "1px solid #FFFFFF",
                        boxSizing: "border-box",
                        pointerEvents: "none",
                      }}
                    />
                  </div>
                ))}
              </>
            )}
          </div>
        );
      })}
      </div>
    </div>
  );
}
