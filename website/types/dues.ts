export interface AgingBracketItem {
  bracket_key: "current" | "1_30" | "31_60" | "61_90" | "90_plus" | string;
  bracket_label: string;
  amount: number;
  formatted_amount: string;
  student_count: number;
  percentage: number;
}

export interface DuesSummaryData {
  total_outstanding: number;
  formatted_total_outstanding: string;
  students_with_dues_count: number;
  current_period_outstanding: number;
  formatted_current_period_outstanding: string;
  previous_period_arrears: number;
  formatted_previous_period_arrears: string;
  oldest_overdue_days: number;
  aging_breakdown: AgingBracketItem[];
  is_reconciled: boolean;
  reconciliation_message: string;
}

export interface StudentDuesItem {
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  guardian_phone: string;
  status: string;
  total_charges: number;
  total_paid: number;
  outstanding_balance: number;
  formatted_total_charges: string;
  formatted_total_paid: string;
  formatted_total_outstanding: string;
  oldest_due_date?: string | null;
  oldest_billing_period?: string | null;
  age_in_days: number;
  aging_bracket: string;
}

export interface StudentDuesListResponse {
  items: StudentDuesItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DuesFilterParams {
  search?: string;
  class_name?: string;
  aging_bracket?: string;
  status?: string;
  sort_by?: "highest_outstanding" | "lowest_outstanding" | "oldest_due" | "name" | string;
  page?: number;
  page_size?: number;
}

export interface ClassDuesSummaryItem {
  class_name: string;
  total_students: number;
  students_with_dues: number;
  total_billed: number;
  total_paid: number;
  total_outstanding: number;
  formatted_total_billed: string;
  formatted_total_paid: string;
  formatted_total_outstanding: string;
  current_amount: number;
  overdue_amount: number;
  formatted_current_amount: string;
  formatted_overdue_amount: string;
}

export interface ClassDuesSummaryResponse {
  items: ClassDuesSummaryItem[];
  total_classes: number;
  overall_outstanding: number;
  formatted_overall_outstanding: string;
}

export interface StudentVoucherDuesDetailItem {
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
  formatted_current_amount: string;
  formatted_previous_arrears: string;
  formatted_total_due: string;
  formatted_paid_amount: string;
  formatted_outstanding: string;
  age_in_days: number;
  aging_bracket: string;
  status: string;
}

export interface StudentDuesDetailData {
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  guardian_phone: string;
  status: string;
  total_billed: number;
  total_paid: number;
  total_outstanding: number;
  formatted_total_billed: string;
  formatted_total_paid: string;
  formatted_total_outstanding: string;
  vouchers: StudentVoucherDuesDetailItem[];
}
