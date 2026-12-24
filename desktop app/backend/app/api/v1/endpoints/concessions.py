from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.fee_structure import (
    StudentConcessionCreate,
    StudentConcessionUpdate,
    StudentConcessionResponse,
)
from backend.app.services.concession_service import concession_service

router = APIRouter()


@router.get(
    "",
    response_model=List[StudentConcessionResponse],
    summary="List all student concessions",
    description="Retrieve all configured student concession rules with optional student, fee head, and active filters.",
)
def list_concessions(
    student_id: Optional[int] = Query(None, ge=1, le=2147483647, description="Filter by student database ID"),
    fee_head_id: Optional[int] = Query(None, ge=1, le=2147483647, description="Filter by fee head database ID"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[StudentConcessionResponse]:
    return concession_service.get_all(
        db=db,
        student_id=student_id,
        fee_head_id=fee_head_id,
        is_active=is_active,
    )


@router.post(
    "",
    response_model=StudentConcessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Grant a student fee concession",
    description="Attach a percentage or fixed amount discount rule to an individual student for a specific fee head.",
)
def create_concession(
    conc_in: StudentConcessionCreate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentConcessionResponse:
    return concession_service.create(db=db, conc_in=conc_in)


@router.get(
    "/{conc_id}",
    response_model=StudentConcessionResponse,
    summary="Get concession by ID",
)
def get_concession(
    conc_id: int = Path(..., ge=1, le=2147483647, description="Concession database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentConcessionResponse:
    return concession_service.get_by_id(db=db, conc_id=conc_id)


@router.put(
    "/{conc_id}",
    response_model=StudentConcessionResponse,
    summary="Update concession terms",
)
def update_concession(
    conc_id: int = Path(..., ge=1, le=2147483647, description="Concession database ID"),
    conc_in: StudentConcessionUpdate = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentConcessionResponse:
    return concession_service.update(db=db, conc_id=conc_id, conc_in=conc_in)


@router.patch(
    "/{conc_id}/status",
    response_model=StudentConcessionResponse,
    summary="Change concession active status",
)
def update_concession_status(
    conc_id: int = Path(..., ge=1, le=2147483647, description="Concession database ID"),
    is_active: bool = Query(..., description="Target active status"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentConcessionResponse:
    return concession_service.update_status(db=db, conc_id=conc_id, is_active=is_active)
