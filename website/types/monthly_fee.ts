export type FeeVoucherStatus = "Unpaid" | "Partially Paid" | "Paid" | "Cancelled";

export interface FeeGenerationExceptionItem {
  student_id: number;
  student_name: string;
  student_id_code: string;
  class_name: string;
  reason: string;
}

export interface LateFeeSettings {
  is_enabled: boolean;
  penalty_type: "Fixed" | "Percentage";
  penalty_value: number;
  frequency: "Monthly" | "One Time";
  apply_after_days: number;
}

export interface LateFeeSettingsUpdate {
  is_enabled?: boolean;
  penalty_type?: "Fixed" | "Percentage";
  penalty_value?: number;
  frequency?: "Monthly" | "One Time";
  apply_after_days?: number;
}

export interface WaivePenaltyRequest {
  reason?: string;
}

export interface WaivePenaltyResponse {
  success: boolean;
  monthly_fee_id: number;
  waived_amount: number;
  formatted_waived_amount: string;
  new_total_due: number;
  formatted_new_total_due: string;
  message: string;
}

export interface FeeGenerationStudentPreviewItem {
  student_id: number;
  student_id_code: string;
  student_name: string;
  father_name: string;
  class_name: string;
  section?: string;
  monthly_fee: number;
  previous_dues: number;
  penalty: number;
  concession: number;
  total: number;
  already_generated: boolean;
  status: string;
}

export interface FeeGenerationPreviewRequest {
  billing_year: number;
  billing_month: number;
  class_name?: string;
  section?: string;
  student_ids?: number[];
  due_date?: string;
}

export interface FeeGenerationPreviewResponse {
  billing_year: number;
  billing_month: number;
  billing_period: string;
  target_class: string;
  students_eligible: number;
  already_generated: number;
  to_generate: number;
  with_previous_dues?: number;
  with_penalty?: number;
  with_concession?: number;
  estimated_current_amount: number;
  formatted_estimated_current: string;
  estimated_arrears_amount: number;
  formatted_estimated_arrears: string;
  estimated_late_fee_amount?: number;
  formatted_estimated_late_fee?: string;
  estimated_total_due: number;
  formatted_estimated_total: string;
  student_items?: FeeGenerationStudentPreviewItem[];
  exceptions: FeeGenerationExceptionItem[];
}

export interface FeeGenerationRequest {
  billing_year: number;
  billing_month: number;
  class_name?: string;
  section?: string;
  student_ids?: number[];
  due_date?: string;
  remarks?: string;
}

export interface FeeGenerationSummaryResponse {
  batch_id: number;
  billing_year: number;
  billing_month: number;
  billing_period: string;
  target_class: string;
  students_eligible: number;
  fees_generated: number;
  already_existed: number;
  exceptions_count: number;
  total_current_amount: number;
  formatted_current_amount: string;
  total_arrears_amount: number;
  formatted_arrears_amount: string;
  total_late_fee_amount?: number;
  formatted_late_fee_amount?: string;
  total_due_amount: number;
  formatted_total_due: string;
  status: string;
  exceptions: FeeGenerationExceptionItem[];
  created_at: string;
}

export interface MonthlyFeeItem {
  id: number;
  fee_head_id: number;
  head_name: string;
  fee_type: string;
  amount: number;
  concession_amount: number;
  final_amount: number;
  formatted_amount: string;
  formatted_concession: string;
  formatted_final_amount: string;
}

export interface MonthlyFee {
  id: number;
  student_id: number;
  student_name: string;
  student_id_code: string;
  father_name: string;
  class_name: string;
  guardian_phone: string;
  billing_year: number;
  billing_month: number;
  billing_period: string;
  due_date?: string | null;
  current_amount: number;
  previous_arrears: number;
  late_fee: number;
  total_due: number;
  paid_amount: number;
  remaining_balance: number;
  formatted_current_amount: string;
  formatted_previous_arrears: string;
  formatted_late_fee: string;
  formatted_total_due: string;
  formatted_paid_amount: string;
  formatted_remaining_balance: string;
  is_penalty_waived: boolean;
  waived_late_fee: number;
  formatted_waived_late_fee: string;
  penalty_waived_reason?: string | null;
  penalty_waived_at?: string | null;
  status: FeeVoucherStatus;
  items: MonthlyFeeItem[];
  created_at: string;
  updated_at: string;
}

export interface MonthlyFeeListResponse {
  items: MonthlyFee[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  total_current_amount?: number;
  formatted_total_current?: string;
  total_arrears_amount?: number;
  formatted_total_arrears?: string;
  total_late_fee_amount?: number;
  formatted_total_late_fee?: string;
  total_due_amount?: number;
  formatted_total_due?: string;
}

export interface MonthlyFeeFilterParams {
  student_id?: number;
  class_name?: string;
  billing_year?: number;
  billing_month?: number;
  status?: string;
  search?: string;
  page?: number;
  page_size?: number;
}

export interface FeeGenerationBatch {
  id: number;
  billing_year: number;
  billing_month: number;
  billing_period: string;
  target_class: string;
  students_eligible: number;
  fees_generated: number;
  already_existed: number;
  exceptions_count: number;
  total_due_amount: number;
  formatted_total_due: string;
  status: string;
  created_at: string;
}
