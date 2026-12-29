/**
 * Voucher PDF Interfaces
 */

export interface VoucherGenerateRequest {
  student_id: number;
  billing_month?: string;
  lang?: "en" | "ur";
}

export interface VoucherGenerateResponse {
  success: boolean;
  voucher_id: string;
  voucher_number: string;
  filename: string;
  student_id: number;
  student_name: string;
  student_id_code: string;
  guardian_name: string;
  guardian_phone?: string | null;
  class_name: string;
  billing_month: string;
  monthly_fee: number;
  late_penalty: number;
  previous_due: number;
  is_penalty_waived: boolean;
  waived_late_fee: number;
  total_fee: number;
  paid_amount: number;
  remaining_amount: number;
  currency_symbol: string;
  file_size_bytes: number;
  created_at: string;
}
