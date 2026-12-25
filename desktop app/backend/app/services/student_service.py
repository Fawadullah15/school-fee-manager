from datetime import datetime, timezone
from typing import List, Optional
import math
import logging
from sqlalchemy import or_, and_, case, func
from sqlalchemy.orm import Session


from backend.app.models.student import Student
from backend.app.models.academic import AcademicYear, StudentEnrollment
from backend.app.schemas.student import (
    StudentCreate,
    StudentUpdate,
    StudentResponse,
    StudentListResponse,
)
from backend.app.core.errors import AppException
from backend.app.core.cache import invalidate_dashboard_cache as _invalidate_dashboard_cache
from backend.app.services.dashboard_service import format_pkr
from backend.app.core.class_names import canonical_class_name, class_aliases, class_order_key, dedupe_classes, CANONICAL_CLASSES

logger = logging.getLogger(__name__)

# Standard default grade levels for Pakistani schools
DEFAULT_CLASSES = CANONICAL_CLASSES[:13]  # Playgroup..Grade 10


def map_student_to_response(s: Student) -> StudentResponse:
    """Helper to convert ORM model to StudentResponse schema with formatted currency and safe defaults"""
    now = datetime.now(timezone.utc)
    monthly_fee = float(s.monthly_fee if s.monthly_fee is not None else 0.0)
    discount = float(s.discount if s.discount is not None else 0.0)
    net_fee = max(0.0, monthly_fee - discount)
    
    # Standardize status representation (Strictly Active, Left, Graduated)
    raw_status = (s.status or "Active").strip()
    if raw_status.lower() == "active":
        status_str = "Active"
    elif raw_status.lower() in ("left", "leftschool", "left_school"):
        status_str = "Left"
    elif raw_status.lower() == "graduated":
        status_str = "Graduated"
    elif raw_status.lower() == "archived":
        if s.archive_reason and s.archive_reason.lower() == "graduated":
            status_str = "Graduated"
        else:
            status_str = "Left"
    else:
        status_str = "Active"


    return StudentResponse(
        id=s.id,
        student_id=s.student_id or f"STU-{s.id}",
        first_name=s.first_name or "",
        last_name=s.last_name or "",
        full_name=f"{s.first_name or ''} {s.last_name or ''}".strip() or f"Student #{s.id}",
        father_name=s.father_name or "",
        guardian_phone=s.guardian_phone or "",
        emergency_contact=s.emergency_contact,
        class_name=s.class_name or "General",
        section=s.section,
        admission_date=str(s.admission_date) if s.admission_date else str(now.date()),
        monthly_fee=monthly_fee,
        discount=discount,
        net_fee=net_fee,
        formatted_monthly_fee=format_pkr(monthly_fee),
        formatted_discount=format_pkr(discount),
        formatted_net_fee=format_pkr(net_fee),
        sibling_concession_type=s.sibling_concession_type or "None",
        sibling_concession_value=float(s.sibling_concession_value or 0.0),
        status=status_str,
        archive_reason=s.archive_reason,
        archived_at=s.archived_at,
        gender=s.gender or "Male",
        date_of_birth=s.date_of_birth,
        address=s.address,
        remarks=s.remarks,
        created_at=s.created_at or now,
        updated_at=s.updated_at or now,
    )


class StudentService:
    @staticmethod
    def get_students(
        db: Session,
        search: Optional[str] = None,
        class_name: Optional[str] = None,
        status: Optional[str] = None,
        page: int = 1,
        page_size: int = 20,
    ) -> StudentListResponse:
        """
        Query students with debounced search, class/status filtering, and pagination.
        Shows all active student records in the database by default.
        """
        from backend.app.core.pagination import clamp_page_size
        page_size = clamp_page_size(page_size, default=20)
        page = max(1, int(page or 1))
        query = db.query(Student)

        # Global authoritative status counts in ONE aggregate query
        # (was 3 separate COUNT queries per list call).
        _status = func.lower(Student.status)
        active_count, graduated_count, left_count = db.query(
            func.coalesce(func.sum(case((_status == "active", 1), else_=0)), 0),
            func.coalesce(func.sum(case((_status == "graduated", 1), else_=0)), 0),
            func.coalesce(func.sum(case(
                (_status.in_(["left", "leftschool"]), 1), else_=0)), 0),
        ).one()
        active_count, graduated_count, left_count = (
            int(active_count), int(graduated_count), int(left_count))
        archived_count = graduated_count + left_count
        total_historical_count = active_count + graduated_count + left_count

        # Filter by search string (restricted to the query scope)
        if search and search.strip():
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Student.first_name.ilike(term),
                    Student.last_name.ilike(term),
                    (Student.first_name + " " + Student.last_name).ilike(term),
                    Student.father_name.ilike(term),
                    Student.student_id.ilike(term),
                    Student.guardian_phone.ilike(term),
                )
            )

        # Filter by class
        if class_name and class_name.strip() and class_name.lower() != "all":
            query = query.filter(Student.class_name.in_(class_aliases(class_name)))

        # Status filtering: strictly 3 lifecycle statuses (Active, Left, Graduated)
        if status and status.strip() and status.lower() == "all":
            pass  # Return all historical records
        elif status and status.strip():
            status_clean = status.strip().lower()
            if status_clean == "active":
                query = query.filter(func.lower(Student.status) == "active")
            elif status_clean == "graduated":
                query = query.filter(func.lower(Student.status) == "graduated")
            elif status_clean in {"left", "leftschool"}:
                query = query.filter(func.lower(Student.status).in_(["left", "leftschool"]))
            elif status_clean == "archived":
                # "Archived" is the settings page category: return Left + Graduated
                query = query.filter(func.lower(Student.status).in_(["graduated", "left", "leftschool"]))
            else:
                query = query.filter(func.lower(Student.status) == status_clean)
        else:
            # Default to Active enrolled students only
            query = query.filter(func.lower(Student.status) == "active")

        total = query.count()
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        safe_page = max(1, min(page, total_pages)) if total > 0 else 1
        offset = (safe_page - 1) * page_size

        students = query.order_by(Student.id.desc()).offset(offset).limit(page_size).all()
        items = [map_student_to_response(s) for s in students]

        return StudentListResponse(
            items=items,
            total=total,
            page=safe_page,
            page_size=page_size,
            total_pages=total_pages,
            active_count=active_count,
            left_count=left_count,
            graduated_count=graduated_count,
            archived_count=archived_count,
            total_historical_count=total_historical_count,
        )




    @staticmethod
    def get_student_by_id(db: Session, student_id: int) -> StudentResponse:
        """Retrieve student by database ID"""
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)
        return map_student_to_response(student)

    @staticmethod
    def create_student(db: Session, student_in: StudentCreate) -> StudentResponse:
        """
        Create new student with uniqueness check for student_id and transaction safety.
        New students are always created as Active (current enrolled).
        """
        # 1. Check duplicate Student ID
        existing = db.query(Student).filter(Student.student_id == student_in.student_id).first()
        if existing:
            raise AppException(
                f"Student ID '{student_in.student_id}' is already assigned to {existing.full_name}. Please choose a unique Student ID.",
                status_code=400,
            )

        # 2. Persist record — force status to Active for new students
        try:
            student = Student(
                student_id=student_in.student_id,
                first_name=student_in.first_name,
                last_name=student_in.last_name,
                father_name=student_in.father_name,
                guardian_phone=student_in.guardian_phone,
                emergency_contact=student_in.emergency_contact,
                class_name=canonical_class_name(student_in.class_name),
                section=student_in.section,
                admission_date=student_in.admission_date,
                monthly_fee=student_in.monthly_fee,
                discount=student_in.discount,
                status="Active",  # always Active on creation
                gender=student_in.gender,
                date_of_birth=student_in.date_of_birth,
                address=student_in.address,
                remarks=student_in.remarks,
            )
            db.add(student)
            db.flush()

            # Automatically create StudentEnrollment record for current active AcademicYear
            curr_ay = db.query(AcademicYear).filter(AcademicYear.is_current == True).first()
            if not curr_ay:
                curr_ay = db.query(AcademicYear).order_by(AcademicYear.id.desc()).first()

            if curr_ay:
                enrollment = StudentEnrollment(
                    student_id=student.id,
                    academic_year_id=curr_ay.id,
                    class_name=student.class_name,
                    section=student.section,
                    status="Active",
                )
                db.add(enrollment)

            db.commit(); _invalidate_dashboard_cache(db)
            db.refresh(student)

            # Automatically log student creation activity
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="STUDENT_CREATED",
                    module="STUDENTS",
                    details=f"Created student '{student.full_name}' ({student.student_id}) in {student.class_name or 'General'}.",
                    entity_type="Student",
                    entity_id=student.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    amount=student.monthly_fee,
                    new_value={
                        "student_id": student.student_id,
                        "name": student.full_name,
                        "class": student.class_name,
                        "section": student.section,
                        "monthly_fee": student.monthly_fee,
                        "discount": student.discount,
                        "guardian_phone": student.guardian_phone,
                    },
                )
            except Exception as e:
                logger.warning(f"Failed to log student creation activity: {e}")

            logger.info(f"Student created: ID {student.id}, Student ID {student.student_id}")
            return map_student_to_response(student)
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error creating student: {str(e)}", exc_info=True)
            raise AppException("Unable to save the student. Please verify the information and try again.", status_code=500)

    @staticmethod
    def update_student(db: Session, student_id: int, student_in: StudentUpdate) -> StudentResponse:
        """
        Update student fields with validation and state preservation.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        # Check student_id collision if changed
        if student_in.student_id and student_in.student_id != student.student_id:
            existing = db.query(Student).filter(Student.student_id == student_in.student_id).first()
            if existing and existing.id != student_id:
                raise AppException(
                    f"Student ID '{student_in.student_id}' is already in use by {existing.full_name}.",
                    status_code=400,
                )

        try:
            update_data = student_in.model_dump(exclude_unset=True)

            # Capture previous state for audit diff
            prev_snapshot = {
                "first_name": student.first_name,
                "last_name": student.last_name,
                "class_name": student.class_name,
                "section": student.section,
                "monthly_fee": student.monthly_fee,
                "discount": student.discount,
                "guardian_phone": student.guardian_phone,
                "status": student.status,
            }

            # Check new fee vs discount relation
            new_fee = update_data.get("monthly_fee", student.monthly_fee)
            new_discount = update_data.get("discount", student.discount)
            if new_discount > new_fee:
                raise AppException("Discount/concession cannot exceed the monthly tuition fee.", status_code=400)

            if update_data.get("class_name"):
                update_data["class_name"] = canonical_class_name(update_data["class_name"])
            for field, value in update_data.items():
                setattr(student, field, value)

            # Synchronize current AcademicYear enrollment
            curr_ay = db.query(AcademicYear).filter(AcademicYear.is_current == True).first()
            if not curr_ay:
                curr_ay = db.query(AcademicYear).order_by(AcademicYear.id.desc()).first()

            if curr_ay:
                curr_enr = db.query(StudentEnrollment).filter(
                    StudentEnrollment.student_id == student.id,
                    StudentEnrollment.academic_year_id == curr_ay.id,
                ).first()
                if curr_enr:
                    if "class_name" in update_data:
                        curr_enr.class_name = student.class_name
                    if "section" in update_data:
                        curr_enr.section = student.section
                    if "status" in update_data:
                        curr_enr.status = student.status
                else:
                    new_enr = StudentEnrollment(
                        student_id=student.id,
                        academic_year_id=curr_ay.id,
                        class_name=student.class_name,
                        section=student.section,
                        status=student.status,
                    )
                    db.add(new_enr)

            db.commit(); _invalidate_dashboard_cache(db)
            db.refresh(student)

            # Automatically log student edit activity with diff
            try:
                from backend.app.services.audit_service import audit_service
                diff_desc = []
                for k, v in update_data.items():
                    if k in prev_snapshot and prev_snapshot[k] != getattr(student, k):
                        diff_desc.append(f"{k}: '{prev_snapshot[k]}' -> '{getattr(student, k)}'")
                
                details_text = f"Edited student '{student.full_name}' ({student.student_id}). " + (", ".join(diff_desc) if diff_desc else "Profile updated.")
                
                audit_service.log_event(
                    db=db,
                    action="STUDENT_EDITED",
                    module="STUDENTS",
                    details=details_text,
                    entity_type="Student",
                    entity_id=student.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    amount=student.monthly_fee,
                    previous_value=prev_snapshot,
                    new_value={k: getattr(student, k) for k in prev_snapshot.keys()},
                )
            except Exception as e:
                logger.warning(f"Failed to log student edit activity: {e}")

            logger.info(f"Student updated: ID {student.id}, Student ID {student.student_id}")
            return map_student_to_response(student)
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error updating student: {str(e)}", exc_info=True)
            raise AppException("Unable to update student information. Please try again.", status_code=500)

    @staticmethod
    def update_status(db: Session, student_id: int, new_status: str) -> StudentResponse:
        """
        Safely toggle student status between Active and Inactive only.
        Use archive_student() to archive a student.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        new_status_clean = new_status.strip().title() if new_status else "Active"
        if new_status_clean == "Leftschool":
            new_status_clean = "Left"

        if new_status_clean not in {"Active", "Left", "Graduated"}:
            raise AppException("Status must be 'Active', 'Left', or 'Graduated'.", status_code=400)

        old_status = student.status
        try:
            student.status = new_status_clean
            if new_status_clean == "Active":
                student.archive_reason = None
                student.archived_at = None
            else:
                student.archive_reason = new_status_clean
                student.archived_at = datetime.now(timezone.utc)

            db.commit(); _invalidate_dashboard_cache(db)
            db.refresh(student)

            # Automatically log status change
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="STUDENT_STATUS_CHANGED",
                    module="STUDENTS",
                    details=f"Changed status for student '{student.full_name}' ({student.student_id}) from '{old_status}' to '{new_status_clean}'.",
                    entity_type="Student",
                    entity_id=student.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    previous_value={"status": old_status},
                    new_value={"status": new_status_clean},
                )
            except Exception as e:
                logger.warning(f"Failed to log student status activity: {e}")

            logger.info(f"Student status changed: ID {student.id} -> {new_status_clean}")
            return map_student_to_response(student)
        except Exception as e:
            db.rollback()
            logger.error(f"Error changing student status: {str(e)}", exc_info=True)
            raise AppException("Unable to change student status. Please try again.", status_code=500)

    @staticmethod
    def archive_student(db: Session, student_id: int, reason: str) -> StudentResponse:
        """
        Move a student to non-active historical status: 'Graduated' or 'Left'.
        Sets status='Graduated' or 'Left', archive_reason, and archived_at timestamp.
        Historical students are excluded from future fee generation and the main active directory.
        All historical fee and payment records are preserved.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        reason_clean = reason.strip().title() if reason else ""
        if reason_clean in {"Left", "Leftschool", "Left_School"}:
            target_status = "Left"
            reason_clean = "Left"
        elif reason_clean == "Graduated":
            target_status = "Graduated"
        else:
            raise AppException("Reason must be 'Graduated' or 'Left'.", status_code=400)

        if student.status == target_status:
            raise AppException(
                f"Student {student.full_name} is already marked as {target_status}.",
                status_code=400,
            )

        old_status = student.status
        try:
            student.status = target_status
            student.archive_reason = reason_clean
            student.archived_at = datetime.now(timezone.utc)
            db.commit(); _invalidate_dashboard_cache(db)
            db.refresh(student)

            # Automatically log archive
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="STUDENT_ARCHIVED",
                    module="STUDENTS",
                    details=f"Archived student '{student.full_name}' ({student.student_id}) as '{target_status}'.",
                    entity_type="Student",
                    entity_id=student.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    previous_value={"status": old_status},
                    new_value={"status": target_status, "reason": reason_clean},
                )
            except Exception as e:
                logger.warning(f"Failed to log student archive activity: {e}")

            logger.info(
                f"Student status updated: ID {student.id} ({student.student_id}) -> {target_status}"
            )
            return map_student_to_response(student)
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error updating student lifecycle status: {str(e)}", exc_info=True)
            raise AppException("Unable to update student status. Please try again.", status_code=500)

    @staticmethod
    def restore_student(db: Session, student_id: int) -> StudentResponse:
        """
        Restore a graduated or left student back to Active status.
        Clears archive_reason and archived_at.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        if student.status == "Active":
            raise AppException(
                f"Student {student.full_name} is already Active.",
                status_code=400,
            )

        old_status = student.status
        try:
            student.status = "Active"
            student.archive_reason = None
            student.archived_at = None
            db.commit(); _invalidate_dashboard_cache(db)
            db.refresh(student)

            # Automatically log restore
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="STUDENT_RESTORED",
                    module="STUDENTS",
                    details=f"Restored student '{student.full_name}' ({student.student_id}) back to Active status.",
                    entity_type="Student",
                    entity_id=student.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    previous_value={"status": old_status},
                    new_value={"status": "Active"},
                )
            except Exception as e:
                logger.warning(f"Failed to log student restore activity: {e}")

            logger.info(f"Student restored to Active: ID {student.id} ({student.student_id})")
            return map_student_to_response(student)
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error restoring student: {str(e)}", exc_info=True)
            raise AppException("Unable to restore student. Please try again.", status_code=500)

    @staticmethod
    def delete_student(db: Session, student_id: int) -> dict:
        """
        Safely delete a student record, preserving full history in the Activity Log first.
        """
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        saved_name = student.full_name
        saved_code = student.student_id
        saved_class = student.class_name
        saved_fee = student.monthly_fee

        try:
            # 1. Log deletion activity BEFORE removing record
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db,
                action="STUDENT_DELETED",
                module="STUDENTS",
                details=f"Deleted student '{saved_name}' ({saved_code}) from {saved_class or 'General'}.",
                entity_type="Student",
                entity_id=student.id,
                student_id=student.id,
                student_name=saved_name,
                class_name=saved_class,
                amount=saved_fee,
                previous_value={
                    "student_id": saved_code,
                    "name": saved_name,
                    "class": saved_class,
                    "monthly_fee": saved_fee,
                },
            )

            # 2. Delete student
            db.delete(student)
            db.commit(); _invalidate_dashboard_cache(db)
            logger.info(f"Student deleted: ID {student_id} ({saved_name})")
            return {"success": True, "message": f"Student '{saved_name}' was deleted."}
        except Exception as e:
            db.rollback()
            logger.error(f"Error deleting student: {str(e)}", exc_info=True)
            raise AppException("Unable to delete student. Please try again.", status_code=500)

    @staticmethod
    def graduate_class(db: Session, class_name: str) -> dict:
        """
        Graduate all currently Active students in a class at once.
        Sets status='Graduated' and archive_reason='Graduated'.
        """
        students = (
            db.query(Student)
            .filter(
                Student.class_name.in_(class_aliases(class_name)),
                func.lower(Student.status) == "active",
            )
            .all()
        )

        if not students:
            raise AppException(
                f"No active students found in '{class_name}'.", status_code=404
            )

        try:
            now = datetime.now(timezone.utc)
            count = 0
            for student in students:
                student.status = "Graduated"
                student.archive_reason = "Graduated"
                student.archived_at = now
                count += 1

            db.commit(); _invalidate_dashboard_cache(db)

            # Automatically log class graduation
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="CLASS_GRADUATED",
                    module="STUDENTS",
                    details=f"Graduated entire class '{class_name}' ({count} students).",
                    class_name=class_name,
                    metadata={"graduated_count": count, "class_name": class_name},
                )
            except Exception as e:
                logger.warning(f"Failed to log class graduation activity: {e}")

            logger.info(f"Graduated entire class '{class_name}': {count} students graduated.")
            return {"graduated_count": count, "class_name": class_name}
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error graduating class '{class_name}': {str(e)}", exc_info=True)
            raise AppException("Unable to graduate class. Please try again.", status_code=500)



    @staticmethod
    def get_available_classes(db: Session) -> List[str]:
        """
        Return list of configured classes from SchoolClass table, merged with existing student classes.
        """
        from backend.app.models.academic import SchoolClass
        custom_classes = [c.name for c in db.query(SchoolClass).filter(SchoolClass.is_active == True).order_by(SchoolClass.display_order, SchoolClass.name).all()]
        db_student_classes = [r[0] for r in db.query(Student.class_name).distinct().all() if r[0]]
        # Classes that actually have students first: pages auto-select
        # the first class, and an empty default (Playgroup) first made
        # student dropdowns show "No students" despite full data.
        configured = dedupe_classes(custom_classes or DEFAULT_CLASSES)
        with_students = dedupe_classes(db_student_classes)
        # Classes with students first (canonical order), then the rest of
        # the canonical/configured list. Grade 5 and legacy Class 5 are
        # one entry, never duplicates.
        first = sorted(with_students, key=class_order_key)
        rest = [c for c in configured if c not in first]
        rest.sort(key=class_order_key)
        return first + rest


student_service = StudentService()
