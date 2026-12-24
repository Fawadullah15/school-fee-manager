from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.fee_structure import (
    FeeStructureCreate,
    FeeStructureUpdate,
    FeeStructureResponse,
)
from backend.app.services.fee_structure_service import fee_structure_service

router = APIRouter()


@router.get(
    "",
    response_model=List[FeeStructureResponse],
    summary="List class fee structures",
    description="Retrieve all configured class fee structures with their individual fee head amounts and calculated recurring totals.",
)
def list_fee_structures(
    class_name: Optional[str] = Query(None, description="Filter by class/grade"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FeeStructureResponse]:
    return fee_structure_service.get_all(db=db, class_name=class_name, is_active=is_active)


@router.post(
    "",
    response_model=FeeStructureResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a class fee structure",
    description="Atomically create a class fee structure and its associated fee head items within a database transaction.",
)
def create_fee_structure(
    struct_in: FeeStructureCreate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeStructureResponse:
    return fee_structure_service.create(db=db, struct_in=struct_in)


@router.get(
    "/{struct_id}",
    response_model=FeeStructureResponse,
    summary="Get fee structure details by ID",
)
def get_fee_structure(
    struct_id: int = Path(..., ge=1, le=2147483647, description="Fee structure database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FeeStructureResponse:
    return fee_structure_service.get_by_id(db=db, struct_id=struct_id)


@router.put(
    "/{struct_id}",
    response_model=FeeStructureResponse,
    summary="Update class fee structure",
    description="Atomically update structure details and itemized fee head rows.",
)
def update_fee_structure(
    struct_id: int = Path(..., ge=1, le=2147483647, description="Fee structure database ID"),
    struct_in: FeeStructureUpdate = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeStructureResponse:
    return fee_structure_service.update(db=db, struct_id=struct_id, struct_in=struct_in)


@router.patch(
    "/{struct_id}/status",
    response_model=FeeStructureResponse,
    summary="Change class fee structure active status",
)
def update_fee_structure_status(
    struct_id: int = Path(..., ge=1, le=2147483647, description="Fee structure database ID"),
    is_active: bool = Query(..., description="Target active status"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeStructureResponse:
    return fee_structure_service.update_status(db=db, struct_id=struct_id, is_active=is_active)
