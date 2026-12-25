from datetime import datetime, timezone, date
from typing import List, Optional, Set
import logging
from sqlalchemy import or_, and_, func
from sqlalchemy.orm import Session

from backend.app.models.sibling import StudentSibling
from backend.app.models.student import Student
from backend.app.models.fee_structure import FeeHead, StudentConcession
from backend.app.schemas.student import StudentCreate
from backend.app.schemas.sibling import (
    StudentSiblingSummaryItem,
    StudentWithSiblingsResponse,
)
from backend.app.services.student_service import student_service
from backend.app.services.dashboard_service import format_pkr
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)


import re

def sanitize_plain_text(val: Optional[str]) -> str:
    if not val:
        return ""
    # Strip script and style blocks with content
    cleaned = re.sub(r'(?i)<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>', '', str(val))
    cleaned = re.sub(r'(?i)<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>', '', cleaned)
    # Strip any other html tags
    cleaned = re.sub(r'<[^>]+>', '', cleaned)
    # Normalize whitespace
    return re.sub(r'\s+', ' ', cleaned).strip()


class SiblingService:
    @staticmethod
    def get_sibling_ids_for_student(db: Session, student_id: int) -> List[int]:
        """Fetch all student IDs that share a direct two-way sibling link with student_id."""
        pairs_1 = db.query(StudentSibling.student_id_2).filter(StudentSibling.student_id_1 == student_id).all()
        pairs_2 = db.query(StudentSibling.student_id_1).filter(StudentSibling.student_id_2 == student_id).all()
        
        ids: Set[int] = set()
        for (sid,) in pairs_1:
            ids.add(sid)
        for (sid,) in pairs_2:
            ids.add(sid)
        return list(ids)

    @staticmethod
    def get_all_sibling_counts_map(db: Session) -> dict:
        """Helper to count siblings for all students in one query pass for search lists."""
        all_links = db.query(StudentSibling.student_id_1, StudentSibling.student_id_2).all()
        counts: dict = {}
        for s1, s2 in all_links:
            counts[s1] = counts.get(s1, 0) + 1
            counts[s2] = counts.get(s2, 0) + 1
        return counts

    @staticmethod
    def map_student_item(
        s: Student,
        sibling_count: Optional[int] = None,
        db: Optional[Session] = None,
    ) -> StudentSiblingSummaryItem:
        if sibling_count is None:
            if db is not None:
                sibling_count = len(SiblingService.get_sibling_ids_for_student(db, s.id))
            else:
                sibling_count = 0

        monthly_fee = float(s.monthly_fee if s.monthly_fee is not None else 0.0)
        c_type = s.sibling_concession_type or "None"
        c_val = float(s.sibling_concession_value if s.sibling_concession_value is not None else 0.0)

        if c_type == "Percentage":
            conc_amt = round(monthly_fee * (c_val / 100.0), 2)
            formatted_conc = f"{c_val}% ({format_pkr(conc_amt)})"
        elif c_type == "Fixed Amount":
            conc_amt = min(monthly_fee, c_val)
            formatted_conc = format_pkr(conc_amt)
        else:
            conc_amt = min(monthly_fee, float(s.discount or 0.0))
            formatted_conc = format_pkr(conc_amt) if conc_amt > 0 else "None"

        net_fee = max(0.0, monthly_fee - conc_amt)

        clean_first = sanitize_plain_text(s.first_name)
        clean_last = sanitize_plain_text(s.last_name)
        raw_full = s.full_name
        clean_full = sanitize_plain_text(raw_full)
        if not clean_full:
            clean_full = f"{clean_first} {clean_last}".strip() or f"Student #{s.id}"

        return StudentSiblingSummaryItem(
            id=s.id,
            student_id=sanitize_plain_text(s.student_id) or f"STU-{s.id}",
            first_name=clean_first,
            last_name=clean_last,
            full_name=clean_full,
            father_name=sanitize_plain_text(s.father_name),
            guardian_phone=sanitize_plain_text(s.guardian_phone),
            class_name=sanitize_plain_text(s.class_name) or "General",
            section=sanitize_plain_text(s.section) if s.section else None,
            status=s.status or "Active",
            monthly_fee=monthly_fee,
            discount=float(s.discount or 0.0),
            net_fee=net_fee,
            sibling_concession_type=c_type,
            sibling_concession_value=c_val,
            sibling_count=sibling_count,
            formatted_monthly_fee=format_pkr(monthly_fee),
            formatted_discount=format_pkr(float(s.discount or 0.0)),
            formatted_net_fee=format_pkr(net_fee),
            formatted_concession=formatted_conc,
        )

    @staticmethod
    def search_students(
        db: Session,
        search: Optional[str] = None,
        limit: int = 50,
    ) -> List[StudentSiblingSummaryItem]:
        query = db.query(Student).filter(Student.status == "Active")

        if search and search.strip():
            term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    Student.first_name.ilike(term),
                    Student.last_name.ilike(term),
                    Student.student_id.ilike(term),
                    Student.father_name.ilike(term),
                    Student.class_name.ilike(term),
                    Student.guardian_phone.ilike(term),
                )
            )

        students = query.order_by(Student.class_name.asc(), Student.first_name.asc()).limit(limit).all()
        counts_map = SiblingService.get_all_sibling_counts_map(db)

        return [
            SiblingService.map_student_item(s, sibling_count=counts_map.get(s.id, 0))
            for s in students
        ]

    @staticmethod
    def get_student_with_siblings(db: Session, student_id: int) -> StudentWithSiblingsResponse:
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        sibling_ids = SiblingService.get_sibling_ids_for_student(db, student_id)
        siblings = db.query(Student).filter(Student.id.in_(sibling_ids)).all() if sibling_ids else []

        counts_map = SiblingService.get_all_sibling_counts_map(db)

        student_item = SiblingService.map_student_item(student, sibling_count=len(sibling_ids))
        siblings_items = [
            SiblingService.map_student_item(sib, sibling_count=counts_map.get(sib.id, 0))
            for sib in siblings
        ]

        return StudentWithSiblingsResponse(
            student=student_item,
            siblings=siblings_items,
        )

    @staticmethod
    def link_siblings(db: Session, student_id_1: int, student_id_2: int) -> StudentWithSiblingsResponse:
        if student_id_1 == student_id_2:
            raise AppException("A student cannot be added as a sibling to themselves.", status_code=400)

        s1 = db.query(Student).filter(Student.id == student_id_1).first()
        s2 = db.query(Student).filter(Student.id == student_id_2).first()
        if not s1 or not s2:
            raise AppException("One or both students not found.", status_code=404)

        id1 = min(student_id_1, student_id_2)
        id2 = max(student_id_1, student_id_2)

        # Check existing relationship
        existing = (
            db.query(StudentSibling)
            .filter(StudentSibling.student_id_1 == id1, StudentSibling.student_id_2 == id2)
            .first()
        )
        if existing:
            # Already linked: return current state
            return SiblingService.get_student_with_siblings(db, student_id_1)

        try:
            link = StudentSibling(student_id_1=id1, student_id_2=id2)
            db.add(link)
            db.commit()

            # Automatically log sibling linking
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="SIBLING_RELATIONSHIP_ADDED",
                    module="STUDENTS",
                    details=f"Linked siblings: '{s1.full_name}' ({s1.student_id}) and '{s2.full_name}' ({s2.student_id}).",
                    entity_type="StudentSibling",
                    student_id=s1.id,
                    student_name=s1.full_name,
                    metadata={"student_id_1": s1.id, "student_id_2": s2.id, "name_1": s1.full_name, "name_2": s2.full_name},
                )
            except Exception as e:
                logger.warning(f"Failed to log sibling linking: {e}")

            logger.info(f"Created two-way sibling link: {s1.full_name} ({s1.id}) <-> {s2.full_name} ({s2.id})")
            return SiblingService.get_student_with_siblings(db, student_id_1)
        except Exception as e:
            db.rollback()
            logger.error(f"Error linking siblings {student_id_1} and {student_id_2}: {e}", exc_info=True)
            raise AppException("Unable to link siblings. Please try again.", status_code=500)

    @staticmethod
    def unlink_siblings(db: Session, student_id_1: int, student_id_2: int) -> StudentWithSiblingsResponse:
        id1 = min(student_id_1, student_id_2)
        id2 = max(student_id_1, student_id_2)

        s1 = db.query(Student).filter(Student.id == student_id_1).first()
        s2 = db.query(Student).filter(Student.id == student_id_2).first()
        s1_name = s1.full_name if s1 else f"Student #{student_id_1}"
        s2_name = s2.full_name if s2 else f"Student #{student_id_2}"

        link = (
            db.query(StudentSibling)
            .filter(StudentSibling.student_id_1 == id1, StudentSibling.student_id_2 == id2)
            .first()
        )
        if not link:
            # Nothing to unlink
            return SiblingService.get_student_with_siblings(db, student_id_1)

        try:
            db.delete(link)
            db.commit()

            # Automatically log sibling unlinking
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="SIBLING_RELATIONSHIP_REMOVED",
                    module="STUDENTS",
                    details=f"Unlinked sibling relationship between '{s1_name}' and '{s2_name}'.",
                    entity_type="StudentSibling",
                    student_id=student_id_1,
                    student_name=s1_name,
                    metadata={"student_id_1": student_id_1, "student_id_2": student_id_2},
                )
            except Exception as e:
                logger.warning(f"Failed to log sibling unlinking: {e}")

            logger.info(f"Unlinked siblings {student_id_1} <-> {student_id_2}")
            return SiblingService.get_student_with_siblings(db, student_id_1)
        except Exception as e:
            db.rollback()
            logger.error(f"Error unlinking siblings {student_id_1} and {student_id_2}: {e}", exc_info=True)
            raise AppException("Unable to remove sibling relationship.", status_code=500)

    @staticmethod
    def enroll_new_sibling(
        db: Session,
        anchor_student_id: int,
        student_data: StudentCreate,
    ) -> StudentWithSiblingsResponse:
        anchor = db.query(Student).filter(Student.id == anchor_student_id).first()
        if not anchor:
            raise AppException("Anchor student record not found.", status_code=404)

        # Prefill father name or phone from anchor if not specified
        if not student_data.father_name and anchor.father_name:
            student_data.father_name = anchor.father_name
        if not student_data.guardian_phone and anchor.guardian_phone:
            student_data.guardian_phone = anchor.guardian_phone

        created = student_service.create_student(db, student_data)
        logger.info(f"Enrolled student {created.id} ({created.full_name})")

        # Automatically create two-way sibling link
        return SiblingService.link_siblings(db, anchor_student_id, created.id)

    @staticmethod
    def apply_concession(
        db: Session,
        student_id: int,
        concession_type: str,
        concession_value: float,
    ) -> StudentSiblingSummaryItem:
        student = db.query(Student).filter(Student.id == student_id).first()
        if not student:
            raise AppException("Student record not found.", status_code=404)

        monthly_fee = float(student.monthly_fee or 0.0)

        if concession_value < 0:
            raise AppException("Concession value cannot be negative.", status_code=400)

        if concession_type == "Percentage":
            if concession_value > 100.0:
                raise AppException("Concession percentage cannot exceed 100%.", status_code=400)
            calculated_discount = round(monthly_fee * (concession_value / 100.0), 2)
        elif concession_type == "Fixed Amount":
            if concession_value > monthly_fee:
                raise AppException(
                    f"Concession fixed amount (Rs. {concession_value:,.2f}) cannot exceed monthly fee (Rs. {monthly_fee:,.2f}).",
                    status_code=400,
                )
            calculated_discount = min(monthly_fee, float(concession_value))
        else:  # "None"
            calculated_discount = 0.0
            concession_value = 0.0

        prev_snapshot = {
            "sibling_concession_type": student.sibling_concession_type,
            "sibling_concession_value": student.sibling_concession_value,
            "discount": student.discount,
        }

        try:
            student.sibling_concession_type = concession_type
            student.sibling_concession_value = concession_value
            student.discount = calculated_discount

            # Sync with StudentConcession system table for automated billing
            # Exact standard head in the student's own school first:
            # a renamed/legacy "%Tuition%" head must not capture the
            # concession row away from the structure's tuition item.
            tuition_head = (
                db.query(FeeHead)
                .filter(
                    FeeHead.is_active == True,
                    FeeHead.fee_type == "Recurring",
                    FeeHead.name == "Tuition Fee",
                    FeeHead.school_id == student.school_id,
                )
                .first()
            )
            if not tuition_head:
                tuition_head = (
                    db.query(FeeHead)
                    .filter(
                        FeeHead.is_active == True,
                        FeeHead.fee_type == "Recurring",
                        FeeHead.name.ilike("%Tuition%"),
                        FeeHead.school_id == student.school_id,
                    )
                    .first()
                )
            if not tuition_head:
                tuition_head = (
                    db.query(FeeHead)
                    .filter(FeeHead.is_active == True,
                            FeeHead.fee_type == "Recurring",
                            FeeHead.school_id == student.school_id)
                    .first()
                )

            if tuition_head:
                conc_record = (
                    db.query(StudentConcession)
                    .filter(
                        StudentConcession.student_id == student.id,
                        StudentConcession.fee_head_id == tuition_head.id,
                    )
                    .first()
                )

                if concession_type != "None" and concession_value > 0:
                    if conc_record:
                        conc_record.concession_type = concession_type
                        conc_record.value = concession_value
                        conc_record.is_active = True
                        conc_record.reason = "Sibling Concession"
                        conc_record.effective_from = datetime.now(
                            timezone.utc).strftime("%Y-%m-01")
                        conc_record.effective_to = None
                    else:
                        new_conc = StudentConcession(
                            student_id=student.id,
                            fee_head_id=tuition_head.id,
                            concession_type=concession_type,
                            value=concession_value,
                            # First of month: generation compares against the
                            # 1st, so a mid-month date skipped this month.
                            effective_from=datetime.now(timezone.utc).strftime("%Y-%m-01"),
                            reason="Sibling Concession",
                            is_active=True,
                        )
                        db.add(new_conc)
                elif conc_record:
                    conc_record.is_active = False

            db.commit()
            db.refresh(student)

            # Automatically log sibling concession change
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="SIBLING_CONCESSION_CHANGED",
                    module="FEES",
                    details=f"Updated sibling concession for '{student.full_name}' to {concession_type} {concession_value}.",
                    entity_type="Student",
                    entity_id=student.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    previous_value=prev_snapshot,
                    new_value={
                        "sibling_concession_type": concession_type,
                        "sibling_concession_value": concession_value,
                        "discount": calculated_discount,
                    },
                )
            except Exception as e:
                logger.warning(f"Failed to log sibling concession change: {e}")

            logger.info(
                f"Applied sibling concession to {student.full_name}: {concession_type} {concession_value} (Discount: {calculated_discount})"
            )
            return SiblingService.map_student_item(student, db=db)
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error applying sibling concession: {e}", exc_info=True)
            raise AppException("Unable to update sibling concession. Please try again.", status_code=500)


sibling_service = SiblingService()
