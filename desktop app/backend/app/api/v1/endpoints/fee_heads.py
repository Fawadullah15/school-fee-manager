from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.fee_structure import (
    FeeHeadCreate,
    FeeHeadUpdate,
    FeeHeadResponse,
)
from backend.app.services.fee_head_service import fee_head_service

router = APIRouter()


@router.get(
    "",
    response_model=List[FeeHeadResponse],
    summary="List all fee heads",
    description="Retrieve all configured fee heads (e.g. Tuition Fee, Admission Fee, Transport) with optional active and type filters.",
)
def list_fee_heads(
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    fee_type: Optional[str] = Query(None, description="Filter by fee type: Recurring, One-Time, Optional"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FeeHeadResponse]:
    return fee_head_service.get_all(db=db, is_active=is_active, fee_type=fee_type)


@router.post(
    "",
    response_model=FeeHeadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new fee head",
    description="Create a customizable fee head category with default amount and classification.",
)
def create_fee_head(
    head_in: FeeHeadCreate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeHeadResponse:
    return fee_head_service.create(db=db, head_in=head_in)


@router.get(
    "/{head_id}",
    response_model=FeeHeadResponse,
    summary="Get fee head by ID",
)
def get_fee_head(
    head_id: int = Path(..., ge=1, le=2147483647, description="Fee head database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FeeHeadResponse:
    return fee_head_service.get_by_id(db=db, head_id=head_id)


@router.put(
    "/{head_id}",
    response_model=FeeHeadResponse,
    summary="Update fee head",
)
def update_fee_head(
    head_id: int = Path(..., ge=1, le=2147483647, description="Fee head database ID"),
    head_in: FeeHeadUpdate = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeHeadResponse:
    return fee_head_service.update(db=db, head_id=head_id, head_in=head_in)


@router.patch(
    "/{head_id}/status",
    response_model=FeeHeadResponse,
    summary="Change fee head active status",
)
def update_fee_head_status(
    head_id: int = Path(..., ge=1, le=2147483647, description="Fee head database ID"),
    is_active: bool = Query(..., description="Target active status"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeHeadResponse:
    return fee_head_service.update_status(db=db, head_id=head_id, is_active=is_active)

