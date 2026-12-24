from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.sibling import (
    StudentSiblingSummaryItem,
    StudentWithSiblingsResponse,
    LinkSiblingRequest,
    UnlinkSiblingRequest,
    EnrollSiblingRequest,
    SiblingConcessionRequest,
)
from backend.app.services.sibling_service import sibling_service

router = APIRouter()


@router.get(
    "/search",
    response_model=List[StudentSiblingSummaryItem],
    summary="Search students with sibling counts",
    description="Search active students by name, ID, class, father name, or phone to view or manage siblings.",
)
def search_students_for_siblings(
    search: Optional[str] = Query(None, description="Search query"),
    limit: int = Query(50, ge=1, le=200, description="Max results limit"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[StudentSiblingSummaryItem]:
    return sibling_service.search_students(db=db, search=search, limit=limit)


@router.get(
    "/student/{student_id}",
    response_model=StudentWithSiblingsResponse,
    summary="Get student and their siblings",
    description="Retrieve a specific student and all associated direct two-way siblings.",
)
def get_student_siblings(
    student_id: int = Path(..., ge=1, description="Student Database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentWithSiblingsResponse:
    return sibling_service.get_student_with_siblings(db=db, student_id=student_id)


@router.post(
    "/link",
    response_model=StudentWithSiblingsResponse,
    summary="Link two students as siblings",
    description="Creates a bidirectional two-way sibling relationship between two students.",
)
def link_siblings(
    req: LinkSiblingRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentWithSiblingsResponse:
    return sibling_service.link_siblings(
        db=db,
        student_id_1=req.student_id_1,
        student_id_2=req.student_id_2,
    )


@router.post(
    "/unlink",
    response_model=StudentWithSiblingsResponse,
    summary="Remove sibling relationship",
    description="Removes the bidirectional sibling link between two students without deleting any student record.",
)
def unlink_siblings(
    req: UnlinkSiblingRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentWithSiblingsResponse:
    return sibling_service.unlink_siblings(
        db=db,
        student_id_1=req.student_id_1,
        student_id_2=req.student_id_2,
    )


@router.post(
    "/enroll-sibling",
    response_model=StudentWithSiblingsResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Enroll new student and link as sibling",
    description="Registers a new student and automatically creates a bidirectional sibling link with the anchor student.",
)
def enroll_sibling(
    req: EnrollSiblingRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentWithSiblingsResponse:
    return sibling_service.enroll_new_sibling(
        db=db,
        anchor_student_id=req.anchor_student_id,
        student_data=req.student_data,
    )


@router.post(
    "/concession",
    response_model=StudentSiblingSummaryItem,
    summary="Configure sibling fee concession",
    description="Applies a Percentage or Fixed Amount fee concession to a student.",
)
def configure_concession(
    req: SiblingConcessionRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentSiblingSummaryItem:
    return sibling_service.apply_concession(
        db=db,
        student_id=req.student_id,
        concession_type=req.concession_type,
        concession_value=req.concession_value,
    )
