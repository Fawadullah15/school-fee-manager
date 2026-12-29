"""Phase 4: parent portal + notices endpoints.

Staff side (Administrator): manage parent accounts and publish notices.
Parent side: phone + PIN login, own children only, school/class notices.
"""
from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import get_current_active_user, require_admin
from backend.app.core.parent_auth import get_current_parent
from backend.app.db.session import get_db
from backend.app.models.parent_portal import ParentAccount
from backend.app.models.user import User
from backend.app.schemas.parent_portal import (
    NoticeCreate,
    NoticeResponse,
    NoticeUpdate,
    ParentAccountCreate,
    ParentAccountResponse,
    ParentAccountUpdate,
    ParentChildDetail,
    ParentChildSummary,
    ParentLoginRequest,
    ParentLoginResponse,
    ParentStudentsUpdate,
)
from backend.app.services import parent_portal_service as svc
from backend.app.services import role_flow_service as flow
from backend.app.models.parent_portal import Notice
from backend.app.services.audit_service import audit_service

router = APIRouter()


# ---------------------------------------------------------------------------
# Parent side
# ---------------------------------------------------------------------------

@router.post("/login", response_model=ParentLoginResponse,
             summary="Parent sign-in with phone + school-issued PIN")
def parent_login(payload: ParentLoginRequest, db: Session = Depends(get_db)):
    return svc.parent_login(db, payload)


@router.get("/me", summary="Signed-in parent profile")
def parent_me(parent: ParentAccount = Depends(get_current_parent)):
    return {
        "id": parent.id,
        "name": parent.name,
        "phone": parent.phone,
        "school_id": parent.school_id,
        "must_change_pin": bool(getattr(parent, "must_change_pin", False)),
    }


@router.get("/children", response_model=List[ParentChildSummary],
            summary="Own children with fee balances")
def parent_children(
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    return svc.children_for_parent(db, parent)


@router.get("/children/{student_id}", response_model=ParentChildDetail,
            summary="One own child: fees, dues and payment receipts")
def parent_child_detail(
    student_id: int,
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    return svc.child_detail(db, parent, student_id)


@router.get("/my-notices", response_model=List[NoticeResponse],
            summary="Notices for this parent (school-wide + children's classes)")
def parent_notices(
    parent: ParentAccount = Depends(get_current_parent),
    db: Session = Depends(get_db),
):
    return svc.notices_for_parent(db, parent)


# ---------------------------------------------------------------------------
# Staff side: parent accounts (Administrator)
# ---------------------------------------------------------------------------

@router.post("/accounts", response_model=ParentAccountResponse,
             status_code=status.HTTP_201_CREATED,
             summary="Create parent account; PIN returned once")
def create_parent_account(
    payload: ParentAccountCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = svc.create_account(db, admin, payload)
    audit_service.log_event(
        db=db, action="PARENT_ACCOUNT_CREATE", module="PARENT_PORTAL",
        username=admin.username, user_id=admin.id,
        details=f"Parent account created for phone {result.phone} "
                f"with {len(result.children)} linked child(ren).",
        entity_type="parent_account", entity_id=result.id,
    )
    return result


@router.get("/accounts", response_model=List[ParentAccountResponse],
            summary="List parent accounts in this school")
def list_parent_accounts(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return svc.list_accounts(db)


@router.patch("/accounts/{account_id}", response_model=ParentAccountResponse,
              summary="Rename / activate / deactivate a parent account")
def update_parent_account(
    account_id: int,
    payload: ParentAccountUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return svc.update_account(db, account_id, payload)


@router.post("/accounts/{account_id}/reset-pin",
             response_model=ParentAccountResponse,
             summary="Reset parent PIN; new PIN returned once")
def reset_parent_pin(
    account_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = svc.reset_pin(db, account_id)
    audit_service.log_event(
        db=db, action="PARENT_PIN_RESET", module="PARENT_PORTAL",
        username=admin.username, user_id=admin.id,
        details=f"Parent PIN reset for phone {result.phone}.",
        entity_type="parent_account", entity_id=result.id,
    )
    return result


@router.put("/accounts/{account_id}/students",
            response_model=ParentAccountResponse,
            summary="Set the children linked to a parent account")
def set_parent_students(
    account_id: int,
    payload: ParentStudentsUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return svc.set_account_students(db, account_id, payload)


# ---------------------------------------------------------------------------
# Staff side: notices
# ---------------------------------------------------------------------------

@router.post("/notices", response_model=NoticeResponse,
             status_code=status.HTTP_201_CREATED,
             summary="Publish a school-wide or class notice (Administrator)")
def create_notice(
    payload: NoticeCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = svc.create_notice(db, admin, payload)
    _notice = db.query(Notice).filter(Notice.id == result.id).first()
    if _notice is not None:
        flow.safe(flow.on_notice_published, db, admin.school_id or 1, _notice)
    audit_service.log_event(
        db=db, action="NOTICE_CREATE", module="PARENT_PORTAL",
        username=admin.username, user_id=admin.id,
        details=f"Notice published ({result.audience}): {result.title}",
        entity_type="notice", entity_id=result.id,
    )
    return result


@router.get("/notices", response_model=List[NoticeResponse],
            summary="List notices in this school (staff)")
def list_notices(
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.list_notices_staff(db)


@router.put("/notices/{notice_id}", response_model=NoticeResponse,
            summary="Edit / publish / unpublish a notice (Administrator)")
def update_notice(
    notice_id: int,
    payload: NoticeUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return svc.update_notice(db, notice_id, payload)


@router.delete("/notices/{notice_id}", summary="Delete a notice (Administrator)")
def delete_notice(
    notice_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return svc.delete_notice(db, notice_id)
