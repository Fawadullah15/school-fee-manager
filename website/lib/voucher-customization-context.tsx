"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  getActiveVoucherTemplate,
  updateVoucherTemplate,
  resetVoucherTemplate,
  getSchoolProfile,
  calculateVoucherLayoutFit,
} from "@/lib/api";
import {
  VoucherTemplate,
  VoucherDesignElement,
  LayoutFitResponse,
} from "@/types/voucher_template";
import { SchoolProfile } from "@/types/auth";
import { useToast } from "@/components/ui/Toast";
import {
  VoucherPreset,
  applyPresetToTemplate,
  buildPresetElements,
  validatePresetDesign,
} from "@/lib/voucher-presets";

interface VoucherCustomizationContextType {
  template: VoucherTemplate | null;
  templateType: "FEE_VOUCHER" | "PAYMENT_RECEIPT";
  profile: SchoolProfile | null;
  elements: VoucherDesignElement[];
  isSnapEnabled: boolean;
  gridSizeMm: number;
  fitData: LayoutFitResponse | null;
  isLoading: boolean;
  loadError: string | null;
  isSaving: boolean;
  isResetting: boolean;
  selectedIds: string[];

  // Update Functions
  setTemplateType: (type: "FEE_VOUCHER" | "PAYMENT_RECEIPT") => void;
  setTemplate: React.Dispatch<React.SetStateAction<VoucherTemplate | null>>;
  updateTemplateField: (key: keyof VoucherTemplate, value: any) => void;
  updateTemplateFields: (updates: Partial<VoucherTemplate>) => void;
  setElements: React.Dispatch<React.SetStateAction<VoucherDesignElement[]>>;
  commitElementsChange: (newElements: VoucherDesignElement[]) => void;
  setIsSnapEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setGridSizeMm: React.Dispatch<React.SetStateAction<number>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;

  // Actions
  /** One-click apply a ready-made preset and persist it immediately. */
  applyPreset: (preset: VoucherPreset) => Promise<boolean>;
  saveTemplate: () => Promise<boolean>;
  resetTemplate: () => Promise<boolean>;
  recalcFit: (targetTemplate?: VoucherTemplate) => Promise<LayoutFitResponse | null>;
  reloadAll: (targetType?: "FEE_VOUCHER" | "PAYMENT_RECEIPT") => Promise<void>;

  // Undo / Redo
  history: VoucherDesignElement[][];
  historyIdx: number;
  handleUndo: () => void;
  handleRedo: () => void;
}

const VoucherCustomizationContext = createContext<VoucherCustomizationContextType | undefined>(undefined);

export const QUANTUMAI_FOOTER_TEXT = "Powered by QuantumAi | +92 314 1976210";

export function ensureProtectedQuantumAiFooter(
  elementsList: VoucherDesignElement[],
  voucherWidth?: number,
  voucherHeight?: number
): VoucherDesignElement[] {
  const vchW = voucherWidth || 190;
  const vchH = voucherHeight || 277;

  const existingIdx = elementsList.findIndex(
    (el) => el.element_type === "quantumai_footer" || el.id === "el_quantumai_footer"
  );

  if (existingIdx === -1) {
    const elW = Math.min(170, Math.max(40, vchW - 20));
    const newFooter: VoucherDesignElement = {
      id: "el_quantumai_footer",
      element_type: "quantumai_footer",
      label: "🔒 QuantumAi Footer",
      category: "other",
      x: Math.round(((vchW - elW) / 2) * 10) / 10,
      y: Math.max(0, Math.round((vchH - 8) * 10) / 10),
      width: elW,
      height: 6,
      is_visible: true,
      is_locked: false,
      is_protected: true,
      z_index: elementsList.length + 1,
      style: {
        custom_content: QUANTUMAI_FOOTER_TEXT,
        font_family: "Helvetica",
        font_size_pt: 7,
        font_weight: "normal",
        is_italic: false,
        is_underline: false,
        text_align: "center",
        color: "#64748B",
      },
    };
    return [...elementsList, newFooter];
  }

  const existing = elementsList[existingIdx];
  const boundedW = Math.max(20, Math.min(vchW, existing.width || 170));
  const boundedH = Math.max(4, Math.min(vchH, existing.height || 6));
  const boundedX = Math.max(0, Math.min(vchW - boundedW, existing.x ?? 10));
  const boundedY = Math.max(0, Math.min(vchH - boundedH, existing.y ?? (vchH - 8)));

  const updatedFooter: VoucherDesignElement = {
    ...existing,
    id: existing.id || "el_quantumai_footer",
    element_type: "quantumai_footer",
    label: "🔒 QuantumAi Footer",
    category: "other",
    x: Math.round(boundedX * 10) / 10,
    y: Math.round(boundedY * 10) / 10,
    width: Math.round(boundedW * 10) / 10,
    height: Math.round(boundedH * 10) / 10,
    is_visible: true, // CANNOT BE HIDDEN
    is_protected: true, // PROTECTED SYSTEM ELEMENT
    style: {
      ...existing.style,
      custom_content: QUANTUMAI_FOOTER_TEXT, // FIXED PROTECTED TEXT
    },
  };

  const nextList = [...elementsList];
  nextList[existingIdx] = updatedFooter;
  return nextList;
}

// Standard Default Fee Voucher Canvas Elements
export const DEFAULT_VOUCHER_CANVAS_ELEMENTS: VoucherDesignElement[] = [
  { id: "el_school_logo", element_type: "school_logo", label: "School Logo", category: "school", x: 10, y: 10, width: 30, height: 25, is_visible: true, is_locked: false, z_index: 1 },
  { id: "el_school_name", element_type: "school_name", label: "School Name", category: "school", x: 45, y: 12, width: 135, height: 10, is_visible: true, is_locked: false, z_index: 2, style: { font_size_pt: 14, font_weight: "bold", text_align: "left", color: "#0F172A" } },
  { id: "el_school_address", element_type: "school_address", label: "Campus Address", category: "school", x: 45, y: 23, width: 135, height: 7, is_visible: true, is_locked: false, z_index: 3, style: { font_size_pt: 7.5, color: "#64748B" } },
  { id: "el_school_phone", element_type: "school_phone", label: "Contact Phone", category: "school", x: 45, y: 31, width: 135, height: 7, is_visible: true, is_locked: false, z_index: 4, style: { font_size_pt: 7.5, color: "#64748B" } },
  { id: "el_voucher_title", element_type: "voucher_title", label: "Voucher Title", category: "other", x: 10, y: 42, width: 170, height: 9, is_visible: true, is_locked: false, z_index: 5, style: { font_size_pt: 10, font_weight: "bold", text_align: "left", color: "#0284C7" } },
  { id: "el_student_name", element_type: "student_name", label: "Student Name", category: "student", x: 10, y: 54, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 6, style: { font_size_pt: 8.5, font_weight: "bold" } },
  { id: "el_student_id", element_type: "student_id", label: "Student ID", category: "student", x: 98, y: 54, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 7, style: { font_size_pt: 8.5 } },
  { id: "el_parent_name", element_type: "parent_name", label: "Father Name", category: "student", x: 10, y: 65, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 8, style: { font_size_pt: 8.5 } },
  { id: "el_class", element_type: "class", label: "Class", category: "student", x: 98, y: 65, width: 40, height: 9, is_visible: true, is_locked: false, z_index: 9, style: { font_size_pt: 8.5 } },
  { id: "el_section", element_type: "section", label: "Section", category: "student", x: 140, y: 65, width: 40, height: 9, is_visible: true, is_locked: false, z_index: 10, style: { font_size_pt: 8.5 } },
  { id: "el_roll_number", element_type: "roll_number", label: "Roll Number", category: "student", x: 10, y: 76, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 11, style: { font_size_pt: 8.5 } },
  { id: "el_fee_table", element_type: "fee_table", label: "Fee Table", category: "fee", x: 10, y: 88, width: 170, height: 65, is_visible: true, is_locked: false, z_index: 12, style: { border_mode: "full", border_style: "solid", border_width_pt: 1, border_color: "#CBD5E1", background_color: "#FFFFFF" } },
  { id: "el_concession", element_type: "concession", label: "Concession", category: "fee", x: 10, y: 156, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 13, style: { font_size_pt: 8.5, color: "#16A34A", font_weight: "bold" } },
  { id: "el_late_penalty", element_type: "late_penalty", label: "Late Penalty", category: "fee", x: 98, y: 156, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 14, style: { font_size_pt: 8.5, color: "#DC2626", font_weight: "bold" } },
  { id: "el_previous_due", element_type: "previous_due", label: "Previous Due", category: "fee", x: 10, y: 167, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 15, style: { font_size_pt: 8.5, color: "#DC2626" } },
  { id: "el_total_payable", element_type: "total_payable", label: "Total Payable", category: "fee", x: 10, y: 179, width: 170, height: 12, is_visible: true, is_locked: false, z_index: 16, style: { font_size_pt: 10, font_weight: "bold", color: "#0284C7", background_color: "#F8FAFC", border_mode: "full", border_color: "#0284C7", border_width_pt: 1, border_radius_mm: 2 } },
  { id: "el_footer", element_type: "footer", label: "Footer Notice", category: "other", x: 10, y: 255, width: 170, height: 10, is_visible: true, is_locked: false, z_index: 17, style: { font_size_pt: 7, color: "#94A3B8", text_align: "center" } },
  {
    id: "el_quantumai_footer",
    element_type: "quantumai_footer",
    label: "🔒 QuantumAi Footer",
    category: "other",
    x: 10,
    y: 268,
    width: 170,
    height: 6,
    is_visible: true,
    is_locked: false,
    is_protected: true,
    z_index: 18,
    style: {
      custom_content: QUANTUMAI_FOOTER_TEXT,
      font_family: "Helvetica",
      font_size_pt: 7,
      font_weight: "normal",
      is_italic: false,
      is_underline: false,
      text_align: "center",
      color: "#64748B",
    },
  },
];

// Standard Default Payment Receipt Canvas Elements
export const DEFAULT_RECEIPT_CANVAS_ELEMENTS: VoucherDesignElement[] = [
  { id: "el_school_logo", element_type: "school_logo", label: "School Logo", category: "school", x: 10, y: 10, width: 30, height: 25, is_visible: true, is_locked: false, z_index: 1 },
  { id: "el_school_name", element_type: "school_name", label: "School Name", category: "school", x: 45, y: 12, width: 135, height: 10, is_visible: true, is_locked: false, z_index: 2, style: { font_size_pt: 14, font_weight: "bold", text_align: "left", color: "#0F172A" } },
  { id: "el_school_address", element_type: "school_address", label: "Campus Address", category: "school", x: 45, y: 23, width: 135, height: 7, is_visible: true, is_locked: false, z_index: 3, style: { font_size_pt: 7.5, color: "#64748B" } },
  { id: "el_school_phone", element_type: "school_phone", label: "Contact Phone", category: "school", x: 45, y: 31, width: 135, height: 7, is_visible: true, is_locked: false, z_index: 4, style: { font_size_pt: 7.5, color: "#64748B" } },
  { id: "el_receipt_title", element_type: "receipt_title", label: "Receipt Title", category: "other", x: 10, y: 42, width: 170, height: 9, is_visible: true, is_locked: false, z_index: 5, style: { font_size_pt: 10, font_weight: "bold", text_align: "left", color: "#0284C7", custom_content: "PAYMENT RECEIPT" } },
  { id: "el_receipt_number", element_type: "receipt_number", label: "Receipt Number", category: "other", x: 10, y: 54, width: 82, height: 8, is_visible: true, is_locked: false, z_index: 6, style: { font_size_pt: 8.5, font_weight: "bold" } },
  { id: "el_payment_date", element_type: "payment_date", label: "Payment Date", category: "other", x: 98, y: 54, width: 82, height: 8, is_visible: true, is_locked: false, z_index: 7, style: { font_size_pt: 8.5 } },
  { id: "el_student_name", element_type: "student_name", label: "Student Name", category: "student", x: 10, y: 64, width: 82, height: 8, is_visible: true, is_locked: false, z_index: 8, style: { font_size_pt: 8.5, font_weight: "bold" } },
  { id: "el_student_id", element_type: "student_id", label: "Student ID", category: "student", x: 98, y: 64, width: 82, height: 8, is_visible: true, is_locked: false, z_index: 9, style: { font_size_pt: 8.5 } },
  { id: "el_parent_name", element_type: "parent_name", label: "Father Name", category: "student", x: 10, y: 74, width: 82, height: 8, is_visible: true, is_locked: false, z_index: 10, style: { font_size_pt: 8.5 } },
  { id: "el_class", element_type: "class", label: "Class", category: "student", x: 98, y: 74, width: 40, height: 8, is_visible: true, is_locked: false, z_index: 11, style: { font_size_pt: 8.5 } },
  { id: "el_section", element_type: "section", label: "Section", category: "student", x: 140, y: 74, width: 40, height: 8, is_visible: true, is_locked: false, z_index: 12, style: { font_size_pt: 8.5 } },
  { id: "el_payment_method", element_type: "payment_method", label: "Payment Method", category: "other", x: 10, y: 84, width: 82, height: 8, is_visible: true, is_locked: false, z_index: 13, style: { font_size_pt: 8.5 } },
  { id: "el_fee_table", element_type: "fee_table", label: "Fee Allocations Table", category: "fee", x: 10, y: 95, width: 170, height: 60, is_visible: true, is_locked: false, z_index: 14, style: { border_mode: "full", border_style: "solid", border_width_pt: 1, border_color: "#CBD5E1", background_color: "#FFFFFF" } },
  { id: "el_previous_balance", element_type: "previous_balance", label: "Previous Balance", category: "fee", x: 10, y: 158, width: 82, height: 9, is_visible: true, is_locked: false, z_index: 15, style: { font_size_pt: 8.5 } },
  { id: "el_amount_paid", element_type: "amount_paid", label: "Amount Paid", category: "fee", x: 98, y: 158, width: 82, height: 10, is_visible: true, is_locked: false, z_index: 16, style: { font_size_pt: 10, font_weight: "bold", color: "#16A34A" } },
  { id: "el_remaining_balance", element_type: "remaining_balance", label: "Remaining Balance", category: "fee", x: 10, y: 171, width: 170, height: 10, is_visible: true, is_locked: false, z_index: 17, style: { font_size_pt: 9, font_weight: "bold", color: "#0F172A", background_color: "#F8FAFC", border_mode: "full", border_color: "#CBD5E1", border_width_pt: 1 } },
  { id: "el_custom_text", element_type: "custom_text", label: "Custom Text", category: "other", x: 10, y: 184, width: 170, height: 8, is_visible: true, is_locked: false, z_index: 18, style: { font_size_pt: 8, text_align: "center", custom_content: "Thank you for your payment." } },
  { id: "el_footer", element_type: "footer", label: "Footer Notice", category: "other", x: 10, y: 255, width: 170, height: 10, is_visible: true, is_locked: false, z_index: 19, style: { font_size_pt: 7, color: "#94A3B8", text_align: "center" } },
  {
    id: "el_quantumai_footer",
    element_type: "quantumai_footer",
    label: "🔒 QuantumAi Footer",
    category: "other",
    x: 10,
    y: 268,
    width: 170,
    height: 6,
    is_visible: true,
    is_locked: false,
    is_protected: true,
    z_index: 20,
    style: {
      custom_content: QUANTUMAI_FOOTER_TEXT,
      font_family: "Helvetica",
      font_size_pt: 7,
      font_weight: "normal",
      is_italic: false,
      is_underline: false,
      text_align: "center",
      color: "#64748B",
    },
  },
];

export function VoucherCustomizationProvider({ children }: { children: React.ReactNode }) {
  const { success, error: toastError } = useToast();

  const [templateType, setTemplateType] = useState<"FEE_VOUCHER" | "PAYMENT_RECEIPT">("FEE_VOUCHER");
  const [template, setTemplate] = useState<VoucherTemplate | null>(null);
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [elements, setElements] = useState<VoucherDesignElement[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSnapEnabled, setIsSnapEnabled] = useState<boolean>(true);
  const [gridSizeMm, setGridSizeMm] = useState<number>(2);
  const [fitData, setFitData] = useState<LayoutFitResponse | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);

  // Undo / Redo History
  const [history, setHistory] = useState<VoucherDesignElement[][]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);

  // Recalculate Layout Fit helper
  const recalcFit = useCallback(async (targetTemplate?: VoucherTemplate) => {
    const t = targetTemplate || template;
    if (!t) return null;

    try {
      const res = await calculateVoucherLayoutFit({
        paper_size: t.paper_size as any,
        orientation: t.orientation as any,
        custom_paper_width_mm: t.custom_paper_width_mm,
        custom_paper_height_mm: t.custom_paper_height_mm,
        margin_top_mm: Number(t.margin_top_mm),
        margin_bottom_mm: Number(t.margin_bottom_mm),
        margin_left_mm: Number(t.margin_left_mm),
        margin_right_mm: Number(t.margin_right_mm),
        voucher_width_mm: Number(t.voucher_width_mm),
        voucher_height_mm: Number(t.voucher_height_mm),
        gap_horizontal_mm: Number(t.gap_horizontal_mm),
        gap_vertical_mm: Number(t.gap_vertical_mm),
        vouchers_per_page: Number(t.vouchers_per_page),
      });
      setFitData(res);
      return res;
    } catch (err) {
      console.error("Layout fit calculation error:", err);
      return null;
    }
  }, [template]);

  // Load active template and profile for current template type
  const reloadAll = useCallback(async (targetType?: "FEE_VOUCHER" | "PAYMENT_RECEIPT") => {
    const curType = targetType || templateType;
    try {
      setIsLoading(true);
      setLoadError(null);
      const [tmplData, profData] = await Promise.all([
        getActiveVoucherTemplate("default", curType),
        getSchoolProfile(),
      ]);

      setTemplate(tmplData);
      setProfile(profData);

      const styling = tmplData.styling_config || {};
      let initialElements: VoucherDesignElement[] = [];

      if (Array.isArray(styling.canvas_elements) && styling.canvas_elements.length > 0) {
        initialElements = styling.canvas_elements;
      } else {
        initialElements = curType === "PAYMENT_RECEIPT" ? DEFAULT_RECEIPT_CANVAS_ELEMENTS : DEFAULT_VOUCHER_CANVAS_ELEMENTS;
      }

      initialElements = ensureProtectedQuantumAiFooter(
        initialElements,
        Number(tmplData.voucher_width_mm) || 190,
        Number(tmplData.voucher_height_mm) || 277
      );

      setElements(initialElements);
      setHistory([initialElements]);
      setHistoryIdx(0);
      setSelectedIds([]);

      await recalcFit(tmplData);
    } catch (err: any) {
      console.error("Failed to load template customization:", err);
      setLoadError(err?.message || "Could not load active customization.");
      toastError("Load Error", err?.message || "Could not load active customization.");
    } finally {
      setIsLoading(false);
    }
  }, [templateType, toastError, recalcFit]);

  useEffect(() => {
    reloadAll();
  }, [templateType]);

  const handleSetTemplateType = useCallback((type: "FEE_VOUCHER" | "PAYMENT_RECEIPT") => {
    if (type !== templateType) {
      setTemplateType(type);
      reloadAll(type);
    }
  }, [templateType, reloadAll]);

  // Update a single template field and trigger instant fit calculation
  const updateTemplateField = useCallback((key: keyof VoucherTemplate, value: any) => {
    setTemplate((prev) => {
      if (!prev) return null;
      const updated = { ...prev, [key]: value };
      recalcFit(updated);
      return updated;
    });
  }, [recalcFit]);

  // Batch update multiple template fields
  const updateTemplateFields = useCallback((updates: Partial<VoucherTemplate>) => {
    setTemplate((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...updates };
      recalcFit(updated);
      return updated;
    });
  }, [recalcFit]);

  const elementsRef = useRef<VoucherDesignElement[]>(elements);
  useEffect(() => {
    elementsRef.current = elements;
  }, [elements]);

  const historyIdxRef = useRef<number>(historyIdx);
  useEffect(() => {
    historyIdxRef.current = historyIdx;
  }, [historyIdx]);

  const templateRef = useRef<VoucherTemplate | null>(template);
  useEffect(() => {
    templateRef.current = template;
  }, [template]);

  // Commit canvas elements changes with history stack tracking & protected footer enforcement
  const commitElementsChange = useCallback((newElements: VoucherDesignElement[]) => {
    const curTemplate = templateRef.current;
    const enforcedElements = ensureProtectedQuantumAiFooter(
      newElements,
      Number(curTemplate?.voucher_width_mm) || 190,
      Number(curTemplate?.voucher_height_mm) || 277
    );
    elementsRef.current = enforcedElements;
    setElements(enforcedElements);
    setHistory((prev) => {
      const curIdx = historyIdxRef.current;
      const sliced = prev.slice(0, curIdx + 1);
      return [...sliced, enforcedElements];
    });
    setHistoryIdx((prev) => prev + 1);
  }, []);

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current > 0) {
      const targetIdx = historyIdxRef.current - 1;
      const targetElements = history[targetIdx];
      if (targetElements) {
        elementsRef.current = targetElements;
        setElements(targetElements);
        setHistoryIdx(targetIdx);
      }
    }
  }, [history]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current < history.length - 1) {
      const targetIdx = historyIdxRef.current + 1;
      const targetElements = history[targetIdx];
      if (targetElements) {
        elementsRef.current = targetElements;
        setElements(targetElements);
        setHistoryIdx(targetIdx);
      }
    }
  }, [history]);

  // Unified Save Template Handler
  const saveTemplate = useCallback(async (): Promise<boolean> => {
    if (!template) return false;

    // Validation
    if (template.voucher_width_mm <= 0 || template.voucher_height_mm <= 0) {
      toastError("Invalid Dimensions", "Voucher width and height must be greater than 0 mm.");
      return false;
    }
    if (
      template.margin_top_mm < 0 ||
      template.margin_bottom_mm < 0 ||
      template.margin_left_mm < 0 ||
      template.margin_right_mm < 0
    ) {
      toastError("Invalid Margins", "Page margins cannot be negative.");
      return false;
    }

    try {
      setIsSaving(true);
      const curElements = elementsRef.current || elements;
      const sanitizedElements = ensureProtectedQuantumAiFooter(
        curElements,
        Number(template.voucher_width_mm) || 190,
        Number(template.voucher_height_mm) || 277
      );

      const currentStyling = template.styling_config || {};
      const updatedStyling = {
        ...currentStyling,
        canvas_elements: sanitizedElements,
      };

      const updated = await updateVoucherTemplate(template.id, {
        name: template.name,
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
        styling_config: updatedStyling,
        fields_config: template.fields_config,
        header_text: template.header_text,
        footer_text: template.footer_text,
        custom_notes: template.custom_notes,
      });

      setTemplate(updated);
      elementsRef.current = sanitizedElements;
      setElements(sanitizedElements);
      await recalcFit(updated);
      const typeLabel = templateType === "PAYMENT_RECEIPT" ? "Payment Receipt" : "Fee Voucher";
      success(`${typeLabel} Customization Saved`, `Synchronized dimensions, paper layout, and visual elements for ${typeLabel.toLowerCase()} saved successfully.`);
      return true;
    } catch (err: any) {
      console.error("Failed to save synchronized template:", err);
      toastError("Save Failed", err?.message || "Could not save template.");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [template, templateType, elements, recalcFit, success, toastError]);

  // One-click preset apply: merge preset design into the school's active
  // template record and persist immediately, so single + bulk voucher
  // printing (which read the active template) use it right away. The
  // design remains fully editable in the Visual Designer afterwards.
  const applyPreset = useCallback(
    async (preset: VoucherPreset): Promise<boolean> => {
      const cur = templateRef.current;
      if (!cur) return false;
      const rawElements = buildPresetElements(preset, templateType);
      const problems = validatePresetDesign(preset, templateType, rawElements);
      if (problems.length > 0) {
        console.error("Preset design invalid:", problems);
        toastError("Template Error", "This template could not be applied safely.");
        return false;
      }
      const elementsWithFooter = ensureProtectedQuantumAiFooter(
        rawElements,
        preset.layout.voucher_width_mm,
        preset.layout.voucher_height_mm
      );
      const merged = applyPresetToTemplate(preset, cur, templateType, elementsWithFooter);
      try {
        setIsSaving(true);
        const updated = await updateVoucherTemplate(cur.id, {
          name: merged.name,
          paper_size: merged.paper_size,
          orientation: merged.orientation,
          custom_paper_width_mm: merged.custom_paper_width_mm,
          custom_paper_height_mm: merged.custom_paper_height_mm,
          margin_top_mm: Number(merged.margin_top_mm),
          margin_bottom_mm: Number(merged.margin_bottom_mm),
          margin_left_mm: Number(merged.margin_left_mm),
          margin_right_mm: Number(merged.margin_right_mm),
          voucher_width_mm: Number(merged.voucher_width_mm),
          voucher_height_mm: Number(merged.voucher_height_mm),
          gap_horizontal_mm: Number(merged.gap_horizontal_mm),
          gap_vertical_mm: Number(merged.gap_vertical_mm),
          vouchers_per_page: Number(merged.vouchers_per_page),
          styling_config: merged.styling_config,
          fields_config: merged.fields_config,
          header_text: merged.header_text,
          footer_text: merged.footer_text,
          custom_notes: merged.custom_notes,
        });
        // Server is source of truth; fall back to merged styling if the
        // response omits preset metadata.
        const finalTemplate: VoucherTemplate = {
          ...merged,
          ...updated,
          styling_config: {
            ...(merged.styling_config as Record<string, any>),
            ...((updated.styling_config as Record<string, any>) || {}),
            preset_id: preset.id,
            preset_name: preset.name.en,
            preset_design_hash: (merged.styling_config as Record<string, any>).preset_design_hash,
            canvas_elements: elementsWithFooter,
          },
        };
        templateRef.current = finalTemplate;
        setTemplate(finalTemplate);
        elementsRef.current = elementsWithFooter;
        setElements(elementsWithFooter);
        setHistory((prev) => [...prev.slice(0, historyIdxRef.current + 1), elementsWithFooter]);
        setHistoryIdx((prev) => prev + 1);
        setSelectedIds([]);
        await recalcFit(finalTemplate);
        const typeLabel = templateType === "PAYMENT_RECEIPT" ? "receipt" : "voucher";
        success(
          `${preset.name.en} template applied`,
          `Your ${typeLabel} now uses the ${preset.name.en} design. Customize it below any time.`
        );
        return true;
      } catch (err: any) {
        console.error("Failed to apply preset:", err);
        toastError("Apply Failed", err?.message || "Could not apply this template.");
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [templateType, recalcFit, success, toastError]
  );

  // Unified Reset Template Handler
  const resetTemplate = useCallback(async (): Promise<boolean> => {
    if (!template) return false;
    try {
      setIsResetting(true);
      const reset = await resetVoucherTemplate(template.id);
      setTemplate(reset);
      const defaultElems = templateType === "PAYMENT_RECEIPT" ? DEFAULT_RECEIPT_CANVAS_ELEMENTS : DEFAULT_VOUCHER_CANVAS_ELEMENTS;
      const resetElements = reset.styling_config?.canvas_elements || defaultElems;
      setElements(resetElements);
      setHistory([resetElements]);
      setHistoryIdx(0);
      setSelectedIds([]);
      await recalcFit(reset);
      const typeLabel = templateType === "PAYMENT_RECEIPT" ? "Payment Receipt" : "Fee Voucher";
      success("Reset Completed", `${typeLabel} layout restored to standard defaults.`);
      return true;
    } catch (err: any) {
      console.error("Failed to reset template:", err);
      toastError("Reset Failed", err?.message || "Could not reset template customization.");
      return false;
    } finally {
      setIsResetting(false);
    }
  }, [template, templateType, recalcFit, success, toastError]);

  const value = useMemo(
    () => ({
      template,
      templateType,
      profile,
      elements,
      isSnapEnabled,
      gridSizeMm,
      fitData,
      isLoading,
      loadError,
      isSaving,
      isResetting,
      selectedIds,
      setTemplateType: handleSetTemplateType,
      setTemplate,
      updateTemplateField,
      updateTemplateFields,
      setElements,
      commitElementsChange,
      setIsSnapEnabled,
      setGridSizeMm,
      setSelectedIds,
      applyPreset,
      saveTemplate,
      resetTemplate,
      recalcFit,
      reloadAll,
      history,
      historyIdx,
      handleUndo,
      handleRedo,
    }),
    [
      template,
      templateType,
      profile,
      elements,
      isSnapEnabled,
      gridSizeMm,
      fitData,
      isLoading,
      loadError,
      isSaving,
      isResetting,
      selectedIds,
      handleSetTemplateType,
      updateTemplateField,
      updateTemplateFields,
      commitElementsChange,
      applyPreset,
      saveTemplate,
      resetTemplate,
      recalcFit,
      reloadAll,
      history,
      historyIdx,
      handleUndo,
      handleRedo,
    ]
  );

  return (
    <VoucherCustomizationContext.Provider value={value}>
      {children}
    </VoucherCustomizationContext.Provider>
  );
}

export function useVoucherCustomization() {
  const context = useContext(VoucherCustomizationContext);
  if (!context) {
    throw new Error("useVoucherCustomization must be used within a VoucherCustomizationProvider");
  }
  return context;
}
