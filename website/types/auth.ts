export type UserRole = "Admin" | "Administrator" | "Administration" | "Cashier" | "Viewer";


export interface User {
  id: number;
  name: string;
  username: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
  /** Backend may require a PIN change before entering the app. */
  must_change_pin?: boolean;
  /** Platform owner flag from the server; school users never have it. */
  is_super_admin?: boolean;
  school_id?: number | null;
}

export interface UserCreatePayload {
  name: string;
  username: string;
  pin: string;
  role: UserRole;
}

export interface UserUpdatePayload {
  name?: string;
  role?: UserRole;
  is_active?: boolean;
}

export interface DemoRegisterResponse extends AuthTokenResponse {
  is_demo?: boolean;
  demo_expires_at?: string | null;
  demo_days?: number;
  school_name?: string | null;
  school_slug?: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface SetupStatusResponse {
  is_initialized: boolean;
  total_users: number;
}

export interface SchoolProfile {
  school_name: string;
  short_name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  principal_name?: string | null;
  currency: string;
  country: string;
  timezone: string;
  receipt_header: string;
  receipt_footer: string;
  logo_data?: string | null;
  slug?: string | null;
  school_slug?: string | null;
  support_phone?: string | null;
  support_email?: string | null;
  support_whatsapp?: string | null;
}

export interface SchoolProfileUpdate {
  school_name?: string;
  short_name?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  principal_name?: string | null;
  currency?: string;
  country?: string;
  timezone?: string;
  receipt_header?: string;
  receipt_footer?: string;
  logo_data?: string | null;
}

export interface SecuritySettings {
  inactivity_timeout_minutes: number;
  max_failed_attempts: number;
  lockout_minutes: number;
}

export interface SecuritySettingsUpdate {
  inactivity_timeout_minutes?: number;
  max_failed_attempts?: number;
  lockout_minutes?: number;
}

export interface AuditLog {
  id: number;
  user_id?: number | null;
  username: string;
  action: string;
  module: string;
  details?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  student_id?: number | null;
  student_name?: string | null;
  class_name?: string | null;
  amount?: number | null;
  formatted_amount?: string | null;
  previous_value?: string | null;
  new_value?: string | null;
  metadata_json?: string | null;
  status: "SUCCESS" | "FAILED" | "WARNING" | string;
  ip_address?: string | null;
  created_at: string;
  formatted_created_at?: string | null;
}

export interface AuditLogListResponse {
  items: AuditLog[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  today_count: number;
}

