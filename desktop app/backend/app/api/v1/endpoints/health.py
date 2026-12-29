from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.schemas.health import HealthResponse
from backend.app.services.health_service import health_service

router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="System Health Check",
    description="Returns the operational status of the API server and database connectivity. "
                "HTTP 503 when the database is unreachable or startup migrations failed, so uptime monitors alert.",
)
def get_health(response: Response, db: Session = Depends(get_db)) -> HealthResponse:
    result = health_service.check_health(db=db)
    if not result.database_connected or not result.migrations_ok:
        response.status_code = 503
    return result
