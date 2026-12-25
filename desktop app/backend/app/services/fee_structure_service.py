from typing import List, Optional
import logging
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_
from backend.app.models.fee_structure import (
    FeeStructure,
    FeeStructureItem,
    FeeHead,
)
from backend.app.schemas.fee_structure import (
    FeeStructureCreate,
    FeeStructureUpdate,
    FeeStructureResponse,
    FeeStructureItemResponse,
)
from backend.app.core.errors import AppException
from backend.app.core.class_names import canonical_class_name, class_aliases
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)


def map_structure_to_response(s: FeeStructure) -> FeeStructureResponse:
    item_responses = []
    for item in s.items:
        head_name = item.fee_head.name if item.fee_head else "Unknown Fee Head"
        fee_type = item.fee_head.fee_type if item.fee_head else "Recurring"
        item_responses.append(
            FeeStructureItemResponse(
                id=item.id,
                fee_head_id=item.fee_head_id,
                fee_head_name=head_name,
                fee_type=fee_type,
                amount=item.amount,
                formatted_amount=format_pkr(item.amount),
            )
        )

    recurring_total = s.total_recurring_amount
    structure_total = s.total_structure_amount

    return FeeStructureResponse(
        id=s.id,
        class_name=s.class_name,
        name=s.name,
        effective_from=s.effective_from,
        effective_to=s.effective_to,
        is_active=s.is_active,
        remarks=s.remarks,
        items=item_responses,
        total_recurring_amount=recurring_total,
        formatted_total_recurring=format_pkr(recurring_total),
        total_structure_amount=structure_total,
        formatted_total_structure=format_pkr(structure_total),
        created_at=s.created_at,
        updated_at=s.updated_at,
    )


class FeeStructureService:
    @staticmethod
    def get_all(
        db: Session,
        class_name: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> List[FeeStructureResponse]:
        query = db.query(FeeStructure)
        if class_name and class_name != "All":
            query = query.filter(FeeStructure.class_name.in_(class_aliases(class_name)))
        if is_active is not None:
            query = query.filter(FeeStructure.is_active == is_active)

        structures = query.order_by(FeeStructure.class_name.asc(), FeeStructure.id.desc()).all()
        return [map_structure_to_response(s) for s in structures]

    @staticmethod
    def get_by_id(db: Session, struct_id: int) -> FeeStructureResponse:
        struct = db.query(FeeStructure).filter(FeeStructure.id == struct_id).first()
        if not struct:
            raise AppException("Fee structure record not found.", status_code=404)
        return map_structure_to_response(struct)

    @staticmethod
    def create(db: Session, struct_in: FeeStructureCreate) -> FeeStructureResponse:
        """
        Create a class fee structure with its items atomically within a transaction.
        """
        if not struct_in.items or len(struct_in.items) == 0:
            raise AppException("At least one fee head item is required in a fee structure.", status_code=400)

        # Validate that all referenced fee heads exist
        head_ids = [item.fee_head_id for item in struct_in.items]
        existing_heads = db.query(FeeHead).filter(FeeHead.id.in_(head_ids)).all()
        if len(existing_heads) != len(set(head_ids)):
            raise AppException("One or more selected fee heads could not be found.", status_code=400)

        # Check duplicate items in the same structure
        if len(head_ids) != len(set(head_ids)):
            raise AppException("A fee head cannot be added more than once in the same fee structure.", status_code=400)

        # Enforce uniqueness: only ONE active fee structure allowed per class/grade
        target_class = canonical_class_name(struct_in.class_name)
        if struct_in.is_active:
            existing_active = (
                db.query(FeeStructure)
                .filter(
                    FeeStructure.class_name.in_(class_aliases(target_class)),
                    FeeStructure.is_active == True,
                )
                .first()
            )
            if existing_active:
                raise AppException(
                    f"An active fee configuration already exists for {target_class}. Please update or replace the existing configuration.",
                    status_code=400,
                )

        try:
            struct = FeeStructure(
                class_name=target_class,
                name=struct_in.name.strip(),
                effective_from=struct_in.effective_from,
                effective_to=struct_in.effective_to,
                is_active=struct_in.is_active,
                remarks=struct_in.remarks,
            )
            db.add(struct)
            db.flush()  # Obtain struct.id

            for item_in in struct_in.items:
                item = FeeStructureItem(
                    fee_structure_id=struct.id,
                    fee_head_id=item_in.fee_head_id,
                    amount=item_in.amount,
                )
                db.add(item)

            db.commit()
            db.refresh(struct)
            logger.info(f"Class Fee Structure created: ID {struct.id}, Class {struct.class_name} with {len(struct.items)} items")
            return map_structure_to_response(struct)
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error creating fee structure: {str(e)}", exc_info=True)
            raise AppException("Unable to save fee structure. No changes were committed. Please check your data and retry.", status_code=500)

    @staticmethod
    def update(db: Session, struct_id: int, struct_in: FeeStructureUpdate) -> FeeStructureResponse:
        struct = db.query(FeeStructure).filter(FeeStructure.id == struct_id).first()
        if not struct:
            raise AppException("Fee structure record not found.", status_code=404)

        # Enforce uniqueness on class_name/is_active update
        new_class = canonical_class_name(struct_in.class_name) if struct_in.class_name else canonical_class_name(struct.class_name)
        new_active = struct_in.is_active if struct_in.is_active is not None else struct.is_active
        if new_active:
            conflicting = (
                db.query(FeeStructure)
                .filter(
                    FeeStructure.class_name.in_(class_aliases(new_class)),
                    FeeStructure.is_active == True,
                    FeeStructure.id != struct_id,
                )
                .first()
            )
            if conflicting:
                raise AppException(
                    f"Another active fee configuration already exists for {new_class}. Please deactivate or update that record instead.",
                    status_code=400,
                )

        try:
            update_data = struct_in.model_dump(exclude_unset=True)
            items_data = update_data.pop("items", None)

            for field, value in update_data.items():
                if field == "class_name" and value:
                    setattr(struct, field, canonical_class_name(value))
                elif field == "name" and value:
                    setattr(struct, field, value.strip())
                else:
                    setattr(struct, field, value)

            # Replace items atomically if provided
            if items_data is not None:
                if len(items_data) == 0:
                    raise AppException("A fee structure must contain at least one fee head.", status_code=400)
                
                head_ids = [it["fee_head_id"] for it in items_data]
                existing_heads = db.query(FeeHead).filter(FeeHead.id.in_(head_ids)).all()
                if len(existing_heads) != len(set(head_ids)):
                    raise AppException("One or more selected fee heads could not be found.", status_code=400)
                if len(head_ids) != len(set(head_ids)):
                    raise AppException("A fee head cannot be added more than once in the same fee structure.", status_code=400)

                # Clear old items
                db.query(FeeStructureItem).filter(FeeStructureItem.fee_structure_id == struct_id).delete()
                
                # Add new items
                for it in items_data:
                    db.add(FeeStructureItem(
                        fee_structure_id=struct_id,
                        fee_head_id=it["fee_head_id"],
                        amount=it["amount"],
                    ))

            db.commit()
            db.refresh(struct)
            logger.info(f"Fee Structure updated: ID {struct.id}")
            return map_structure_to_response(struct)
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error updating fee structure: {str(e)}", exc_info=True)
            raise AppException("Unable to update fee structure. Existing valid structure preserved. Please try again.", status_code=500)

    @staticmethod
    def update_status(db: Session, struct_id: int, is_active: bool) -> FeeStructureResponse:
        struct = db.query(FeeStructure).filter(FeeStructure.id == struct_id).first()
        if not struct:
            raise AppException("Fee structure record not found.", status_code=404)

        if is_active:
            conflicting = (
                db.query(FeeStructure)
                .filter(
                    FeeStructure.class_name.in_(class_aliases(struct.class_name)),
                    FeeStructure.is_active == True,
                    FeeStructure.id != struct_id,
                )
                .first()
            )
            if conflicting:
                raise AppException(
                    f"Another active fee configuration already exists for {struct.class_name}. Please deactivate the other configuration before reactivating this one.",
                    status_code=400,
                )

        try:
            struct.is_active = is_active
            db.commit()
            db.refresh(struct)
            logger.info(f"Fee structure status changed: ID {struct.id} -> is_active={is_active}")
            return map_structure_to_response(struct)
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Error changing fee structure status: {str(e)}", exc_info=True)
            raise AppException("Unable to update fee structure status. Please try again.", status_code=500)


fee_structure_service = FeeStructureService()
