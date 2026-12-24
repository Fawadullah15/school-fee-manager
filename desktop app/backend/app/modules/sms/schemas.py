from typing import List, Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field, ConfigDict


# ==========================================
# 1. SMS Settings Schemas
# ==========================================

class SMSSettings(BaseModel):
    is_enabled: bool = False
    hardware_type: str = "GSM/LTE Modem"
    com_port: str = "AUTO"  # "AUTO", "COM1", "COM3", "COM4", etc.
    baud_rate: int = 9600
    country_code: str = "+92"
    
    # Automation Trigger Toggles
    auto_payment_ack: bool = True
    auto_fee_reminder: bool = False
    auto_overdue_alert: bool = False
    max_retries: int = 3

    model_config = ConfigDict(from_attributes=True)


class SMSSettingsUpdate(BaseModel):
    is_enabled: Optional[bool] = None
    hardware_type: Optional[str] = None
    com_port: Optional[str] = None
    baud_rate: Optional[int] = None
    country_code: Optional[str] = None
    auto_payment_ack: Optional[bool] = None
    auto_fee_reminder: Optional[bool] = None
    auto_overdue_alert: Optional[bool] = None
    max_retries: Optional[int] = None


# ==========================================
# 2. Hardware Status Schemas
# ==========================================

class SMSHardwareStatus(BaseModel):
    is_connected: bool
    hardware_type: str
    port: str
    baud_rate: int
    modem_model: Optional[str] = None
    manufacturer: Optional[str] = None
    sim_detected: bool
    signal_strength_bars: int  # 0 to 5
    signal_quality_label: str   # 'Excellent', 'Good', 'Fair', 'Poor', 'No Signal'
    network_operator: Optional[str] = None
    network_status: str        # 'Registered', 'Searching', 'Denied', 'Offline'
    available_ports: List[str] = []
    error_message: Optional[str] = None


# ==========================================
# 3. SMS Message & Queue Schemas
# ==========================================

class SMSMessageCreate(BaseModel):
    recipient: str
    message: str
    message_type: str = "Custom"
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    idempotency_key: Optional[str] = None


class SMSMessageResponse(BaseModel):
    id: int
    recipient: str
    message: str
    status: str
    message_type: str
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    attempt_count: int
    max_retries: int
    last_error: Optional[str] = None
    sent_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SMSMessageListResponse(BaseModel):
    items: List[SMSMessageResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    pending_count: int
    sent_count: int
    failed_count: int


# ==========================================
# 4. Template Schemas
# ==========================================

class SMSTemplateResponse(BaseModel):
    id: int
    name: str
    template_type: str
    body_template: str
    description: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SMSTemplateUpdate(BaseModel):
    name: Optional[str] = None
    body_template: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


class TemplatePreviewRequest(BaseModel):
    template_text: str
    sample_data: Dict[str, Any] = {}


class TemplatePreviewResponse(BaseModel):
    rendered_text: str
    character_count: int
    sms_segments: int


# ==========================================
# 5. Test & Bulk Dispatch Schemas
# ==========================================

class SMSTestRequest(BaseModel):
    recipient: str
    message: Optional[str] = "Test SMS from School Fee Management System. GSM modem is functioning correctly."


class SMSTestResponse(BaseModel):
    success: bool
    message: str
    details: Optional[Dict[str, Any]] = None


class SMSBulkDispatchItem(BaseModel):
    recipient: str
    message: str
    message_type: str = "Fee Reminder"
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    idempotency_key: Optional[str] = None


class SMSBulkDispatchRequest(BaseModel):
    messages: List[SMSBulkDispatchItem]


class SMSBulkDispatchResponse(BaseModel):
    queued_count: int
    skipped_count: int
    message: str
