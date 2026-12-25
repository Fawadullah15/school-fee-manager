from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status, UploadFile, File, Form
from fastapi.responses import Response
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin, require_admin
from backend.app.models.user import User
from backend.app.schemas.student import (
    StudentCreate,
    StudentUpdate,
    StudentStatusUpdate,
    ArchiveStudentRequest,
    GraduateClassRequest,
    StudentResponse,
    StudentListResponse,
)
from backend.app.services.student_service import student_service

router = APIRouter()


@router.get(
    "",
    response_model=StudentListResponse,
    summary="List and search students",
    description=(
        "Retrieve paginated student records with debounced search, class filter, and status filters. "
        "By default (no status param) only current (non-archived) students are returned. "
        "Pass status='Archived' to list archived students, or status='All' for every record."
    ),
)
def list_students(
    search: Optional[str] = Query(None, description="Search query by name, ID, father name, or phone number"),
    class_name: Optional[str] = Query(None, description="Filter by class/grade"),
    status: Optional[str] = Query(None, description="Filter by enrollment status: Active | Inactive | Archived | All"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(20, ge=1, le=200, description="Items per page (max 200)"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentListResponse:
    return student_service.get_students(
        db=db,
        search=search,
        class_name=class_name,
        status=status,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=StudentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new student",
    description="Create a new student enrollment record with unique Student ID validation and fee setup. New students are always Active.",
)
def create_student(
    student_in: StudentCreate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    # Phase 3 plan limits — no-op unless LICENSE_AUTH_ENABLED=true.
    from backend.app.models.school import School
    from backend.app.services.plan_service import enforce_plan
    _school = db.query(School).filter(
        School.id == (getattr(current_user, "school_id", None) or 1)
    ).first()
    enforce_plan(db, _school, resource="students")
    return student_service.create_student(db=db, student_in=student_in)


@router.get(
    "/classes/list",
    response_model=List[str],
    summary="Get available classes",
    description="Retrieve list of distinct classes in the school database and default grade levels.",
)
def get_available_classes(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[str]:
    return student_service.get_available_classes(db=db)



# --- Bulk import (Phase 2) — declared before /{student_id} routes ---

@router.get("/import/template", summary="Download bulk-import CSV template")
def download_import_template(
    current_user: Optional[User] = Depends(require_cashier_or_admin),
):
    from backend.app.services.student_import_service import template_csv
    return Response(
        content=template_csv(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="student-import-template.csv"'},
    )


@router.post("/import/preview", summary="Preview bulk student import (CSV/XLSX)")
async def preview_student_import(
    file: UploadFile = File(...),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    from backend.app.services.student_import_service import preview
    content = await file.read()
    return preview(db=db, filename=file.filename or "", content=content)


@router.post("/import", summary="Bulk import students (CSV/XLSX)")
async def import_students_endpoint(
    file: UploadFile = File(...),
    mode: str = Form("skip_duplicates"),
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    from backend.app.services.student_import_service import import_students
    content = await file.read()
    return import_students(
        db=db, filename=file.filename or "", content=content, mode=mode,
        username=current_user.username if current_user else "Staff",
        user_id=current_user.id if current_user else None,
    )


@router.get(
    "/{student_id}",
    response_model=StudentResponse,
    summary="Get student details",
    description="Retrieve complete student record and profile by internal database ID.",
)
def get_student(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentResponse:
    return student_service.get_student_by_id(db=db, student_id=student_id)



@router.put(
    "/{student_id}",
    response_model=StudentResponse,
    summary="Update student information",
    description="Update student profile, guardian contact, academic class, or fee structure.",
)
def update_student(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    student_in: StudentUpdate = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    return student_service.update_student(db=db, student_id=student_id, student_in=student_in)


@router.patch(
    "/{student_id}/status",
    response_model=StudentResponse,
    summary="Toggle student active/inactive status",
    description="Switch a student between Active and Inactive. To archive (graduate/left school) use the /archive endpoint.",
)
def update_student_status(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    status_update: StudentStatusUpdate = ...,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    return student_service.update_status(db=db, student_id=student_id, new_status=status_update.status)


@router.post(
    "/{student_id}/archive",
    response_model=StudentResponse,
    summary="Archive a student (Graduated or Left School)",
    description=(
        "Permanently archive a student with a specific reason: 'Graduated' or 'LeftSchool'. "
        "Archived students are excluded from fee generation and the main student directory. "
        "All historical fee and payment records are fully preserved."
    ),
)
def archive_student(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    archive_request: ArchiveStudentRequest = ...,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    return student_service.archive_student(
        db=db,
        student_id=student_id,
        reason=archive_request.reason,
    )


@router.post(
    "/{student_id}/restore",
    response_model=StudentResponse,
    summary="Restore an archived student to Active",
    description="Restore a previously archived student back to Active status. Clears archive_reason and archived_at.",
)
def restore_student(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> StudentResponse:
    return student_service.restore_student(db=db, student_id=student_id)


@router.post(
    "/graduate-class",
    response_model=dict,
    summary="Graduate an entire class",
    description="Archive all current (non-archived) students in the specified class with reason 'Graduated'.",
)
def graduate_class(
    request: GraduateClassRequest,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return student_service.graduate_class(db=db, class_name=request.class_name)


@router.delete(
    "/{student_id}",
    response_model=dict,
    summary="Delete a student record",
    description="Permanently delete a student record. Historical activity is preserved in the Activity Log.",
)
def delete_student(
    student_id: int = Path(..., ge=1, le=2147483647, description="Student database ID"),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    return student_service.delete_student(db=db, student_id=student_id)


