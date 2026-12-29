/**
 * Voucher Customization Template Types
 */

export interface FieldConfigItem {
  field_id: string;
  label: string;
  is_visible: boolean;
  display_order: number;
  category: "student" | "fee" | "school" | "general";
}

export interface StylingConfig {
  font_family: string;
  font_size_base: number;
  title_font_size: number;
  header_font_size: number;
  table_font_size: number;
  primary_color: string;
  accent_color: string;
  border_style: string;
  border_width_pt: number;
  border_color: string;
  show_student_box: boolean;
  show_signature_section: boolean;
  show_footer_notice: boolean;
  canvas_elements?: VoucherDesignElement[];
}

export type VoucherElementType =
  | "school_logo"
  | "school_name"
  | "school_address"
  | "school_phone"
  | "student_name"
  | "parent_name"
  | "class"
  | "section"
  | "student_id"
  | "roll_number"
  | "fee_table"
  | "concession"
  | "late_penalty"
  | "previous_due"
  | "total_payable"
  | "voucher_title"
  | "receipt_title"
  | "receipt_number"
  | "payment_date"
  | "payment_time"
  | "payment_method"
  | "amount_paid"
  | "previous_balance"
  | "remaining_balance"
  | "fee_heads"
  | "billing_month"
  | "footer"
  | "custom_text"
  | "table"
  | "quantumai_footer";

export interface TableCellConfig {
  id: string;
  content: string;
  colSpan?: number;
  rowSpan?: number;
  is_header?: boolean;
  is_repeating_fee_row?: boolean;
  style?: {
    font_family?: string;
    font_size_pt?: number;
    font_weight?: "normal" | "bold";
    is_italic?: boolean;
    is_underline?: boolean;
    text_align?: "left" | "center" | "right";
    vertical_align?: "top" | "middle" | "bottom";
    color?: string;
    background_color?: string;
  };
}

export interface TableConfig {
  rows_count: number;
  cols_count: number;
  has_header_row?: boolean;
  header_background_color?: string;
  header_text_color?: string;
  header_font_weight?: "normal" | "bold";
  border_mode?: "all" | "outer" | "inner" | "none";
  border_style?: "solid" | "dashed" | "dotted";
  border_width_pt?: number;
  border_color?: string;
  cell_padding_mm?: number;
  column_widths_pct?: number[];
  row_heights_mm?: number[];
  cells: TableCellConfig[][];
}

export interface VoucherElementStyle {
  font_family?: string;
  font_size_pt?: number;
  font_weight?: "normal" | "bold";
  is_italic?: boolean;
  is_underline?: boolean;
  text_align?: "left" | "center" | "right";
  color?: string;
  background_color?: string;
  border_mode?: "none" | "full" | "custom" | "all" | "outer" | "inner";
  border_style?: "solid" | "dashed" | "dotted";
  border_width_pt?: number;
  border_color?: string;
  border_radius_mm?: number;
  border_top?: boolean;
  border_right?: boolean;
  border_bottom?: boolean;
  border_left?: boolean;
  padding_top_mm?: number;
  padding_right_mm?: number;
  padding_bottom_mm?: number;
  padding_left_mm?: number;
  custom_content?: string;
  table_config?: TableConfig;
}


export interface VoucherDesignElement {
  id: string;
  element_type: VoucherElementType;
  label: string;
  category: "school" | "student" | "fee" | "other";
  x: number; // in mm from left of voucher
  y: number; // in mm from top of voucher
  width: number; // in mm
  height: number; // in mm
  is_visible: boolean;
  is_locked: boolean;
  is_protected?: boolean; // Protected system element (e.g. QuantumAi Company Footer)
  z_index: number;
  group_id?: string;
  style?: VoucherElementStyle;
}

export interface LayoutFitRequest {
  paper_size: "A4" | "A5" | "Letter" | "Legal" | "Custom";
  orientation: "portrait" | "landscape";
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
}

export interface LayoutFitResponse {
  fits: boolean;
  paper_width_mm: number;
  paper_height_mm: number;
  printable_width_mm: number;
  printable_height_mm: number;
  required_width_mm: number;
  required_height_mm: number;
  suggested_columns: number;
  suggested_rows: number;
  max_possible_vouchers: number;
  warnings: string[];
}

export interface VoucherTemplate {
  id: number;
  name: string;
  template_type?: "FEE_VOUCHER" | "PAYMENT_RECEIPT" | string;
  is_default: boolean;
  is_active: boolean;
  school_identifier: string;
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
  styling_config: StylingConfig | Record<string, any>;
  fields_config: FieldConfigItem[];
  header_text?: string | null;
  footer_text?: string | null;
  custom_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VoucherTemplateCreatePayload {
  name: string;
  template_type?: "FEE_VOUCHER" | "PAYMENT_RECEIPT" | string;
  is_default?: boolean;
  is_active?: boolean;
  school_identifier?: string;
  paper_size?: string;
  orientation?: string;
  custom_paper_width_mm?: number | null;
  custom_paper_height_mm?: number | null;
  margin_top_mm?: number;
  margin_bottom_mm?: number;
  margin_left_mm?: number;
  margin_right_mm?: number;
  voucher_width_mm?: number;
  voucher_height_mm?: number;
  gap_horizontal_mm?: number;
  gap_vertical_mm?: number;
  vouchers_per_page?: number;
  styling_config?: Partial<StylingConfig> | Record<string, any>;
  fields_config?: FieldConfigItem[];
  header_text?: string | null;
  footer_text?: string | null;
  custom_notes?: string | null;
}

export interface VoucherTemplateUpdatePayload {
  name?: string;
  template_type?: "FEE_VOUCHER" | "PAYMENT_RECEIPT" | string;
  is_default?: boolean;
  is_active?: boolean;
  school_identifier?: string;
  paper_size?: string;
  orientation?: string;
  custom_paper_width_mm?: number | null;
  custom_paper_height_mm?: number | null;
  margin_top_mm?: number;
  margin_bottom_mm?: number;
  margin_left_mm?: number;
  margin_right_mm?: number;
  voucher_width_mm?: number;
  voucher_height_mm?: number;
  gap_horizontal_mm?: number;
  gap_vertical_mm?: number;
  vouchers_per_page?: number;
  styling_config?: Partial<StylingConfig> | Record<string, any>;
  fields_config?: FieldConfigItem[];
  header_text?: string | null;
  footer_text?: string | null;
  custom_notes?: string | null;
}

export interface VoucherTemplateListResponse {
  items: VoucherTemplate[];
  total: number;
}

export interface CustomVoucherPDFRequest {
  template_id?: number | null;
  student_id?: number | null;
  student_ids?: number[] | null;
  class_name?: string | null;
  section?: string | null;
  billing_month?: string | null;
  is_sample_preview?: boolean;
  lang?: "en" | "ur";
  template_override?: Partial<VoucherTemplateUpdatePayload> | Record<string, any> | null;
}

export interface CustomVoucherPDFResponse {
  success: boolean;
  file_id: string;
  filename: string;
  download_url: string;
  pages_count: number;
  vouchers_per_page: number;
  total_vouchers: number;
  paper_size: string;
  orientation: string;
}

