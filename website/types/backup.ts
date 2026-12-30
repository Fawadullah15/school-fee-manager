export interface BackupSettings {
  auto_backup_enabled: boolean;
  backup_frequency: string;
  retention_count: number;
  local_backup_path: string;
  google_drive_folder_path?: string | null;
  google_drive_enabled: boolean;
  google_drive_retention_count: number;
}

export interface BackupSettingsUpdate {
  auto_backup_enabled?: boolean;
  backup_frequency?: string;
  retention_count?: number;
  local_backup_path?: string;
  google_drive_folder_path?: string | null;
  google_drive_enabled?: boolean;
  google_drive_retention_count?: number;
}


export interface BackupHealthStatus {
  overall_status: "Healthy" | "Attention Required" | "Failed";
  last_local_backup_at?: string | null;
  last_local_status: string;
  last_cloud_backup_at?: string | null;
  last_cloud_status: string;
  total_local_backups: number;
  total_cloud_backups: number;
  local_disk_free_gb: number;
  backup_age_days?: number | null;
  warning_message?: string | null;
  hosted?: boolean;
  last_download_at?: string | null;
  last_download_by?: string | null;
  total_downloads?: number;
}

export interface BackupRecord {
  id: number;
  filename: string;
  file_path: string;
  file_size_bytes: number;
  formatted_file_size: string;
  checksum_sha256?: string | null;
  destination: "Local" | "Google Drive" | string;
  status: "Successful" | "Failed" | "Pending" | string;
  verification_status: "Verified" | "Unverified" | "Failed" | string;
  is_safety_backup: boolean;
  error_message?: string | null;
  created_at: string;
  verified_at?: string | null;
}

export interface BackupListResponse {
  items: BackupRecord[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  verified_count: number;
  failed_count: number;
}

export interface BackupCreateResponse {
  success: boolean;
  message: string;
  backup_records: BackupRecord[];
}

export interface RestoreResponse {
  success: boolean;
  message: string;
  restored_backup: BackupRecord;
  safety_backup?: BackupRecord | null;
}

export interface TestBackupResponse {
  success: boolean;
  message: string;
  local_verified: boolean;
  cloud_verified: boolean;
  details: Record<string, any>;
}

export interface GoogleDriveStatusResponse {
  is_configured: boolean;
  folder_path?: string | null;
  folder_exists: boolean;
  last_sync_at?: string | null;
  status_message: string;
  error_message?: string | null;
}


export interface RestorePreviewResponse {
  is_valid: boolean;
  filename: string;
  file_size_bytes: number;
  formatted_file_size: string;
  checksum_sha256?: string | null;
  backup_timestamp?: string | null;
  school_name?: string | null;
  student_count: number;
  payment_count: number;
  monthly_fee_count: number;
  classes_count: number;
  temp_file_token?: string | null;
  error_message?: string | null;
}

export interface RestoreUploadedFileRequest {
  temp_file_token: string;
  confirm_loss_warning?: boolean;
}

export interface DriveOnlineStatus {
  configured: boolean;
  connected: boolean;
  account_email?: string | null;
  folder_name: string;
  auto_upload: boolean;
  last_upload_at?: string | null;
  last_upload_file?: string | null;
  setup_message?: string | null;
}
