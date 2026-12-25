from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Path, status
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.monthly_fee import (
    FeeGenerationPreviewRequest,
    FeeGenerationPreviewResponse,
    FeeGenerationRequest,
    FeeGenerationSummaryResponse,
    FeeGenerationBatchResponse,
    LateFeeSettings,
    LateFeeSettingsUpdate,
    WaivePenaltyRequest,
    WaivePenaltyResponse,
)
from backend.app.services.fee_generation_service import fee_generation_service
from backend.app.services import role_flow_service as flow

router = APIRouter()


# ── Late Fee / Penalty Settings ──

@router.get(
    "/late-fee-settings",
    response_model=LateFeeSettings,
    summary="Get Late Fee / Penalty Settings",
    description="Retrieve the school's configured late fee and penalty parameters.",
)
def get_late_fee_settings(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LateFeeSettings:
    return fee_generation_service.get_late_fee_settings(db=db)


@router.put(
    "/late-fee-settings",
    response_model=LateFeeSettings,
    summary="Update Late Fee / Penalty Settings",
    description="Configure penalty activation, type (Fixed/Percentage), value, and frequency.",
)
def update_late_fee_settings(
    payload: LateFeeSettingsUpdate,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> LateFeeSettings:
    return fee_generation_service.update_late_fee_settings(db=db, payload=payload, current_user=current_user)


# ── Penalty Waiver ──

@router.post(
    "/monthly-fees/{fee_id}/waive-penalty",
    response_model=WaivePenaltyResponse,
    summary="Waive penalty on fee voucher",
    description="Authorizes staff to waive the accrued late fee on a specific monthly fee voucher with audit tracking.",
)
def waive_penalty(
    fee_id: int = Path(..., ge=1, description="Monthly fee database ID"),
    payload: Optional[WaivePenaltyRequest] = None,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> WaivePenaltyResponse:
    reason = payload.reason if payload else None
    return fee_generation_service.waive_penalty(
        db=db,
        fee_id=fee_id,
        reason=reason,
        current_user=current_user,
    )


# ── Generation Operations ──

@router.post(
    "/preview",
    response_model=FeeGenerationPreviewResponse,
    summary="Preview monthly fee generation",
    description="Calculate eligible student counts, existing vouchers, estimated current charges, previous arrears, and any missing structure exceptions without saving records.",
)
def preview_fee_generation(
    request: FeeGenerationPreviewRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeGenerationPreviewResponse:
    return fee_generation_service.preview_generation(db=db, request=request)


@router.post(
    "/generate",
    response_model=FeeGenerationSummaryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Execute monthly fee generation",
    description="Atomically generate monthly fee records with itemized snapshots for active students, carrying forward any previous arrears and skipping existing vouchers.",
)
def execute_fee_generation(
    request: FeeGenerationRequest,
    current_user: Optional[User] = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
) -> FeeGenerationSummaryResponse:
    result = fee_generation_service.execute_generation(db=db, request=request)
    flow.safe(flow.on_fees_generated, db,
              (current_user.school_id if current_user else None) or 1,
              request.billing_year, request.billing_month, request.class_name)
    return result


@router.get(
    "/batches",
    response_model=List[FeeGenerationBatchResponse],
    summary="List fee generation batches",
    description="Retrieve past fee generation batch execution history for audit tracking.",
)
def list_generation_batches(
    limit: int = Query(20, ge=1, le=100, description="Max batch records to return"),
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FeeGenerationBatchResponse]:
    return fee_generation_service.get_batches(db=db, limit=limit)
