export interface WhatsAppSettings {
  is_enabled: boolean;
  school_whatsapp_number?: string | null;
  fee_reminder_template: string;
}

export interface WhatsAppSettingsUpdate {
  is_enabled?: boolean;
  school_whatsapp_number?: string | null;
  fee_reminder_template?: string;
}

export interface WhatsAppReminderPreviewRequest {
  student_id: number;
  billing_month?: string;
  custom_template?: string;
}

export interface WhatsAppReminderResponse {
  success: boolean;
  student_id: number;
  student_name: string;
  guardian_name: string;
  class_name: string;
  raw_phone: string;
  normalized_phone: string;
  billing_month: string;
  total_fee: number;
  paid_amount: number;
  remaining_amount: number;
  formatted_message: string;
  whatsapp_url: string;
}
