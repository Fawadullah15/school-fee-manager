"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import { Card, CardHeader, CardBody, CardFooter } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { useVoucherCustomization } from "@/lib/voucher-customization-context";
import { VoucherTileRenderer } from "./VoucherTileRenderer";
import {
  previewCustomVoucherPDF,
} from "@/lib/api";
import { openPDFInNewTab, printPDFDocument, downloadPDFDocument } from "@/lib/pdf-service";
import {
  VoucherTemplate,
  FieldConfigItem,
  StylingConfig,
} from "@/types/voucher_template";
import {
  Receipt,
  FileText,
  Layout,
  Sliders,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Save,
  Building,
  GraduationCap,
  DollarSign,
  Type,
  Frame,
  Info,
  Printer,
  FileDown,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

// Standard Sample Student Roster for Multi-Voucher Preview (never written to database)
const PREVIEW_SAMPLE_STUDENTS = [
  {
    student_id_str: "STU-001",
    student_name: "Muhammad Ahmed",
    father_name: "Ahmed Khan",
    class_section: "Grade 8 - A",
    roll_number: "14",
    tuition_fee: 5000,
    transport_fee: 1000,
    concession: 500,
    late_penalty: 250,
    previous_dues: 1000,
    total_payable: 6750,
    due_date: "10 Aug 2026",
    billing_month: "August 2026",
  },
  {
    student_id_str: "STU-002",
    student_name: "Ayesha Tariq",
    father_name: "Tariq Mahmood",
    class_section: "Grade 8 - A",
    roll_number: "15",
    tuition_fee: 5000,
    transport_fee: 0,
    concession: 0,
    late_penalty: 0,
    previous_dues: 0,
    total_payable: 5000,
    due_date: "10 Aug 2026",
    billing_month: "August 2026",
  },
  {
    student_id_str: "STU-003",
    student_name: "Hamza Farooq",
    father_name: "Farooq Aslam",
    class_section: "Grade 8 - A",
    roll_number: "16",
    tuition_fee: 5000,
    transport_fee: 1000,
    concession: 1000,
    late_penalty: 250,
    previous_dues: 500,
    total_payable: 5750,
    due_date: "10 Aug 2026",
    billing_month: "August 2026",
  },
  {
    student_id_str: "STU-004",
    student_name: "Zainab Bibi",
    father_name: "Babar Ali",
    class_section: "Grade 8 - A",
    roll_number: "17",
    tuition_fee: 5000,
    transport_fee: 0,
    concession: 0,
    late_penalty: 500,
    previous_dues: 2000,
    total_payable: 7500,
    due_date: "10 Aug 2026",
    billing_month: "August 2026",
  },
  {
    student_id_str: "STU-005",
    student_name: "Bilal Hassan",
    father_name: "Hassan Raza",
    class_section: "Grade 8 - A",
    roll_number: "18",
    tuition_fee: 5000,
    transport_fee: 1000,
    concession: 0,
    late_penalty: 0,
    previous_dues: 0,
    total_payable: 6000,
    due_date: "10 Aug 2026",
    billing_month: "August 2026",
  },
  {
    student_id_str: "STU-006",
    student_name: "Fatima Noor",
    father_name: "Noor Muhammad",
    class_section: "Grade 8 - A",
    roll_number: "19",
    tuition_fee: 5000,
    transport_fee: 0,
    concession: 500,
    late_penalty: 0,
    previous_dues: 0,
    total_payable: 4500,
    due_date: "10 Aug 2026",
    billing_month: "August 2026",
  },
];

const PREVIEW_SAMPLE_RECEIPTS = [
  {
    student_id_str: "STU-001",
    student_name: "Muhammad Ahmed",
    father_name: "Ahmed Khan",
    class_section: "Grade 8 - A",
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
    previous_dues: 1000,
    total_payable: 6750,
  },
  {
    student_id_str: "STU-002",
    student_name: "Ayesha Tariq",
    father_name: "Tariq Mahmood",
    class_section: "Grade 8 - A",
    roll_number: "15",
    receipt_number: "REC-000002",
    receipt_no: "REC-000002",
    payment_date: "25 Aug 2026",
    payment_time: "11:00 AM",
    payment_method: "Bank Transfer",
    amount_paid: 5000,
    previous_balance: 5000,
    remaining_balance: 0,
    billing_month: "August 2026",
    tuition_fee: 5000,
    concession: 0,
    late_penalty: 0,
    previous_dues: 0,
    total_payable: 5000,
  },
  {
    student_id_str: "STU-003",
    student_name: "Hamza Farooq",
    father_name: "Farooq Aslam",
    class_section: "Grade 8 - A",
    roll_number: "16",
    receipt_number: "REC-000003",
    receipt_no: "REC-000003",
    payment_date: "25 Aug 2026",
    payment_time: "11:30 AM",
    payment_method: "Cash",
    amount_paid: 5000,
    previous_balance: 5750,
    remaining_balance: 750,
    billing_month: "August 2026",
    tuition_fee: 5000,
    concession: 1000,
    late_penalty: 250,
    previous_dues: 500,
    total_payable: 5750,
  },
  {
    student_id_str: "STU-004",
    student_name: "Zainab Bibi",
    father_name: "Babar Ali",
    class_section: "Grade 8 - A",
    roll_number: "17",
    receipt_number: "REC-000004",
    receipt_no: "REC-000004",
    payment_date: "25 Aug 2026",
    payment_time: "12:15 PM",
    payment_method: "EasyPaisa",
    amount_paid: 7500,
    previous_balance: 7500,
    remaining_balance: 0,
    billing_month: "August 2026",
    tuition_fee: 5000,
    concession: 0,
    late_penalty: 500,
    previous_dues: 2000,
    total_payable: 7500,
  },
];

export function VoucherCustomizationManager() {
  const { tl , tlf } = useLanguage();
  const { isViewer } = useAuth();
  const { success, error: toastError } = useToast();

  // Shared Context: 100% Live Sync with Visual Designer
  const {
    template,
    templateType,
    profile,
    elements,
    fitData: layoutFit,
    isLoading,
    isSaving,
    isResetting,
    updateTemplateField,
    updateTemplateFields,
    saveTemplate,
    resetTemplate,
  } = useVoucherCustomization();

  const [activeTab, setActiveTab] = useState<"paper" | "general" | "fields" | "styling">("paper");
  const [isPreviewPdfLoading, setIsPreviewPdfLoading] = useState<boolean>(false);
  const [isConfirmResetOpen, setIsConfirmResetOpen] = useState<boolean>(false);

  // Field Reordering Helpers
  const handleMoveField = (index: number, direction: "up" | "down") => {
    if (!template) return;
    const fields = [...template.fields_config];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= fields.length) return;

    const temp = fields[index];
    fields[index] = fields[targetIndex];
    fields[targetIndex] = temp;

    fields.forEach((f, idx) => {
      f.display_order = idx + 1;
    });

    updateTemplateField("fields_config", fields);
  };

  const handleToggleField = (fieldId: string) => {
    if (!template) return;
    const fields = template.fields_config.map((f) =>
      f.field_id === fieldId ? { ...f, is_visible: !f.is_visible } : f
    );
    updateTemplateField("fields_config", fields);
  };

  const handleUpdateFieldLabel = (fieldId: string, newLabel: string) => {
    if (!template) return;
    const fields = template.fields_config.map((f) =>
      f.field_id === fieldId ? { ...f, label: newLabel } : f
    );
    updateTemplateField("fields_config", fields);
  };

  // Generate & Open Test PDF Preview with Live Unsaved Overrides
  const handleGeneratePDF = async (action: "print" | "download" = "print") => {
    if (!template) return;
    try {
      setIsPreviewPdfLoading(true);
      const res = await previewCustomVoucherPDF({
        template_id: template.id,
        is_sample_preview: true,
        template_override: {
          paper_size: template.paper_size,
          orientation: template.orientation,
          custom_paper_width_mm: template.custom_paper_width_mm,
          custom_paper_height_mm: template.custom_paper_height_mm,
          margin_top_mm: Number(template.margin_top_mm),
          margin_bottom_mm: Number(template.margin_bottom_mm),
          margin_left_mm: Number(template.margin_left_mm),
          margin_right_mm: Number(template.margin_right_mm),
          voucher_width_mm: Number(template.voucher_width_mm),
          voucher_height_mm: Number(template.voucher_height_mm),
          gap_horizontal_mm: Number(template.gap_horizontal_mm),
          gap_vertical_mm: Number(template.gap_vertical_mm),
          vouchers_per_page: Number(template.vouchers_per_page),
          styling_config: template.styling_config,
          fields_config: template.fields_config,
          header_text: template.header_text,
          footer_text: template.footer_text,
          custom_notes: template.custom_notes,
        },
      });

      if (res?.file_id) {
        if (action === "download") {
          await downloadPDFDocument(res.file_id, res.filename || tl("voucher_sheet_preview.pdf"));
          success(tl("Download Ready"), tlf("Downloaded physical {0} ({1}) multi-voucher PDF.", res.paper_size, res.orientation));
        } else {
          await printPDFDocument(res.file_id);
          success(tl("Native Print Ready"), tlf("Opened system printer dialog for physical {0} ({1}) multi-voucher sheet.", res.paper_size, res.orientation));
        }
      }
    } catch (err: any) {
      console.error(tl("Failed to generate test PDF:"), err);
      toastError(tl("PDF Preview Error"), err?.message || tl("Could not generate sample PDF preview."));
    } finally {
      setIsPreviewPdfLoading(false);
    }
  };

  // Extracted field groups
  const schoolFields = useMemo(() => {
    return (template?.fields_config || []).filter((f) => f.category === "school");
  }, [template?.fields_config]);

  const studentFields = useMemo(() => {
    return (template?.fields_config || []).filter((f) => f.category === "student");
  }, [template?.fields_config]);

  const feeFields = useMemo(() => {
    return (template?.fields_config || []).filter((f) => f.category === "fee");
  }, [template?.fields_config]);

  // Dynamic Paper Dimensions & Aspect Ratio
  const previewPaperDim = useMemo(() => {
    let w = 210;
    let h = 297;
    if (template?.paper_size === "A5") { w = 148; h = 210; }
    else if (template?.paper_size === "Letter") { w = 216; h = 279; }
    else if (template?.paper_size === "Legal") { w = 216; h = 356; }
    else if (template?.paper_size === "Custom") {
      w = Number(template.custom_paper_width_mm || 210);
      h = Number(template.custom_paper_height_mm || 297);
    }

    const isLandscape = template?.orientation === "landscape";
    return {
      w: isLandscape ? Math.max(w, h) : Math.min(w, h),
      h: isLandscape ? Math.min(w, h) : Math.max(w, h),
    };
  }, [template?.paper_size, template?.orientation, template?.custom_paper_width_mm, template?.custom_paper_height_mm]);

  // Phase 3: paper preview width is min(380/540, available width)
  // so phones show the whole sheet instead of a cropped 380px page.
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [previewAvailW, setPreviewAvailW] = useState<number>(0);
  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      setPreviewAvailW(Math.max(0, el.clientWidth - 32)); // 1rem padding each side
    });
    ro.observe(el);
    setPreviewAvailW(Math.max(0, el.clientWidth - 32));
    return () => ro.disconnect();
  }, [activeTab, template?.id]);
  const maxPaperDisplayWidth = template?.orientation === "landscape" ? 540 : 380;
  const paperDisplayWidth = previewAvailW > 0
    ? Math.min(maxPaperDisplayWidth, previewAvailW)
    : maxPaperDisplayWidth;
  const previewPxPerMm = paperDisplayWidth / (previewPaperDim.w || 210);
  const sheetAspectRatio = previewPaperDim.h / (previewPaperDim.w || 1);

  // Proportional Scaling & Grid Metrics for Paper & Grid Layout
  const sheetMetrics = useMemo(() => {
    if (!template) {
      return {
        cols: 1,
        rows: 1,
        cellW: 190,
        cellH: 277,
        scaleFactor: 1.0,
        scaledVchW: 190,
        scaledVchH: 277,
        printableW: 190,
        printableH: 277,
      };
    }

    const n = template.vouchers_per_page === 0 ? (layoutFit?.max_possible_vouchers || 1) : template.vouchers_per_page;
    const isLandscape = previewPaperDim.w >= previewPaperDim.h;

    let cols = 1;
    let rows = 1;
    if (n === 1) {
      cols = 1;
      rows = 1;
    } else if (n === 2) {
      cols = isLandscape ? 2 : 1;
      rows = isLandscape ? 1 : 2;
    } else if (n === 3) {
      cols = isLandscape ? 3 : 1;
      rows = isLandscape ? 1 : 3;
    } else if (n === 4) {
      cols = 2;
      rows = 2;
    } else if (n <= 6) {
      cols = isLandscape ? 3 : 2;
      rows = isLandscape ? 2 : 3;
    } else {
      cols = Math.ceil(Math.sqrt(n));
      rows = Math.ceil(n / cols);
    }

    const ml = Number(template.margin_left_mm ?? 10);
    const mr = Number(template.margin_right_mm ?? 10);
    const mt = Number(template.margin_top_mm ?? 10);
    const mb = Number(template.margin_bottom_mm ?? 10);
    const gh = Number(template.gap_horizontal_mm ?? 5);
    const gv = Number(template.gap_vertical_mm ?? 5);

    const printableW = Math.max(10, previewPaperDim.w - (ml + mr));
    const printableH = Math.max(10, previewPaperDim.h - (mt + mb));

    const cellW = Math.max(10, (printableW - Math.max(0, cols - 1) * gh) / cols);
    const cellH = Math.max(10, (printableH - Math.max(0, rows - 1) * gv) / rows);

    const baseW = Math.max(10, Number(template.voucher_width_mm || 190));
    const baseH = Math.max(10, Number(template.voucher_height_mm || 277));

    const scaleX = cellW / baseW;
    const scaleY = cellH / baseH;
    const scaleFactor = Math.min(1.0, scaleX, scaleY);

    const scaledVchW = Math.round(baseW * scaleFactor * 10) / 10;
    const scaledVchH = Math.round(baseH * scaleFactor * 10) / 10;

    return {
      cols,
      rows,
      cellW,
      cellH,
      scaleFactor,
      scaledVchW,
      scaledVchH,
      printableW,
      printableH,
    };
  }, [template, previewPaperDim, layoutFit]);

  // Derived Grid Columns / Rows for backwards compatibility
  const gridLayout = useMemo(() => ({ cols: sheetMetrics.cols, rows: sheetMetrics.rows }), [sheetMetrics]);

  if (isLoading || !template) {
    return (
      <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
        <div style={{ display: "inline-block", width: "32px", height: "32px", border: "3px solid #E2E8F0", borderTopColor: "#0284C7", borderRadius: "50%", animation: "spin 1s linear infinite" }} />
        <p style={{ marginTop: "1rem", fontSize: "0.875rem" }}>{tl("Loading voucher settings & synchronized layout...")}</p>
      </div>
    );
  }

  const styling: StylingConfig = (template.styling_config as StylingConfig) || {};
  const activeCount = template.vouchers_per_page === 0 ? (layoutFit?.max_possible_vouchers || 1) : template.vouchers_per_page;
  const samplePool = templateType === "PAYMENT_RECEIPT" ? PREVIEW_SAMPLE_RECEIPTS : PREVIEW_SAMPLE_STUDENTS;
  const activeSampleStudents = samplePool.slice(0, Math.min(activeCount, 6));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* ── TOP ACTION BAR ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          backgroundColor: "var(--color-surface)",
          padding: "0.875rem 1.25rem",
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--color-border)",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--color-primary-light)",
              color: "var(--color-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Receipt size={20} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h2 style={{ fontSize: "1rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                {tl("Paper & Grid Settings")} </h2>
              <Badge variant={template.is_active ? "success" : "neutral"}>
                {template.is_active ? tl("Active") : tl("Inactive")}
              </Badge>
              <Badge variant="info">
                {template.paper_size} {template.orientation} • {template.voucher_width_mm}×{template.voucher_height_mm}{' '}{tl("mm")}</Badge>
            </div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", margin: 0 }}>
              {tl("Live synchronized with Visual Designer • Changes update both views instantly")} </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Button
            variant="outline"
            size="sm"
            icon={<RotateCcw size={14} />}
            disabled={isViewer || isSaving || isResetting}
            onClick={() => setIsConfirmResetOpen(true)}
          >
            {tl("Reset")} </Button>

          <Button
            variant="outline"
            size="sm"
            icon={<FileDown size={14} />}
            disabled={isPreviewPdfLoading || (layoutFit ? !layoutFit.fits : false)}
            onClick={() => handleGeneratePDF("download")}
          >
            {tl("Download PDF")} </Button>

          <Button
            variant="outline"
            size="sm"
            icon={<Printer size={14} />}
            disabled={isPreviewPdfLoading || (layoutFit ? !layoutFit.fits : false)}
            onClick={() => handleGeneratePDF("print")}
          >
            {isPreviewPdfLoading ? tl("Opening Printer...") : tl("Print Sheet")}
          </Button>

          <Button
            variant="primary"
            size="sm"
            icon={<Save size={14} />}
            disabled={isViewer || isSaving || isResetting}
            onClick={saveTemplate}
          >
            {isSaving ? tl("Saving...") : tl("Save Settings")}
          </Button>
        </div>
      </div>

      {/* ── TWO-COLUMN GRID: LEFT CONFIGURATION & RIGHT REAL-TIME PREVIEW ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.1fr 0.9fr",
          gap: "1.25rem",
          alignItems: "start",
        }}
      >
        {/* LEFT: Tabbed Settings Form */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          
          {/* Navigation Tabs */}
          <div
            style={{
              display: "flex",
              borderBottom: "1px solid var(--color-border)",
              backgroundColor: "var(--color-surface)",
              borderRadius: "var(--radius-md) var(--radius-md) 0 0",
              padding: "0.25rem 0.5rem 0",
              gap: "0.25rem",
              overflowX: "auto",
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab("paper")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 14px",
                fontSize: "0.8125rem",
                fontWeight: activeTab === "paper" ? 700 : 500,
                color: activeTab === "paper" ? "#FFFFFF" : "var(--color-text-secondary)",
                backgroundColor: activeTab === "paper" ? "var(--color-primary)" : "transparent",
                border: "none",
                borderRadius: "var(--radius-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
                whiteSpace: "nowrap",
              }}
            >
              <Layout size={15} />
              {tl("Paper & Dimensions")} </button>

            <button
              type="button"
              onClick={() => setActiveTab("general")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 14px",
                fontSize: "0.8125rem",
                fontWeight: activeTab === "general" ? 700 : 500,
                color: activeTab === "general" ? "#FFFFFF" : "var(--color-text-secondary)",
                backgroundColor: activeTab === "general" ? "var(--color-primary)" : "transparent",
                border: "none",
                borderRadius: "var(--radius-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
                whiteSpace: "nowrap",
              }}
            >
              <FileText size={15} />
              {tl("General & Header")} </button>

            <button
              type="button"
              onClick={() => setActiveTab("fields")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 14px",
                fontSize: "0.8125rem",
                fontWeight: activeTab === "fields" ? 700 : 500,
                color: activeTab === "fields" ? "#FFFFFF" : "var(--color-text-secondary)",
                backgroundColor: activeTab === "fields" ? "var(--color-primary)" : "transparent",
                border: "none",
                borderRadius: "var(--radius-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
                whiteSpace: "nowrap",
              }}
            >
              <Sliders size={15} />
              {tl("Fields & Ordering")} </button>

            <button
              type="button"
              onClick={() => setActiveTab("styling")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 14px",
                fontSize: "0.8125rem",
                fontWeight: activeTab === "styling" ? 700 : 500,
                color: activeTab === "styling" ? "#FFFFFF" : "var(--color-text-secondary)",
                backgroundColor: activeTab === "styling" ? "var(--color-primary)" : "transparent",
                border: "none",
                borderRadius: "var(--radius-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
                whiteSpace: "nowrap",
              }}
            >
              <Type size={15} />
              {tl("Typography & Styles")} </button>
          </div>

          {/* TAB 1: Paper Size, Margins & Dimensions */}
          {activeTab === "paper" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <Card>
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <Layout size={18} color="var(--color-primary)" />
                      <span>{tl("Physical Paper & Sheet Orientation")}</span>
                    </div>
                  }
                />
                <CardBody>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                    <div>
                      <Select
                        label={tl("Paper Size")}
                        value={template.paper_size}
                        onChange={(e) => updateTemplateField("paper_size", e.target.value)}
                        disabled={isViewer}
                        options={[
                          { value: "A4", label: "A4 (210 x 297 mm)" },
                          { value: "A5", label: "A5 (148 x 210 mm)" },
                          { value: "Letter", label: "US Letter (216 x 279 mm)" },
                          { value: "Legal", label: "US Legal (216 x 356 mm)" },
                          { value: "Custom", label: tl("Custom Dimensions") },
                        ]}
                      />
                    </div>

                    <div>
                      <Select
                        label={tl("Orientation")}
                        value={template.orientation}
                        onChange={(e) => updateTemplateField("orientation", e.target.value)}
                        disabled={isViewer}
                        options={[
                          { value: "portrait", label: tl("Portrait (Vertical)") },
                          { value: "landscape", label: tl("Landscape (Horizontal)") },
                        ]}
                      />
                    </div>

                    {template.paper_size === "Custom" && (
                      <>
                        <Input
                          label={tl("Custom Paper Width (mm)")}
                          type="number"
                          value={template.custom_paper_width_mm || ""}
                          onChange={(e) => updateTemplateField("custom_paper_width_mm", parseFloat(e.target.value) || 0)}
                          disabled={isViewer}
                        />
                        <Input
                          label={tl("Custom Paper Height (mm)")}
                          type="number"
                          value={template.custom_paper_height_mm || ""}
                          onChange={(e) => updateTemplateField("custom_paper_height_mm", parseFloat(e.target.value) || 0)}
                          disabled={isViewer}
                        />
                      </>
                    )}
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <Frame size={18} color="var(--color-primary)" />
                      <span>{tl("Voucher Dimensions & Multi-Up Grid")}</span>
                    </div>
                  }
                  action={
                    layoutFit && (
                      <Badge variant={layoutFit.fits ? "success" : "error"}>
                        {layoutFit.fits ? tlf("Fits {0} Vouchers", template.vouchers_per_page === 0 ? layoutFit.max_possible_vouchers : template.vouchers_per_page) : tl("Layout Exceeds Boundaries")}
                      </Badge>
                    )
                  }
                />
                <CardBody>
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem" }}>
                      <Input
                        label={tl("Voucher Width (mm)")}
                        type="number"
                        value={template.voucher_width_mm}
                        onChange={(e) => updateTemplateField("voucher_width_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                      <Input
                        label={tl("Voucher Height (mm)")}
                        type="number"
                        value={template.voucher_height_mm}
                        onChange={(e) => updateTemplateField("voucher_height_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                      <div>
                        <Select
                          label={tl("Vouchers Per Page")}
                          value={String(template.vouchers_per_page)}
                          onChange={(e) => updateTemplateField("vouchers_per_page", parseInt(e.target.value) || 0)}
                          disabled={isViewer}
                          options={[
                            { value: "0", label: tl("Automatic (Max Fit)") },
                            { value: "1", label: tl("1 Voucher (Full Page)") },
                            { value: "2", label: tl("2 Vouchers (Half Page 2-Up)") },
                            { value: "3", label: tl("3 Vouchers (3-Up Challan)") },
                            { value: "4", label: tl("4 Vouchers (Quarter Page 4-Up)") },
                            { value: "6", label: tl("6 Vouchers (Compact Grid)") },
                          ]}
                        />
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                      <Input
                        label={tl("Horizontal Gap Between Vouchers (mm)")}
                        type="number"
                        value={template.gap_horizontal_mm}
                        onChange={(e) => updateTemplateField("gap_horizontal_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                      <Input
                        label={tl("Vertical Gap Between Vouchers (mm)")}
                        type="number"
                        value={template.gap_vertical_mm}
                        onChange={(e) => updateTemplateField("gap_vertical_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "0.5rem" }}>
                      <Input
                        label={tl("Margin Top (mm)")}
                        type="number"
                        value={template.margin_top_mm}
                        onChange={(e) => updateTemplateField("margin_top_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                      <Input
                        label={tl("Margin Bottom (mm)")}
                        type="number"
                        value={template.margin_bottom_mm}
                        onChange={(e) => updateTemplateField("margin_bottom_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                      <Input
                        label={tl("Margin Left (mm)")}
                        type="number"
                        value={template.margin_left_mm}
                        onChange={(e) => updateTemplateField("margin_left_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                      <Input
                        label={tl("Margin Right (mm)")}
                        type="number"
                        value={template.margin_right_mm}
                        onChange={(e) => updateTemplateField("margin_right_mm", parseFloat(e.target.value) || 0)}
                        disabled={isViewer}
                      />
                    </div>

                    {/* Layout Fit Diagnostic Box */}
                    {layoutFit && (
                      <div
                        style={{
                          padding: "0.75rem 1rem",
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: layoutFit.fits ? "#F0FDF4" : "#FEF2F2",
                          border: `1px solid ${layoutFit.fits ? "#BBF7D0" : "#FECACA"}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: "0.8rem",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          {layoutFit.fits ? (
                            <CheckCircle2 size={16} color="#16A34A" />
                          ) : (
                            <AlertCircle size={16} color="#DC2626" />
                          )}
                          <span style={{ color: layoutFit.fits ? "#166534" : "#991B1B", fontWeight: 600 }}>
                            {layoutFit.fits
                              ? tlf("Printable Area: {0}mm × {1}mm ({2} cols × {3} rows)", layoutFit.printable_width_mm, layoutFit.printable_height_mm, layoutFit.suggested_columns, layoutFit.suggested_rows)
                              : layoutFit.warnings.join(" ")}
                          </span>
                        </div>

                        <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                          {tl("Max fitting:")} <strong>{layoutFit.max_possible_vouchers}  {tl("vouchers")}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            </div>
          )}

          {/* TAB 2: General & School Branding */}
          {activeTab === "general" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <Card>
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <FileText size={18} color="var(--color-primary)" />
                      <span>{tl("1. Voucher Title & Header Information")}</span>
                    </div>
                  }
                />
                <CardBody>
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    <Input
                      label={tl("Voucher Title (e.g. Fee Voucher, School Fee Challan)")}
                      value={template.header_text || ""}
                      onChange={(e) => updateTemplateField("header_text", e.target.value)}
                      placeholder={tl("STUDENT FEE VOUCHER")}
                      disabled={isViewer}
                    />

                    <Input
                      label={tl("Template Name")}
                      value={template.name}
                      onChange={(e) => updateTemplateField("name", e.target.value)}
                      placeholder={tl("e.g. Standard Institutional Voucher")}
                      disabled={isViewer}
                    />
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <Building size={18} color="var(--color-primary)" />
                      <span>{tl("2. School Branding & Institutional Identity")}</span>
                    </div>
                  }
                  action={<Badge variant="neutral">{tl("Auto-Synced with Profile")}</Badge>}
                />
                <CardBody>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    <div
                      style={{
                        padding: "0.75rem",
                        backgroundColor: "#F8FAFC",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid #E2E8F0",
                        fontSize: "0.75rem",
                        color: "var(--color-text-secondary)",
                        display: "flex",
                        gap: "0.5rem",
                        alignItems: "flex-start",
                      }}
                    >
                      <Info size={16} color="#0284C7" style={{ flexShrink: 0, marginTop: "2px" }} />
                      <span>{tl("School branding information is drawn from")}{' '}<strong>{tl("Settings &rarr; School Profile & Branding")}</strong>{tl(". Toggle which elements should appear on printed fee vouchers.")}</span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", marginTop: "0.25rem" }}>
                      {schoolFields.map((field) => (
                        <div
                          key={field.field_id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "0.625rem 0.875rem",
                            backgroundColor: field.is_visible ? "#FFFFFF" : "#F8FAFC",
                            border: "1px solid var(--color-border)",
                            borderRadius: "var(--radius-sm)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                            {field.is_visible ? (
                              <Eye size={16} color="var(--color-primary)" />
                            ) : (
                              <EyeOff size={16} color="var(--color-text-muted)" />
                            )}
                            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: field.is_visible ? "var(--color-text)" : "var(--color-text-muted)" }}>
                              {tl(String(field.label ?? ""))}
                            </span>
                          </div>

                          <Button
                            variant={field.is_visible ? "primary" : "outline"}
                            size="sm"
                            onClick={() => handleToggleField(field.field_id)}
                            disabled={isViewer}
                            style={{ minWidth: "70px" }}
                          >
                            {field.is_visible ? tl("ON") : tl("OFF")}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardBody>
              </Card>
            </div>
          )}

          {/* TAB 3: Student & Fee Fields Ordering */}
          {activeTab === "fields" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              <Card>
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <GraduationCap size={18} color="var(--color-primary)" />
                      <span>{tl("Student Profile Fields & Order")}</span>
                    </div>
                  }
                />
                <CardBody>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    {studentFields.map((field) => {
                      const globalIndex = template.fields_config.findIndex((f) => f.field_id === field.field_id);
                      return (
                        <div
                          key={field.field_id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "0.5rem 0.75rem",
                            backgroundColor: field.is_visible ? "#FFFFFF" : "#F8FAFC",
                            border: "1px solid var(--color-border)",
                            borderRadius: "var(--radius-sm)",
                            gap: "0.5rem",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flex: 1 }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                              <button
                                type="button"
                                disabled={isViewer || globalIndex === 0}
                                onClick={() => handleMoveField(globalIndex, "up")}
                                style={{ background: "none", border: "none", cursor: "pointer", padding: "1px", color: "var(--color-text-secondary)" }}
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={isViewer || globalIndex === template.fields_config.length - 1}
                                onClick={() => handleMoveField(globalIndex, "down")}
                                style={{ background: "none", border: "none", cursor: "pointer", padding: "1px", color: "var(--color-text-secondary)" }}
                              >
                                <ArrowDown size={12} />
                              </button>
                            </div>

                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) => handleUpdateFieldLabel(field.field_id, e.target.value)}
                              disabled={isViewer}
                              style={{
                                fontSize: "0.85rem",
                                fontWeight: 600,
                                color: field.is_visible ? "var(--color-text)" : "var(--color-text-muted)",
                                border: "1px solid transparent",
                                borderRadius: "4px",
                                padding: "2px 6px",
                                backgroundColor: "transparent",
                                width: "100%",
                              }}
                            />
                          </div>

                          <Button
                            variant={field.is_visible ? "primary" : "outline"}
                            size="sm"
                            onClick={() => handleToggleField(field.field_id)}
                            disabled={isViewer}
                            style={{ minWidth: "65px", padding: "2px 8px", height: "26px", fontSize: "0.75rem" }}
                          >
                            {field.is_visible ? tl("ON") : tl("OFF")}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <DollarSign size={18} color="var(--color-primary)" />
                      <span>{tl("Fee & Financial Line Items")}</span>
                    </div>
                  }
                  action={<Badge variant="warning">{tl("Late Penalty Kept Separate")}</Badge>}
                />
                <CardBody>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    {feeFields.map((field) => {
                      const globalIndex = template.fields_config.findIndex((f) => f.field_id === field.field_id);
                      return (
                        <div
                          key={field.field_id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "0.5rem 0.75rem",
                            backgroundColor: field.is_visible ? "#FFFFFF" : "#F8FAFC",
                            border: "1px solid var(--color-border)",
                            borderRadius: "var(--radius-sm)",
                            gap: "0.5rem",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flex: 1 }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                              <button
                                type="button"
                                disabled={isViewer || globalIndex === 0}
                                onClick={() => handleMoveField(globalIndex, "up")}
                                style={{ background: "none", border: "none", cursor: "pointer", padding: "1px", color: "var(--color-text-secondary)" }}
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={isViewer || globalIndex === template.fields_config.length - 1}
                                onClick={() => handleMoveField(globalIndex, "down")}
                                style={{ background: "none", border: "none", cursor: "pointer", padding: "1px", color: "var(--color-text-secondary)" }}
                              >
                                <ArrowDown size={12} />
                              </button>
                            </div>

                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) => handleUpdateFieldLabel(field.field_id, e.target.value)}
                              disabled={isViewer}
                              style={{
                                fontSize: "0.85rem",
                                fontWeight: 600,
                                color: field.field_id === "late_penalty" ? "#DC2626" : field.is_visible ? "var(--color-text)" : "var(--color-text-muted)",
                                border: "1px solid transparent",
                                borderRadius: "4px",
                                padding: "2px 6px",
                                backgroundColor: "transparent",
                                width: "100%",
                              }}
                            />
                          </div>

                          <Button
                            variant={field.is_visible ? "primary" : "outline"}
                            size="sm"
                            onClick={() => handleToggleField(field.field_id)}
                            disabled={isViewer}
                            style={{ minWidth: "65px", padding: "2px 8px", height: "26px", fontSize: "0.75rem" }}
                          >
                            {field.is_visible ? tl("ON") : tl("OFF")}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </CardBody>
              </Card>
            </div>
          )}

          {/* TAB 4: Typography & Visual Style */}
          {activeTab === "styling" && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Type size={18} color="var(--color-primary)" />
                    <span>{tl("Typography, Colors & Visual Containers")}</span>
                  </div>
                }
              />
              <CardBody>
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                    <div>
                      <Select
                        label={tl("Font Family")}
                        value={styling.font_family || tl("Helvetica")}
                        onChange={(e) =>
                          updateTemplateField("styling_config", { ...styling, font_family: e.target.value })
                        }
                        disabled={isViewer}
                        options={[
                          { value: "Helvetica", label: "Helvetica (Standard Sans)" },
                          { value: "Arial", label: "Arial" },
                          { value: "Times-Roman", label: "Times New Roman (Serif)" },
                          { value: "Courier", label: "Courier (Monospace)" },
                        ]}
                      />
                    </div>

                    <Input
                      label={tl("Primary Brand Color (Hex)")}
                      value={styling.primary_color || "#0F172A"}
                      onChange={(e) =>
                        updateTemplateField("styling_config", { ...styling, primary_color: e.target.value })
                      }
                      disabled={isViewer}
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem" }}>
                    <Input
                      label={tl("Title Size (pt)")}
                      type="number"
                      value={styling.title_font_size || 16}
                      onChange={(e) =>
                        updateTemplateField("styling_config", { ...styling, title_font_size: parseFloat(e.target.value) || 16 })
                      }
                      disabled={isViewer}
                    />

                    <Input
                      label={tl("Header Size (pt)")}
                      type="number"
                      value={styling.header_font_size || 12}
                      onChange={(e) =>
                        updateTemplateField("styling_config", { ...styling, header_font_size: parseFloat(e.target.value) || 12 })
                      }
                      disabled={isViewer}
                    />

                    <Input
                      label={tl("Table Font Size (pt)")}
                      type="number"
                      value={styling.table_font_size || 8.5}
                      onChange={(e) =>
                        updateTemplateField("styling_config", { ...styling, table_font_size: parseFloat(e.target.value) || 8.5 })
                      }
                      disabled={isViewer}
                    />
                  </div>

                  <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: "0.75rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <label style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text)" }}>
                      {tl("Structural Section Visibility Toggles")} </label>

                    <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8125rem", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={styling.show_student_box !== false}
                          onChange={(e) =>
                            updateTemplateField("styling_config", { ...styling, show_student_box: e.target.checked })
                          }
                          disabled={isViewer}
                        />
                        {tl("Student Information Box")} </label>

                      <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8125rem", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={styling.show_signature_section !== false}
                          onChange={(e) =>
                            updateTemplateField("styling_config", { ...styling, show_signature_section: e.target.checked })
                          }
                          disabled={isViewer}
                        />
                        {tl("Signatures Container")} </label>

                      <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8125rem", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={styling.show_footer_notice !== false}
                          onChange={(e) =>
                            updateTemplateField("styling_config", { ...styling, show_footer_notice: e.target.checked })
                          }
                          disabled={isViewer}
                        />
                        {tl("Footer Policy Box")} </label>
                    </div>
                  </div>
                </div>
              </CardBody>
            </Card>
          )}

        </div>

        {/* RIGHT: Live Physical Sheet Simulator & Multi-Voucher Preview */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          
          {/* Preview Header Toolbar */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Sparkles size={16} color="var(--color-primary)" />
              <strong style={{ fontSize: "0.9rem", color: "var(--color-text)" }}>{tl("Live Paper Sheet Preview (")}{template.vouchers_per_page === 0 ? tl("Auto") : template.vouchers_per_page}{tl("-Up)")}</strong>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Badge variant="neutral">{template.paper_size} • {template.orientation}</Badge>
              {sheetMetrics.scaleFactor < 0.99 && (
                <Badge variant="info">{tl("Scale:")} {Math.round(sheetMetrics.scaleFactor * 100)}% ({sheetMetrics.scaledVchW} × {sheetMetrics.scaledVchH}{' '}{tl("mm)")}</Badge>
              )}
              <Button
                variant="outline"
                size="sm"
                icon={<FileDown size={14} />}
                disabled={isPreviewPdfLoading}
                onClick={() => handleGeneratePDF("download")}
                style={{ height: "26px", fontSize: "0.75rem", padding: "0 8px" }}
              >
                {isPreviewPdfLoading ? tl("Building...") : tl("Download PDF")}
              </Button>
            </div>
          </div>

          {/* Proportional Scaling Informative Banner */}
          {sheetMetrics.scaleFactor < 0.95 && (
            <div
              style={{
                padding: "0.625rem 0.875rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "#F0F9FF",
                border: "1px solid #BAE6FD",
                color: "#0369A1",
                fontSize: "0.8125rem",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <Sparkles size={16} style={{ flexShrink: 0 }} />
              <span>{tl("These vouchers have been automatically scaled down to")}{' '}<strong>{Math.round(sheetMetrics.scaleFactor * 100)}%</strong> ({sheetMetrics.scaledVchW}{tl("mm ×")}{' '}{sheetMetrics.scaledVchH}{tl("mm) so that all")}{' '}{activeSampleStudents.length}{' '}{tl("complete vouchers fit on the page with zero cropping.")}</span>
            </div>
          )}

          {/* Physical Sheet Container Mockup */}
          <div
            ref={previewWrapRef}
            style={{
              backgroundColor: "#E2E8F0",
              borderRadius: "8px",
              padding: "1rem",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              overflow: "hidden",
              maxWidth: "100%",
              boxSizing: "border-box",
            }}
          >
            {/* The Scaled Paper Sheet */}
            <div
              style={{
                width: `min(${previewPaperDim.w * previewPxPerMm}px, 100%)`,
                height: `${previewPaperDim.h * previewPxPerMm}px`,
                maxWidth: "100%",
                backgroundColor: "#FFFFFF",
                boxShadow: "0 10px 30px rgba(0,0,0,0.15)",
                borderRadius: "4px",
                paddingTop: `${(template.margin_top_mm || 10) * previewPxPerMm}px`,
                paddingRight: `${(template.margin_right_mm || 10) * previewPxPerMm}px`,
                paddingBottom: `${(template.margin_bottom_mm || 10) * previewPxPerMm}px`,
                paddingLeft: `${(template.margin_left_mm || 10) * previewPxPerMm}px`,
                boxSizing: "border-box",
                overflow: "hidden",
                border: "1px solid #94A3B8",
              }}
            >
              {/* Margin Boundary Guides & Multi-Up Grid */}
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  border: "1px dashed #CBD5E1",
                  display: "grid",
                  gridTemplateColumns: `repeat(${sheetMetrics.cols}, 1fr)`,
                  gridTemplateRows: `repeat(${sheetMetrics.rows}, 1fr)`,
                  columnGap: `${(template.gap_horizontal_mm || 5) * previewPxPerMm}px`,
                  rowGap: `${(template.gap_vertical_mm || 5) * previewPxPerMm}px`,
                  justifyContent: "center",
                  alignContent: "center",
                }}
              >
                {/* Render Exact Canva Voucher Design on Sheet Tiles with Proportional Scaling */}
                {activeSampleStudents.map((sampleStudent, idx) => (
                  <div
                    key={`pg_cell_${idx}`}
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <VoucherTileRenderer
                      key={`pg_vch_tile_${idx}`}
                      elements={elements}
                      voucherWidthMm={template.voucher_width_mm}
                      voucherHeightMm={template.voucher_height_mm}
                      pxPerMm={previewPxPerMm}
                      scaleFactor={sheetMetrics.scaleFactor}
                      profile={profile}
                      template={template}
                      studentData={sampleStudent}
                      tileIndex={idx}
                      isMasterTile={false}
                      isViewer={isViewer}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog for Template Reset */}
      <ConfirmationDialog
        isOpen={isConfirmResetOpen}
        onClose={() => setIsConfirmResetOpen(false)}
        onConfirm={async () => {
          await resetTemplate();
          setIsConfirmResetOpen(false);
        }}
        title={tl("Reset Voucher Customization Settings")}
        message={tl("Are you sure you want to reset all voucher settings and dimensions back to standard defaults? This will restore the layout, fields, and styles. Existing student and fee records will not be modified.")}
        confirmLabel={tl("Yes, Reset Settings")}
        cancelLabel={tl("Cancel")}
        variant="primary"
        isLoading={isResetting}
      />
    </div>
  );
}
