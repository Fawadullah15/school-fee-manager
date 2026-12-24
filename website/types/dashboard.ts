export interface MetricCardData {
  label: string;
  value: number;
  formatted_value: string;
  period_label?: string;
  trend_label?: string;
}

export interface FeeStatusBreakdownData {
  paid_amount: number;
  paid_percentage: number;
  paid_count: number;
  partial_amount: number;
  partial_percentage: number;
  partial_count: number;
  unpaid_amount: number;
  unpaid_percentage: number;
  unpaid_count: number;
  total_billed_amount: number;
  formatted_total_billed: string;
}

export interface RecentPaymentItemData {
  id: string;
  student_name: string;
  admission_no: string;
  student_class?: string;
  date: string;
  formatted_date: string;
  amount: number;
  formatted_amount: string;
  payment_method: string;
  status: string;
}

export interface DashboardSummaryData {
  period: string;
  period_display_name: string;
  // 8 Summary Cards
  total_students: MetricCardData;
  expected_fees: MetricCardData;
  collected: MetricCardData;
  remaining: MetricCardData;
  penalties: MetricCardData;
  concessions: MetricCardData;
  expenses: MetricCardData;
  net_revenue: MetricCardData;
  // Backward compatibility
  total_collected?: MetricCardData;
  outstanding_dues?: MetricCardData;
  today_collection?: MetricCardData;

  fee_status: FeeStatusBreakdownData;
  recent_payments: RecentPaymentItemData[];
  is_empty_state: boolean;
  is_demo_mode: boolean;
}

export type PeriodFilter = "this_month" | "last_month" | "this_year" | "all_time" | "today" | "this_week";


export interface FeeCollectionDashboardMetrics {
  billing_year: number;
  billing_month: number;
  billing_period: string;
  class_name: string;
  section: string;

  // Financial Summary
  expected_fees: number;
  formatted_expected_fees: string;
  collected: number;
  formatted_collected: string;
  remaining: number;
  formatted_remaining: string;
  penalties: number;
  formatted_penalties: string;
  concessions: number;
  formatted_concessions: string;
  expenses: number;
  formatted_expenses: string;
  net_revenue: number;
  formatted_net_revenue: string;

  // Student Payment Status
  total_students: number;
  paid_students: number;
  partially_paid_students: number;
  unpaid_students: number;
  no_fee_students: number;
  total_vouchers: number;
}

export interface FeeCollectionDrilldownItem {
  id: number;
  student_id?: number;
  student_name?: string;
  student_id_code?: string;
  father_name?: string;
  class_name?: string;
  section?: string;
  total_fee?: number;
  formatted_total_fee?: string;
  paid_amount?: number;
  formatted_paid_amount?: string;
  remaining_balance?: number;
  formatted_remaining_balance?: string;
  penalty?: number;
  formatted_penalty?: string;
  concession?: number;
  formatted_concession?: string;
  status?: string;
  payment_date?: string;
  receipt_number?: string;
  payment_method?: string;
  // For expenses
  expense_title?: string;
  expense_category?: string;
  expense_date?: string;
  expense_amount?: number;
  formatted_expense_amount?: string;
  expense_description?: string;
}

export interface FeeCollectionDrilldownResponse {
  drilldown_type: string;
  title: string;
  total_count: number;
  total_amount: number;
  formatted_total_amount: string;
  items: FeeCollectionDrilldownItem[];
}

export interface SearchParentChildItem {
  id: number;
  student_id: string;
  full_name: string;
  class_name: string;
  section?: string | null;
  status: string;
}

export interface SearchParentResult {
  father_name: string;
  guardian_phone?: string | null;
  children_count: number;
  children: SearchParentChildItem[];
}

export interface SearchStudentResult {
  id: number;
  student_id: string;
  full_name: string;
  first_name: string;
  last_name?: string | null;
  father_name?: string | null;
  guardian_phone?: string | null;
  class_name: string;
  section?: string | null;
  status: string;
  monthly_fee: number;
  formatted_monthly_fee: string;
  current_balance: number;
  formatted_current_balance: string;
  fee_status: string;
  last_payment_id?: number | null;
  last_payment_receipt?: string | null;
  last_payment_amount?: number | null;
  formatted_last_payment_amount?: string | null;
  last_payment_date?: string | null;
}

export interface SearchClassResult {
  id?: number | null;
  name: string;
  sections: string[];
  student_count: number;
  active_student_count: number;
  total_billed: number;
  formatted_total_billed: string;
  total_collected: number;
  formatted_total_collected: string;
  total_outstanding: number;
  formatted_total_outstanding: string;
}

export interface SearchPaymentResult {
  id: number;
  receipt_number: string;
  student_id: number;
  student_name: string;
  student_id_code: string;
  class_name: string;
  amount: number;
  formatted_amount: string;
  payment_date: string;
  formatted_payment_date: string;
  payment_method: string;
  reference_number?: string | null;
  notes?: string | null;
  is_reversed: boolean;
  billing_periods: string[];
}

export interface SearchFeeResult {
  id: number;
  student_id: number;
  student_name: string;
  student_id_code: string;
  class_name: string;
  billing_period: string;
  billing_month: number;
  billing_year: number;
  current_amount: number;
  formatted_current_amount: string;
  previous_arrears: number;
  formatted_previous_arrears: string;
  late_fee: number;
  formatted_late_fee: string;
  concession_amount: number;
  formatted_concession_amount: string;
  total_due: number;
  formatted_total_due: string;
  paid_amount: number;
  formatted_paid_amount: string;
  remaining_balance: number;
  formatted_remaining_balance: string;
  status: string;
  due_date?: string | null;
}

export interface SearchExpenseResult {
  id: number;
  title: string;
  category_name: string;
  amount: number;
  formatted_amount: string;
  expense_date: string;
  formatted_date: string;
  payment_method: string;
  vendor?: string | null;
  description?: string | null;
}

export interface GlobalSearchResponse {
  query: string;
  total_results: number;
  students: SearchStudentResult[];
  classes: SearchClassResult[];
  payments: SearchPaymentResult[];
  fees: SearchFeeResult[];
  expenses: SearchExpenseResult[];
  parents: SearchParentResult[];
}


