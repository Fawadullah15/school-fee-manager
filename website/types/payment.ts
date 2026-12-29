export type PaymentMethod = "Cash" | "Bank" | "Easypaisa" | "Other";

export interface PaymentAllocationCreate {
  monthly_fee_id: number;
  amount: number;
}

export interface PaymentAllocation {
  id: number;
  monthly_fee_id: number;
  billing_period: string;
  allocated_amount: number;
  formatted_allocated_amount: string;
}

export interface PaymentCreate {
  student_id: number;
  amount: number;
  payment_method?: PaymentMethod | string;
  payment_date: string;
  reference_number?: string;
  notes?: string;
  allocations?: PaymentAllocationCreate[];
}

export interface PaymentUpdate {
  payment_method?: PaymentMethod | string;
  reference_number?: string;
  notes?: string;
}

export interface Payment {
  id: number;
  receipt_number: string;
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  payment_date: string;
  amount: number;
  formatted_amount: string;
  payment_method: PaymentMethod | string;
  reference_number?: string | null;
  notes?: string | null;
  is_reversed: boolean;
  reversed_at?: string | null;
  reversal_reason?: string | null;
  allocations: PaymentAllocation[];
  created_at: string;
  updated_at: string;
}

export interface PaymentListResponse {
  items: Payment[];
  total: number;
  total_collected?: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface PaymentFilterParams {
  student_id?: number;
  class_name?: string;
  payment_method?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
  is_reversed?: boolean;
  page?: number;
  page_size?: number;
}


export interface StudentOutstandingFee {
  monthly_fee_id: number;
  billing_year: number;
  billing_month: number;
  billing_period: string;
  due_date?: string | null;
  current_amount: number;
  previous_arrears: number;
  total_due: number;
  paid_amount: number;
  outstanding_amount: number;
  formatted_total_due: string;
  formatted_paid_amount: string;
  formatted_outstanding: string;
  status: string;
}

export interface StudentOutstandingSummary {
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  guardian_phone: string;
  total_outstanding: number;
  formatted_total_outstanding: string;
  unpaid_vouchers: StudentOutstandingFee[];
}

export interface StudentLedgerEntry {
  date: string;
  description: string;
  reference: string;
  debit?: number | null;
  credit?: number | null;
  formatted_debit: string;
  formatted_credit: string;
  running_balance: number;
  formatted_balance: string;
  is_reversed: boolean;
  voucher_id?: number | null;
  payment_id?: number | null;
}

export interface StudentLedger {
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  total_billed: number;
  total_paid: number;
  current_balance: number;
  formatted_total_billed: string;
  formatted_total_paid: string;
  formatted_current_balance: string;
  entries: StudentLedgerEntry[];
}

export interface ReceiptAllocationItem {
  monthly_fee_id: number;
  billing_period: string;
  current_amount: number;
  previous_arrears: number;
  total_due: number;
  allocated_amount: number;
  voucher_remaining_balance: number;
  formatted_current_amount: string;
  formatted_previous_arrears: string;
  formatted_total_due: string;
  formatted_allocated_amount: string;
  formatted_voucher_remaining_balance: string;
  voucher_status: string;
}

export interface PaymentReceiptData {
  school_name: string;
  school_address: string;
  school_phone: string;
  school_email?: string | null;
  school_website?: string | null;
  logo_data_url?: string | null;
  receipt_footer: string;
  thermal_width: "80mm" | "58mm" | string;

  payment_id: number;
  receipt_number: string;
  payment_date: string;
  payment_method: string;
  reference_number?: string | null;
  notes?: string | null;
  is_reversed: boolean;

  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  section?: string;
  roll_number?: string | null;
  guardian_phone: string;

  amount_paid: number;
  formatted_amount_paid: string;
  previous_balance?: number;
  formatted_previous_balance?: string;
  payment_time?: string | null;
  fee_month?: string | null;
  allocations: ReceiptAllocationItem[];
  student_total_outstanding_remaining: number;
  formatted_total_outstanding_remaining: string;
}

export interface BulkReceiptsRequest {
  payment_ids?: number[];
  student_ids?: number[];
  class_name?: string;
  section?: string;
  date_from?: string;
  date_to?: string;
  preset?: string;
  lang?: "en" | "ur";
  search?: string;
  sort_by?: string;
}

export interface BulkPaymentReceiptsResponse {
  total_receipts: number;
  total_amount_collected: number;
  formatted_total_amount: string;
  selected_students_count?: number | null;
  students_with_payments_count: number;
  students_without_payments_count: number;
  receipts: PaymentReceiptData[];
}

export interface BulkReceiptPDFResponse {
  file_id: string;
  file_name: string;
  total_receipts: number;
  download_url: string;
}

export interface ReceiptSettings {
  school_name: string;
  school_address: string;
  school_phone: string;
  school_email?: string | null;
  school_website?: string | null;
  logo_data_url?: string | null;
  receipt_footer: string;
  thermal_width: "80mm" | "58mm";
}

export interface ReceiptSettingsUpdate {
  school_name?: string;
  school_address?: string;
  school_phone?: string;
  school_email?: string | null;
  school_website?: string | null;
  logo_data_url?: string | null;
  receipt_footer?: string;
  thermal_width?: string;
}

// ==========================================
// Student Financial History Interfaces
// ==========================================

export interface StudentFinancialHeaderInfo {
  id: number;
  student_id: string;
  full_name: string;
  father_name: string;
  class_name: string;
  section?: string | null;
  guardian_phone?: string | null;
  status: string;
}

export interface StudentFeeHeadItem {
  head_name: string;
  fee_type: string;
  amount: number;
  concession_amount: number;
  final_amount: number;
  formatted_amount: string;
  formatted_concession: string;
  formatted_final_amount: string;
}

export interface StudentFeePaymentAllocationItem {
  payment_id: number;
  receipt_number: string;
  allocated_amount: number;
  formatted_allocated_amount: string;
  total_payment_amount: number;
  formatted_total_payment_amount: string;
  payment_date: string;
  payment_method: string;
  reference_number?: string | null;
  notes?: string | null;
  is_reversed: boolean;
}

export interface StudentMonthlyFeeHistoryItem {
  monthly_fee_id: number;
  billing_year: number;
  billing_month: number;
  billing_period: string;
  class_name: string;
  due_date?: string | null;
  current_amount: number;
  previous_arrears: number;
  late_fee: number;
  is_penalty_waived: boolean;
  waived_late_fee: number;
  penalty_waived_reason?: string | null;
  concession_amount: number;
  total_due: number;
  paid_amount: number;
  remaining_balance: number;
  status: string;
  formatted_current_amount: string;
  formatted_previous_arrears: string;
  formatted_late_fee: string;
  formatted_concession_amount: string;
  formatted_total_due: string;
  formatted_paid_amount: string;
  formatted_remaining_balance: string;
  fee_heads: StudentFeeHeadItem[];
  payments: StudentFeePaymentAllocationItem[];
}

export interface StudentFinancialSummary {
  total_fees_billed: number;
  total_amount_paid: number;
  current_outstanding_balance: number;
  total_penalties: number;
  total_concessions: number;
  total_vouchers_count: number;
  unpaid_vouchers_count: number;
  paid_vouchers_count: number;
  formatted_total_fees_billed: string;
  formatted_total_amount_paid: string;
  formatted_current_balance: string;
  formatted_total_penalties: string;
  formatted_total_concessions: string;
}

export interface StudentFinancialHistoryResponse {
  student: StudentFinancialHeaderInfo;
  summary: StudentFinancialSummary;
  monthly_records: StudentMonthlyFeeHistoryItem[];
  all_payments: Payment[];
  ledger_entries: StudentLedgerEntry[];
}

