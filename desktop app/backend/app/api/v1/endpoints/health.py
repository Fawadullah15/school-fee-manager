from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.schemas.health import HealthResponse
from backend.app.services.health_service import health_service

router = APIRouter()


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="System Health Check",
    description="Returns the operational status of the API server and database connectivity.",
)
def get_health(db: Session = Depends(get_db)) -> HealthResponse:
    return health_service.check_health(db=db)
