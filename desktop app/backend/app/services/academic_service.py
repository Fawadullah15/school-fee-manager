from datetime import date, datetime, timezone
import logging
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func, distinct
from fastapi import HTTPException, status

from backend.app.models.academic import SchoolClass, SchoolSection, AcademicYear, StudentEnrollment
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem, StudentConcession
from backend.app.models.monthly_fee import FeeGenerationBatch, MonthlyFee, MonthlyFeeItem
from backend.app.models.payment import Payment, PaymentAllocation
from backend.app.models.audit import AuditLog
from backend.app.models.settings import SystemSetting
from backend.app.schemas.academic import (
    SchoolClassCreate,
    SchoolClassUpdate,
    SchoolSectionCreate,
    SchoolSectionUpdate,
    AcademicYearCreate,
    AcademicYearUpdate,
    AcademicYearResponse,
    StudentEnrollmentResponse,
    StudentEnrollmentHistoryItem,
    EnrolledStudentItem,
    ClassPromotionRequest,
    ClassPromotionResponse,
)
from backend.app.core.security import verify_pin
from backend.app.core.class_names import canonical_class_name, class_aliases, class_order_key

logger = logging.getLogger(__name__)


class AcademicService:
    """
    Manages custom school classes, sections, safe deletion guards,
    and system-wide factory reset operations.
    """

    def get_classes(self, db: Session, active_only: bool = False) -> List[SchoolClass]:
        q = db.query(SchoolClass)
        if active_only:
            q = q.filter(SchoolClass.is_active == True)
        rows = q.all()
        # Canonical display: legacy "Class N" shows as "Grade N", duplicates
        # (Grade N + Class N rows) collapse to one, canonical order.
        seen, out = set(), []
        for row in sorted(rows, key=lambda r: (class_order_key(r.name), r.display_order or 0)):
            canon = canonical_class_name(row.name)
            if canon in seen:
                continue
            seen.add(canon); row.name = canon; out.append(row)
        return out

    def get_class(self, db: Session, class_id: int) -> Optional[SchoolClass]:
        return db.query(SchoolClass).filter(SchoolClass.id == class_id).first()

    def create_class(self, db: Session, payload: SchoolClassCreate) -> SchoolClass:
        canon = canonical_class_name(payload.name)
        existing = db.query(SchoolClass).filter(
            func.lower(SchoolClass.name).in_([a.lower() for a in class_aliases(canon)])
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"A class named '{payload.name.strip()}' already exists.",
            )
        new_class = SchoolClass(
            name=canon,
            description=payload.description.strip() if payload.description else None,
            display_order=payload.display_order,
            is_active=payload.is_active,
        )
        db.add(new_class)
        db.commit()
        db.refresh(new_class)
        return new_class

    def update_class(self, db: Session, class_id: int, payload: SchoolClassUpdate) -> SchoolClass:
        school_class = self.get_class(db, class_id)
        if not school_class:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Class not found.",
            )
        if payload.name is not None:
            name_clean = canonical_class_name(payload.name)
            existing = db.query(SchoolClass).filter(
                func.lower(SchoolClass.name).in_([a.lower() for a in class_aliases(name_clean)]),
                SchoolClass.id != class_id,
            ).first()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"A class named '{name_clean}' already exists.",
                )
            school_class.name = name_clean
        if payload.description is not None:
            school_class.description = payload.description.strip() if payload.description else None
        if payload.display_order is not None:
            school_class.display_order = payload.display_order
        if payload.is_active is not None:
            school_class.is_active = payload.is_active

        db.commit()
        db.refresh(school_class)
        return school_class

    def delete_class(self, db: Session, class_id: int) -> bool:
        school_class = self.get_class(db, class_id)
        if not school_class:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Class not found.",
            )
        # Safe Delete Check: Are any students assigned to this class name?
        student_count = db.query(Student).filter(
            Student.class_name.in_(class_aliases(school_class.name))
        ).count()
        if student_count > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot delete class '{school_class.name}' because {student_count} student(s) are currently enrolled in it. Deactivate or reassign them first.",
            )
        # Check fee structures
        fee_struct_count = db.query(FeeStructure).filter(
            FeeStructure.class_name.in_(class_aliases(school_class.name))
        ).count()
        if fee_struct_count > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot delete class '{school_class.name}' because fee structures are configured for it.",
            )
        db.delete(school_class)
        db.commit()
        return True

    # ── Section Methods ──
    def create_section(self, db: Session, class_id: int, payload: SchoolSectionCreate) -> SchoolSection:
        school_class = self.get_class(db, class_id)
        if not school_class:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Class not found.",
            )
        existing = db.query(SchoolSection).filter(
            SchoolSection.class_id == class_id,
            func.lower(SchoolSection.name) == payload.name.strip().lower(),
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Section '{payload.name.strip()}' already exists in this class.",
            )
        new_sec = SchoolSection(
            class_id=class_id,
            name=payload.name.strip(),
            capacity=payload.capacity,
            display_order=payload.display_order,
            is_active=payload.is_active,
        )
        db.add(new_sec)
        db.commit()
        db.refresh(new_sec)
        return new_sec

    def update_section(self, db: Session, section_id: int, payload: SchoolSectionUpdate) -> SchoolSection:
        sec = db.query(SchoolSection).filter(SchoolSection.id == section_id).first()
        if not sec:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Section not found.",
            )
        if payload.name is not None:
            name_clean = payload.name.strip()
            existing = db.query(SchoolSection).filter(
                SchoolSection.class_id == sec.class_id,
                func.lower(SchoolSection.name) == name_clean.lower(),
                SchoolSection.id != section_id,
            ).first()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Section '{name_clean}' already exists in this class.",
                )
            sec.name = name_clean
        if payload.capacity is not None:
            sec.capacity = payload.capacity
        if payload.display_order is not None:
            sec.display_order = payload.display_order
        if payload.is_active is not None:
            sec.is_active = payload.is_active

        db.commit()
        db.refresh(sec)
        return sec

    def delete_section(self, db: Session, section_id: int) -> bool:
        sec = db.query(SchoolSection).filter(SchoolSection.id == section_id).first()
        if not sec:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Section not found.",
            )
        # Safe Delete Check
        cls = sec.school_class
        if cls:
            student_count = db.query(Student).filter(
                func.lower(Student.class_name) == cls.name.lower(),
                func.lower(Student.section) == sec.name.lower(),
            ).count()
            if student_count > 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Cannot delete section '{sec.name}' because {student_count} student(s) are assigned to it.",
                )
        db.delete(sec)
        db.commit()
        return True

    # ── Academic Year Management ──
    def get_academic_years(self, db: Session, active_only: bool = False) -> List[AcademicYearResponse]:
        q = db.query(AcademicYear)
        if active_only:
            q = q.filter(AcademicYear.is_active == True)
        years = q.order_by(AcademicYear.id.desc()).all()

        results: List[AcademicYearResponse] = []
        for y in years:
            cnt = db.query(StudentEnrollment).filter(StudentEnrollment.academic_year_id == y.id).count()
            results.append(
                AcademicYearResponse(
                    id=y.id,
                    name=y.name,
                    start_date=y.start_date,
                    end_date=y.end_date,
                    is_current=y.is_current,
                    is_active=y.is_active,
                    description=y.description,
                    created_at=y.created_at,
                    updated_at=y.updated_at,
                    student_count=cnt,
                )
            )
        return results

    def get_academic_year(self, db: Session, year_id: int) -> Optional[AcademicYear]:
        return db.query(AcademicYear).filter(AcademicYear.id == year_id).first()

    def get_current_academic_year(self, db: Session) -> Optional[AcademicYear]:
        curr = db.query(AcademicYear).filter(AcademicYear.is_current == True).first()
        if not curr:
            curr = db.query(AcademicYear).order_by(AcademicYear.id.desc()).first()
        return curr

    def create_academic_year(self, db: Session, payload: AcademicYearCreate) -> AcademicYear:
        clean_name = payload.name.strip()
        existing = db.query(AcademicYear).filter(
            func.lower(AcademicYear.name) == clean_name.lower()
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"An Academic Year named '{clean_name}' already exists.",
            )

        existing_count = db.query(AcademicYear).count()
        set_current = payload.is_current or (existing_count == 0)

        if set_current:
            db.query(AcademicYear).update({AcademicYear.is_current: False})

        new_year = AcademicYear(
            name=clean_name,
            start_date=payload.start_date,
            end_date=payload.end_date,
            is_current=set_current,
            is_active=payload.is_active,
            description=payload.description.strip() if payload.description else None,
        )
        db.add(new_year)
        db.commit()
        db.refresh(new_year)
        return new_year

    def update_academic_year(self, db: Session, year_id: int, payload: AcademicYearUpdate) -> AcademicYear:
        ay = self.get_academic_year(db, year_id)
        if not ay:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Academic Year not found.",
            )

        if payload.name is not None:
            clean_name = payload.name.strip()
            existing = db.query(AcademicYear).filter(
                func.lower(AcademicYear.name) == clean_name.lower(),
                AcademicYear.id != year_id,
            ).first()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"An Academic Year named '{clean_name}' already exists.",
                )
            ay.name = clean_name

        if payload.start_date is not None:
            ay.start_date = payload.start_date
        if payload.end_date is not None:
            ay.end_date = payload.end_date
        if payload.is_active is not None:
            ay.is_active = payload.is_active
        if payload.description is not None:
            ay.description = payload.description.strip() if payload.description else None

        if payload.is_current is True:
            db.query(AcademicYear).filter(AcademicYear.id != year_id).update({AcademicYear.is_current: False})
            ay.is_current = True

        db.commit()
        db.refresh(ay)
        return ay

    def set_current_academic_year(self, db: Session, year_id: int) -> AcademicYear:
        ay = self.get_academic_year(db, year_id)
        if not ay:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Academic Year not found.",
            )
        db.query(AcademicYear).update({AcademicYear.is_current: False})
        ay.is_current = True
        db.commit()
        db.refresh(ay)
        return ay

    # ── Student Enrollment & Promotion ──
    def get_students_for_class(
        self,
        db: Session,
        class_name: str,
        section: Optional[str] = None,
        academic_year_id: Optional[int] = None,
        target_academic_year_id: Optional[int] = None,
    ) -> List[EnrolledStudentItem]:
        return self.get_students_for_year_and_class(
            db=db,
            academic_year_id=academic_year_id,
            class_name=class_name,
            section=section,
            target_academic_year_id=target_academic_year_id,
        )

    def get_students_for_year_and_class(
        self,
        db: Session,
        academic_year_id: Optional[int],
        class_name: str,
        section: Optional[str] = None,
        target_academic_year_id: Optional[int] = None,
    ) -> List[EnrolledStudentItem]:
        if not academic_year_id:
            curr_ay = self.get_current_academic_year(db)
            if not curr_ay:
                return []
            academic_year_id = curr_ay.id

        q = (
            db.query(StudentEnrollment, Student)
            .join(Student, StudentEnrollment.student_id == Student.id)
            .filter(
                StudentEnrollment.academic_year_id == academic_year_id,
                func.lower(StudentEnrollment.class_name) == class_name.strip().lower(),
                Student.status == "Active",
            )
        )
        if section and section.strip():
            q = q.filter(func.lower(StudentEnrollment.section) == section.strip().lower())

        enrollments_with_students = q.order_by(Student.first_name, Student.student_id).all()

        results: List[EnrolledStudentItem] = []
        for enr, stud in enrollments_with_students:
            is_already_promoted = False
            target_class_desc = None

            if target_academic_year_id:
                target_enr = db.query(StudentEnrollment).filter(
                    StudentEnrollment.student_id == stud.id,
                    StudentEnrollment.academic_year_id == target_academic_year_id,
                ).first()
                if target_enr:
                    is_already_promoted = True
                    target_class_desc = f"{target_enr.class_name}{'-' + target_enr.section if target_enr.section else ''}"

            results.append(
                EnrolledStudentItem(
                    id=stud.id,
                    student_id=stud.student_id or f"STU-{stud.id}",
                    full_name=stud.full_name,
                    father_name=stud.father_name or "",
                    guardian_phone=stud.guardian_phone or "",
                    class_name=enr.class_name,
                    section=enr.section,
                    enrollment_status=enr.status,
                    is_already_promoted=is_already_promoted,
                    target_enrollment_class=target_class_desc,
                )
            )
        return results

    def get_student_enrollment_history(self, db: Session, student_id: int) -> List[StudentEnrollmentHistoryItem]:
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student not found.",
            )

        enrollments = (
            db.query(StudentEnrollment, AcademicYear)
            .join(AcademicYear, StudentEnrollment.academic_year_id == AcademicYear.id)
            .filter(StudentEnrollment.student_id == student_id)
            .order_by(AcademicYear.id.desc(), StudentEnrollment.id.desc())
            .all()
        )

        history: List[StudentEnrollmentHistoryItem] = []
        for enr, ay in enrollments:
            promoted_to_desc = None
            if enr.promoted_to_enrollment_id:
                to_enr = db.query(StudentEnrollment).filter(StudentEnrollment.id == enr.promoted_to_enrollment_id).first()
                if to_enr:
                    promoted_to_desc = f"{to_enr.class_name}{'-' + to_enr.section if to_enr.section else ''}"

            history.append(
                StudentEnrollmentHistoryItem(
                    enrollment_id=enr.id,
                    academic_year_id=ay.id,
                    academic_year_name=ay.name,
                    is_current_year=ay.is_current,
                    class_name=enr.class_name,
                    section=enr.section,
                    status=enr.status,
                    promotion_date=enr.promotion_date,
                    promoted_to_class=promoted_to_desc,
                )
            )
        return history

    def promote_students(
        self,
        db: Session,
        payload: ClassPromotionRequest,
        current_user: User,
    ) -> ClassPromotionResponse:
        # Resolve source academic year
        if payload.source_academic_year_id:
            source_ay = self.get_academic_year(db, payload.source_academic_year_id)
        else:
            source_ay = self.get_current_academic_year(db)

        if not source_ay:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Source Academic Year not found.",
            )

        # Resolve target academic year
        if payload.target_academic_year_id:
            target_ay = self.get_academic_year(db, payload.target_academic_year_id)
        else:
            target_ay = source_ay

        if not target_ay:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Target Academic Year not found.",
            )

        source_cls = payload.source_class.strip()
        source_sec = payload.source_section.strip() if payload.source_section else None
        target_cls = payload.target_class.strip()
        target_sec = payload.target_section.strip() if payload.target_section else None
        action = (payload.action or "promote").strip().lower()

        # Validation: cannot promote to the exact same academic year AND same class/section
        if source_ay.id == target_ay.id and source_cls.lower() == target_cls.lower() and (source_sec or "").lower() == (target_sec or "").lower():
            if action != "repeat":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Source class and destination class cannot be identical within the same academic year.",
                )

        # Validate target class exists
        target_class_obj = db.query(SchoolClass).filter(
            func.lower(SchoolClass.name) == target_cls.lower()
        ).first()
        if not target_class_obj:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Destination class '{target_cls}' does not exist in configured school classes.",
            )

        if target_sec:
            valid_sec = db.query(SchoolSection).filter(
                SchoolSection.class_id == target_class_obj.id,
                func.lower(SchoolSection.name) == target_sec.lower(),
            ).first()
            if not valid_sec:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Section '{target_sec}' is not configured under class '{target_cls}'.",
                )

        # Fetch requested students
        students = db.query(Student).filter(
            Student.id.in_(payload.student_ids),
            Student.status == "Active",
        ).all()

        if not students:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No eligible active students found for promotion.",
            )

        today = date.today()
        promoted_ids: List[int] = []
        already_promoted_count = 0

        for s in students:
            # Find source enrollment
            source_enr = db.query(StudentEnrollment).filter(
                StudentEnrollment.student_id == s.id,
                StudentEnrollment.academic_year_id == source_ay.id,
            ).first()

            # Check if target enrollment already exists in target academic year
            existing_target_enr = db.query(StudentEnrollment).filter(
                StudentEnrollment.student_id == s.id,
                StudentEnrollment.academic_year_id == target_ay.id,
            ).first()

            if existing_target_enr:
                # Update existing enrollment in target year to avoid duplicate row
                existing_target_enr.class_name = target_class_obj.name
                existing_target_enr.section = target_sec if target_sec else None
                existing_target_enr.status = "Active"
                existing_target_enr.promotion_date = today
                if source_enr:
                    existing_target_enr.promoted_from_enrollment_id = source_enr.id
                already_promoted_count += 1
                new_enr = existing_target_enr
            else:
                # Create brand new enrollment record for the target academic year
                new_enr = StudentEnrollment(
                    student_id=s.id,
                    academic_year_id=target_ay.id,
                    class_name=target_class_obj.name,
                    section=target_sec if target_sec else None,
                    status="Active",
                    promoted_from_enrollment_id=source_enr.id if source_enr else None,
                    promotion_date=today,
                )
                db.add(new_enr)
                db.flush()

            # Update source enrollment status
            if source_enr:
                source_enr.status = "Repeated" if action == "repeat" else "Promoted"
                source_enr.promoted_to_enrollment_id = new_enr.id

            # If target academic year is the current active year, sync student's current class
            if target_ay.is_current:
                s.class_name = target_class_obj.name
                s.section = target_sec if target_sec else None

            promoted_ids.append(s.id)

        target_display = f"{target_ay.name} {target_class_obj.name}{'-' + target_sec if target_sec else ''}"

        # Audit log
        try:
            from backend.app.services.audit_service import audit_service
            audit_service.log_event(
                db=db,
                user_id=current_user.id if current_user else None,
                username=current_user.username if current_user else "System",
                action="STUDENTS_PROMOTED",
                module="PROMOTION",
                details=f"Promoted {len(promoted_ids)} student(s) from '{source_ay.name} {source_cls}{'-' + source_sec if source_sec else ''}' to '{target_display}'.",
                class_name=target_class_obj.name,
                metadata={
                    "promoted_count": len(promoted_ids),
                    "source_class": source_cls,
                    "target_class": target_class_obj.name,
                    "target_academic_year": target_ay.name,
                    "student_ids": promoted_ids,
                },
                status="SUCCESS",
            )
        except Exception as e:
            logger.warning(f"Failed to log class promotion: {e}")

        db.commit()

        return ClassPromotionResponse(
            success=True,
            promoted_count=len(promoted_ids),
            already_promoted_count=already_promoted_count,
            message=f"Successfully processed promotion for {len(promoted_ids)} student(s) to {target_display}.",
            promoted_student_ids=promoted_ids,
            target_academic_year_name=target_ay.name,
            target_class=target_class_obj.name,
            target_section=target_sec,
        )

    # ── Factory Reset ──
    def perform_factory_reset(
        self,
        db: Session,
        admin_pin: str,
        confirmation_phrase: str,
        current_admin: User,
    ) -> bool:
        """
        Safely performs complete local factory reset in an atomic transaction:
        - Deletes all students, concessions, fees, batches, payments, receipts, allocations
        - Deletes custom classes & sections
        - Resets school settings & preferences to defaults
        - Deletes all staff and user accounts (triggering initial setup flow)
        - Preserves local LicenseInfo identity and backup infrastructure
        """
        if confirmation_phrase.strip().upper() != "RESET":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Confirmation phrase must exactly match 'RESET'.",
            )

        if not verify_pin(admin_pin, current_admin.pin_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid administrator PIN. Factory reset cancelled.",
            )

        # Phase 2: reset is scoped to the admin's own school. Bulk
        # deletes bypass the tenancy select filter, so every delete
        # carries an explicit school_id condition -- a school admin
        # must never wipe another school, and installation-global
        # settings/secrets (auth secret, installation code, backup
        # settings, platform support contact) always survive.
        from backend.app.db.tenancy import active_tenant
        school_id = (active_tenant(db)
                     or getattr(current_admin, "school_id", None) or 1)
        try:
            def _wipe(model):
                return (db.query(model)
                        .filter(model.school_id == school_id)
                        .delete(synchronize_session=False))

            # 1. Financial Allocations & Payments
            _wipe(PaymentAllocation)
            _wipe(Payment)

            # 2. Monthly Fees & Items & Batches
            _wipe(MonthlyFeeItem)
            _wipe(MonthlyFee)
            _wipe(FeeGenerationBatch)

            # 3. Concessions & Fee Structures
            _wipe(StudentConcession)
            _wipe(FeeStructureItem)
            _wipe(FeeStructure)
            _wipe(FeeHead)

            # 4. Students
            _wipe(Student)

            # 5. Academic Classes & Sections
            _wipe(SchoolSection)
            _wipe(SchoolClass)

            # 6. Audit Logs (this school only)
            _wipe(AuditLog)

            # 7. This school's settings only (profile, theme, late
            # fee, SMS, WhatsApp, security, support contact...)
            from backend.app.db.tenancy import setting_belongs_to_school
            own_keys = [k for (k,) in db.query(SystemSetting.key).all()
                        if setting_belongs_to_school(k, school_id)]
            if own_keys:
                (db.query(SystemSetting)
                 .filter(SystemSetting.key.in_(own_keys))
                 .delete(synchronize_session=False))

            # 8. This school's staff/users (single-school installs
            # return to First-Run Setup; other schools keep theirs).
            # The platform super-admin account is never deleted here.
            (db.query(User)
             .filter(User.school_id == school_id,
                     User.is_super_admin.is_(False))
             .delete(synchronize_session=False))

            db.commit()
            logger.info("Factory Reset successfully executed. System returned to initial setup state.")
            return True
        except Exception as e:
            db.rollback()
            logger.error(f"Factory Reset failed with error: {str(e)}", exc_info=True)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Factory reset encountered a database error and was safely rolled back.",
            )


academic_service = AcademicService()
