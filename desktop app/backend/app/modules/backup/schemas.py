from typing import List, Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field, ConfigDict


# ==========================================
# 1. Backup Settings Schemas
# ==========================================

class BackupSettings(BaseModel):
    auto_backup_enabled: bool = True
    backup_frequency: str = "Daily"         # "Daily", "Weekly"
    retention_count: int = 30               # Keep last 30 verified backups
    local_backup_path: str = "backups/local"
    
    # Optional Google Drive for Desktop Folder Sync
    google_drive_folder_path: Optional[str] = None
    google_drive_enabled: bool = False
    google_drive_retention_count: int = 30

    model_config = ConfigDict(from_attributes=True)


class BackupSettingsUpdate(BaseModel):
    auto_backup_enabled: Optional[bool] = None
    backup_frequency: Optional[str] = None
    retention_count: Optional[int] = Field(None, ge=1, le=500)
    local_backup_path: Optional[str] = None
    google_drive_folder_path: Optional[str] = None
    google_drive_enabled: Optional[bool] = None
    google_drive_retention_count: Optional[int] = Field(None, ge=1, le=500)



# ==========================================
# 2. Backup Health & Status Schemas
# ==========================================

class BackupHealthStatus(BaseModel):
    overall_status: str                     # "Healthy", "Attention Required", "Failed"
    last_local_backup_at: Optional[str] = None
    last_local_status: str = "Never"        # "Verified", "Failed", "Never"
    last_cloud_backup_at: Optional[str] = None
    last_cloud_status: str = "Not Configured"
    total_local_backups: int = 0
    total_cloud_backups: int = 0
    local_disk_free_gb: float = 0.0
    backup_age_days: Optional[int] = None
    warning_message: Optional[str] = None
    # Hosted (online) version: the JSON download is the real backup.
    hosted: bool = False
    last_download_at: Optional[str] = None
    last_download_by: Optional[str] = None
    total_downloads: int = 0


class GoogleDriveStatusResponse(BaseModel):
    is_configured: bool = False
    folder_path: Optional[str] = None
    folder_exists: bool = False
    last_sync_at: Optional[str] = None
    status_message: str = "Google Drive backup not configured"
    error_message: Optional[str] = None



# ==========================================
# 3. Backup Record & List Schemas
# ==========================================

class BackupRecordResponse(BaseModel):
    id: int
    filename: str
    file_path: str
    file_size_bytes: int
    formatted_file_size: str
    checksum_sha256: Optional[str] = None
    destination: str
    status: str
    verification_status: str
    is_safety_backup: bool
    error_message: Optional[str] = None
    created_at: datetime
    verified_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class BackupListResponse(BaseModel):
    items: List[BackupRecordResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    verified_count: int
    failed_count: int


# ==========================================
# 4. Action & Restore Schemas
# ==========================================

class BackupCreateRequest(BaseModel):
    destination: str = "Both"               # "Local", "Google Drive", "Both"
    notes: Optional[str] = None


class BackupCreateResponse(BaseModel):
    success: bool
    message: str
    local_status: str = "Successful"        # "Successful", "Failed"
    cloud_status: str = "Not Connected"     # "Uploaded", "Failed", "Not Connected", "Skipped"
    cloud_message: Optional[str] = None
    backup_records: List[BackupRecordResponse] = []



class RestoreRequest(BaseModel):
    backup_id: int
    confirm_loss_warning: bool = False


class RestoreResponse(BaseModel):
    success: bool
    message: str
    restored_backup: BackupRecordResponse
    safety_backup: Optional[BackupRecordResponse] = None


class TestBackupResponse(BaseModel):
    success: bool
    message: str
    local_verified: bool
    cloud_verified: bool
    details: Dict[str, Any] = {}


# ==========================================
# 5. External Backup File Upload & Preview
# ==========================================

class RestorePreviewResponse(BaseModel):
    is_valid: bool
    filename: str
    file_size_bytes: int
    formatted_file_size: str
    checksum_sha256: Optional[str] = None
    backup_timestamp: Optional[str] = None
    school_name: Optional[str] = None
    student_count: int = 0
    payment_count: int = 0
    monthly_fee_count: int = 0
    classes_count: int = 0
    temp_file_token: Optional[str] = None
    error_message: Optional[str] = None


class RestoreUploadedFileRequest(BaseModel):
    temp_file_token: str
    confirm_loss_warning: bool = False

