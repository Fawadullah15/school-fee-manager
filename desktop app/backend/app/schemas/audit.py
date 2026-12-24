from typing import List, Optional, Any, Dict
from datetime import datetime
from pydantic import BaseModel, ConfigDict


class AuditLogResponse(BaseModel):
    id: int
    user_id: Optional[int] = None
    username: str
    action: str
    module: str
    details: Optional[str] = None
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    student_id: Optional[int] = None
    student_name: Optional[str] = None
    class_name: Optional[str] = None
    amount: Optional[float] = None
    formatted_amount: Optional[str] = None
    previous_value: Optional[str] = None
    new_value: Optional[str] = None
    metadata_json: Optional[str] = None
    status: str
    ip_address: Optional[str] = None
    created_at: datetime
    formatted_created_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class AuditLogListResponse(BaseModel):
    items: List[AuditLogResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    today_count: int = 0

