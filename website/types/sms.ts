export interface SMSSettings {
  is_enabled: boolean;
  hardware_type: string;
  com_port: string;
  baud_rate: number;
  country_code: string;
  auto_payment_ack: boolean;
  auto_fee_reminder: boolean;
  auto_overdue_alert: boolean;
  max_retries: number;
}

export interface SMSSettingsUpdate {
  is_enabled?: boolean;
  hardware_type?: string;
  com_port?: string;
  baud_rate?: number;
  country_code?: string;
  auto_payment_ack?: boolean;
  auto_fee_reminder?: boolean;
  auto_overdue_alert?: boolean;
  max_retries?: number;
}

export interface SMSHardwareStatus {
  is_connected: boolean;
  hardware_type: string;
  port: string;
  baud_rate: number;
  modem_model?: string | null;
  manufacturer?: string | null;
  sim_detected: boolean;
  signal_strength_bars: number;
  signal_quality_label: string;
  network_operator?: string | null;
  network_status: string;
  available_ports: string[];
  error_message?: string | null;
}

export interface SMSMessage {
  id: number;
  recipient: string;
  message: string;
  status: "Pending" | "Sending" | "Sent" | "Failed" | "Cancelled";
  message_type: string;
  related_entity_type?: string | null;
  related_entity_id?: number | null;
  attempt_count: number;
  max_retries: number;
  last_error?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SMSMessageListResponse {
  items: SMSMessage[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  pending_count: number;
  sent_count: number;
  failed_count: number;
}

export interface SMSTemplate {
  id: number;
  name: string;
  template_type: string;
  body_template: string;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SMSTemplateUpdate {
  name?: string;
  body_template?: string;
  description?: string;
  is_active?: boolean;
}

export interface TemplatePreviewResponse {
  rendered_text: string;
  character_count: number;
  sms_segments: number;
}

export interface SMSTestRequest {
  recipient: string;
  message?: string;
}

export interface SMSTestResponse {
  success: boolean;
  message: string;
  details?: Record<string, any> | null;
}

export interface SMSBulkDispatchItem {
  recipient: string;
  message: string;
  message_type?: string;
  related_entity_type?: string;
  related_entity_id?: number;
  idempotency_key?: string;
}

export interface SMSBulkDispatchRequest {
  messages: SMSBulkDispatchItem[];
}

export interface SMSBulkDispatchResponse {
  queued_count: number;
  skipped_count: number;
  message: string;
}
