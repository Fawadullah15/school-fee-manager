from typing import List, Optional
import logging
from sqlalchemy.orm import Session
from backend.app.models.fee_structure import StudentConcession, FeeHead
from backend.app.models.student import Student
from backend.app.schemas.fee_structure import (
    StudentConcessionCreate,
    StudentConcessionUpdate,
    StudentConcessionResponse,
)
from backend.app.core.errors import AppException
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)


def map_concession_to_response(c: StudentConcession) -> StudentConcessionResponse:
    student_name = c.student.full_name if c.student else "Unknown Student"
    student_id_code = c.student.student_id if c.student else "—"
    student_class = c.student.class_name if c.student else "—"
    fee_head_name = c.fee_head.name if c.fee_head else "General Fee"

    if c.concession_type == "Percentage":
        formatted_val = f"{c.value:.0f}%" if c.value == int(c.value) else f"{c.value:.1f}%"
    else:
        formatted_val = format_pkr(c.value)

    return StudentConcessionResponse(
        id=c.id,
        student_id=c.student_id,
        fee_head_id=c.fee_head_id,
        concession_type=c.concession_type,
        value=c.value,
        formatted_value=formatted_val,
        effective_from=c.effective_from,
        effective_to=c.effective_to,
        reason=c.reason,
        is_active=c.is_active,
        student_name=student_name,
        student_id_code=student_id_code,
        student_class=student_class,
        fee_head_name=fee_head_name,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


class ConcessionService:
    @staticmethod
    def get_all(
        db: Session,
        student_id: Optional[int] = None,
        fee_head_id: Optional[int] = None,
        is_active: Optional[bool] = None,
    ) -> List[StudentConcessionResponse]:
        query = db.query(StudentConcession)
        if student_id is not None:
            query = query.filter(StudentConcession.student_id == student_id)
        if fee_head_id is not None:
            query = query.filter(StudentConcession.fee_head_id == fee_head_id)
        if is_active is not None:
            query = query.filter(StudentConcession.is_active == is_active)

        concessions = query.order_by(StudentConcession.id.desc()).all()
        return [map_concession_to_response(c) for c in concessions]

    @staticmethod
    def get_by_id(db: Session, conc_id: int) -> StudentConcessionResponse:
        c = db.query(StudentConcession).filter(StudentConcession.id == conc_id).first()
        if not c:
            raise AppException("Student concession record not found.", status_code=404)
        return map_concession_to_response(c)

    @staticmethod
    def create(db: Session, conc_in: StudentConcessionCreate) -> StudentConcessionResponse:
        # Verify student exists
        student = db.query(Student).filter(Student.id == conc_in.student_id).first()
        if not student:
            raise AppException("Selected student was not found.", status_code=404)

        # Verify fee head exists
        head = db.query(FeeHead).filter(FeeHead.id == conc_in.fee_head_id).first()
        if not head:
            raise AppException("Selected fee head was not found.", status_code=404)

        if conc_in.is_active and db.query(StudentConcession).filter(
                StudentConcession.student_id == conc_in.student_id,
                StudentConcession.fee_head_id == conc_in.fee_head_id,
                StudentConcession.is_active == True).first():  # noqa: E712
            raise AppException(
                "An active concession already exists for this student and fee head; update or deactivate it first.",
                status_code=400)
        try:
            concession = StudentConcession(
                student_id=conc_in.student_id,
                fee_head_id=conc_in.fee_head_id,
                concession_type=conc_in.concession_type,
                value=conc_in.value,
                effective_from=conc_in.effective_from,
                effective_to=conc_in.effective_to,
                reason=conc_in.reason,
                is_active=conc_in.is_active,
            )
            db.add(concession)
            db.commit()
            db.refresh(concession)

            # Automatically log concession creation
            try:
                from backend.app.services.audit_service import audit_service
                audit_service.log_event(
                    db=db,
                    action="CONCESSION_ADDED",
                    module="FEES",
                    details=f"Granted {concession.concession_type} concession of {concession.value} ({head.name}) to student '{student.full_name}' ({student.student_id}). Reason: {concession.reason or 'None'}.",
                    entity_type="StudentConcession",
                    entity_id=concession.id,
                    student_id=student.id,
                    student_name=student.full_name,
                    class_name=student.class_name,
                    amount=concession.value if concession.concession_type == "Fixed" else None,
                    new_value={
                        "fee_head": head.name,
                        "type": concession.concession_type,
                        "value": concession.value,
                        "reason": concession.reason,
                    },
                )
            except Exception as e:
                logger.warning(f"Failed to log concession creation: {e}")

            logger.info(f"Student Concession granted: Student {student.full_name}, Fee Head {head.name}, {conc_in.concession_type} {conc_in.value}")
            return map_concession_to_response(concession)
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error granting concession: {str(e)}", exc_info=True)
            raise AppException("Unable to save concession. Please check your data and retry.", status_code=500)

    @staticmethod
    def update(db: Session, conc_id: int, conc_in: StudentConcessionUpdate) -> StudentConcessionResponse:
        c = db.query(StudentConcession).filter(StudentConcession.id == conc_id).first()
        if not c:
            raise AppException("Student concession record not found.", status_code=404)

        prev_snapshot = {
            "concession_type": c.concession_type,
            "value": c.value,
            "effective_from": c.effective_from,
            "effective_to": c.effective_to,
            "reason": c.reason,
            "is_active": c.is_active,
        }

        try:
            update_data = conc_in.model_dump(exclude_unset=True)
            for field, value in update_data.items():
                setattr(c, field, value)
            db.commit()
            db.refresh(c)

            # Automatically log concession edit
            try:
                from backend.app.services.audit_service import audit_service
                s_name = c.student.full_name if c.student else "Student"
                audit_service.log_event(
                    db=db,
                    action="CONCESSION_CHANGED",
                    module="FEES",
                    details=f"Updated concession for student '{s_name}'. Previous: {prev_snapshot['concession_type']} {prev_snapshot['value']} -> New: {c.concession_type} {c.value}.",
                    entity_type="StudentConcession",
                    entity_id=c.id,
                    student_id=c.student_id,
                    student_name=s_name,
                    class_name=c.student.class_name if c.student else None,
                    previous_value=prev_snapshot,
                    new_value={k: getattr(c, k) for k in prev_snapshot.keys()},
                )
            except Exception as e:
                logger.warning(f"Failed to log concession update: {e}")

            logger.info(f"Student Concession updated: ID {c.id}")
            return map_concession_to_response(c)
        except Exception as e:
            db.rollback()
            logger.error(f"Error updating concession: {str(e)}", exc_info=True)
            raise AppException("Unable to update concession. Please try again.", status_code=500)

    @staticmethod
    def update_status(db: Session, conc_id: int, is_active: bool) -> StudentConcessionResponse:
        c = db.query(StudentConcession).filter(StudentConcession.id == conc_id).first()
        if not c:
            raise AppException("Student concession record not found.", status_code=404)

        old_status = c.is_active
        try:
            c.is_active = is_active
            db.commit()
            db.refresh(c)

            # Automatically log status change
            try:
                from backend.app.services.audit_service import audit_service
                s_name = c.student.full_name if c.student else "Student"
                action_name = "CONCESSION_ACTIVATED" if is_active else "CONCESSION_REMOVED"
                audit_service.log_event(
                    db=db,
                    action=action_name,
                    module="FEES",
                    details=f"{'Activated' if is_active else 'Deactivated/Removed'} concession for student '{s_name}'.",
                    entity_type="StudentConcession",
                    entity_id=c.id,
                    student_id=c.student_id,
                    student_name=s_name,
                    class_name=c.student.class_name if c.student else None,
                    previous_value={"is_active": old_status},
                    new_value={"is_active": is_active},
                )
            except Exception as e:
                logger.warning(f"Failed to log concession status change: {e}")

            logger.info(f"Concession status updated: ID {c.id} -> is_active={is_active}")
            return map_concession_to_response(c)
        except Exception as e:
            db.rollback()
            logger.error(f"Error changing concession status: {str(e)}", exc_info=True)
            raise AppException("Unable to change concession status. Please try again.", status_code=500)


concession_service = ConcessionService()

