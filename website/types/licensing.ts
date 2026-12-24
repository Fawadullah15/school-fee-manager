export interface LicenseStatus {
  is_licensed: boolean;
  status: string;
  status_label: string;
  license_id: string | null;
  license_key_masked: string | null;
  school_id?: string | null;
  branch_id?: string | null;
  product_identifier: string | null;
  plan: string | null;
  license_type?: string | null;
  is_demo?: boolean;
  is_lifetime?: boolean;
  machine_bound?: boolean;
  enabled_modules?: string[];
  duration_seconds?: number | null;
  used_seconds?: number | null;
  remaining_seconds?: number | null;
  formatted_remaining_time?: string | null;
  expires_at: string | null;
  activated_at?: string | null;
  grace_period_until: string | null;
  days_remaining: number | null;
  last_validated_at: string | null;
  warning_message: string | null;
}

export interface ActivationRequest {
  license_key: string;
}

export interface ActivationResponse {
  success: boolean;
  status: string;
  message: string;
  license_id: string | null;
  plan: string | null;
  expires_at: string | null;
}

export interface ActivationInfo {
  installation_id: string;
  status: string;
  license_id: string | null;
  license_key_masked: string | null;
  product_identifier: string | null;
  plan: string | null;
  school_id?: string | null;
  branch_id?: string | null;
  issued_at: string | null;
  activated_at: string | null;
  expires_at: string | null;
  grace_period_until: string | null;
  max_devices: number;
  last_validated_at: string | null;
  is_valid_signature: boolean;
  offline_grace_active: boolean;
}

export interface ValidationDiagnostics {
  status: string;
  is_valid: boolean;
  signature_verified: boolean;
  is_expired: boolean;
  in_grace_period: boolean;
  diagnostic_message: string;
}

export interface OfflineActivationRequestResponse {
  request_version: number;
  request_id: string;
  license_key: string;
  device_fingerprint: string;
  installation_id: string;
  client_version: string;
  created_at: number;
  file_name: string;
  request_content: string;
}
