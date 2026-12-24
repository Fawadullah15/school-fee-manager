export interface ReportSummaryMetrics {
  total_collected: number;
  formatted_total_collected: string;
  total_payments_count: number;
  average_payment: number;
  formatted_average_payment: string;
  total_fees_generated: number;
  formatted_total_fees_generated: string;
  total_outstanding: number;
  formatted_total_outstanding: string;
  collection_rate_percentage: number;
  period_label: string;
  date_from: string;
  date_to: string;
}

export interface DailyCollectionItem {
  date: string;
  formatted_date: string;
  payments_count: number;
  total_collected: number;
  formatted_total_collected: string;
}

export interface MonthlyCollectionItem {
  year: number;
  month: number;
  period_label: string;
  payments_count: number;
  total_collected: number;
  formatted_total_collected: string;
}

export interface ClassCollectionItem {
  class_name: string;
  student_count: number;
  payments_count: number;
  total_generated: number;
  total_collected: number;
  total_outstanding: number;
  collection_rate: number;
  formatted_total_generated: string;
  formatted_total_collected: string;
  formatted_total_outstanding: string;
}

export interface PaymentMethodSummaryItem {
  method: string;
  payments_count: number;
  total_amount: number;
  formatted_total_amount: string;
  percentage: number;
}

export interface FeeStatusSummaryItem {
  status: string;
  voucher_count: number;
  total_due_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  formatted_total_due: string;
  formatted_paid_amount: string;
  formatted_outstanding: string;
  percentage: number;
}

export interface FeeHeadDistributionItem {
  head_name: string;
  fee_type: string;
  total_billed: number;
  total_concessions: number;
  net_billed: number;
  estimated_collected: number;
  formatted_total_billed: string;
  formatted_total_concessions: string;
  formatted_net_billed: string;
  formatted_estimated_collected: string;
}

export interface FinancialReportsResponse {
  metrics: ReportSummaryMetrics;
  daily_collections: DailyCollectionItem[];
  monthly_collections: MonthlyCollectionItem[];
  class_collections: ClassCollectionItem[];
  payment_methods: PaymentMethodSummaryItem[];
  fee_statuses: FeeStatusSummaryItem[];
  fee_heads: FeeHeadDistributionItem[];
  is_reconciled: boolean;
  reconciliation_message: string;
}

export interface StudentPaymentHistoryItem {
  payment_id: number;
  receipt_number: string;
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  payment_date: string;
  amount: number;
  formatted_amount: string;
  payment_method: string;
  reference_number?: string | null;
  notes?: string | null;
  is_reversed: boolean;
  reversed_at?: string | null;
}

export interface StudentPaymentHistoryResponse {
  items: StudentPaymentHistoryItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  total_amount: number;
  formatted_total_amount: string;
}

export interface FinancialReportFilterParams {
  preset?: "today" | "this_week" | "this_month" | "last_month" | "this_year" | "custom" | string;
  date_from?: string;
  date_to?: string;
  class_name?: string;
}

export interface StudentPaymentHistoryFilterParams {
  search?: string;
  student_id?: number;
  class_name?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}
