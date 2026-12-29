"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { useVoucherCustomization } from "@/lib/voucher-customization-context";
import { VoucherTileRenderer, DEFAULT_SAMPLE_STUDENT, createDefaultTableConfig, resolveVariableContent } from "./VoucherTileRenderer";
import {
  getActiveVoucherTemplate,
  updateVoucherTemplate,
  resetVoucherTemplate,
  previewCustomVoucherPDF,
  generateCustomVoucherPDF,
  getSchoolProfile,
  getStudents,
} from "@/lib/api";
import { printPDFDocument, downloadPDFDocument, openPDFInNewTab } from "@/lib/pdf-service";
import {
  VoucherTemplate,
  VoucherDesignElement,
  VoucherElementType,
  VoucherElementStyle,
  TableConfig,
  TableCellConfig,
} from "@/types/voucher_template";
import { Student } from "@/types/student";
import {
  Receipt,
  Layout,
  Sliders,
  Eye,
  EyeOff,
  Sparkles,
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
  Lock,
  Unlock,
  Trash2,
  Copy,
  ClipboardCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronLeft,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  PlusCircle,
  Move,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Palette,
  Square,
  Paintbrush,
  Layers,
  CornerDownRight,
  Check,
  Grid,
  Magnet,
  AlignJustify,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  ArrowUpToLine,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  Group,
  Ungroup,
  BringToFront,
  SendToBack,
  FileText,
  AlertTriangle,
  Users,
  CheckCircle2,
  X,
  Table as TableIcon,
  Columns,
  Rows,
  Plus,
  Minus,
  Split,
  Tag,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

// Safe Realistic Preview Data
const SAMPLE_DATA = {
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

// Available element catalog for Fee Voucher
const VOUCHER_ELEMENT_CATALOG: Array<{
  category: "school" | "student" | "fee" | "other";
  categoryTitle: string;
  items: Array<{
    type: VoucherElementType;
    label: string;
    defaultW: number;
    defaultH: number;
  }>;
}> = [
  {
    category: "school",
    categoryTitle: "School Branding",
    items: [
      { type: "school_logo", label: "Logo", defaultW: 30, defaultH: 25 },
      { type: "school_name", label: "School Name", defaultW: 135, defaultH: 10 },
      { type: "school_address", label: "Campus Address", defaultW: 135, defaultH: 7 },
      { type: "school_phone", label: "Contact Phone", defaultW: 135, defaultH: 7 },
    ],
  },
  {
    category: "student",
    categoryTitle: "Student Details",
    items: [
      { type: "student_name", label: "Student Name", defaultW: 82, defaultH: 9 },
      { type: "parent_name", label: "Father / Parent", defaultW: 82, defaultH: 9 },
      { type: "class", label: "Class", defaultW: 40, defaultH: 9 },
      { type: "section", label: "Section", defaultW: 40, defaultH: 9 },
      { type: "student_id", label: "Student ID", defaultW: 82, defaultH: 9 },
      { type: "roll_number", label: "Roll Number", defaultW: 82, defaultH: 9 },
    ],
  },
  {
    category: "fee",
    categoryTitle: "Fee & Calculations",
    items: [
      { type: "table", label: "Custom Table", defaultW: 170, defaultH: 35 },
      { type: "fee_table", label: "Fee Table", defaultW: 170, defaultH: 65 },
      { type: "concession", label: "Concession", defaultW: 82, defaultH: 9 },
      { type: "late_penalty", label: "Late Penalty", defaultW: 82, defaultH: 9 },
      { type: "previous_due", label: "Previous Due", defaultW: 82, defaultH: 9 },
      { type: "total_payable", label: "Total Payable", defaultW: 170, defaultH: 12 },
    ],
  },
  {
    category: "other",
    categoryTitle: "Headers & Footers",
    items: [
      { type: "voucher_title", label: "Voucher Title", defaultW: 170, defaultH: 9 },
      { type: "footer", label: "Footer Notice", defaultW: 170, defaultH: 10 },
      { type: "custom_text", label: "Custom Text", defaultW: 80, defaultH: 8 },
    ],
  },
];

// Available element catalog for Payment Receipt
const RECEIPT_ELEMENT_CATALOG: Array<{
  category: "school" | "student" | "fee" | "other";
  categoryTitle: string;
  items: Array<{
    type: VoucherElementType;
    label: string;
    defaultW: number;
    defaultH: number;
  }>;
}> = [
  {
    category: "school",
    categoryTitle: "School Branding",
    items: [
      { type: "school_logo", label: "Logo", defaultW: 30, defaultH: 25 },
      { type: "school_name", label: "School Name", defaultW: 135, defaultH: 10 },
      { type: "school_address", label: "Campus Address", defaultW: 135, defaultH: 7 },
      { type: "school_phone", label: "Contact Phone", defaultW: 135, defaultH: 7 },
    ],
  },
  {
    category: "other",
    categoryTitle: "Payment & Receipt Info",
    items: [
      { type: "receipt_title", label: "Receipt Title", defaultW: 170, defaultH: 9 },
      { type: "receipt_number", label: "Receipt Number", defaultW: 82, defaultH: 8 },
      { type: "payment_date", label: "Payment Date", defaultW: 82, defaultH: 8 },
      { type: "payment_time", label: "Payment Time", defaultW: 82, defaultH: 8 },
      { type: "payment_method", label: "Payment Method", defaultW: 82, defaultH: 8 },
      { type: "billing_month", label: "Fee Month", defaultW: 82, defaultH: 8 },
    ],
  },
  {
    category: "student",
    categoryTitle: "Student Details",
    items: [
      { type: "student_name", label: "Student Name", defaultW: 82, defaultH: 8 },
      { type: "parent_name", label: "Father / Parent", defaultW: 82, defaultH: 8 },
      { type: "class", label: "Class", defaultW: 40, defaultH: 8 },
      { type: "section", label: "Section", defaultW: 40, defaultH: 8 },
      { type: "student_id", label: "Student ID", defaultW: 82, defaultH: 8 },
      { type: "roll_number", label: "Registration / Roll", defaultW: 82, defaultH: 8 },
    ],
  },
  {
    category: "fee",
    categoryTitle: "Payment & Balance Amounts",
    items: [
      { type: "table", label: "Custom Table", defaultW: 170, defaultH: 35 },
      { type: "amount_paid", label: "Amount Paid", defaultW: 82, defaultH: 10 },
      { type: "previous_balance", label: "Previous Balance", defaultW: 82, defaultH: 9 },
      { type: "remaining_balance", label: "Remaining Balance", defaultW: 170, defaultH: 10 },
      { type: "fee_heads", label: "Fee Allocations Table", defaultW: 170, defaultH: 60 },
      { type: "concession", label: "Concession", defaultW: 82, defaultH: 8 },
      { type: "late_penalty", label: "Late Penalty", defaultW: 82, defaultH: 8 },
    ],
  },
  {
    category: "other",
    categoryTitle: "Custom Text & Footer",
    items: [
      { type: "custom_text", label: "Custom Text", defaultW: 170, defaultH: 8 },
      { type: "footer", label: "Footer Notice", defaultW: 170, defaultH: 10 },
    ],
  },
];

// Physical Paper Dimensions in mm
const PAPER_DIMENSIONS_MM: Record<string, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  Letter: { w: 215.9, h: 279.4 },
  Legal: { w: 215.9, h: 355.6 },
};

// Screen px per mm conversion at 100% zoom
const BASE_PX_PER_MM = 3.7795;

export function VoucherVisualDesigner() {
  const { tl , tlf } = useLanguage();
  const { isViewer } = useAuth();
  const { success, error: toastError } = useToast();

  // Shared context for 100% live synchronization with Paper & Grid Settings
  const {
    template,
    templateType,
    profile,
    elements,
    setElements,
    isSnapEnabled,
    gridSizeMm,
    fitData,
    isLoading,
    loadError,
    reloadAll,
    isSaving,
    isResetting,
    selectedIds,
    setSelectedIds,
    updateTemplateField,
    updateTemplateFields,
    setTemplate,
    commitElementsChange,
    saveTemplate,
    resetTemplate,
    handleUndo,
    handleRedo,
    setIsSnapEnabled,
    setGridSizeMm,
    history,
    historyIdx,
  } = useVoucherCustomization();

  const elementCatalog = templateType === "PAYMENT_RECEIPT" ? RECEIPT_ELEMENT_CATALOG : VOUCHER_ELEMENT_CATALOG;

  // Canvas View Mode: Master Voucher Editor vs Physical Sheet Simulator
  const [canvasViewMode, setCanvasViewMode] = useState<"master" | "sheet">("master");

  // Dynamic Alignment Guide Lines
  const [activeGuideX, setActiveGuideX] = useState<number | null>(null);
  const [activeGuideY, setActiveGuideY] = useState<number | null>(null);

  // UI States
  const [selectedCell, setSelectedCell] = useState<{ elemId: string; row: number; col: number } | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [isConfirmResetOpen, setIsConfirmResetOpen] = useState<boolean>(false);

  // Print Preview & Real Data Modal
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [printTargetMode, setPrintTargetMode] = useState<"sample" | "single" | "class" | "all">("sample");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [selectedClassName, setSelectedClassName] = useState<string>("");
  const [selectedFeeMonth, setSelectedFeeMonth] = useState<string>("August 2026");
  const [availableStudents, setAvailableStudents] = useState<Student[]>([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  const [uniformMargin, setUniformMargin] = useState<boolean>(true);

  // Left panel collapsible categories
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    school: true,
    student: true,
    fee: true,
    other: true,
  });

  // Properties Sub-Tabs: Basic, Styling, Paper & Layout, Advanced
  const [propTab, setPropTab] = useState<"basic" | "styling" | "paper" | "advanced">("basic");

  // Refs
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const elementsRef = useRef<VoucherDesignElement[]>(elements);
  useEffect(() => {
    elementsRef.current = elements;
  }, [elements]);

  const hasDraggedJustNowRef = useRef<boolean>(false);

  const dragInfoRef = useRef<{
    isDragging: boolean;
    isResizing: boolean;
    resizeHandle: string | null;
    primaryElementId: string;
    draggedElementIds: string[];
    startX: number;
    startY: number;
    elemStartPositions: Record<string, { x: number; y: number; w: number; h: number }>;
    hasMoved?: boolean;
    pointerId?: number;
  } | null>(null);

  const pxPerMm = useMemo(() => BASE_PX_PER_MM * (zoomLevel / 100), [zoomLevel]);

  // Load student rosters for Print modal
  useEffect(() => {
    getStudents({ status: "Active", page_size: 200 })
      .then((stuData) => {
        const studentsList = stuData.items || [];
        setAvailableStudents(studentsList);
        const uniqueClasses = Array.from(
          new Set(studentsList.map((s: Student) => s.class_name).filter(Boolean))
        ) as string[];
        setAvailableClasses(uniqueClasses);
        if (studentsList.length > 0) setSelectedStudentId(String(studentsList[0].id));
        if (uniqueClasses.length > 0) setSelectedClassName(uniqueClasses[0]);
      })
      .catch((err) => console.error(tl("Could not load student list for printing modal:"), err));
  }, []);

  const selectedElements = useMemo(() => {
    return elements.filter((el) => selectedIds.includes(el.id));
  }, [elements, selectedIds]);

  const primarySelected = useMemo(() => {
    return selectedElements.length > 0 ? selectedElements[0] : null;
  }, [selectedElements]);

  const isTextElement = useMemo(() => {
    if (!primarySelected) return false;
    return primarySelected.element_type !== "school_logo";
  }, [primarySelected]);

  // Physical Paper Dimensions (Portrait / Landscape)
  const physicalPaperDim = useMemo(() => {
    if (!template) return { w: 210, h: 297 };
    let rawW = 210;
    let rawH = 297;

    if (template.paper_size === "Custom") {
      rawW = template.custom_paper_width_mm || 210;
      rawH = template.custom_paper_height_mm || 297;
    } else {
      const p = PAPER_DIMENSIONS_MM[template.paper_size] || { w: 210, h: 297 };
      rawW = p.w;
      rawH = p.h;
    }

    if (template.orientation.toLowerCase() === "landscape") {
      return { w: Math.max(rawW, rawH), h: Math.min(rawW, rawH) };
    }
    return { w: Math.min(rawW, rawH), h: Math.max(rawW, rawH) };
  }, [template]);

  // Number of Grid Columns & Rows to Render on Sheet Preview
  const sheetGrid = useMemo(() => {
    if (!fitData || !template) return { cols: 1, rows: 1, totalVouchers: 1 };
    const reqCount = template.vouchers_per_page || 1;
    const maxPoss = fitData.max_possible_vouchers || 1;
    const actualVouchers = reqCount === 0 ? maxPoss : Math.min(reqCount, maxPoss);

    const cols = fitData.suggested_columns || 1;
    const rows = Math.min(fitData.suggested_rows || 1, Math.ceil(actualVouchers / cols));
    return { cols, rows, totalVouchers: Math.max(1, actualVouchers) };
  }, [fitData, template]);

  // Add Element from Catalog onto Canvas
  const handleAddElement = (
    type: VoucherElementType,
    label: string,
    category: "school" | "student" | "fee" | "other",
    defaultW: number,
    defaultH: number,
    customX?: number,
    customY?: number
  ) => {
    const vchW = template?.voucher_width_mm || 190;
    const vchH = template?.voucher_height_mm || 277;

    const newId = `el_${type}_${Date.now().toString(36)}`;
    let x = customX !== undefined ? Math.max(0, Math.min(vchW - defaultW, customX)) : 10;
    let y = customY !== undefined ? Math.max(0, Math.min(vchH - defaultH, customY)) : 20;

    if (isSnapEnabled) {
      x = Math.round(x / gridSizeMm) * gridSizeMm;
      y = Math.round(y / gridSizeMm) * gridSizeMm;
    }

    const newElem: VoucherDesignElement = {
      id: newId,
      element_type: type,
      label,
      category,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      width: defaultW,
      height: defaultH,
      is_visible: true,
      is_locked: false,
      z_index: elements.length + 1,
      style: {
        font_family: "Helvetica",
        font_size_pt: 9,
        font_weight: "normal",
        text_align: "left",
        color: "#0F172A",
        background_color: "transparent",
        border_mode: "none",
        border_style: "solid",
        border_width_pt: 1,
        border_color: "#CBD5E1",
        border_radius_mm: 0,
        padding_top_mm: 1,
        padding_right_mm: 2,
        padding_bottom_mm: 1,
        padding_left_mm: 2,
        custom_content:
          type === "custom_text"
            ? tl("Please pay your fee before the 10th of every month.")
            : undefined,
        table_config: type === "table" ? createDefaultTableConfig() : undefined,
      },
    };

    const next = [...elements, newElem];
    commitElementsChange(next);
    setSelectedIds([newId]);
    setPropTab("basic");
  };

  // Update primary selected element top-level property
  const updateSelectedProperty = (key: keyof VoucherDesignElement, value: any) => {
    if (selectedIds.length === 0) return;
    const next = elementsRef.current.map((el) => {
      if (selectedIds.includes(el.id)) {
        return { ...el, [key]: value };
      }
      return el;
    });
    commitElementsChange(next);
  };

  // Update selected element style property
  const updateSelectedStyle = (styleKey: keyof VoucherElementStyle, value: any) => {
    if (selectedIds.length === 0) return;
    const next = elementsRef.current.map((el) => {
      if (selectedIds.includes(el.id)) {
        const currentStyle = el.style || {};
        return {
          ...el,
          style: {
            ...currentStyle,
            [styleKey]: value,
          },
        };
      }
      return el;
    });
    commitElementsChange(next);
  };

  // Duplicate Action
  const handleDuplicate = () => {
    if (selectedElements.length === 0 || !template) return;
    const vchW = template.voucher_width_mm || 190;
    const vchH = template.voucher_height_mm || 277;

    const isPaymentReceipt = template.template_type === "PAYMENT_RECEIPT";

    const validElements = selectedElements.filter(
      (el) =>
        el.element_type !== "quantumai_footer" &&
        el.id !== "el_quantumai_footer" &&
        (!isPaymentReceipt || (el.element_type !== "receipt_number" && el.id !== "el_receipt_number")) &&
        !el.is_protected
    );

    if (validElements.length === 0) {
      if (
        selectedElements.some(
          (el) =>
            el.element_type === "quantumai_footer" ||
            el.id === "el_quantumai_footer" ||
            (isPaymentReceipt && (el.element_type === "receipt_number" || el.id === "el_receipt_number")) ||
            el.is_protected
        )
      ) {
        toastError(tl("Protected Element"), tl("Protected system elements cannot be duplicated."));
      }
      return;
    }

    const duplicates: VoucherDesignElement[] = [];
    const newSelectedIds: string[] = [];

    validElements.forEach((el) => {
      const newId = `el_${el.element_type}_${Date.now().toString(36)}_${Math.random().toString(36).substr(2, 4)}`;
      const newX = Math.min(vchW - el.width, el.x + 5);
      const newY = Math.min(vchH - el.height, el.y + 5);

      const dup: VoucherDesignElement = {
        ...el,
        id: newId,
        label: tlf("{0} (Copy)", el.label),
        x: Math.round(newX * 10) / 10,
        y: Math.round(newY * 10) / 10,
        z_index: elementsRef.current.length + duplicates.length + 1,
        style: el.style
          ? {
              ...el.style,
              table_config: el.style.table_config
                ? JSON.parse(JSON.stringify(el.style.table_config))
                : undefined,
            }
          : undefined,
      };

      duplicates.push(dup);
      newSelectedIds.push(newId);
    });

    const next = [...elementsRef.current, ...duplicates];
    commitElementsChange(next);
    setSelectedIds(newSelectedIds);
    success(tl("Duplicated"), tlf("Created {0} duplicate element(s).", duplicates.length));
  };

  // Delete Action
  const handleDelete = () => {
    if (selectedIds.length === 0) return;

    const isPaymentReceipt = template?.template_type === "PAYMENT_RECEIPT";
    const nonProtected = selectedIds.filter((id) => {
      const el = elementsRef.current.find((e) => e.id === id);
      if (!el) return false;
      if (el.element_type === "quantumai_footer" || el.id === "el_quantumai_footer") return false;
      if (isPaymentReceipt && (el.element_type === "receipt_number" || el.id === "el_receipt_number")) return false;
      return !el.is_protected;
    });

    if (nonProtected.length === 0 && selectedIds.length > 0) {
      toastError(tl("Protected Element"), tl("This element is required and cannot be removed."));
      return;
    }

    const count = nonProtected.length;
    const next = elementsRef.current.filter((el) => !nonProtected.includes(el.id));
    commitElementsChange(next);
    setSelectedIds([]);
    success(tl("Deleted"), tlf("Removed {0} element(s) from design.", count));
  };


  // Phone mini-inspector: nudge / resize selected element(s) in
  // 1mm / 2mm steps without scrolling to the full inspector.
  const handleNudge = (dx: number, dy: number) => {
    if (isViewer || !template || selectedIds.length === 0) return;
    const vchW = template.voucher_width_mm || 190;
    const vchH = template.voucher_height_mm || 277;
    const next = elementsRef.current.map((el) => {
      if (!selectedIds.includes(el.id) || el.is_locked) return el;
      return {
        ...el,
        x: Math.round(Math.max(0, Math.min(vchW - el.width, el.x + dx)) * 10) / 10,
        y: Math.round(Math.max(0, Math.min(vchH - el.height, el.y + dy)) * 10) / 10,
      };
    });
    commitElementsChange(next);
  };
  const handleResizeStep = (dw: number, dh: number) => {
    if (isViewer || !template || !primarySelected || primarySelected.is_locked) return;
    const vchW = template.voucher_width_mm || 190;
    const vchH = template.voucher_height_mm || 277;
    const next = elementsRef.current.map((el) => {
      if (el.id !== primarySelected.id) return el;
      return {
        ...el,
        width: Math.round(Math.max(5, Math.min(vchW - el.x, el.width + dw)) * 10) / 10,
        height: Math.round(Math.max(4, Math.min(vchH - el.y, el.height + dh)) * 10) / 10,
      };
    });
    commitElementsChange(next);
  };

  // Align Action
  const alignSelected = (
    mode: "left" | "center" | "right" | "top" | "middle" | "bottom" | "center_h" | "center_v"
  ) => {
    if (selectedIds.length === 0 || !template) return;
    const vchW = template.voucher_width_mm || 190;
    const vchH = template.voucher_height_mm || 277;

    if (mode === "center_h") {
      const next = elementsRef.current.map((el) => {
        if (selectedIds.includes(el.id)) {
          const centeredX = Math.max(0, (vchW - el.width) / 2);
          return { ...el, x: Math.round(centeredX * 10) / 10 };
        }
        return el;
      });
      commitElementsChange(next);
      return;
    }

    if (mode === "center_v") {
      const next = elementsRef.current.map((el) => {
        if (selectedIds.includes(el.id)) {
          const centeredY = Math.max(0, (vchH - el.height) / 2);
          return { ...el, y: Math.round(centeredY * 10) / 10 };
        }
        return el;
      });
      commitElementsChange(next);
      return;
    }

    if (selectedElements.length === 1) {
      const el = selectedElements[0];
      let targetX = el.x;
      let targetY = el.y;

      if (mode === "left") targetX = 10;
      if (mode === "center") targetX = Math.max(0, (vchW - el.width) / 2);
      if (mode === "right") targetX = Math.max(0, vchW - el.width - 10);
      if (mode === "top") targetY = 10;
      if (mode === "middle") targetY = Math.max(0, (vchH - el.height) / 2);
      if (mode === "bottom") targetY = Math.max(0, vchH - el.height - 10);

      const next = elementsRef.current.map((e) => (e.id === el.id ? { ...e, x: targetX, y: targetY } : e));
      commitElementsChange(next);
      return;
    }

    const minX = Math.min(...selectedElements.map((e) => e.x));
    const maxX = Math.max(...selectedElements.map((e) => e.x + e.width));
    const avgCenterX = (minX + maxX) / 2;

    const minY = Math.min(...selectedElements.map((e) => e.y));
    const maxY = Math.max(...selectedElements.map((e) => e.y + e.height));
    const avgMiddleY = (minY + maxY) / 2;

    const next = elementsRef.current.map((el) => {
      if (!selectedIds.includes(el.id)) return el;

      let newX = el.x;
      let newY = el.y;

      if (mode === "left") newX = minX;
      if (mode === "center") newX = Math.max(0, avgCenterX - el.width / 2);
      if (mode === "right") newX = Math.max(0, maxX - el.width);
      if (mode === "top") newY = minY;
      if (mode === "middle") newY = Math.max(0, avgMiddleY - el.height / 2);
      if (mode === "bottom") newY = Math.max(0, maxY - el.height);

      return {
        ...el,
        x: Math.round(newX * 10) / 10,
        y: Math.round(newY * 10) / 10,
      };
    });

    commitElementsChange(next);
  };

  // Layer Ordering Operations
  const handleBringToFront = () => {
    if (selectedIds.length === 0) return;
    const maxZ = Math.max(...elementsRef.current.map((e) => e.z_index || 1), 1);
    const next = elementsRef.current.map((el) => {
      if (selectedIds.includes(el.id)) {
        return { ...el, z_index: maxZ + 1 };
      }
      return el;
    });
    commitElementsChange(next);
    success(tl("Layer Updated"), tl("Brought element(s) to front."));
  };

  const handleSendToBack = () => {
    if (selectedIds.length === 0) return;
    const next = elementsRef.current.map((el) => {
      if (selectedIds.includes(el.id)) {
        return { ...el, z_index: 1 };
      }
      return { ...el, z_index: (el.z_index || 1) + 1 };
    });
    commitElementsChange(next);
    success(tl("Layer Updated"), tl("Sent element(s) to back."));
  };

  const handleBringForward = () => {
    if (selectedIds.length === 0) return;
    const next = elementsRef.current.map((el) => {
      if (selectedIds.includes(el.id)) {
        return { ...el, z_index: (el.z_index || 1) + 1 };
      }
      return el;
    });
    commitElementsChange(next);
  };

  const handleSendBackward = () => {
    if (selectedIds.length === 0) return;
    const next = elementsRef.current.map((el) => {
      if (selectedIds.includes(el.id)) {
        return { ...el, z_index: Math.max(1, (el.z_index || 1) - 1) };
      }
      return el;
    });
    commitElementsChange(next);
  };

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDuplicate();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedIds.length > 0 && !isViewer) {
          e.preventDefault();
          handleDelete();
          return;
        }
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && selectedIds.length > 0 && !isViewer && template) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : (isSnapEnabled ? gridSizeMm : 1);
        const vchW = template.voucher_width_mm || 190;
        const vchH = template.voucher_height_mm || 277;

        let deltaX = 0;
        let deltaY = 0;
        if (e.key === "ArrowLeft") deltaX = -step;
        if (e.key === "ArrowRight") deltaX = step;
        if (e.key === "ArrowUp") deltaY = -step;
        if (e.key === "ArrowDown") deltaY = step;

        const next = elementsRef.current.map((el) => {
          if (!selectedIds.includes(el.id) || el.is_locked) return el;
          const nextX = Math.max(0, Math.min(vchW - el.width, el.x + deltaX));
          const nextY = Math.max(0, Math.min(vchH - el.height, el.y + deltaY));
          return {
            ...el,
            x: Math.round(nextX * 10) / 10,
            y: Math.round(nextY * 10) / 10,
          };
        });

        commitElementsChange(next);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIds, elements, isViewer, template, isSnapEnabled, gridSizeMm, handleUndo, handleRedo, commitElementsChange]);

  // Phone/tablet: fit the voucher preview to the screen width so it
  // is usable without sideways hunting. Phase 3: refit on resize /
  // orientation change, template change and master/sheet mode
  // change (not only first load), unless the user zoomed manually.
  const manualZoomRef = React.useRef(false);
  const fitZoomToWidth = React.useCallback(() => {
    if (!template || !containerRef.current) return;
    if (window.innerWidth > 1023) return;
    const containerW = containerRef.current.clientWidth - 32;
    if (containerW <= 0) return;
    const targetW = canvasViewMode === "sheet"
      ? physicalPaperDim.w
      : template.voucher_width_mm || 190;
    const scale = (containerW / (targetW * BASE_PX_PER_MM)) * 100;
    setZoomLevel(Math.max(25, Math.min(100, Math.floor(scale / 5) * 5)));
  }, [template, canvasViewMode, physicalPaperDim.w]);
  // Template / mode change: fresh fit (manual zoom resets).
  const templateFitKey = template
    ? `${template.id}|${template.voucher_width_mm}x${template.voucher_height_mm}|${template.paper_size}|${template.orientation}|${canvasViewMode}`
    : "";
  const lastFitKeyRef = React.useRef("");
  useEffect(() => {
    if (!template || isLoading || !templateFitKey) return;
    if (lastFitKeyRef.current === templateFitKey) return;
    lastFitKeyRef.current = templateFitKey;
    manualZoomRef.current = false;
    // Wait a frame so the canvas container has its new size.
    const raf = requestAnimationFrame(() => fitZoomToWidth());
    return () => cancelAnimationFrame(raf);
  }, [template, isLoading, templateFitKey, fitZoomToWidth]);
  // Resize / orientation: refit unless manually zoomed.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (manualZoomRef.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => fitZoomToWidth(), 150);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      if (timer) clearTimeout(timer);
    };
  }, [fitZoomToWidth]);

  // Fit to screen calculation
  const handleFitToScreen = () => {
    manualZoomRef.current = false;
    if (!containerRef.current || !template) return;
    const containerW = containerRef.current.clientWidth - 48;
    const containerH = containerRef.current.clientHeight - 48;

    const targetW = canvasViewMode === "sheet" ? physicalPaperDim.w : (template.voucher_width_mm || 190);
    const targetH = canvasViewMode === "sheet" ? physicalPaperDim.h : (template.voucher_height_mm || 277);

    const scaleX = containerW / (targetW * BASE_PX_PER_MM);
    const scaleY = containerH / (targetH * BASE_PX_PER_MM);
    const optimalScale = Math.min(scaleX, scaleY) * 100;
    const clamped = Math.max(25, Math.min(150, Math.round(optimalScale / 5) * 5));
    setZoomLevel(clamped);
  };

  // Pointer drag handlers (Phase 3): Pointer Events unify mouse,
  // touch and pen; setPointerCapture keeps move/up flowing to the
  // element even if the finger slides off it. touch-action:none on
  // master elements/handles (VoucherTileRenderer) stops the page
  // scrolling instead of dragging.
  const handlePointerDownOnElement = (
    e: React.PointerEvent,
    elem: VoucherDesignElement,
    handle: string | null = null
  ) => {
    if (isViewer) return;
    if (!e.isPrimary) return;
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // capture unsupported; window listeners still track the drag
    }

    hasDraggedJustNowRef.current = false;

    let newSelectedIds: string[] = [];
    if (e.ctrlKey || e.shiftKey) {
      if (selectedIds.includes(elem.id)) {
        newSelectedIds = selectedIds.filter((id) => id !== elem.id);
      } else {
        newSelectedIds = [...selectedIds, elem.id];
      }
    } else {
      if (selectedIds.includes(elem.id)) {
        newSelectedIds = selectedIds;
      } else {
        if (elem.group_id) {
          newSelectedIds = elementsRef.current.filter((el) => el.group_id === elem.group_id).map((el) => el.id);
        } else {
          newSelectedIds = [elem.id];
        }
      }
    }
    setSelectedIds(newSelectedIds);

    if (elem.is_locked) return;

    const startPositions: Record<string, { x: number; y: number; w: number; h: number }> = {};
    elementsRef.current.forEach((el) => {
      if (newSelectedIds.includes(el.id)) {
        startPositions[el.id] = { x: el.x, y: el.y, w: el.width, h: el.height };
      }
    });

    dragInfoRef.current = {
      isDragging: !handle,
      isResizing: !!handle,
      resizeHandle: handle,
      primaryElementId: elem.id,
      draggedElementIds: newSelectedIds,
      startX: e.clientX,
      startY: e.clientY,
      elemStartPositions: startPositions,
      hasMoved: false,
      pointerId: e.pointerId,
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (!dragInfoRef.current || !template) return;
    if (dragInfoRef.current.pointerId !== undefined && e.pointerId !== dragInfoRef.current.pointerId) return;
    const { isDragging, isResizing, resizeHandle, primaryElementId, draggedElementIds, startX, startY, elemStartPositions } =
      dragInfoRef.current;

    const deltaClientX = e.clientX - startX;
    const deltaClientY = e.clientY - startY;
    if (Math.abs(deltaClientX) > 1 || Math.abs(deltaClientY) > 1) {
      dragInfoRef.current.hasMoved = true;
      hasDraggedJustNowRef.current = true;
    }

    let deltaX_mm = deltaClientX / pxPerMm;
    let deltaY_mm = deltaClientY / pxPerMm;

    const vchW = template.voucher_width_mm || 190;
    const vchH = template.voucher_height_mm || 277;

    let snapGuideX: number | null = null;
    let snapGuideY: number | null = null;

    if (isDragging && primaryElementId && elemStartPositions[primaryElementId]) {
      const pStart = elemStartPositions[primaryElementId];
      let tentativeX = pStart.x + deltaX_mm;
      let tentativeY = pStart.y + deltaY_mm;

      if (isSnapEnabled) {
        tentativeX = Math.round(tentativeX / gridSizeMm) * gridSizeMm;
        tentativeY = Math.round(tentativeY / gridSizeMm) * gridSizeMm;
        deltaX_mm = tentativeX - pStart.x;
        deltaY_mm = tentativeY - pStart.y;
      }

      const otherElements = elementsRef.current.filter((el) => !draggedElementIds.includes(el.id));
      for (const other of otherElements) {
        if (Math.abs(tentativeX - other.x) < 1.5) {
          snapGuideX = other.x;
          break;
        }
        if (Math.abs(tentativeX + pStart.w / 2 - (other.x + other.width / 2)) < 1.5) {
          snapGuideX = other.x + other.width / 2;
          break;
        }
      }

      for (const other of otherElements) {
        if (Math.abs(tentativeY - other.y) < 1.5) {
          snapGuideY = other.y;
          break;
        }
      }
    }

    setActiveGuideX(snapGuideX);
    setActiveGuideY(snapGuideY);

    const updatedElements = elementsRef.current.map((el) => {
      if (!draggedElementIds.includes(el.id) || el.is_locked) return el;
      const initial = elemStartPositions[el.id];
      if (!initial) return el;

      if (isDragging) {
        const nextX = Math.max(0, Math.min(vchW - el.width, initial.x + deltaX_mm));
        const nextY = Math.max(0, Math.min(vchH - el.height, initial.y + deltaY_mm));
        return {
          ...el,
          x: Math.round(nextX * 10) / 10,
          y: Math.round(nextY * 10) / 10,
        };
      }

      if (isResizing && resizeHandle && el.id === primaryElementId) {
        let nextW = initial.w;
        let nextH = initial.h;
        let nextX = initial.x;
        let nextY = initial.y;

        if (resizeHandle.includes("e")) nextW = Math.max(10, Math.min(vchW - initial.x, initial.w + deltaX_mm));
        if (resizeHandle.includes("s")) nextH = Math.max(4, Math.min(vchH - initial.y, initial.h + deltaY_mm));
        if (resizeHandle.includes("w")) {
          const potentialW = initial.w - deltaX_mm;
          if (potentialW >= 10 && initial.x + deltaX_mm >= 0) {
            nextW = potentialW;
            nextX = initial.x + deltaX_mm;
          }
        }
        if (resizeHandle.includes("n")) {
          const potentialH = initial.h - deltaY_mm;
          if (potentialH >= 4 && initial.y + deltaY_mm >= 0) {
            nextH = potentialH;
            nextY = initial.y + deltaY_mm;
          }
        }

        if (isSnapEnabled) {
          nextW = Math.round(nextW / gridSizeMm) * gridSizeMm;
          nextH = Math.round(nextH / gridSizeMm) * gridSizeMm;
        }

        return {
          ...el,
          x: Math.round(nextX * 10) / 10,
          y: Math.round(nextY * 10) / 10,
          width: Math.max(5, Math.round(nextW * 10) / 10),
          height: Math.max(4, Math.round(nextH * 10) / 10),
        };
      }

      return el;
    });

    elementsRef.current = updatedElements;
    setElements(updatedElements);
  };

  const handlePointerUp = (e?: PointerEvent) => {
    if (e && dragInfoRef.current?.pointerId !== undefined && e.pointerId !== dragInfoRef.current.pointerId) return;
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerUp);

    if (dragInfoRef.current) {
      const { elemStartPositions } = dragInfoRef.current;
      const hasChanged = elementsRef.current.some((el) => {
        const start = elemStartPositions[el.id];
        if (!start) return false;
        return el.x !== start.x || el.y !== start.y || el.width !== start.w || el.height !== start.h;
      });

      dragInfoRef.current = null;
      setActiveGuideX(null);
      setActiveGuideY(null);
      if (hasChanged) {
        commitElementsChange(elementsRef.current);
      }
    }
  };

  // ── TABLE ELEMENT MUTATION HANDLERS ──
  const handleAddTableRow = (elemId: string) => {
    const next = elementsRef.current.map((el) => {
      if (el.id !== elemId || el.element_type !== "table") return el;
      const tConf: TableConfig = el.style?.table_config || createDefaultTableConfig();
      const currentRows = tConf.cells || [];
      const numCols = Math.max(1, tConf.cols_count || (currentRows[0]?.length || 3));
      const newRowIdx = currentRows.length;

      const newRowCells: TableCellConfig[] = Array.from({ length: numCols }, (_, ci) => ({
        id: `c_${newRowIdx}_${ci}_${Date.now().toString(36)}`,
        content: `Data ${newRowIdx + 1},${ci + 1}`,
      }));

      const updatedRows = [...currentRows, newRowCells];
      const newHeight = Math.min(
        template ? (template.voucher_height_mm || 277) - el.y : 200,
        Math.round((el.height + 7) * 10) / 10
      );

      return {
        ...el,
        height: newHeight,
        style: {
          ...el.style,
          table_config: {
            ...tConf,
            rows_count: updatedRows.length,
            cells: updatedRows,
          },
        },
      };
    });
    commitElementsChange(next);
    success(tl("Table Updated"), tl("Added new row to table."));
  };

  const handleDeleteTableRow = (elemId: string, targetRowIdx?: number) => {
    let deleted = false;
    const next = elementsRef.current.map((el) => {
      if (el.id !== elemId || el.element_type !== "table") return el;
      const tConf: TableConfig = el.style?.table_config || createDefaultTableConfig();
      const currentRows = tConf.cells || [];
      if (currentRows.length <= 1) {
        toastError(tl("Table Structure"), tl("Cannot delete the last remaining row."));
        return el;
      }

      const rIdxToDelete =
        targetRowIdx !== undefined
          ? targetRowIdx
          : selectedCell?.elemId === elemId
          ? selectedCell.row
          : currentRows.length - 1;
      if (rIdxToDelete < 0 || rIdxToDelete >= currentRows.length) return el;

      const updatedRows = currentRows.filter((_, idx) => idx !== rIdxToDelete);
      const newHeight = Math.max(8, Math.round((el.height - 6) * 10) / 10);
      deleted = true;

      return {
        ...el,
        height: newHeight,
        style: {
          ...el.style,
          table_config: {
            ...tConf,
            rows_count: updatedRows.length,
            cells: updatedRows,
          },
        },
      };
    });

    if (deleted) {
      commitElementsChange(next);
      if (selectedCell && selectedCell.elemId === elemId) {
        setSelectedCell(null);
      }
      success(tl("Table Updated"), tl("Removed row from table."));
    }
  };

  const handleAddTableColumn = (elemId: string) => {
    const next = elementsRef.current.map((el) => {
      if (el.id !== elemId || el.element_type !== "table") return el;
      const tConf: TableConfig = el.style?.table_config || createDefaultTableConfig();
      const currentRows = tConf.cells || [];
      const numCols = (currentRows[0]?.length || tConf.cols_count || 3) + 1;

      const updatedRows = currentRows.map((row, ri) => {
        const newCell: TableCellConfig = {
          id: `c_${ri}_${numCols - 1}_${Date.now().toString(36)}`,
          content: ri === 0 && tConf.has_header_row ? tlf("Header {0}", numCols) : tl("Data"),
          is_header: ri === 0 && tConf.has_header_row,
        };
        return [...row, newCell];
      });

      const newWidths = Array(numCols).fill(Math.round((100 / numCols) * 10) / 10);

      return {
        ...el,
        style: {
          ...el.style,
          table_config: {
            ...tConf,
            cols_count: numCols,
            column_widths_pct: newWidths,
            cells: updatedRows,
          },
        },
      };
    });
    commitElementsChange(next);
    success(tl("Table Updated"), tl("Added new column to table."));
  };

  const handleDeleteTableColumn = (elemId: string, targetColIdx?: number) => {
    let deleted = false;
    const next = elementsRef.current.map((el) => {
      if (el.id !== elemId || el.element_type !== "table") return el;
      const tConf: TableConfig = el.style?.table_config || createDefaultTableConfig();
      const currentRows = tConf.cells || [];
      const curCols = currentRows[0]?.length || tConf.cols_count || 1;
      if (curCols <= 1) {
        toastError(tl("Table Structure"), tl("Cannot delete the last remaining column."));
        return el;
      }

      const cIdxToDelete =
        targetColIdx !== undefined
          ? targetColIdx
          : selectedCell?.elemId === elemId
          ? selectedCell.col
          : curCols - 1;
      if (cIdxToDelete < 0 || cIdxToDelete >= curCols) return el;

      const updatedRows = currentRows.map((row) => row.filter((_, idx) => idx !== cIdxToDelete));
      const newCols = curCols - 1;
      const newWidths = Array(newCols).fill(Math.round((100 / newCols) * 10) / 10);
      deleted = true;

      return {
        ...el,
        style: {
          ...el.style,
          table_config: {
            ...tConf,
            cols_count: newCols,
            column_widths_pct: newWidths,
            cells: updatedRows,
          },
        },
      };
    });

    if (deleted) {
      commitElementsChange(next);
      if (selectedCell && selectedCell.elemId === elemId) {
        setSelectedCell(null);
      }
      success(tl("Table Updated"), tl("Removed column from table."));
    }
  };

  const handleUpdateTableCell = (
    elemId: string,
    row: number,
    col: number,
    cellUpdates: Partial<TableCellConfig>
  ) => {
    const next = elementsRef.current.map((el) => {
      if (el.id !== elemId || el.element_type !== "table") return el;
      const tConf: TableConfig = el.style?.table_config || createDefaultTableConfig();
      const currentRows = tConf.cells || [];
      if (!currentRows[row] || !currentRows[row][col]) return el;

      const updatedRows = currentRows.map((rArr, ri) => {
        if (ri !== row) return rArr;
        return rArr.map((cell, ci) => {
          if (ci !== col) return cell;
          return {
            ...cell,
            ...cellUpdates,
            style: cellUpdates.style !== undefined ? { ...cell.style, ...cellUpdates.style } : cell.style,
          };
        });
      });

      return {
        ...el,
        style: {
          ...el.style,
          table_config: {
            ...tConf,
            cells: updatedRows,
          },
        },
      };
    });
    commitElementsChange(next);
  };

  const handleUpdateTableConfig = (elemId: string, configUpdates: Partial<TableConfig>) => {
    const next = elementsRef.current.map((el) => {
      if (el.id !== elemId || el.element_type !== "table") return el;
      const tConf: TableConfig = el.style?.table_config || createDefaultTableConfig();
      return {
        ...el,
        style: {
          ...el.style,
          table_config: {
            ...tConf,
            ...configUpdates,
          },
        },
      };
    });
    commitElementsChange(next);
  };

  const handleExecutePDFGeneration = async (action: "print" | "download" = "print") => {

    if (!template) return;
    try {
      setIsGeneratingPdf(true);

      const templateOverride = {
        ...template,
        styling_config: {
          ...(template.styling_config || {}),
          canvas_elements: elementsRef.current,
        },
      };

      let res: any = null;

      if (printTargetMode === "sample") {
        res = await previewCustomVoucherPDF({
          template_id: template.id,
          is_sample_preview: true,
          template_override: templateOverride,
        });
      } else {
        const payload: any = {
          template_id: template.id,
          billing_month: selectedFeeMonth,
          template_override: templateOverride,
        };

        if (printTargetMode === "single") {
          payload.student_id = selectedStudentId ? parseInt(selectedStudentId) : undefined;
        } else if (printTargetMode === "class") {
          payload.class_name = selectedClassName;
        }

        res = await generateCustomVoucherPDF(payload);
      }

      if (res?.file_id) {
        if (action === "download") {
          await downloadPDFDocument(res.file_id, res.filename || tl("vouchers.pdf"));
          success(tl("Download Ready"), tlf("Downloaded {0} vouchers.", res.total_vouchers || 1));
        } else {
          await printPDFDocument(res.file_id);
          success(tl("Native Print Ready"), tlf("Opened system printer dialog for {0} vouchers across {1} pages.", res.total_vouchers || 1, res.pages_count || 1));
        }
        setIsPrintModalOpen(false);
      }
    } catch (err: any) {
      console.error("PDF generation/print failed:", err);
      toastError(tl("Generation Error"), err?.message || tl("Could not generate custom voucher PDF."));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleElementClick = (e: React.MouseEvent, elem: VoucherDesignElement) => {
    if (hasDraggedJustNowRef.current) {
      hasDraggedJustNowRef.current = false;
      return;
    }
    if (e.ctrlKey || e.shiftKey) {
      if (selectedIds.includes(elem.id)) {
        setSelectedIds((prev) => prev.filter((id) => id !== elem.id));
      } else {
        setSelectedIds((prev) => [...prev, elem.id]);
      }
    } else {
      if (elem.group_id) {
        const groupMembers = elementsRef.current.filter((el) => el.group_id === elem.group_id).map((el) => el.id);
        setSelectedIds(groupMembers);
      } else {
        setSelectedIds([elem.id]);
      }
    }
  };

  // Render a Single Master Voucher Box (used in both Master Canvas & Sheet Simulator)
  const renderVoucherTile = (isMasterTile: boolean, tileIndex: number = 0) => {
    return (
      <VoucherTileRenderer
        key={`vch_tile_${tileIndex}`}
        elements={elements}
        voucherWidthMm={template?.voucher_width_mm || 190}
        voucherHeightMm={template?.voucher_height_mm || 277}
        pxPerMm={pxPerMm}
        profile={profile}
        template={template}
        studentData={templateType === "PAYMENT_RECEIPT" ? {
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
        } : SAMPLE_DATA}
        tileIndex={tileIndex}
        isMasterTile={isMasterTile}
        selectedIds={selectedIds}
        isViewer={isViewer}
        isSnapEnabled={isSnapEnabled}
        gridSizeMm={gridSizeMm}
        activeGuideX={activeGuideX}
        activeGuideY={activeGuideY}
        selectedCell={selectedCell}
        onElementPointerDown={handlePointerDownOnElement}
        onElementClick={handleElementClick}
        onCellClick={(e, elem, row, col) => {
          setSelectedIds([elem.id]);
          setSelectedCell({ elemId: elem.id, row, col });
          setPropTab("styling");
        }}
        onCanvasClick={() => {
          setSelectedIds([]);
          setSelectedCell(null);
        }}
      />
    );
  };

  if (!isLoading && (loadError || !template)) {
    return (
      <div role="alert" style={{ padding: "3rem 1.5rem", textAlign: "center", background: "#fff", border: "1px solid var(--color-border)", borderRadius: "var(--radius-lg)" }}>
        <p style={{ fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>{tl("Could not load the voucher designer")}</p>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", marginBottom: "1.25rem" }}>{loadError || tl("The active template could not be loaded.")}</p>
        <button type="button" onClick={() => reloadAll()} style={{ background: "var(--color-ink)", color: "var(--color-on-primary)", border: "none", borderRadius: "999px", padding: "0.65rem 1.5rem", fontWeight: 600, cursor: "pointer", minHeight: 44 }}>{tl("Try again")}</button>
      </div>
    );
  }
  if (isLoading || !template) {
    return (
      <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
        <div style={{ display: "inline-block", width: "32px", height: "32px", border: "3px solid #E2E8F0", borderTopColor: "#111827", borderRadius: "50%", animation: "spin 1s linear infinite" }} />
        <p style={{ marginTop: "1rem", fontSize: "0.875rem" }}>{tl("Loading visual voucher designer & paper layout...")}</p>
      </div>
    );
  }

  const curStyle = primarySelected?.style || {};

  return (
    <div className="voucher-designer" style={{ display: "flex", flexDirection: "column", gap: "1rem", height: "calc(100vh - 120px)" }}>
      {/* ── TOP TOOLBAR ── */}
      <div
        className="voucher-toolbar"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
          padding: "0.75rem 1.25rem",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--color-border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ width: "36px", height: "36px", borderRadius: "8px", backgroundColor: "#EFF6FF", color: "#2563EB", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <FileText size={20} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                {tl("Visual Voucher Designer")} </h2>
              <Badge variant="info">{template.paper_size} {template.orientation}</Badge>
              <Badge variant="neutral">{fitData?.fits ? tlf("Fits {0} on page", sheetGrid.totalVouchers) : tl("Layout Overflow")}</Badge>
            </div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", margin: 0 }}>
              {tl("Physical paper layout • Multi-voucher auto-fit • Millimeter accuracy • Real data printing")} </p>
          </div>
        </div>

        {/* Canvas Mode Toggle: Master Voucher vs Full Sheet */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px", backgroundColor: "#F1F5F9", padding: "3px", borderRadius: "var(--radius-md)" }}>
          <button
            type="button"
            onClick={() => setCanvasViewMode("master")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              padding: "4px 10px",
              fontSize: "0.75rem",
              fontWeight: canvasViewMode === "master" ? 700 : 500,
              backgroundColor: canvasViewMode === "master" ? "#FFFFFF" : "transparent",
              color: canvasViewMode === "master" ? "#2563EB" : "var(--color-text)",
              border: "none",
              borderRadius: "3px",
              cursor: "pointer",
            }}
          >
            <Frame size={13} />
            {tl("Master Voucher")} </button>
          <button
            type="button"
            onClick={() => setCanvasViewMode("sheet")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              padding: "4px 10px",
              fontSize: "0.75rem",
              fontWeight: canvasViewMode === "sheet" ? 700 : 500,
              backgroundColor: canvasViewMode === "sheet" ? "#FFFFFF" : "transparent",
              color: canvasViewMode === "sheet" ? "#2563EB" : "var(--color-text)",
              border: "none",
              borderRadius: "3px",
              cursor: "pointer",
            }}
          >
            <Grid size={13} />{tl("Physical Sheet (")}{sheetGrid.totalVouchers}{' '}{tl("Up)")}</button>
        </div>

        {/* Toolbar Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          {/* Snap to Grid */}
          <div style={{ display: "flex", alignItems: "center", gap: "4px", backgroundColor: "#F8FAFC", padding: "3px 6px", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)" }}>
            <button
              type="button"
              onClick={() => setIsSnapEnabled(!isSnapEnabled)}
              title={isSnapEnabled ? tl("Snap to Grid Active") : tl("Snap to Grid Disabled")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                padding: "3px 6px",
                border: "none",
                backgroundColor: isSnapEnabled ? "#EFF6FF" : "transparent",
                color: isSnapEnabled ? "#2563EB" : "#64748B",
                fontWeight: isSnapEnabled ? 700 : 500,
                fontSize: "0.75rem",
                borderRadius: "3px",
                cursor: "pointer",
              }}
            >
              <Magnet size={13} />
              <span>{tl("Snap")}</span>
            </button>
            {isSnapEnabled && (
              <select
                value={String(gridSizeMm)}
                onChange={(e) => setGridSizeMm(parseInt(e.target.value) || 2)}
                style={{ fontSize: "0.75rem", border: "1px solid #CBD5E1", borderRadius: "3px", padding: "2px 4px", backgroundColor: "#FFFFFF" }}
              >
                <option value="1">{"1 mm"}</option>
                <option value="2">{"2 mm"}</option>
                <option value="5">{"5 mm"}</option>
              </select>
            )}
          </div>

          {/* Undo / Redo */}
          <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
            <button type="button" onClick={handleUndo} disabled={historyIdx <= 0 || isViewer} title={tl("Undo (Ctrl+Z)")} style={{ padding: "6px 10px", border: "none", background: historyIdx > 0 ? "#FFFFFF" : "#F8FAFC", color: historyIdx > 0 ? "var(--color-text)" : "var(--color-text-muted)", cursor: historyIdx > 0 ? "pointer" : "not-allowed" }}><Undo2 size={15} /></button>
            <button type="button" onClick={handleRedo} disabled={historyIdx >= history.length - 1 || isViewer} title={tl("Redo (Ctrl+Y)")} style={{ padding: "6px 10px", border: "none", borderLeft: "1px solid var(--color-border)", background: historyIdx < history.length - 1 ? "#FFFFFF" : "#F8FAFC", color: historyIdx < history.length - 1 ? "var(--color-text)" : "var(--color-text-muted)", cursor: historyIdx < history.length - 1 ? "pointer" : "not-allowed" }}><Redo2 size={15} /></button>
          </div>

          {/* Zoom */}
          <div style={{ display: "flex", alignItems: "center", gap: "2px", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", padding: "2px", backgroundColor: "#FFFFFF" }}>
            <button type="button" onClick={() => { manualZoomRef.current = true; setZoomLevel((prev) => Math.max(25, prev - 20)); }} title={tl("Zoom Out")} style={{ padding: "4px 6px", border: "none", background: "transparent", cursor: "pointer" }}><ZoomOut size={14} color="#64748B" /></button>
            <span style={{ fontSize: "0.75rem", fontWeight: 600, minWidth: "40px", textAlign: "center" }}>{zoomLevel}%</span>
            <button type="button" onClick={() => { manualZoomRef.current = true; setZoomLevel((prev) => Math.min(150, prev + 20)); }} title={tl("Zoom In")} style={{ padding: "4px 6px", border: "none", background: "transparent", cursor: "pointer" }}><ZoomIn size={14} color="#64748B" /></button>
            <button type="button" onClick={handleFitToScreen} title={tl("Fit to Screen")} style={{ padding: "4px 6px", border: "none", borderLeft: "1px solid #CBD5E1", background: "transparent", cursor: "pointer" }}><Maximize2 size={13} color="#2563EB" /></button>
          </div>

          <Button
            variant="outline"
            size="sm"
            icon={<Type size={14} />}
            disabled={isViewer}
            onClick={() => handleAddElement("custom_text", "Custom Text", "other", 80, 8)}
          >
            {tl("Add Custom Text")} </Button>

          <Button
            variant="outline"
            size="sm"
            icon={<Printer size={14} />}
            onClick={() => setIsPrintModalOpen(true)}
          >
            {tl("Print / Generate PDF")} </Button>

          <Button
            variant="outline"
            size="sm"
            icon={<RotateCcw size={14} />}
            disabled={isViewer || isSaving || isResetting}
            onClick={() => setIsConfirmResetOpen(true)}
          >
            {tl("Reset")} </Button>

          <Button
            variant="primary"
            size="sm"
            icon={<Save size={14} />}
            disabled={isViewer || isSaving || isResetting}
            onClick={saveTemplate}
          >
            {isSaving ? tl("Saving...") : tl("Save Design")}
          </Button>
        </div>
      </div>

      {/* ── THREE-COLUMN WORKSPACE: LEFT (Elements), CENTER (Canvas/Sheet), RIGHT (Properties & Paper) ── */}
      <div
        className="voucher-workspace"
        style={{
          display: "grid",
          gridTemplateColumns: "240px minmax(0, 1fr) 320px",
          gap: "1rem",
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* ── LEFT PANEL: Elements Library ── */}
        <div
          className="voucher-panel-left"
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-lg)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            height: "100%",
            boxSizing: "border-box",
          }}
        >
          <div style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--color-border)", fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
            <span>{tl("Elements Library")}</span>
            <Badge variant="neutral">{elements.length}  {tl("on canvas")}</Badge>
          </div>

          <div
            style={{
              padding: "0.75rem",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
              flex: 1,
              minHeight: 0,
            }}
          >
            {/* Quick Add Custom Text & Table Actions */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", flexShrink: 0 }}>
              <Button
                variant="primary"
                size="sm"
                icon={<Type size={14} />}
                onClick={() => handleAddElement("custom_text", "Custom Text", "other", 80, 8)}
                disabled={isViewer}
                style={{ width: "100%", justifyContent: "center", fontWeight: 600, fontSize: "0.75rem", height: "34px", padding: "0 6px" }}
              >
                {tl("+ Text")} </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<TableIcon size={14} />}
                onClick={() => handleAddElement("table", "Custom Table", "fee", 170, 35)}
                disabled={isViewer}
                style={{ width: "100%", justifyContent: "center", fontWeight: 600, fontSize: "0.75rem", height: "34px", padding: "0 6px" }}
              >
                {tl("+ Table")} </Button>
            </div>

            <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", margin: 0, flexShrink: 0 }}>
              {tl("Tap an element to add it to the master voucher:")} </p>

            {elementCatalog.map((group) => {
              const isOpen = openCategories[group.category] !== false;
              return (
                <div
                  key={group.category}
                  style={{
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-sm)",
                    overflow: "hidden",
                    flexShrink: 0,
                    backgroundColor: "#FFFFFF",
                    boxSizing: "border-box",
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setOpenCategories((prev) => ({
                        ...prev,
                        [group.category]: prev[group.category] === false ? true : false,
                      }));
                    }}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      backgroundColor: "#F8FAFC",
                      border: "none",
                      borderBottom: isOpen ? "1px solid var(--color-border)" : "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontWeight: 600,
                      fontSize: "0.775rem",
                      color: "var(--color-text)",
                      cursor: "pointer",
                      userSelect: "none",
                      boxSizing: "border-box",
                    }}
                  >
                    <span>{tl(group.categoryTitle)}</span>
                    <span style={{ display: "flex", alignItems: "center", color: "#64748B" }}>
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      style={{
                        padding: "6px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        backgroundColor: "#FFFFFF",
                        boxSizing: "border-box",
                      }}
                    >
                      {group.items.map((item) => (
                        <button
                          type="button"
                          key={item.type}
                          disabled={isViewer}
                          aria-label={tl(item.label)}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleAddElement(
                              item.type,
                              item.label,
                              group.category,
                              item.defaultW,
                              item.defaultH
                            );
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            width: "100%",
                            minHeight: "48px",
                            padding: "8px 10px",
                            backgroundColor: "#F8FAFC",
                            border: "1px dashed #CBD5E1",
                            borderRadius: "4px",
                            fontSize: "0.8rem",
                            textAlign: "start",
                            cursor: isViewer ? "default" : "pointer",
                            userSelect: "none",
                            transition: "all 0.15s ease",
                            boxSizing: "border-box",
                          }}
                        >
                          <span style={{ fontWeight: 500, color: "var(--color-text)" }}>{tl(item.label)}</span>
                          <PlusCircle size={16} color="var(--color-primary)" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ── CENTER PANEL: Master Voucher or Physical Sheet Simulator ── */}
        <div
          ref={containerRef}
          className="voucher-panel-canvas"
          style={{
            backgroundColor: "#F1F5F9",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-lg)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-start",
            padding: "1.5rem",
            overflow: "auto",
            position: "relative",
          }}
          onClick={(e) => {
            if (e.target === containerRef.current) {
              setSelectedIds([]);
            }
          }}
        >
          {/* Impossible Layout Alert Banner */}
          {fitData && !fitData.fits && (
            <div style={{ marginBottom: "1rem", width: "100%", maxWidth: "650px", backgroundColor: "#FEF2F2", border: "1px solid #FECACA", borderRadius: "6px", padding: "0.75rem 1rem", display: "flex", alignItems: "center", gap: "0.75rem", color: "#991B1B" }}>
              <AlertTriangle size={20} color="#DC2626" />
              <div style={{ fontSize: "0.75rem" }}>
                <strong>{tl("Physical Sheet Overflow Warning:")}</strong> {template.vouchers_per_page}{' '}{tl("vouchers do not fit on")}{' '}{template.paper_size}{' '}{tl("with current dimensions (")}{template.voucher_width_mm}×{template.voucher_height_mm}{' '}{tl("mm). Max possible:")}{' '}{fitData.max_possible_vouchers}.
              </div>
            </div>
          )}

          {/* VIEW 1: MASTER VOUCHER CANVAS */}
          {canvasViewMode === "master" ? (
            <div
              ref={canvasRef}
              onClick={(e) => {
                if (e.target === canvasRef.current) {
                  setSelectedIds([]);
                }
              }}
            >
              {renderVoucherTile(true, 0)}
            </div>
          ) : (
            /* VIEW 2: FULL PHYSICAL SHEET MULTI-VOUCHER SIMULATOR */
            <div
              style={{
                width: `${physicalPaperDim.w * pxPerMm}px`,
                height: `${physicalPaperDim.h * pxPerMm}px`,
                minWidth: `${physicalPaperDim.w * pxPerMm}px`,
                minHeight: `${physicalPaperDim.h * pxPerMm}px`,
                backgroundColor: "#FFFFFF",
                boxShadow: "0 12px 30px rgba(0,0,0,0.18)",
                borderRadius: "4px",
                border: "1px solid #94A3B8",
                position: "relative",
                paddingTop: `${(template.margin_top_mm || 10) * pxPerMm}px`,
                paddingRight: `${(template.margin_right_mm || 10) * pxPerMm}px`,
                paddingBottom: `${(template.margin_bottom_mm || 10) * pxPerMm}px`,
                paddingLeft: `${(template.margin_left_mm || 10) * pxPerMm}px`,
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              {/* Margin Boundary Guides */}
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  border: "1px dashed #CBD5E1",
                  display: "grid",
                  gridTemplateColumns: `repeat(${sheetGrid.cols}, ${template.voucher_width_mm * pxPerMm}px)`,
                  gridTemplateRows: `repeat(${sheetGrid.rows}, ${template.voucher_height_mm * pxPerMm}px)`,
                  columnGap: `${(template.gap_horizontal_mm || 5) * pxPerMm}px`,
                  rowGap: `${(template.gap_vertical_mm || 5) * pxPerMm}px`,
                  justifyContent: "flex-start",
                  alignContent: "flex-start",
                }}
              >
                {Array.from({ length: sheetGrid.totalVouchers }).map((_, idx) => renderVoucherTile(false, idx))}
              </div>
            </div>
          )}
        </div>

        {/* ── RIGHT PANEL: Properties, Styling & Paper Layout Inspector ── */}
        <div
          className="voucher-panel-right"
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-lg)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--color-border)", fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>{tl("Inspector & Layout")}</span>
            {selectedElements.length > 0 ? (
              <Badge variant="info">{selectedElements.length}  {tl("Selected")}</Badge>
            ) : (
              <Badge variant="neutral">{tl("Paper Sheet")}</Badge>
            )}
          </div>

          <div style={{ padding: "0.875rem", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "1rem" }}>
            {/* Sub-tabs: Basic | Styling | Paper & Layout | Advanced */}
            <div style={{ display: "flex", gap: "3px", backgroundColor: "#F1F5F9", padding: "2px", borderRadius: "4px" }}>
              <button type="button" onClick={() => setPropTab("basic")} style={{ flex: 1, padding: "4px", fontSize: "0.725rem", fontWeight: propTab === "basic" ? 700 : 500, backgroundColor: propTab === "basic" ? "#FFFFFF" : "transparent", border: "none", borderRadius: "3px", cursor: "pointer" }}>{tl("Basic")}</button>
              <button type="button" onClick={() => setPropTab("styling")} style={{ flex: 1, padding: "4px", fontSize: "0.725rem", fontWeight: propTab === "styling" ? 700 : 500, backgroundColor: propTab === "styling" ? "#FFFFFF" : "transparent", border: "none", borderRadius: "3px", cursor: "pointer" }}>{tl("Styling")}</button>
              <button type="button" onClick={() => setPropTab("paper")} style={{ flex: 1.2, padding: "4px", fontSize: "0.725rem", fontWeight: propTab === "paper" ? 700 : 500, backgroundColor: propTab === "paper" ? "#FFFFFF" : "transparent", border: "none", borderRadius: "3px", cursor: "pointer" }}>{tl("Paper & Fit")}</button>
              <button type="button" onClick={() => setPropTab("advanced")} style={{ flex: 1, padding: "4px", fontSize: "0.725rem", fontWeight: propTab === "advanced" ? 700 : 500, backgroundColor: propTab === "advanced" ? "#FFFFFF" : "transparent", border: "none", borderRadius: "3px", cursor: "pointer" }}>{tl("Layers")}</button>
            </div>

            {/* ── TAB 1: BASIC SETTINGS ── */}
            {propTab === "basic" && (
              primarySelected ? (() => {
                const isReceiptNumberProtected =
                  template?.template_type === "PAYMENT_RECEIPT" &&
                  (primarySelected.element_type === "receipt_number" || primarySelected.id === "el_receipt_number");
                const isQuantumAiProtected =
                  primarySelected.element_type === "quantumai_footer" || primarySelected.id === "el_quantumai_footer";
                const isProtected = isReceiptNumberProtected || isQuantumAiProtected || !!primarySelected.is_protected;

                return (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: "0.5rem", borderBottom: "1px solid var(--color-border)" }}>
                    <div>
                      <strong style={{ fontSize: "0.875rem", display: "flex", alignItems: "center", gap: "4px" }}>
                        {isProtected ? (
                          <>
                            <Lock size={13} color="#2563EB" />
                            {isReceiptNumberProtected ? tl("Receipt Number") : isQuantumAiProtected ? tl("QuantumAI Advertisement") : primarySelected.label}
                          </>
                        ) : (
                          primarySelected.label
                        )}
                      </strong>
                      <div style={{ fontSize: "0.7rem", color: isProtected ? "#2563EB" : "var(--color-text-secondary)" }}>
                        {isReceiptNumberProtected
                          ? tl("Required Payment Identifier")
                          : isQuantumAiProtected
                          ? tl("Required Company Advertisement")
                          : tlf("Type: {0}", primarySelected.element_type)}
                      </div>
                    </div>
                    {isProtected ? (
                      <Badge variant="warning">{tl("🔒 [Required]")}</Badge>
                    ) : (
                      <div style={{ display: "flex", gap: "4px" }}>
                        <button type="button" onClick={handleDuplicate} disabled={isViewer} title={tl("Duplicate (Ctrl+D)")} style={{ padding: "5px", background: "#F1F5F9", border: "1px solid #CBD5E1", borderRadius: "4px", cursor: "pointer" }}><Copy size={13} color="#2563EB" /></button>
                        <button type="button" onClick={handleDelete} disabled={isViewer} title={tl("Delete (Delete)")} style={{ padding: "5px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: "4px", cursor: "pointer" }}><Trash2 size={13} color="#DC2626" /></button>
                      </div>
                    )}
                  </div>

                  {/* Read-Only Fixed Text Display for Protected QuantumAi Footer */}
                  {isQuantumAiProtected && (
                    <div style={{ backgroundColor: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: "6px", padding: "8px 10px" }}>
                      <label style={{ fontSize: "0.725rem", fontWeight: 700, display: "block", marginBottom: "3px", color: "#1E40AF" }}>
                        {tl("Company Advertisement Text (Fixed)")} </label>
                      <div style={{ fontSize: "0.8rem", color: "#1E3A8A", fontWeight: 600, fontFamily: "monospace" }}>{tl("QuantumAI | +92 314 1976210")}</div>
                      <span style={{ fontSize: "0.675rem", color: "#3B82F6", marginTop: "4px", display: "block" }}>{tl("This element is required and cannot be removed. You can customize font, size, weight, colors, alignment, and position.")}</span>
                    </div>
                  )}

                  {/* Dynamic Token Display for Protected Receipt Number */}
                  {isReceiptNumberProtected && (
                    <div style={{ backgroundColor: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: "6px", padding: "8px 10px" }}>
                      <label style={{ fontSize: "0.725rem", fontWeight: 700, display: "block", marginBottom: "3px", color: "#1E40AF" }}>{tl("Receipt Number Token (Dynamic:")}{' '}{"{{receipt_number}}"})
                      </label>
                      <div style={{ fontSize: "0.8rem", color: "#1E3A8A", fontWeight: 600, fontFamily: "monospace" }}>{tl("Receipt #: REC-2026-XXXXXXXX-000125")}</div>
                      <span style={{ fontSize: "0.675rem", color: "#3B82F6", marginTop: "4px", display: "block" }}>{tl("This element is required and cannot be removed. The actual unique payment receipt number is dynamically populated for each transaction. You can customize font, size, colors, borders, and position.")}</span>
                    </div>
                  )}

                  {/* Text Content Input for Custom Text, Title, and Normal Footer */}
                  {(!isProtected) && (primarySelected.element_type === "custom_text" ||
                    primarySelected.element_type === "voucher_title" ||
                    primarySelected.element_type === "footer") && (

                    <div>
                      <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px", color: "var(--color-text)" }}>
                        {primarySelected.element_type === "custom_text" ? tl("Custom Text Content") : tl("Text Content")}
                      </label>
                      <textarea
                        value={
                          curStyle.custom_content !== undefined
                            ? curStyle.custom_content
                            : primarySelected.element_type === "custom_text"
                            ? primarySelected.label
                            : ""
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          updateSelectedStyle("custom_content", val);
                          if (primarySelected.element_type === "custom_text") {
                            updateSelectedProperty("label", val.trim() ? val.substring(0, 30) : tl("Custom Text"));
                          }
                        }}
                        placeholder={tl("Type your custom text here...")}
                        rows={3}
                        disabled={primarySelected.is_locked || isViewer}
                        style={{
                          width: "100%",
                          padding: "8px",
                          fontSize: "0.8rem",
                          border: "1px solid var(--color-border)",
                          borderRadius: "var(--radius-md)",
                          boxSizing: "border-box",
                          resize: "vertical",
                          fontFamily: "inherit",
                          backgroundColor: primarySelected.is_locked ? "#F8FAFC" : "#FFFFFF",
                        }}
                      />
                    </div>
                  )}

                  {/* Alignment Tools Bar */}
                  <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", backgroundColor: "#F8FAFC", padding: "6px", borderRadius: "4px" }}>
                    <button type="button" onClick={() => alignSelected("left")} title={tl("Align Left")} style={{ padding: "4px 6px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}><ArrowLeftToLine size={13} /></button>
                    <button type="button" onClick={() => alignSelected("center")} title={tl("Align Center")} style={{ padding: "4px 6px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}><AlignHorizontalDistributeCenter size={13} /></button>
                    <button type="button" onClick={() => alignSelected("right")} title={tl("Align Right")} style={{ padding: "4px 6px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}><ArrowRightToLine size={13} /></button>
                    <button type="button" onClick={() => alignSelected("center_h")} style={{ fontSize: "0.7rem", padding: "4px 6px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}>{tl("Center H")}</button>
                    <button type="button" onClick={() => alignSelected("center_v")} style={{ fontSize: "0.7rem", padding: "4px 6px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}>{tl("Center V")}</button>
                  </div>

                  <div>
                    <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px" }}>{tl("Position (mm)")}</label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                      <Input
                        label={tl("X (Left mm)")}
                        type="number"
                        value={primarySelected.x}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          const vchW = template?.voucher_width_mm || 190;
                          const clamped = Math.max(0, Math.min(vchW - primarySelected.width, val));
                          updateSelectedProperty("x", Math.round(clamped * 10) / 10);
                        }}
                        disabled={primarySelected.is_locked || isViewer}
                      />
                      <Input
                        label={tl("Y (Top mm)")}
                        type="number"
                        value={primarySelected.y}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          const vchH = template?.voucher_height_mm || 277;
                          const clamped = Math.max(0, Math.min(vchH - primarySelected.height, val));
                          updateSelectedProperty("y", Math.round(clamped * 10) / 10);
                        }}
                        disabled={primarySelected.is_locked || isViewer}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px" }}>{tl("Dimensions (mm)")}</label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                      <Input
                        label={tl("Width (mm)")}
                        type="number"
                        value={primarySelected.width}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 5;
                          const vchW = template?.voucher_width_mm || 190;
                          const clamped = Math.max(5, Math.min(vchW - primarySelected.x, val));
                          updateSelectedProperty("width", Math.round(clamped * 10) / 10);
                        }}
                        disabled={primarySelected.is_locked || isViewer}
                      />
                      <Input
                        label={tl("Height (mm)")}
                        type="number"
                        value={primarySelected.height}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 4;
                          const vchH = template?.voucher_height_mm || 277;
                          const clamped = Math.max(4, Math.min(vchH - primarySelected.y, val));
                          updateSelectedProperty("height", Math.round(clamped * 10) / 10);
                        }}
                        disabled={primarySelected.is_locked || isViewer}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    {isProtected ? (
                      <Button variant="outline" size="sm" icon={<CheckCircle2 size={13} color="#16A34A" />} disabled style={{ fontSize: "0.75rem", height: "30px", opacity: 0.85, cursor: "not-allowed" }}>{tl("Always Visible")}</Button>
                    ) : (
                      <Button variant={primarySelected.is_visible ? "primary" : "outline"} size="sm" icon={primarySelected.is_visible ? <Eye size={13} /> : <EyeOff size={13} />} onClick={() => updateSelectedProperty("is_visible", !primarySelected.is_visible)} disabled={isViewer} style={{ fontSize: "0.75rem", height: "30px" }}>{primarySelected.is_visible ? tl("Visible") : tl("Hidden")}</Button>
                    )}
                    <Button variant={primarySelected.is_locked ? "outline" : "secondary"} size="sm" icon={primarySelected.is_locked ? <Lock size={13} color="#DC2626" /> : <Unlock size={13} />} onClick={() => updateSelectedProperty("is_locked", !primarySelected.is_locked)} disabled={isViewer} style={{ fontSize: "0.75rem", height: "30px" }}>{primarySelected.is_locked ? tl("Locked") : tl("Unlocked")}</Button>
                  </div>
                </div>
                );
              })() : (
                <div style={{ textAlign: "center", color: "var(--color-text-muted)", padding: "1.5rem 0.5rem" }}>
                  <p style={{ fontSize: "0.75rem" }}>{tl("Click an element to inspect position and dimensions.")}</p>
                </div>
              )
            )}


            {/* ── TAB 2: STYLING ── */}
            {propTab === "styling" && (
              primarySelected ? (
                primarySelected.element_type === "table" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                    {(() => {
                      const tConf: TableConfig = primarySelected.style?.table_config || createDefaultTableConfig();
                      const currentRows = tConf.cells || [];
                      const numRows = currentRows.length;
                      const numCols = currentRows[0]?.length || tConf.cols_count || 3;

                      const activeCellPos =
                        selectedCell && selectedCell.elemId === primarySelected.id
                          ? {
                              row: Math.min(Math.max(0, selectedCell.row), numRows - 1),
                              col: Math.min(Math.max(0, selectedCell.col), numCols - 1),
                            }
                          : { row: 0, col: 0 };

                      const activeCell = currentRows[activeCellPos.row]?.[activeCellPos.col] || {
                        id: `c_${activeCellPos.row}_${activeCellPos.col}`,
                        content: "",
                      };
                      const activeCellStyle = activeCell.style || {};

                      const quickVariables = [
                        { label: tl("Student Name"), tag: "{{student_name}}" },
                        { label: tl("Father Name"), tag: "{{parent_name}}" },
                        { label: tl("Class"), tag: "{{class}}" },
                        { label: tl("Section"), tag: "{{section}}" },
                        { label: tl("Student ID"), tag: "{{student_id}}" },
                        { label: tl("Roll #"), tag: "{{roll_number}}" },
                        { label: tl("Fee Month"), tag: "{{billing_month}}" },
                        { label: tl("Due Date"), tag: "{{due_date}}" },
                        { label: tl("Tuition Fee"), tag: "{{tuition_fee}}" },
                        { label: tl("Concession"), tag: "{{concession}}" },
                        { label: tl("Penalty"), tag: "{{late_penalty}}" },
                        { label: tl("Previous Due"), tag: "{{previous_due}}" },
                        { label: tl("Total Payable"), tag: "{{total_payable}}" },
                        { label: tl("Amount Paid"), tag: "{{amount_paid}}" },
                        { label: tl("Remaining"), tag: "{{remaining_balance}}" },
                        { label: tl("Receipt #"), tag: "{{receipt_number}}" },
                        { label: tl("Date"), tag: "{{payment_date}}" },
                        { label: tl("Method"), tag: "{{payment_method}}" },
                      ];

                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                          {/* Table Grid Structure Controls */}
                          <div style={{ backgroundColor: "#F8FAFC", padding: "10px", borderRadius: "6px", border: "1px solid var(--color-border)" }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                              <span style={{ fontSize: "0.775rem", fontWeight: 700, color: "var(--color-text)", display: "flex", alignItems: "center", gap: "5px" }}>
                                <TableIcon size={14} color="#2563EB" />{tl("Table Structure (")}{numRows}{' '}{tl("Rows ×")}{' '}{numCols}{' '}{tl("Cols)")}</span>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "8px" }}>
                              <Button
                                variant="outline"
                                size="sm"
                                icon={<Plus size={13} />}
                                onClick={() => handleAddTableRow(primarySelected.id)}
                                disabled={isViewer}
                                style={{ fontSize: "0.725rem", height: "28px", justifyContent: "center" }}
                              >
                                {tl("Add Row")} </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                icon={<Minus size={13} />}
                                onClick={() => handleDeleteTableRow(primarySelected.id)}
                                disabled={isViewer || numRows <= 1}
                                style={{ fontSize: "0.725rem", height: "28px", justifyContent: "center", color: numRows <= 1 ? "#94A3B8" : "#DC2626" }}
                              >
                                {tl("Delete Row")} </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                icon={<Columns size={13} />}
                                onClick={() => handleAddTableColumn(primarySelected.id)}
                                disabled={isViewer}
                                style={{ fontSize: "0.725rem", height: "28px", justifyContent: "center" }}
                              >
                                {tl("Add Column")} </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                icon={<Minus size={13} />}
                                onClick={() => handleDeleteTableColumn(primarySelected.id)}
                                disabled={isViewer || numCols <= 1}
                                style={{ fontSize: "0.725rem", height: "28px", justifyContent: "center", color: numCols <= 1 ? "#94A3B8" : "#DC2626" }}
                              >
                                {tl("Delete Column")} </Button>
                            </div>

                            {/* Header row toggle */}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px dashed #CBD5E1", paddingTop: "6px" }}>
                              <label style={{ fontSize: "0.75rem", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: 600 }}>
                                <input
                                  type="checkbox"
                                  checked={!!tConf.has_header_row}
                                  onChange={(e) => handleUpdateTableConfig(primarySelected.id, { has_header_row: e.target.checked })}
                                  disabled={isViewer}
                                />
                                {tl("Header Row")} </label>

                              {tConf.has_header_row && (
                                <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                                  <input
                                    type="color"
                                    title={tl("Header Background")}
                                    value={tConf.header_background_color?.startsWith("#") ? tConf.header_background_color : "#F1F5F9"}
                                    onChange={(e) => handleUpdateTableConfig(primarySelected.id, { header_background_color: e.target.value })}
                                    disabled={isViewer}
                                    style={{ width: "24px", height: "22px", padding: 0, border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}
                                  />
                                  <input
                                    type="color"
                                    title={tl("Header Text Color")}
                                    value={tConf.header_text_color?.startsWith("#") ? tConf.header_text_color : "#0F172A"}
                                    onChange={(e) => handleUpdateTableConfig(primarySelected.id, { header_text_color: e.target.value })}
                                    disabled={isViewer}
                                    style={{ width: "24px", height: "22px", padding: 0, border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Cell Inspector & Editing Section */}
                          <div style={{ backgroundColor: "#FFFFFF", padding: "10px", borderRadius: "6px", border: "1px solid var(--color-border)" }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                              <span style={{ fontSize: "0.775rem", fontWeight: 700, color: "var(--color-text)" }}>
                                {tl("Cell Editor")} </span>
                              <Badge variant="info" style={{ fontSize: "0.7rem" }}>
                                {tl("Row")} {activeCellPos.row + 1}{tl(", Col")}{' '}{activeCellPos.col + 1}
                              </Badge>
                            </div>

                            {/* Cell Content Input */}
                            <div style={{ marginBottom: "8px" }}>
                              <label style={{ fontSize: "0.725rem", fontWeight: 600, display: "block", marginBottom: "4px", color: "var(--color-text-secondary)" }}>
                                {tl("Cell Text or Variable")} </label>
                              <textarea
                                value={activeCell.content || ""}
                                onChange={(e) =>
                                  handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                    content: e.target.value,
                                  })
                                }
                                disabled={isViewer}
                                placeholder={tl("Enter cell text or variable...")}
                                rows={2}
                                style={{
                                  width: "100%",
                                  padding: "6px 8px",
                                  fontSize: "0.8rem",
                                  border: "1px solid var(--color-border)",
                                  borderRadius: "4px",
                                  boxSizing: "border-box",
                                  fontFamily: "inherit",
                                  resize: "vertical",
                                }}
                              />
                            </div>

                            {/* Quick Variable Insert Chips */}
                            <div style={{ marginBottom: "10px" }}>
                              <span style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", display: "block", marginBottom: "4px" }}>
                                {tl("Insert Dynamic Data:")} </span>
                              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", maxHeight: "80px", overflowY: "auto", padding: "2px" }}>
                                {quickVariables.map((v) => (
                                  <button
                                    key={v.tag}
                                    type="button"
                                    onClick={() => {
                                      const current = activeCell.content || "";
                                      const updated = current ? `${current} ${v.tag}` : v.tag;
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        content: updated,
                                      });
                                    }}
                                    disabled={isViewer}
                                    style={{
                                      fontSize: "0.675rem",
                                      padding: "2px 6px",
                                      backgroundColor: "#EFF6FF",
                                      color: "#1D4ED8",
                                      border: "1px solid #BFDBFE",
                                      borderRadius: "3px",
                                      cursor: "pointer",
                                      whiteSpace: "nowrap",
                                    }}
                                    title={tlf("Click to insert {0}", v.tag)}
                                  >
                                    + {tl(String(v.label ?? ""))}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Repeating Fee Row Toggle */}
                            <div style={{ marginBottom: "10px", padding: "6px 8px", backgroundColor: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: "4px" }}>
                              <label style={{ fontSize: "0.725rem", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", color: "#166534", fontWeight: 600 }}>
                                <input
                                  type="checkbox"
                                  checked={!!activeCell.is_repeating_fee_row}
                                  onChange={(e) =>
                                    handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                      is_repeating_fee_row: e.target.checked,
                                    })
                                  }
                                  disabled={isViewer}
                                />
                                {tl("Repeating Fee Row (populates per fee head)")} </label>
                            </div>

                            {/* Cell Typography & Alignment */}
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                                <Select
                                  label={tl("Font Size")}
                                  value={String(activeCellStyle.font_size_pt || curStyle.font_size_pt || 9)}
                                  onChange={(e) =>
                                    handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                      style: { font_size_pt: parseFloat(e.target.value) || 9 },
                                    })
                                  }
                                  disabled={isViewer}
                                  options={[
                                    { value: "6", label: "6 pt" },
                                    { value: "7", label: "7 pt" },
                                    { value: "8", label: "8 pt" },
                                    { value: "9", label: "9 pt" },
                                    { value: "10", label: "10 pt" },
                                    { value: "11", label: "11 pt" },
                                    { value: "12", label: "12 pt" },
                                    { value: "14", label: "14 pt" },
                                  ]}
                                />
                                <div style={{ display: "flex", alignItems: "flex-end", gap: "4px" }}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { font_weight: activeCellStyle.font_weight === "bold" ? "normal" : "bold" },
                                      })
                                    }
                                    style={{
                                      flex: 1,
                                      height: "34px",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: "4px",
                                      backgroundColor: activeCellStyle.font_weight === "bold" ? "#EFF6FF" : "#FFFFFF",
                                      cursor: "pointer",
                                    }}
                                    title={tl("Bold")}
                                  >
                                    <Bold size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { is_italic: !activeCellStyle.is_italic },
                                      })
                                    }
                                    style={{
                                      flex: 1,
                                      height: "34px",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: "4px",
                                      backgroundColor: activeCellStyle.is_italic ? "#EFF6FF" : "#FFFFFF",
                                      cursor: "pointer",
                                    }}
                                    title={tl("Italic")}
                                  >
                                    <Italic size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { is_underline: !activeCellStyle.is_underline },
                                      })
                                    }
                                    style={{
                                      flex: 1,
                                      height: "34px",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: "4px",
                                      backgroundColor: activeCellStyle.is_underline ? "#EFF6FF" : "#FFFFFF",
                                      cursor: "pointer",
                                    }}
                                    title={tl("Underline")}
                                  >
                                    <UnderlineIcon size={13} />
                                  </button>
                                </div>
                              </div>

                              {/* Text Alignments & Colors */}
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                                <div style={{ display: "flex", gap: "2px" }}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { text_align: "left" },
                                      })
                                    }
                                    style={{
                                      padding: "4px 6px",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: "3px",
                                      backgroundColor: !activeCellStyle.text_align || activeCellStyle.text_align === "left" ? "#EFF6FF" : "#FFFFFF",
                                      cursor: "pointer",
                                    }}
                                    title={tl("Align Left")}
                                  >
                                    <AlignLeft size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { text_align: "center" },
                                      })
                                    }
                                    style={{
                                      padding: "4px 6px",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: "3px",
                                      backgroundColor: activeCellStyle.text_align === "center" ? "#EFF6FF" : "#FFFFFF",
                                      cursor: "pointer",
                                    }}
                                    title={tl("Align Center")}
                                  >
                                    <AlignCenter size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { text_align: "right" },
                                      })
                                    }
                                    style={{
                                      padding: "4px 6px",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: "3px",
                                      backgroundColor: activeCellStyle.text_align === "right" ? "#EFF6FF" : "#FFFFFF",
                                      cursor: "pointer",
                                    }}
                                    title={tl("Align Right")}
                                  >
                                    <AlignRight size={13} />
                                  </button>
                                </div>

                                <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                                  <label style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>{tl("Color:")}</label>
                                  <input
                                    type="color"
                                    title={tl("Text Color")}
                                    value={activeCellStyle.color?.startsWith("#") ? activeCellStyle.color : "#0F172A"}
                                    onChange={(e) =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { color: e.target.value },
                                      })
                                    }
                                    disabled={isViewer}
                                    style={{ width: "26px", height: "24px", padding: 0, border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}
                                  />
                                  <label style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>{tl("BG:")}</label>
                                  <input
                                    type="color"
                                    title={tl("Cell Background")}
                                    value={activeCellStyle.background_color?.startsWith("#") ? activeCellStyle.background_color : "#FFFFFF"}
                                    onChange={(e) =>
                                      handleUpdateTableCell(primarySelected.id, activeCellPos.row, activeCellPos.col, {
                                        style: { background_color: e.target.value },
                                      })
                                    }
                                    disabled={isViewer}
                                    style={{ width: "26px", height: "24px", padding: 0, border: "1px solid #CBD5E1", borderRadius: "3px", cursor: "pointer" }}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Table Borders & Padding Controls */}
                          <div style={{ backgroundColor: "#F8FAFC", padding: "10px", borderRadius: "6px", border: "1px solid var(--color-border)" }}>
                            <span style={{ fontSize: "0.775rem", fontWeight: 700, color: "var(--color-text)", display: "block", marginBottom: "8px" }}>
                              {tl("Borders & Padding")} </span>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "8px" }}>
                              <Select
                                label={tl("Border Mode")}
                                value={tConf.border_mode || "all"}
                                onChange={(e) => handleUpdateTableConfig(primarySelected.id, { border_mode: e.target.value as any })}
                                disabled={isViewer}
                                options={[
                                  { value: "all", label: tl("All Borders") },
                                  { value: "outer", label: tl("Outer Only") },
                                  { value: "inner", label: tl("Inner Only") },
                                  { value: "none", label: tl("No Borders") },
                                ]}
                              />
                              <Select
                                label={tl("Border Style")}
                                value={tConf.border_style || "solid"}
                                onChange={(e) => handleUpdateTableConfig(primarySelected.id, { border_style: e.target.value as any })}
                                disabled={isViewer}
                                options={[
                                  { value: "solid", label: tl("Solid") },
                                  { value: "dashed", label: tl("Dashed") },
                                  { value: "dotted", label: tl("Dotted") },
                                ]}
                              />
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                              <Select
                                label={tl("Border Width")}
                                value={String(tConf.border_width_pt || 1)}
                                onChange={(e) => handleUpdateTableConfig(primarySelected.id, { border_width_pt: parseFloat(e.target.value) || 1 })}
                                disabled={isViewer}
                                options={[
                                  { value: "0.5", label: "0.5 pt" },
                                  { value: "1", label: "1.0 pt" },
                                  { value: "1.5", label: "1.5 pt" },
                                  { value: "2", label: "2.0 pt" },
                                ]}
                              />
                              <Input
                                label={tl("Padding (mm)")}
                                type="number"
                                value={tConf.cell_padding_mm ?? 1.5}
                                onChange={(e) => handleUpdateTableConfig(primarySelected.id, { cell_padding_mm: Math.max(0.5, parseFloat(e.target.value) || 1.5) })}
                                disabled={isViewer}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                  {isTextElement && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", borderBottom: "1px solid var(--color-border)", paddingBottom: "0.75rem" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "0.5rem" }}>
                        <Select label={tl("Font Family")} value={curStyle.font_family || tl("Helvetica")} onChange={(e) => updateSelectedStyle("font_family", e.target.value)} disabled={isViewer} options={[{ value: "Helvetica", label: "Helvetica" }, { value: "Arial", label: "Arial" }, { value: "Times-Roman", label: "Times New Roman" }, { value: "Courier", label: "Courier" }]} />
                        <Select label={tl("Font Size")} value={String(curStyle.font_size_pt || 9)} onChange={(e) => updateSelectedStyle("font_size_pt", parseFloat(e.target.value) || 9)} disabled={isViewer} options={[{ value: "6", label: "6 pt" }, { value: "7", label: "7 pt" }, { value: "8", label: "8 pt" }, { value: "9", label: "9 pt" }, { value: "10", label: "10 pt" }, { value: "11", label: "11 pt" }, { value: "12", label: "12 pt" }, { value: "14", label: "14 pt" }, { value: "16", label: "16 pt" }, { value: "18", label: "18 pt" }, { value: "20", label: "20 pt" }, { value: "24", label: "24 pt" }]} />
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ display: "flex", gap: "2px" }}>
                          <button type="button" onClick={() => updateSelectedStyle("font_weight", curStyle.font_weight === "bold" ? "normal" : "bold")} style={{ padding: "4px 8px", border: "1px solid #CBD5E1", borderRadius: "3px", backgroundColor: curStyle.font_weight === "bold" ? "#EFF6FF" : "#FFFFFF", cursor: "pointer" }}><Bold size={13} /></button>
                          <button type="button" onClick={() => updateSelectedStyle("is_italic", !curStyle.is_italic)} style={{ padding: "4px 8px", border: "1px solid #CBD5E1", borderRadius: "3px", backgroundColor: curStyle.is_italic ? "#EFF6FF" : "#FFFFFF", cursor: "pointer" }}><Italic size={13} /></button>
                          <button type="button" onClick={() => updateSelectedStyle("is_underline", !curStyle.is_underline)} style={{ padding: "4px 8px", border: "1px solid #CBD5E1", borderRadius: "3px", backgroundColor: curStyle.is_underline ? "#EFF6FF" : "#FFFFFF", cursor: "pointer" }}><UnderlineIcon size={13} /></button>
                        </div>
                        <div style={{ display: "flex", gap: "2px" }}>
                          <button type="button" onClick={() => updateSelectedStyle("text_align", "left")} style={{ padding: "4px 8px", border: "1px solid #CBD5E1", borderRadius: "3px", backgroundColor: !curStyle.text_align || curStyle.text_align === "left" ? "#EFF6FF" : "#FFFFFF", cursor: "pointer" }}><AlignLeft size={13} /></button>
                          <button type="button" onClick={() => updateSelectedStyle("text_align", "center")} style={{ padding: "4px 8px", border: "1px solid #CBD5E1", borderRadius: "3px", backgroundColor: curStyle.text_align === "center" ? "#EFF6FF" : "#FFFFFF", cursor: "pointer" }}><AlignCenter size={13} /></button>
                          <button type="button" onClick={() => updateSelectedStyle("text_align", "right")} style={{ padding: "4px 8px", border: "1px solid #CBD5E1", borderRadius: "3px", backgroundColor: curStyle.text_align === "right" ? "#EFF6FF" : "#FFFFFF", cursor: "pointer" }}><AlignRight size={13} /></button>
                        </div>
                      </div>

                      {/* Text Color */}
                      <div>
                        <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px" }}>{tl("Text Color")}</label>
                        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                          <input
                            type="color"
                            value={curStyle.color && curStyle.color.startsWith("#") ? curStyle.color : "#0F172A"}
                            onChange={(e) => updateSelectedStyle("color", e.target.value)}
                            disabled={isViewer}
                            style={{ width: "36px", height: "32px", padding: "1px", border: "1px solid var(--color-border)", borderRadius: "4px", cursor: "pointer" }}
                          />
                          <Input
                            value={curStyle.color || "#0F172A"}
                            onChange={(e) => updateSelectedStyle("color", e.target.value)}
                            placeholder={"#0F172A"}
                            disabled={isViewer}
                          />
                        </div>
                      </div>

                      {/* Background Color */}
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                          <label style={{ fontSize: "0.75rem", fontWeight: 700 }}>{tl("Background Color")}</label>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedStyle(
                                "background_color",
                                curStyle.background_color === "transparent" || !curStyle.background_color
                                  ? "#FFFFFF"
                                  : "transparent"
                              )
                            }
                            style={{ fontSize: "0.7rem", color: "var(--color-primary)", border: "none", background: "transparent", cursor: "pointer", fontWeight: 600 }}
                          >
                            {curStyle.background_color === "transparent" || !curStyle.background_color
                              ? tl("Set Background")
                              : tl("Make Transparent")}
                          </button>
                        </div>
                        {curStyle.background_color && curStyle.background_color !== "transparent" ? (
                          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                            <input
                              type="color"
                              value={curStyle.background_color.startsWith("#") ? curStyle.background_color : "#FFFFFF"}
                              onChange={(e) => updateSelectedStyle("background_color", e.target.value)}
                              disabled={isViewer}
                              style={{ width: "36px", height: "32px", padding: "1px", border: "1px solid var(--color-border)", borderRadius: "4px", cursor: "pointer" }}
                            />
                            <Input
                              value={curStyle.background_color}
                              onChange={(e) => updateSelectedStyle("background_color", e.target.value)}
                              placeholder={"#FFFFFF"}
                              disabled={isViewer}
                            />
                          </div>
                        ) : (
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontStyle: "italic" }}>{tl("Transparent (No Background)")}</div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Border controls */}
                  <div>
                    <Select label={tl("Border Mode")} value={curStyle.border_mode || "none"} onChange={(e) => updateSelectedStyle("border_mode", e.target.value)} disabled={isViewer} options={[{ value: "none", label: tl("No Border") }, { value: "full", label: tl("Full Border") }, { value: "custom", label: tl("Custom Sides") }]} />
                  </div>

                  {curStyle.border_mode && curStyle.border_mode !== "none" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", backgroundColor: "#F8FAFC", padding: "8px", borderRadius: "6px", border: "1px solid var(--color-border)" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                        <Select
                          label={tl("Border Style")}
                          value={curStyle.border_style || "solid"}
                          onChange={(e) => updateSelectedStyle("border_style", e.target.value)}
                          disabled={isViewer}
                          options={[
                            { value: "solid", label: tl("Solid") },
                            { value: "dashed", label: tl("Dashed") },
                            { value: "dotted", label: tl("Dotted") },
                          ]}
                        />
                        <Select
                          label={tl("Border Width")}
                          value={String(curStyle.border_width_pt || 1)}
                          onChange={(e) => updateSelectedStyle("border_width_pt", parseFloat(e.target.value) || 1)}
                          disabled={isViewer}
                          options={[
                            { value: "0.5", label: "0.5 pt" },
                            { value: "1", label: "1.0 pt" },
                            { value: "1.5", label: "1.5 pt" },
                            { value: "2", label: "2.0 pt" },
                            { value: "3", label: "3.0 pt" },
                          ]}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px" }}>{tl("Border Color")}</label>
                        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                          <input
                            type="color"
                            value={curStyle.border_color?.startsWith("#") ? curStyle.border_color : "#CBD5E1"}
                            onChange={(e) => updateSelectedStyle("border_color", e.target.value)}
                            disabled={isViewer}
                            style={{ width: "36px", height: "32px", padding: "1px", border: "1px solid var(--color-border)", borderRadius: "4px", cursor: "pointer" }}
                          />
                          <Input
                            value={curStyle.border_color || "#CBD5E1"}
                            onChange={(e) => updateSelectedStyle("border_color", e.target.value)}
                            placeholder={"#CBD5E1"}
                            disabled={isViewer}
                          />
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "0.5rem" }}>
                        <Input
                          label={tl("Border Radius (mm)")}
                          type="number"
                          value={curStyle.border_radius_mm || 0}
                          onChange={(e) => updateSelectedStyle("border_radius_mm", Math.max(0, parseFloat(e.target.value) || 0))}
                          disabled={isViewer}
                        />
                      </div>
                      {curStyle.border_mode === "custom" && (
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "4px", marginTop: "2px" }}>
                          <label style={{ fontSize: "0.7rem", display: "flex", alignItems: "center", gap: "3px", cursor: "pointer" }}><input type="checkbox" checked={!!curStyle.border_top} onChange={(e) => updateSelectedStyle("border_top", e.target.checked)} />  {tl("Top")}</label>
                          <label style={{ fontSize: "0.7rem", display: "flex", alignItems: "center", gap: "3px", cursor: "pointer" }}><input type="checkbox" checked={!!curStyle.border_right} onChange={(e) => updateSelectedStyle("border_right", e.target.checked)} />  {tl("Right")}</label>
                          <label style={{ fontSize: "0.7rem", display: "flex", alignItems: "center", gap: "3px", cursor: "pointer" }}><input type="checkbox" checked={!!curStyle.border_bottom} onChange={(e) => updateSelectedStyle("border_bottom", e.target.checked)} />  {tl("Bottom")}</label>
                          <label style={{ fontSize: "0.7rem", display: "flex", alignItems: "center", gap: "3px", cursor: "pointer" }}><input type="checkbox" checked={!!curStyle.border_left} onChange={(e) => updateSelectedStyle("border_left", e.target.checked)} />  {tl("Left")}</label>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                )
              ) : (
                <div style={{ textAlign: "center", color: "var(--color-text-muted)", padding: "1.5rem 0.5rem" }}>
                  <p style={{ fontSize: "0.75rem" }}>{tl("Select an element to adjust styling.")}</p>
                </div>
              )
            )}

            {/* ── TAB 3: PHYSICAL PAPER & MULTI-VOUCHER LAYOUT ── */}
            {propTab === "paper" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <Select
                    label={tl("Paper Size")}
                    value={template.paper_size}
                    onChange={(e) => updateTemplateField("paper_size", e.target.value)}
                    disabled={isViewer}
                    options={[
                      { value: "A4", label: "A4 (210×297 mm)" },
                      { value: "A5", label: "A5 (148×210 mm)" },
                      { value: "Letter", label: "Letter (8.5×11 in)" },
                      { value: "Legal", label: "Legal (8.5×14 in)" },
                      { value: "Custom", label: tl("Custom (mm)") },
                    ]}
                  />
                  <Select
                    label={tl("Orientation")}
                    value={template.orientation}
                    onChange={(e) => updateTemplateField("orientation", e.target.value)}
                    disabled={isViewer}
                    options={[
                      { value: "portrait", label: tl("Portrait") },
                      { value: "landscape", label: tl("Landscape") },
                    ]}
                  />
                </div>

                {template.paper_size === "Custom" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <Input label={tl("Paper Width (mm)")} type="number" value={template.custom_paper_width_mm || 210} onChange={(e) => updateTemplateField("custom_paper_width_mm", parseFloat(e.target.value) || 210)} disabled={isViewer} />
                    <Input label={tl("Paper Height (mm)")} type="number" value={template.custom_paper_height_mm || 297} onChange={(e) => updateTemplateField("custom_paper_height_mm", parseFloat(e.target.value) || 297)} disabled={isViewer} />
                  </div>
                )}

                {/* Margins */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <label style={{ fontSize: "0.75rem", fontWeight: 700 }}>{tl("Page Margins (mm)")}</label>
                    <label style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", cursor: "pointer", display: "flex", alignItems: "center", gap: "4px" }}>
                      <input type="checkbox" checked={uniformMargin} onChange={(e) => setUniformMargin(e.target.checked)} />
                      {tl("Uniform")} </label>
                  </div>
                  {uniformMargin ? (
                    <Input
                      label={tl("Margin All Sides (mm)")}
                      type="number"
                      value={template.margin_top_mm}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 10;
                        updateTemplateFields({
                          margin_top_mm: val,
                          margin_bottom_mm: val,
                          margin_left_mm: val,
                          margin_right_mm: val,
                        });
                      }}
                      disabled={isViewer}
                    />
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                      <Input label={tl("Top (mm)")} type="number" value={template.margin_top_mm} onChange={(e) => updateTemplateField("margin_top_mm", parseFloat(e.target.value) || 10)} disabled={isViewer} />
                      <Input label={tl("Bottom (mm)")} type="number" value={template.margin_bottom_mm} onChange={(e) => updateTemplateField("margin_bottom_mm", parseFloat(e.target.value) || 10)} disabled={isViewer} />
                      <Input label={tl("Left (mm)")} type="number" value={template.margin_left_mm} onChange={(e) => updateTemplateField("margin_left_mm", parseFloat(e.target.value) || 10)} disabled={isViewer} />
                      <Input label={tl("Right (mm)")} type="number" value={template.margin_right_mm} onChange={(e) => updateTemplateField("margin_right_mm", parseFloat(e.target.value) || 10)} disabled={isViewer} />
                    </div>
                  )}
                </div>

                {/* Voucher Dimensions & Gaps */}
                <div>
                  <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px" }}>{tl("Voucher Size & Spacing (mm)")}</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <Input label={tl("Voucher Width (mm)")} type="number" value={template.voucher_width_mm} onChange={(e) => updateTemplateField("voucher_width_mm", parseFloat(e.target.value) || 190)} disabled={isViewer} />
                    <Input label={tl("Voucher Height (mm)")} type="number" value={template.voucher_height_mm} onChange={(e) => updateTemplateField("voucher_height_mm", parseFloat(e.target.value) || 277)} disabled={isViewer} />
                    <Input label={tl("Gap H (mm)")} type="number" value={template.gap_horizontal_mm} onChange={(e) => updateTemplateField("gap_horizontal_mm", parseFloat(e.target.value) || 5)} disabled={isViewer} />
                    <Input label={tl("Gap V (mm)")} type="number" value={template.gap_vertical_mm} onChange={(e) => updateTemplateField("gap_vertical_mm", parseFloat(e.target.value) || 5)} disabled={isViewer} />
                  </div>
                </div>

                {/* Vouchers Per Page */}
                <div>
                  <Select
                    label={tl("Vouchers Per Page")}
                    value={String(template.vouchers_per_page)}
                    onChange={(e) => updateTemplateField("vouchers_per_page", parseInt(e.target.value) || 1)}
                    disabled={isViewer}
                    options={[
                      { value: "0", label: tl("Automatic (Max Fit)") },
                      { value: "1", label: tl("1 Voucher Per Page") },
                      { value: "2", label: tl("2 Vouchers Per Page") },
                      { value: "3", label: tl("3 Vouchers Per Page") },
                      { value: "4", label: tl("4 Vouchers Per Page") },
                      { value: "5", label: tl("5 Vouchers Per Page") },
                      { value: "6", label: tl("6 Vouchers Per Page") },
                    ]}
                  />
                </div>
              </div>
            )}

            {/* ── TAB 4: ADVANCED (Layers & Shortcuts) ── */}
            {propTab === "advanced" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {tl("Layer Ordering")} </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <Button variant="outline" size="sm" icon={<BringToFront size={13} />} onClick={handleBringToFront} disabled={isViewer || selectedIds.length === 0} style={{ fontSize: "0.725rem" }}>{tl("Bring to Front")}</Button>
                  <Button variant="outline" size="sm" icon={<SendToBack size={13} />} onClick={handleSendToBack} disabled={isViewer || selectedIds.length === 0} style={{ fontSize: "0.725rem" }}>{tl("Send to Back")}</Button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <Button variant="outline" size="sm" onClick={handleBringForward} disabled={isViewer || selectedIds.length === 0} style={{ fontSize: "0.725rem" }}>{tl("Bring Forward")}</Button>
                  <Button variant="outline" size="sm" onClick={handleSendBackward} disabled={isViewer || selectedIds.length === 0} style={{ fontSize: "0.725rem" }}>{tl("Send Backward")}</Button>
                </div>
                {primarySelected && (
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.5rem" }}>
                    {tl("Current Layer (Z-Index):")} <strong>{primarySelected.z_index || 1}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── PHONE MINI-INSPECTOR (sticky, <=1023px via CSS) ──
          Select-edit loop without scrolling to the full inspector:
          nudge, size steppers, duplicate/delete, all 44px targets. */}
      {primarySelected && canvasViewMode === "master" && (
        <div className="voucher-mini-inspector" role="toolbar" aria-label={tl("Inspector & Layout")}>
          <span className="voucher-mini-label">{tl(primarySelected.label)}</span>
          <div className="voucher-mini-group">
            <button type="button" disabled={isViewer} aria-label={tl("Left")} onClick={() => handleNudge(-1, 0)}><ChevronLeft size={18} /></button>
            <button type="button" disabled={isViewer} aria-label={tl("Top")} onClick={() => handleNudge(0, -1)}><ChevronUp size={18} /></button>
            <button type="button" disabled={isViewer} aria-label={tl("Bottom")} onClick={() => handleNudge(0, 1)}><ChevronDown size={18} /></button>
            <button type="button" disabled={isViewer} aria-label={tl("Right")} onClick={() => handleNudge(1, 0)}><ChevronRight size={18} /></button>
          </div>
          <div className="voucher-mini-group">
            <button type="button" disabled={isViewer} aria-label={`${tl("Width (mm)")} −`} onClick={() => handleResizeStep(-2, 0)}><Minus size={16} /><span>{tl("W")}</span></button>
            <button type="button" disabled={isViewer} aria-label={`${tl("Width (mm)")} +`} onClick={() => handleResizeStep(2, 0)}><Plus size={16} /><span>{tl("W")}</span></button>
            <button type="button" disabled={isViewer} aria-label={`${tl("Height (mm)")} −`} onClick={() => handleResizeStep(0, -2)}><Minus size={16} /><span>{tl("H")}</span></button>
            <button type="button" disabled={isViewer} aria-label={`${tl("Height (mm)")} +`} onClick={() => handleResizeStep(0, 2)}><Plus size={16} /><span>{tl("H")}</span></button>
          </div>
          <div className="voucher-mini-group">
            <button type="button" disabled={isViewer} aria-label={tl("Duplicate")} onClick={handleDuplicate}><Copy size={17} /></button>
            <button type="button" disabled={isViewer} aria-label={tl("Delete")} onClick={handleDelete}><Trash2 size={17} color="#DC2626" /></button>
          </div>
        </div>
      )}

      {/* ── REAL DATA & PRINT PREVIEW MODAL ── */}
      {isPrintModalOpen && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "1rem" }}>
          <div style={{ backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", maxWidth: "520px", width: "100%", padding: "1.5rem", boxShadow: "0 20px 25px -5px rgba(0,0,0,0.2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Printer size={20} color="var(--color-primary)" />
                <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>{tl("Generate & Print Vouchers")}</h3>
              </div>
              <button type="button" onClick={() => setIsPrintModalOpen(false)} style={{ border: "none", background: "transparent", cursor: "pointer" }}><X size={18} /></button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {/* Mode Selector */}
              <div>
                <label style={{ fontSize: "0.75rem", fontWeight: 700, display: "block", marginBottom: "4px" }}>{tl("Voucher Target")}</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <button type="button" onClick={() => setPrintTargetMode("sample")} style={{ padding: "8px", border: "1px solid #CBD5E1", borderRadius: "4px", backgroundColor: printTargetMode === "sample" ? "#EFF6FF" : "#FFFFFF", color: printTargetMode === "sample" ? "#2563EB" : "var(--color-text)", fontWeight: printTargetMode === "sample" ? 700 : 500, cursor: "pointer", fontSize: "0.75rem" }}>{tl("Sample Preview")}</button>
                  <button type="button" onClick={() => setPrintTargetMode("single")} style={{ padding: "8px", border: "1px solid #CBD5E1", borderRadius: "4px", backgroundColor: printTargetMode === "single" ? "#EFF6FF" : "#FFFFFF", color: printTargetMode === "single" ? "#2563EB" : "var(--color-text)", fontWeight: printTargetMode === "single" ? 700 : 500, cursor: "pointer", fontSize: "0.75rem" }}>{tl("Single Student")}</button>
                  <button type="button" onClick={() => setPrintTargetMode("class")} style={{ padding: "8px", border: "1px solid #CBD5E1", borderRadius: "4px", backgroundColor: printTargetMode === "class" ? "#EFF6FF" : "#FFFFFF", color: printTargetMode === "class" ? "#2563EB" : "var(--color-text)", fontWeight: printTargetMode === "class" ? 700 : 500, cursor: "pointer", fontSize: "0.75rem" }}>{tl("Entire Class")}</button>
                  <button type="button" onClick={() => setPrintTargetMode("all")} style={{ padding: "8px", border: "1px solid #CBD5E1", borderRadius: "4px", backgroundColor: printTargetMode === "all" ? "#EFF6FF" : "#FFFFFF", color: printTargetMode === "all" ? "#2563EB" : "var(--color-text)", fontWeight: printTargetMode === "all" ? 700 : 500, cursor: "pointer", fontSize: "0.75rem" }}>{tl("All Active Students")}</button>
                </div>
              </div>

              {/* Single Student Selector */}
              {printTargetMode === "single" && (
                <div>
                  <Select
                    label={tl("Select Student")}
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    options={availableStudents.map((s) => ({
                      value: String(s.id),
                      label: `${s.first_name} ${s.last_name || ""} (${s.student_id || s.id}) - ${s.class_name || tl("Unassigned")}`,
                    }))}
                  />
                </div>
              )}

              {/* Class Selector */}
              {printTargetMode === "class" && (
                <div>
                  <Select
                    label={tl("Select Class")}
                    value={selectedClassName}
                    onChange={(e) => setSelectedClassName(e.target.value)}
                    options={availableClasses.map((c) => ({ value: c, label: c }))}
                  />
                </div>
              )}

              {/* Fee Month */}
              <div>
                <Select
                  label={tl("Fee Month / Billing Period")}
                  value={selectedFeeMonth}
                  onChange={(e) => setSelectedFeeMonth(e.target.value)}
                  options={[
                    { value: "August 2026", label: "August 2026" },
                    { value: "September 2026", label: "September 2026" },
                    { value: "October 2026", label: "October 2026" },
                    { value: "July 2026", label: "July 2026" },
                  ]}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
                <Button variant="outline" size="sm" onClick={() => setIsPrintModalOpen(false)}>{tl("Cancel")}</Button>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<FileDown size={14} />}
                  disabled={isGeneratingPdf}
                  onClick={() => handleExecutePDFGeneration("download")}
                >
                  {tl("Download PDF")} </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Printer size={14} />}
                  disabled={isGeneratingPdf}
                  onClick={() => handleExecutePDFGeneration("print")}
                >
                  {isGeneratingPdf ? tl("Opening Printer...") : tl("Print Vouchers")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={isConfirmResetOpen}
        onClose={() => setIsConfirmResetOpen(false)}
        onConfirm={async () => {
          await resetTemplate();
          setIsConfirmResetOpen(false);
        }}
        title={tl("Reset Visual Voucher Design")}
        message={tl("Are you sure you want to reset your visual voucher design back to standard defaults? This will only reset the visual layout positions and styling. Existing student, fee, and payment records will not be modified.")}
        confirmLabel={tl("Yes, Reset Visual Design")}
        cancelLabel={tl("Cancel")}
        variant="primary"
        isLoading={isResetting}
      />
    </div>
  );
}
