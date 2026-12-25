/**
 * Ready-made voucher / receipt design presets ("templates").
 *
 * A preset is a complete, professional starting design expressed in the
 * SAME contract the existing Visual Designer already saves: paper/layout
 * fields on the active VoucherTemplate record plus `styling_config`
 * (colours, fonts, boxes) and `styling_config.canvas_elements`.
 * Applying a preset therefore persists per school through the existing
 * updateVoucherTemplate endpoint, is picked up unchanged by single and
 * bulk voucher PDF generation (both read the active template), and stays
 * fully editable afterwards in the Visual Designer / Paper & Grid tabs.
 *
 * Amounts and dates are never baked into a preset: fee rows, totals and
 * the due-date line use the existing element types / {{variables}} that
 * the renderer and PDF generator resolve from real fee data.
 */

import type {
  FieldConfigItem,
  StylingConfig,
  VoucherDesignElement,
  VoucherElementStyle,
  VoucherTemplate,
} from "@/types/voucher_template";

export type PresetTemplateType = "FEE_VOUCHER" | "PAYMENT_RECEIPT";

export interface VoucherPreset {
  id: string;
  name: { en: string; ur: string };
  description: { en: string; ur: string };
  /** Short print hint shown on the card, e.g. "A4 · 2 per page". */
  printHint: { en: string; ur: string };
  layout: {
    paper_size: string;
    orientation: string;
    custom_paper_width_mm?: number | null;
    custom_paper_height_mm?: number | null;
    margin_top_mm: number;
    margin_bottom_mm: number;
    margin_left_mm: number;
    margin_right_mm: number;
    voucher_width_mm: number;
    voucher_height_mm: number;
    gap_horizontal_mm: number;
    gap_vertical_mm: number;
    vouchers_per_page: number;
  };
  styling: Partial<StylingConfig>;
  header_text: string;
  footer_text: string;
  custom_notes: string;
  /** field_id substrings hidden in fields_config for this preset. */
  hiddenFieldHints: string[];
  design: {
    insetMm: number;
    ink: string;
    muted: string;
    accent: string;
    accentSoft: string;
    fontFamily: string;
    headerAlign: "left" | "center";
    showLogo: boolean;
    showAddress?: boolean;
    showPhone?: boolean;
    density?: "compact" | "normal";
    titleStyle: "bar" | "filled" | "plain" | "double-rule";
    infoColumns: 1 | 2;
    infoBox: boolean;
    tableBorder: "solid" | "dashed" | "none";
    tableHeaderBg: string;
    totalStyle: "filled" | "outline" | "plain";
    baseFontPt: number;
    schoolNamePt: number;
    titlePt: number;
    /** Extra static lines printed under the total (signature, bank copy…). */
    extraLines: string[];
    separator: string | null;
  };
}

const A4_TWO_UP = {
  paper_size: "A4",
  orientation: "portrait",
  custom_paper_width_mm: null,
  custom_paper_height_mm: null,
  margin_top_mm: 6,
  margin_bottom_mm: 6,
  margin_left_mm: 10,
  margin_right_mm: 10,
  voucher_width_mm: 190,
  voucher_height_mm: 138,
  gap_horizontal_mm: 0,
  gap_vertical_mm: 6,
  vouchers_per_page: 2,
};

export const VOUCHER_PRESETS: VoucherPreset[] = [
  {
    id: "classic",
    name: { en: "Classic", ur: "کلاسک" },
    description: {
      en: "Traditional bordered voucher with logo, student box and a clear total. Safe for any school office printer.",
      ur: "روایتی بارڈر والا واؤچر، لوگو اور واضح کل رقم کے ساتھ۔ ہر اسکول پرنٹر کے لیے موزوں۔",
    },
    printHint: { en: "A4 · 2 per page", ur: "A4 · فی صفحہ 2" },
    layout: { ...A4_TWO_UP },
    styling: {
      font_family: "Georgia, serif",
      font_size_base: 9,
      title_font_size: 13,
      header_font_size: 15,
      table_font_size: 9,
      primary_color: "#1F2937",
      accent_color: "#374151",
      border_style: "solid",
      border_width_pt: 1,
      border_color: "#9CA3AF",
      show_student_box: true,
      show_signature_section: true,
      show_footer_notice: true,
    },
    header_text: "STUDENT FEE VOUCHER",
    footer_text: "Please pay before the due date and retain this voucher for your records.",
    custom_notes: "",
    hiddenFieldHints: [],
    design: {
      insetMm: 8,
      ink: "#1F2937",
      muted: "#6B7280",
      accent: "#374151",
      accentSoft: "#F3F4F6",
      fontFamily: "Georgia, serif",
      headerAlign: "left",
      showLogo: true,
      titleStyle: "double-rule",
      infoColumns: 2,
      infoBox: true,
      tableBorder: "solid",
      tableHeaderBg: "#E5E7EB",
      totalStyle: "outline",
      baseFontPt: 9,
      schoolNamePt: 15,
      titlePt: 12,
      extraLines: ["Received by: ____________________"],
      separator: null,
    },
  },
  {
    id: "modern-mono",
    name: { en: "Modern Mono", ur: "جدید مونو" },
    description: {
      en: "Clean black-and-pastel design matching the app. Bold total, lots of white space, looks premium in colour or B/W.",
      ur: "ایپ سے ملتا جلتا صاف سیاہ و پیسٹل ڈیزائن۔ نمایاں کل رقم، رنگین یا سیاہ و سفید دونوں میں خوبصورت۔",
    },
    printHint: { en: "A4 · 2 per page", ur: "A4 · فی صفحہ 2" },
    layout: { ...A4_TWO_UP },
    styling: {
      font_family: "Helvetica, Arial, sans-serif",
      font_size_base: 9,
      title_font_size: 12,
      header_font_size: 16,
      table_font_size: 9,
      primary_color: "#111827",
      accent_color: "#111827",
      border_style: "solid",
      border_width_pt: 0.75,
      border_color: "#E5E7EB",
      show_student_box: false,
      show_signature_section: false,
      show_footer_notice: true,
    },
    header_text: "FEE VOUCHER",
    footer_text: "Thank you. Please retain this voucher for your records.",
    custom_notes: "",
    hiddenFieldHints: [],
    design: {
      insetMm: 10,
      ink: "#111827",
      muted: "#6B7078",
      accent: "#111827",
      accentSoft: "#EEF0F3",
      fontFamily: "Helvetica, Arial, sans-serif",
      headerAlign: "left",
      showLogo: true,
      titleStyle: "bar",
      infoColumns: 2,
      infoBox: false,
      tableBorder: "solid",
      tableHeaderBg: "#EEF0F3",
      totalStyle: "filled",
      baseFontPt: 9,
      schoolNamePt: 16,
      titlePt: 12,
      extraLines: [],
      separator: null,
    },
  },
  {
    id: "compact-thermal",
    name: { en: "Compact Thermal", ur: "کمپیکٹ تھرمل" },
    description: {
      en: "Narrow 80mm receipt-printer layout. Single column, big total, no wasted paper — ideal for the front desk.",
      ur: "80 ملی میٹر رسید پرنٹر کے لیے تنگ لے آؤٹ۔ ایک کالم، بڑی کل رقم، کاغذ کی بچت۔",
    },
    printHint: { en: "80mm roll · 1 per print", ur: "80mm رول · فی پرنٹ 1" },
    layout: {
      paper_size: "Custom",
      orientation: "portrait",
      custom_paper_width_mm: 80,
      custom_paper_height_mm: 200,
      margin_top_mm: 3,
      margin_bottom_mm: 3,
      margin_left_mm: 3,
      margin_right_mm: 3,
      voucher_width_mm: 74,
      voucher_height_mm: 150,
      gap_horizontal_mm: 0,
      gap_vertical_mm: 0,
      vouchers_per_page: 1,
    },
    styling: {
      font_family: "Helvetica, Arial, sans-serif",
      font_size_base: 8.5,
      title_font_size: 11,
      header_font_size: 12,
      table_font_size: 8.5,
      primary_color: "#111827",
      accent_color: "#111827",
      border_style: "dashed",
      border_width_pt: 0.75,
      border_color: "#9CA3AF",
      show_student_box: false,
      show_signature_section: false,
      show_footer_notice: true,
    },
    header_text: "FEE VOUCHER",
    footer_text: "Please retain for your records.",
    custom_notes: "",
    hiddenFieldHints: ["section", "roll"],
    design: {
      insetMm: 4,
      ink: "#111827",
      muted: "#4B5563",
      accent: "#111827",
      accentSoft: "#F3F4F6",
      fontFamily: "Helvetica, Arial, sans-serif",
      headerAlign: "center",
      showLogo: false,
      titleStyle: "plain",
      infoColumns: 1,
      infoBox: false,
      tableBorder: "dashed",
      tableHeaderBg: "#F3F4F6",
      totalStyle: "outline",
      baseFontPt: 8.5,
      schoolNamePt: 12,
      titlePt: 11,
      extraLines: [],
      separator: "- - - - - - - - - - - - - - - - - -",
    },
  },
  {
    id: "colour-accent",
    name: { en: "Colour Accent", ur: "رنگین ایکسنٹ" },
    description: {
      en: "Friendly teal header band and highlighted total. Great when vouchers go home in school bags.",
      ur: "دوستانہ ٹیل ہیڈر اور نمایاں کل رقم۔ جب واؤچر بچوں کے بستوں میں گھر جائیں تو بہترین۔",
    },
    printHint: { en: "A4 · 2 per page", ur: "A4 · فی صفحہ 2" },
    layout: { ...A4_TWO_UP },
    styling: {
      font_family: "Helvetica, Arial, sans-serif",
      font_size_base: 9,
      title_font_size: 12,
      header_font_size: 16,
      table_font_size: 9,
      primary_color: "#0F766E",
      accent_color: "#14B8A6",
      border_style: "solid",
      border_width_pt: 1,
      border_color: "#99F6E4",
      show_student_box: true,
      show_signature_section: false,
      show_footer_notice: true,
    },
    header_text: "STUDENT FEE VOUCHER",
    footer_text: "Please pay before the due date. Thank you for your cooperation.",
    custom_notes: "",
    hiddenFieldHints: [],
    design: {
      insetMm: 8,
      ink: "#134E4A",
      muted: "#5F7370",
      accent: "#0F766E",
      accentSoft: "#CCFBF1",
      fontFamily: "Helvetica, Arial, sans-serif",
      headerAlign: "left",
      showLogo: true,
      titleStyle: "filled",
      infoColumns: 2,
      infoBox: true,
      tableBorder: "solid",
      tableHeaderBg: "#CCFBF1",
      totalStyle: "filled",
      baseFontPt: 9,
      schoolNamePt: 16,
      titlePt: 12,
      extraLines: [],
      separator: null,
    },
  },
  {
    id: "bank-challan",
    name: { en: "Bank Challan", ur: "بینک چالان" },
    description: {
      en: "Three copies side by side on A4 landscape (bank / school / student). Dashed cut lines and signature space.",
      ur: "A4 لینڈ اسکیپ پر تین کاپیاں ساتھ ساتھ (بینک / اسکول / طالب علم)۔ کٹ لائن اور دستخط کی جگہ۔",
    },
    printHint: { en: "A4 landscape · 3 copies", ur: "A4 لینڈ اسکیپ · 3 کاپیاں" },
    layout: {
      paper_size: "A4",
      orientation: "landscape",
      custom_paper_width_mm: null,
      custom_paper_height_mm: null,
      margin_top_mm: 8,
      margin_bottom_mm: 8,
      margin_left_mm: 6,
      margin_right_mm: 6,
      voucher_width_mm: 92,
      voucher_height_mm: 194,
      gap_horizontal_mm: 3,
      gap_vertical_mm: 0,
      vouchers_per_page: 3,
    },
    styling: {
      font_family: "Helvetica, Arial, sans-serif",
      font_size_base: 8.5,
      title_font_size: 11,
      header_font_size: 12,
      table_font_size: 8.5,
      primary_color: "#1E3A5F",
      accent_color: "#1E3A5F",
      border_style: "dashed",
      border_width_pt: 0.75,
      border_color: "#94A3B8",
      show_student_box: true,
      show_signature_section: true,
      show_footer_notice: true,
    },
    header_text: "FEE CHALLAN",
    footer_text: "Bank copy / School copy / Student copy — please stamp and return the school copy.",
    custom_notes: "",
    hiddenFieldHints: ["section"],
    design: {
      insetMm: 5,
      ink: "#1E3A5F",
      muted: "#64748B",
      accent: "#1E3A5F",
      accentSoft: "#E8EEF5",
      fontFamily: "Helvetica, Arial, sans-serif",
      headerAlign: "center",
      showLogo: true,
      titleStyle: "filled",
      infoColumns: 1,
      infoBox: true,
      tableBorder: "solid",
      tableHeaderBg: "#E8EEF5",
      totalStyle: "outline",
      baseFontPt: 8.5,
      schoolNamePt: 11,
      titlePt: 11,
      extraLines: [
        "Depositor Signature: ______________",
        "Cashier / Bank Stamp: ______________",
      ],
      separator: null,
    },
  },
  {
    id: "minimal",
    name: { en: "Minimal", ur: "سادہ" },
    description: {
      en: "Only the essentials: school, student, fee table and total. Fastest to print, easiest to read.",
      ur: "صرف ضروری چیزیں: اسکول، طالب علم، فیس ٹیبل اور کل رقم۔ تیز پرنٹ، آسان مطالعہ۔",
    },
    printHint: { en: "A4 · 3 per page", ur: "A4 · فی صفحہ 3" },
    layout: {
      ...A4_TWO_UP,
      margin_top_mm: 4,
      margin_bottom_mm: 4,
      voucher_height_mm: 94,
      gap_vertical_mm: 3,
      vouchers_per_page: 3,
    },
    styling: {
      font_family: "Helvetica, Arial, sans-serif",
      font_size_base: 9,
      title_font_size: 11,
      header_font_size: 14,
      table_font_size: 9,
      primary_color: "#111827",
      accent_color: "#6B7280",
      border_style: "solid",
      border_width_pt: 0.5,
      border_color: "#E5E7EB",
      show_student_box: false,
      show_signature_section: false,
      show_footer_notice: false,
    },
    header_text: "FEE VOUCHER",
    footer_text: "",
    custom_notes: "",
    hiddenFieldHints: ["section", "roll", "parent", "father"],
    design: {
      insetMm: 10,
      ink: "#111827",
      muted: "#9CA3AF",
      accent: "#6B7280",
      accentSoft: "#F9FAFB",
      fontFamily: "Helvetica, Arial, sans-serif",
      headerAlign: "left",
      showLogo: false,
      showAddress: false,
      showPhone: false,
      density: "compact",
      titleStyle: "plain",
      infoColumns: 2,
      infoBox: false,
      tableBorder: "none",
      tableHeaderBg: "#F9FAFB",
      totalStyle: "plain",
      baseFontPt: 9,
      schoolNamePt: 14,
      titlePt: 11,
      extraLines: [],
      separator: null,
    },
  },
];

export function getVoucherPreset(id: string | null | undefined): VoucherPreset | null {
  if (!id) return null;
  return VOUCHER_PRESETS.find((p) => p.id === id) || null;
}

let zCounter = 0;
function el(
  element_type: VoucherDesignElement["element_type"],
  label: string,
  category: VoucherDesignElement["category"],
  x: number,
  y: number,
  width: number,
  height: number,
  style?: VoucherElementStyle
): VoucherDesignElement {
  zCounter += 1;
  return {
    id: `el_${element_type}`,
    element_type,
    label,
    category,
    x: round1(x),
    y: round1(y),
    width: round1(width),
    height: round1(height),
    is_visible: true,
    is_locked: false,
    z_index: zCounter,
    style,
  };
}
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Build the canvas elements for a preset. Sequential top-to-bottom layout
 * inside the voucher bounds; the protected QuantumAi footer is added by
 * the customization context (ensureProtectedQuantumAiFooter) exactly as
 * for hand-made designs, so space is reserved for it here.
 */
export function buildPresetElements(
  preset: VoucherPreset,
  type: PresetTemplateType
): VoucherDesignElement[] {
  zCounter = 0;
  const d = preset.design;
  const W = preset.layout.voucher_width_mm;
  const H = preset.layout.voucher_height_mm;
  const inset = d.insetMm;
  const contentW = W - inset * 2;
  const isReceipt = type === "PAYMENT_RECEIPT";
  const out: VoucherDesignElement[] = [];
  let y = inset * 0.8;

  const base: VoucherElementStyle = {
    font_family: d.fontFamily,
    font_size_pt: d.baseFontPt,
    color: d.ink,
  };

  // ── Header: logo + school name/address/phone ──
  const centeredLogo = d.showLogo && d.headerAlign === "center";
  const logoW = d.showLogo ? Math.min(20, contentW * 0.16) : 0;
  const headerX = centeredLogo ? inset : inset + (logoW ? logoW + 4 : 0);
  const headerW = centeredLogo ? contentW : contentW - (logoW ? logoW + 4 : 0);
  const headerTextY = centeredLogo ? y + 15 : y;
  const headerH = centeredLogo
    ? 15 + 19.5
    : d.showLogo
      ? 20
      : d.showAddress === false && d.showPhone === false
        ? 9
        : 19.5;
  if (d.showLogo) {
    out.push(
      el(
        "school_logo", "School Logo", "school",
        centeredLogo ? inset + (contentW - 16) / 2 : inset,
        y,
        centeredLogo ? 16 : logoW,
        centeredLogo ? 14 : headerH
      )
    );
  }
  const align = d.headerAlign;
  out.push(
    el("school_name", "School Name", "school", headerX, headerTextY, headerW, 8, {
      ...base,
      font_size_pt: d.schoolNamePt,
      font_weight: "bold",
      text_align: align,
    })
  );
  if (d.showAddress !== false) out.push(
    el("school_address", "Campus Address", "school", headerX, headerTextY + 8.5, headerW, 5.5, {
      ...base,
      font_size_pt: Math.max(7, d.baseFontPt - 1.5),
      color: d.muted,
      text_align: align,
    })
  );
  if (d.showPhone !== false) out.push(
    el("school_phone", "Contact Phone", "school", headerX, headerTextY + 14, headerW, 5.5, {
      ...base,
      font_size_pt: Math.max(7, d.baseFontPt - 1.5),
      color: d.muted,
      text_align: align,
    })
  );
  y += headerH + 3;

  // ── Title band ──
  const titleStyle: VoucherElementStyle = {
    ...base,
    font_size_pt: d.titlePt,
    font_weight: "bold",
    text_align: d.titleStyle === "plain" && d.headerAlign === "left" ? "left" : "center",
    color: d.accent,
    custom_content: isReceipt
      ? "PAYMENT RECEIPT"
      : preset.id === "bank-challan"
        ? "FEE CHALLAN"
        : preset.header_text,
  };
  if (d.titleStyle === "filled") {
    titleStyle.background_color = d.accent;
    titleStyle.color = "#FFFFFF";
    titleStyle.border_radius_mm = 1.5;
  } else if (d.titleStyle === "bar") {
    titleStyle.background_color = d.accentSoft;
    titleStyle.border_mode = "custom";
    titleStyle.border_left = true;
    titleStyle.border_color = d.accent;
    titleStyle.border_width_pt = 3;
    titleStyle.text_align = "left";
  } else if (d.titleStyle === "double-rule") {
    titleStyle.border_mode = "custom";
    titleStyle.border_top = true;
    titleStyle.border_bottom = true;
    titleStyle.border_color = d.accent;
    titleStyle.border_width_pt = 1;
  }
  out.push(
    el(isReceipt ? "receipt_title" : "voucher_title", isReceipt ? "Receipt Title" : "Voucher Title", "other", inset, y, contentW, 8, titleStyle)
  );
  y += d.density === "compact" ? 9.5 : 11;

  if (d.separator) {
    out.push(
      el("custom_text", "Separator", "other", inset, y, contentW, 4, {
        ...base,
        font_size_pt: 7,
        color: d.muted,
        text_align: "center",
        custom_content: d.separator,
      })
    );
    y += 5;
  }

  // ── Student / payment info ──
  type InfoItem = [VoucherDesignElement["element_type"], string, VoucherDesignElement["category"]];
  const info: InfoItem[] = isReceipt
    ? [
        ["receipt_number", "Receipt Number", "other"],
        ["payment_date", "Payment Date", "other"],
        ["student_name", "Student Name", "student"],
        ["student_id", "Student ID", "student"],
        ["parent_name", "Father Name", "student"],
        ["class", "Class", "student"],
        ["payment_method", "Payment Method", "other"],
        ["billing_month", "Fee Month", "other"],
      ]
    : [
        ["student_name", "Student Name", "student"],
        ["student_id", "Student ID", "student"],
        ["parent_name", "Father Name", "student"],
        ["class", "Class", "student"],
        ["section", "Section", "student"],
        ["roll_number", "Roll Number", "student"],
        ["billing_month", "Fee Month", "other"],
      ];
  const visibleInfo =
    preset.id === "minimal"
      ? info.filter(([t]) =>
          isReceipt
            ? ["student_name", "receipt_number", "payment_date", "payment_method"].includes(t)
            : ["student_name", "class", "billing_month"].includes(t)
        )
      : preset.id === "compact-thermal" || preset.id === "bank-challan"
        ? info.filter(([t]) => t !== "section")
        : info;

  const rowH = d.density === "compact" ? 5.5 : 6.5;
  const infoTop = y;
  if (d.infoColumns === 2) {
    const colW = (contentW - 4) / 2;
    visibleInfo.forEach(([t, label, cat], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      out.push(
        el(t, label, cat, inset + col * (colW + 4), y + row * rowH, colW, rowH, {
          ...base,
          font_weight: t === "student_name" ? "bold" : "normal",
        })
      );
    });
    y += Math.ceil(visibleInfo.length / 2) * rowH;
  } else {
    visibleInfo.forEach(([t, label, cat], i) => {
      out.push(
        el(t, label, cat, inset, y + i * rowH, contentW, rowH, {
          ...base,
          font_weight: t === "student_name" ? "bold" : "normal",
        })
      );
    });
    y += visibleInfo.length * rowH;
  }
  if (d.infoBox) {
    // Background box behind the info rows (kept first via z-order fix below).
    const box = el("custom_text", "Student Info Box", "other", inset - 2, infoTop - 1.5, contentW + 4, y - infoTop + 3, {
      background_color: d.accentSoft,
      border_mode: "full",
      border_style: preset.id === "bank-challan" ? "dashed" : "solid",
      border_width_pt: 0.75,
      border_color: d.accent,
      border_radius_mm: 2,
      custom_content: " ", // blank: renderer falls back to label when empty
    });
    box.id = "el_info_box";
    box.z_index = 0;
    out.push(box);
  }
  y += 3;

  // ── Due date line (voucher only; resolved from real fee data) ──
  if (!isReceipt) {
    out.push(
      el("custom_text", "Due Date", "other", inset, y, contentW, 6.5, {
        ...base,
        font_weight: "bold",
        color: preset.id === "colour-accent" ? d.accent : d.ink,
        custom_content: "Due Date: {{due_date}}",
      })
    );
    // custom_text ids must be unique per element
    out[out.length - 1].id = "el_due_date";
    y += d.density === "compact" ? 7 : 8.5;
  }

  // ── Fee table ──
  const footerReserve = preset.footer_text ? 13 : 9; // notice + protected footer
  const extraH = preset.design.extraLines.length * 7;
  const totalH = isReceipt ? 18 : 12;
  const tableH = Math.max(16, H - footerReserve - extraH - totalH - y - 3);
  out.push(
    el("fee_table", isReceipt ? "Fee Allocations Table" : "Fee Table", "fee", inset, y, contentW, tableH, {
      ...base,
      border_mode: d.tableBorder === "none" ? "none" : "full",
      border_style: d.tableBorder === "dashed" ? "dashed" : "solid",
      border_width_pt: 0.75,
      border_color: d.accent,
      background_color: "#FFFFFF",
    })
  );
  y += tableH + 3;

  // ── Total / amount paid ──
  const totalStyle: VoucherElementStyle = {
    ...base,
    font_size_pt: d.baseFontPt + (contentW < 90 ? 1 : 2.5),
    font_weight: "bold",
    color: d.accent,
  };
  if (d.totalStyle === "filled") {
    totalStyle.background_color = d.accent;
    totalStyle.color = "#FFFFFF";
    totalStyle.border_radius_mm = 2;
  } else if (d.totalStyle === "outline") {
    totalStyle.background_color = d.accentSoft;
    totalStyle.border_mode = "full";
    totalStyle.border_style = "solid";
    totalStyle.border_width_pt = 1;
    totalStyle.border_color = d.accent;
    totalStyle.border_radius_mm = 2;
  }
  if (isReceipt) {
    out.push(el("amount_paid", "Amount Paid", "fee", inset, y, contentW, 8, totalStyle));
    out.push(
      el("remaining_balance", "Remaining Balance", "fee", inset, y + 8.5, contentW, 7, {
        ...base,
        font_weight: "bold",
      })
    );
    y += 17.5;
  } else {
    out.push(el("total_payable", "Total Payable", "fee", inset, y, contentW, 10, totalStyle));
    y += 12;
  }

  // ── Extra lines (signature / bank stamp) ──
  preset.design.extraLines.forEach((line, i) => {
    const e = el("custom_text", `Note ${i + 1}`, "other", inset, y + i * 7, contentW, 6.5, {
      ...base,
      font_size_pt: Math.max(7.5, d.baseFontPt - 0.5),
      color: d.muted,
      custom_content: line,
    });
    e.id = `el_extra_${i}`;
    out.push(e);
  });
  y += extraH;

  // ── Footer notice (above the protected QuantumAi footer) ──
  if (preset.footer_text) {
    out.push(
      el("footer", "Footer Notice", "other", inset, H - 13, contentW, 6, {
        ...base,
        font_size_pt: 7,
        color: d.muted,
        text_align: "center",
        custom_content: preset.footer_text,
      })
    );
  }

  return out;
}

/** Stable fingerprint of a design (elements + layout) for Active/Customized detection. */
export function hashDesign(elements: VoucherDesignElement[], layoutKey: string): string {
  const canonical = JSON.stringify({
    layoutKey,
    elements: [...elements]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((e) => [
        e.id, e.element_type, e.x, e.y, e.width, e.height, e.is_visible,
        e.style?.custom_content || "", e.style?.color || "",
        e.style?.background_color || "", e.style?.font_size_pt || 0,
      ]),
  });
  let h = 5381;
  for (let i = 0; i < canonical.length; i++) {
    h = ((h << 5) + h + canonical.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

export function layoutKeyOf(t: Partial<VoucherTemplate>): string {
  return [
    t.paper_size, t.orientation, t.voucher_width_mm, t.voucher_height_mm,
    t.vouchers_per_page, t.margin_top_mm, t.margin_left_mm,
  ].join("|");
}

export interface PresetState {
  preset: VoucherPreset | null;
  /** True when the saved design still matches the applied preset exactly. */
  isPristine: boolean;
}

export function detectPresetState(
  template: VoucherTemplate | null,
  elements: VoucherDesignElement[]
): PresetState {
  const styling = (template?.styling_config || {}) as Record<string, any>;
  const preset = getVoucherPreset(styling.preset_id);
  if (!preset || !template) return { preset: null, isPristine: false };
  const stored = styling.preset_design_hash;
  if (!stored) return { preset, isPristine: false };
  return { preset, isPristine: hashDesign(elements, layoutKeyOf(template)) === stored };
}

/**
 * Merge a preset into the school's existing active template record.
 * Identity fields (id, school_identifier, template_type, name, active /
 * default flags) are preserved — only design/layout fields change, so
 * admin, licence state and all fee data are untouched.
 * `elements` must already include the protected footer.
 */
export function applyPresetToTemplate(
  preset: VoucherPreset,
  current: VoucherTemplate,
  type: PresetTemplateType,
  elements: VoucherDesignElement[]
): VoucherTemplate {
  const fields_config: FieldConfigItem[] = (current.fields_config || []).map((f) => {
    const hint = preset.hiddenFieldHints.some((h) =>
      f.field_id.toLowerCase().includes(h)
    );
    return hint ? { ...f, is_visible: false } : { ...f, is_visible: true };
  });

  const merged: VoucherTemplate = {
    ...current,
    ...preset.layout,
    header_text: type === "PAYMENT_RECEIPT" ? "PAYMENT RECEIPT" : preset.header_text,
    footer_text: preset.footer_text,
    custom_notes: preset.custom_notes,
    fields_config,
    styling_config: {
      ...(current.styling_config || {}),
      ...preset.styling,
      preset_id: preset.id,
      preset_name: preset.name.en,
      canvas_elements: elements,
    },
  };
  (merged.styling_config as Record<string, any>).preset_design_hash = hashDesign(
    elements,
    layoutKeyOf(merged)
  );
  return merged;
}

/** Structural validation used by tests and as a safety net before applying. */
export function validatePresetDesign(
  preset: VoucherPreset,
  type: PresetTemplateType,
  elements: VoucherDesignElement[]
): string[] {
  const problems: string[] = [];
  const W = preset.layout.voucher_width_mm;
  const H = preset.layout.voucher_height_mm;
  const ids = new Set<string>();
  for (const e of elements) {
    if (ids.has(e.id)) problems.push(`duplicate element id ${e.id}`);
    ids.add(e.id);
    if (e.x < 0 || e.y < 0 || e.x + e.width > W + 0.01 || e.y + e.height > H + 0.01) {
      problems.push(`${e.id} out of bounds (${e.x},${e.y} ${e.width}x${e.height} in ${W}x${H})`);
    }
    if (e.width <= 0 || e.height <= 0) problems.push(`${e.id} has non-positive size`);
  }
  const required =
    type === "PAYMENT_RECEIPT"
      ? ["school_name", "student_name", "fee_table", "amount_paid", "payment_date"]
      : ["school_name", "student_name", "fee_table", "total_payable", "billing_month"];
  for (const t of required) {
    if (!elements.some((e) => e.element_type === t && e.is_visible)) {
      problems.push(`missing required ${t}`);
    }
  }
  if (type === "FEE_VOUCHER") {
    const due = elements.find((e) => e.id === "el_due_date");
    if (!due || !(due.style?.custom_content || "").includes("{{due_date}}")) {
      problems.push("due date must use {{due_date}} variable, not a baked date");
    }
  }
  // No baked money amounts in static text.
  for (const e of elements) {
    const c = e.style?.custom_content || "";
    if (/Rs\.?\s*[\d,]{3,}/.test(c)) problems.push(`${e.id} bakes an amount: ${c}`);
  }
  return problems;
}
