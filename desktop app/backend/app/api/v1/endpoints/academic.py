from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_admin, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.academic import (
    SchoolClassCreate,
    SchoolClassUpdate,
    SchoolClassResponse,
    SchoolSectionCreate,
    SchoolSectionUpdate,
    SchoolSectionResponse,
    AcademicYearCreate,
    AcademicYearUpdate,
    AcademicYearResponse,
    StudentEnrollmentResponse,
    StudentEnrollmentHistoryItem,
    EnrolledStudentItem,
    FactoryResetRequest,
    ClassPromotionRequest,
    ClassPromotionResponse,
)
from backend.app.schemas.student import StudentResponse
from backend.app.services.academic_service import academic_service

router = APIRouter()


@router.get(
    "/classes",
    response_model=List[SchoolClassResponse],
    summary="Get School Classes",
    description="Returns all configured classes and their child sections.",
)
def list_classes(
    active_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[SchoolClassResponse]:
    return academic_service.get_classes(db=db, active_only=active_only)


@router.post(
    "/classes",
    response_model=SchoolClassResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create School Class",
    description="Adds a new class/grade level.",
)
def create_class(
    payload: SchoolClassCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> SchoolClassResponse:
    return academic_service.create_class(db=db, payload=payload)


@router.put(
    "/classes/{class_id}",
    response_model=SchoolClassResponse,
    summary="Update School Class",
    description="Updates class name, description, or active status.",
)
def update_class(
    class_id: int,
    payload: SchoolClassUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> SchoolClassResponse:
    return academic_service.update_class(db=db, class_id=class_id, payload=payload)


@router.delete(
    "/classes/{class_id}",
    summary="Delete School Class",
    description="Safely deletes class if no students or fee structures are assigned.",
)
def delete_class(
    class_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
):
    success = academic_service.delete_class(db=db, class_id=class_id)
    return {"success": success, "message": "Class deleted successfully."}


@router.post(
    "/classes/{class_id}/sections",
    response_model=SchoolSectionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Section under Class",
    description="Adds a section to a specific class.",
)
def create_section(
    class_id: int,
    payload: SchoolSectionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> SchoolSectionResponse:
    return academic_service.create_section(db=db, class_id=class_id, payload=payload)


@router.put(
    "/sections/{section_id}",
    response_model=SchoolSectionResponse,
    summary="Update Section",
    description="Updates section name, capacity, or active status.",
)
def update_section(
    section_id: int,
    payload: SchoolSectionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> SchoolSectionResponse:
    return academic_service.update_section(db=db, section_id=section_id, payload=payload)


@router.delete(
    "/sections/{section_id}",
    summary="Delete Section",
    description="Safely deletes section if no students are assigned.",
)
def delete_section(
    section_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
):
    success = academic_service.delete_section(db=db, section_id=section_id)
    return {"success": success, "message": "Section deleted successfully."}


# ── Academic Year Endpoints ──

@router.get(
    "/years",
    response_model=List[AcademicYearResponse],
    summary="Get Academic Years",
    description="Returns all configured academic year sessions and student counts.",
)
def list_academic_years(
    active_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[AcademicYearResponse]:
    return academic_service.get_academic_years(db=db, active_only=active_only)


@router.post(
    "/years",
    response_model=AcademicYearResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Academic Year",
    description="Creates a new academic year session (e.g. 2026-27).",
)
def create_academic_year(
    payload: AcademicYearCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> AcademicYearResponse:
    year = academic_service.create_academic_year(db=db, payload=payload)
    return AcademicYearResponse(
        id=year.id,
        name=year.name,
        start_date=year.start_date,
        end_date=year.end_date,
        is_current=year.is_current,
        is_active=year.is_active,
        description=year.description,
        created_at=year.created_at,
        updated_at=year.updated_at,
        student_count=0,
    )


@router.put(
    "/years/{year_id}",
    response_model=AcademicYearResponse,
    summary="Update Academic Year",
    description="Updates academic year details or active status.",
)
def update_academic_year(
    year_id: int,
    payload: AcademicYearUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> AcademicYearResponse:
    year = academic_service.update_academic_year(db=db, year_id=year_id, payload=payload)
    cnt = academic_service.get_academic_years(db=db)
    found = next((y for y in cnt if y.id == year.id), None)
    return found or AcademicYearResponse(
        id=year.id,
        name=year.name,
        start_date=year.start_date,
        end_date=year.end_date,
        is_current=year.is_current,
        is_active=year.is_active,
        description=year.description,
        created_at=year.created_at,
        updated_at=year.updated_at,
        student_count=0,
    )


@router.put(
    "/years/{year_id}/set-current",
    response_model=AcademicYearResponse,
    summary="Set Active Academic Year",
    description="Marks the specified academic year as the current active session for school operations.",
)
def set_current_academic_year(
    year_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> AcademicYearResponse:
    year = academic_service.set_current_academic_year(db=db, year_id=year_id)
    cnt = academic_service.get_academic_years(db=db)
    found = next((y for y in cnt if y.id == year.id), None)
    return found or AcademicYearResponse(
        id=year.id,
        name=year.name,
        start_date=year.start_date,
        end_date=year.end_date,
        is_current=year.is_current,
        is_active=year.is_active,
        description=year.description,
        created_at=year.created_at,
        updated_at=year.updated_at,
        student_count=0,
    )


# ── Student Enrollment & Promotion Endpoints ──

@router.get(
    "/classes/{class_name}/students",
    response_model=List[EnrolledStudentItem],
    summary="Get Students for Class",
    description="Returns all active students enrolled in a specific class/section for promotion.",
)
def get_class_students(
    class_name: str,
    section: Optional[str] = None,
    academic_year_id: Optional[int] = None,
    target_academic_year_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[EnrolledStudentItem]:
    return academic_service.get_students_for_year_and_class(
        db=db,
        academic_year_id=academic_year_id,
        class_name=class_name,
        section=section,
        target_academic_year_id=target_academic_year_id,
    )


@router.get(
    "/students/{student_id}/enrollments",
    response_model=List[StudentEnrollmentHistoryItem],
    summary="Get Student Enrollment History",
    description="Returns chronological academic year and grade enrollment history for a student profile.",
)
def get_student_enrollments(
    student_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[StudentEnrollmentHistoryItem]:
    return academic_service.get_student_enrollment_history(db=db, student_id=student_id)


@router.post(
    "/promote-students",
    response_model=ClassPromotionResponse,
    summary="Promote Students to Next Class",
    description="Manually updates selected students' class and section enrollment.",
)
def promote_students(
    payload: ClassPromotionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_cashier_or_admin),
) -> ClassPromotionResponse:
    return academic_service.promote_students(db=db, payload=payload, current_user=current_user)


@router.post(
    "/factory-reset",
    summary="Perform Software Factory Reset",
    description="Completely purges school records, classes, fees, and staff accounts while preserving licensing (Administrator only).",
)
def factory_reset(
    payload: FactoryResetRequest,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    if not admin_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Administrator authentication required for factory reset.",
        )
    success = academic_service.perform_factory_reset(
        db=db,
        admin_pin=payload.admin_pin,
        confirmation_phrase=payload.confirmation_phrase,
        current_admin=admin_user,
    )
    return {
        "success": success,
        "message": "Software factory reset completed successfully. The application has returned to initial setup state.",
    }
