from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field



class HealthResponse(BaseModel):
    status: str = Field(..., description="Overall service status (healthy, degraded, down)")
    app_name: str = Field(..., description="Application name")
    version: str = Field(..., description="Application semantic version")
    build_id: Optional[str] = Field(None, description="Unique production package build identifier")
    database_connected: bool = Field(..., description="Database connection health check status")
    timestamp: datetime = Field(..., description="Current server UTC timestamp")
    environment: str = Field(..., description="Operating environment (development, production)")

    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "healthy",
                "app_name": "School Fee Management System",
                "version": "1.0.0",
                "build_id": "20260819-A1B2C3D4",
                "database_connected": True,
                "timestamp": "2026-08-19T15:20:00.000Z",
                "environment": "production"
            }
        }
    }

