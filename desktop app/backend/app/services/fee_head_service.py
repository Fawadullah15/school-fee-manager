from typing import List, Optional
import logging
from sqlalchemy.orm import Session
from backend.app.models.fee_structure import FeeHead
from backend.app.schemas.fee_structure import (
    FeeHeadCreate,
    FeeHeadUpdate,
    FeeHeadResponse,
)
from backend.app.core.errors import AppException
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)

# Standard default fee heads for schools
DEFAULT_FEE_HEADS = [
    {"name": "Tuition Fee", "description": "Standard recurring monthly tuition fee", "fee_type": "Recurring", "default_amount": 5000.0},
    {"name": "Admission Fee", "description": "One-time new student enrollment and registration fee", "fee_type": "One-Time", "default_amount": 10000.0},
    {"name": "Exam Fee", "description": "Term examination and paper assessment charges", "fee_type": "Recurring", "default_amount": 700.0},
    {"name": "Computer Fee", "description": "Computer lab equipment, software and internet access", "fee_type": "Recurring", "default_amount": 400.0},
    {"name": "Lab Charges", "description": "Science laboratory materials and consumables", "fee_type": "Recurring", "default_amount": 500.0},
    {"name": "Transport Fee", "description": "Optional school bus / van transportation service", "fee_type": "Optional", "default_amount": 2500.0},
    {"name": "Library Fee", "description": "Library book maintenance and access fee", "fee_type": "Recurring", "default_amount": 200.0},
    {"name": "Activity Fee", "description": "Co-curricular events, sports day and celebrations", "fee_type": "Optional", "default_amount": 300.0},
]


def map_fee_head_to_response(h: FeeHead) -> FeeHeadResponse:
    return FeeHeadResponse(
        id=h.id,
        name=h.name,
        description=h.description,
        fee_type=h.fee_type,
        default_amount=h.default_amount,
        formatted_default_amount=format_pkr(h.default_amount),
        is_active=h.is_active,
        created_at=h.created_at,
        updated_at=h.updated_at,
    )


class FeeHeadService:
    @staticmethod
    def seed_defaults(db: Session) -> None:
        """Seed default common school fee heads if the table is empty"""
        try:
            count = db.query(FeeHead).count()
            if count == 0:
                logger.info("Seeding standard default fee heads into SQLite...")
                for item in DEFAULT_FEE_HEADS:
                    head = FeeHead(**item, is_active=True)
                    db.add(head)
                db.commit()
                logger.info(f"Successfully seeded {len(DEFAULT_FEE_HEADS)} default fee heads.")
        except Exception as e:
            db.rollback()
            logger.warning(f"Default fee head seeding skipped: {str(e)}")

    @staticmethod
    def get_all(
        db: Session,
        is_active: Optional[bool] = None,
        fee_type: Optional[str] = None,
    ) -> List[FeeHeadResponse]:
        FeeHeadService.seed_defaults(db)
        query = db.query(FeeHead)
        if is_active is not None:
            query = query.filter(FeeHead.is_active == is_active)
        if fee_type and fee_type != "All":
            query = query.filter(FeeHead.fee_type == fee_type)

        heads = query.order_by(FeeHead.id.asc()).all()
        return [map_fee_head_to_response(h) for h in heads]

    @staticmethod
    def get_by_id(db: Session, head_id: int) -> FeeHeadResponse:
        head = db.query(FeeHead).filter(FeeHead.id == head_id).first()
        if not head:
            raise AppException("Fee head record not found.", status_code=404)
        return map_fee_head_to_response(head)

    @staticmethod
    def create(db: Session, head_in: FeeHeadCreate) -> FeeHeadResponse:
        # Check duplicate name
        existing = db.query(FeeHead).filter(FeeHead.name.ilike(head_in.name.strip())).first()
        if existing:
            raise AppException(
                f"A fee head with the name '{head_in.name.strip()}' already exists. Please choose a unique name.",
                status_code=400,
            )

        try:
            head = FeeHead(
                name=head_in.name.strip(),
                description=head_in.description,
                fee_type=head_in.fee_type,
                default_amount=head_in.default_amount,
                is_active=head_in.is_active,
            )
            db.add(head)
            db.commit()
            db.refresh(head)
            logger.info(f"Fee head created: ID {head.id}, Name {head.name}")
            return map_fee_head_to_response(head)
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error creating fee head: {str(e)}", exc_info=True)
            raise AppException("Unable to save fee head. Please check your inputs and try again.", status_code=500)

    @staticmethod
    def update(db: Session, head_id: int, head_in: FeeHeadUpdate) -> FeeHeadResponse:
        head = db.query(FeeHead).filter(FeeHead.id == head_id).first()
        if not head:
            raise AppException("Fee head record not found.", status_code=404)

        if head_in.name and head_in.name.strip().lower() != head.name.lower():
            existing = db.query(FeeHead).filter(FeeHead.name.ilike(head_in.name.strip())).first()
            if existing and existing.id != head_id:
                raise AppException(f"A fee head with the name '{head_in.name.strip()}' already exists.", status_code=400)

        try:
            update_data = head_in.model_dump(exclude_unset=True)
            for field, value in update_data.items():
                if field == "name" and value:
                    setattr(head, field, value.strip())
                else:
                    setattr(head, field, value)
            db.commit()
            db.refresh(head)
            logger.info(f"Fee head updated: ID {head.id}, Name {head.name}")
            return map_fee_head_to_response(head)
        except AppException:
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error updating fee head: {str(e)}", exc_info=True)
            raise AppException("Unable to update fee head. Please try again.", status_code=500)

    @staticmethod
    def update_status(db: Session, head_id: int, is_active: bool) -> FeeHeadResponse:
        head = db.query(FeeHead).filter(FeeHead.id == head_id).first()
        if not head:
            raise AppException("Fee head record not found.", status_code=404)

        try:
            head.is_active = is_active
            db.commit()
            db.refresh(head)
            logger.info(f"Fee head status updated: ID {head.id} -> is_active={is_active}")
            return map_fee_head_to_response(head)
        except Exception as e:
            db.rollback()
            logger.error(f"Error changing fee head status: {str(e)}", exc_info=True)
            raise AppException("Unable to change fee head status. Please try again.", status_code=500)


fee_head_service = FeeHeadService()
