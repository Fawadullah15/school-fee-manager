"""Phase 6A: certificates + ID cards + admit cards endpoints.

Three routers for the coordinator to mount in ``api.py``::

    from backend.app.api.v1.endpoints import phase6a
    api_router.include_router(phase6a.certificates_router,
                              prefix="/certificates",
                              tags=["Certificates (Phase 6A)"])
    api_router.include_router(phase6a.id_cards_router,
                              prefix="/id-cards",
                              tags=["ID Cards (Phase 6A)"])
    api_router.include_router(phase6a.admit_cards_router,
                              prefix="/admit-cards",
                              tags=["Admit Cards (Phase 6A)"])

Reads need any signed-in staff user; writes need Cashier/Administrator
(same pattern as exams/homework). Everything is scoped to the caller's
school. PDF/HTML print endpoints accept the usual Bearer header or the
``?token=`` query parameter supported by ``get_current_user``.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (
    get_current_active_user,
    require_cashier_or_admin,
)
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.phase6a import (
    AdmitCardBulkRequest,
    AdmitCardBulkResponse,
    AdmitCardResponse,
    CertificateIssueRequest,
    CertificateRevokeRequest,
    CertificateTemplateCreate,
    CertificateTemplateResponse,
    CertificateTemplateUpdate,
    CertificateVerifyResponse,
    IdCardBulkPrintRequest,
    IdCardResponse,
    IdCardUpdateRequest,
    IdCardUpsertRequest,
    IssuedCertificateResponse,
)
from backend.app.services import phase6a_service as svc
from backend.app.services.audit_service import audit_service

certificates_router = APIRouter()
id_cards_router = APIRouter()
admit_cards_router = APIRouter()


def _audit(db, staff, action, module, details, entity_type, entity_id):
    audit_service.log_event(
        db=db, action=action, module=module, username=staff.username,
        user_id=staff.id, details=details, entity_type=entity_type,
        entity_id=entity_id)


def _pdf_response(pdf: bytes, filename: str) -> Response:
    return Response(content=pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'inline; filename="{filename}"'})


# ---------------------------------------------------------------------------
# Certificates
# ---------------------------------------------------------------------------

@certificates_router.get("/placeholders", summary="Template placeholders")
def list_placeholders(
    staff: User = Depends(get_current_active_user),
):
    return [{"placeholder": "{%s}" % key, "description": value}
            for key, value in svc.PLACEHOLDERS.items()]


@certificates_router.get("/templates",
                         response_model=List[CertificateTemplateResponse],
                         summary="List certificate templates (seeds the "
                                 "four standard types on first use)")
def list_templates(
    cert_type: Optional[str] = None,
    active_only: bool = False,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.list_templates(db, staff, cert_type, active_only)


@certificates_router.post("/templates",
                          response_model=CertificateTemplateResponse,
                          status_code=status.HTTP_201_CREATED,
                          summary="Create a certificate template")
def create_template(
    payload: CertificateTemplateCreate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.create_template(db, staff, payload)
    _audit(db, staff, "CERT_TEMPLATE_CREATE", "CERTIFICATES",
           f"Certificate template '{result.name}' ({result.cert_type}) "
           "created.", "certificate_template", result.id)
    return result


@certificates_router.put("/templates/{template_id}",
                         response_model=CertificateTemplateResponse,
                         summary="Edit a certificate template")
def update_template(
    template_id: int,
    payload: CertificateTemplateUpdate,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.update_template(db, staff, template_id, payload)
    _audit(db, staff, "CERT_TEMPLATE_UPDATE", "CERTIFICATES",
           f"Certificate template '{result.name}' updated.",
           "certificate_template", result.id)
    return result


@certificates_router.delete("/templates/{template_id}",
                            summary="Delete a certificate template "
                                    "(issued certificates are kept)")
def delete_template(
    template_id: int,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.delete_template(db, staff, template_id)
    _audit(db, staff, "CERT_TEMPLATE_DELETE", "CERTIFICATES",
           f"Certificate template #{template_id} deleted.",
           "certificate_template", template_id)
    return result


@certificates_router.post("/issue",
                          response_model=IssuedCertificateResponse,
                          status_code=status.HTTP_201_CREATED,
                          summary="Issue a certificate to a student")
def issue_certificate(
    payload: CertificateIssueRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.issue_certificate(db, staff, payload)
    _audit(db, staff, "CERTIFICATE_ISSUE", "CERTIFICATES",
           f"{result.title} {result.serial_number} issued to "
           f"{result.student_name} ({result.student_code}).",
           "issued_certificate", result.id)
    return result


@certificates_router.get("", response_model=List[IssuedCertificateResponse],
                         summary="List issued certificates")
def list_certificates(
    student_id: Optional[int] = None,
    cert_type: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = None,
    limit: int = Query(200, ge=1, le=500),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.list_certificates(db, staff, student_id, cert_type,
                                 status_filter, search, limit)


@certificates_router.get("/verify/{serial_number}",
                         response_model=CertificateVerifyResponse,
                         summary="Verify a certificate by serial number")
def verify_certificate(
    serial_number: str,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.verify_certificate(db, staff, serial_number)


@certificates_router.get("/{cert_id}.pdf",
                         summary="Printable certificate PDF")
def certificate_pdf(
    cert_id: int,
    lang: str = "en",
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    pdf, cert = svc.certificate_pdf(db, staff, cert_id, lang=lang)
    return _pdf_response(pdf, f"certificate-{cert.serial_number}.pdf")



@certificates_router.get("/{cert_id}",
                         response_model=IssuedCertificateResponse,
                         summary="One issued certificate")
def get_certificate(
    cert_id: int,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.get_certificate(db, staff, cert_id)


@certificates_router.post("/{cert_id}/revoke",
                          response_model=IssuedCertificateResponse,
                          summary="Revoke an issued certificate")
def revoke_certificate(
    cert_id: int,
    payload: CertificateRevokeRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.revoke_certificate(db, staff, cert_id, payload.reason)
    _audit(db, staff, "CERTIFICATE_REVOKE", "CERTIFICATES",
           f"Certificate {result.serial_number} revoked"
           + (f": {payload.reason}" if payload.reason else "."),
           "issued_certificate", result.id)
    return result



# ---------------------------------------------------------------------------
# ID cards
# ---------------------------------------------------------------------------

@id_cards_router.get("", response_model=List[IdCardResponse],
                     summary="List ID card profiles (students + staff)")
def list_id_cards(
    person_type: Optional[str] = None,
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = None,
    limit: int = Query(500, ge=1, le=500),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.list_id_cards(db, staff, person_type, class_name, section,
                             status_filter, search, limit)


@id_cards_router.post("", response_model=IdCardResponse,
                      summary="Create or update an ID card profile")
def upsert_id_card(
    payload: IdCardUpsertRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result, created = svc.upsert_id_card(db, staff, payload)
    _audit(db, staff, "ID_CARD_CREATE" if created else "ID_CARD_UPDATE",
           "ID_CARDS",
           f"ID card {result.card_number} for {result.name} "
           f"({'created' if created else 'updated'}).",
           "id_card_profile", result.id)
    return result


@id_cards_router.post("/bulk-print.pdf",
                      summary="Bulk ID card print sheet PDF (creates "
                              "missing profiles for matching people)")
def id_cards_bulk_pdf(
    payload: IdCardBulkPrintRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    pdf, count = svc.id_cards_bulk_pdf(db, staff, payload)
    _audit(db, staff, "ID_CARD_BULK_PRINT", "ID_CARDS",
           f"ID card sheet printed for {count} {payload.person_type}(s)"
           + (f" of {payload.class_name}" if payload.class_name else "")
           + ".", "id_card_profile", None)
    return _pdf_response(pdf, "id-cards.pdf")


@id_cards_router.get("/print-sheet.html", response_class=HTMLResponse,
                     summary="Bulk ID card print sheet (HTML)")
def id_cards_sheet_html(
    person_type: str = "student",
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    lang: str = "en",
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return HTMLResponse(svc.id_cards_sheet_html(
        db, staff, person_type, class_name, section, lang=lang))


@id_cards_router.get("/{card_id}", response_model=IdCardResponse,
                     summary="One ID card profile")
def get_id_card(
    card_id: int,
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.get_id_card(db, staff, card_id)


@id_cards_router.put("/{card_id}", response_model=IdCardResponse,
                     summary="Edit an ID card profile")
def update_id_card(
    card_id: int,
    payload: IdCardUpdateRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.update_id_card(db, staff, card_id, payload)
    _audit(db, staff, "ID_CARD_UPDATE", "ID_CARDS",
           f"ID card {result.card_number} for {result.name} updated "
           f"(status {result.status}).", "id_card_profile", result.id)
    return result


@id_cards_router.delete("/{card_id}", summary="Delete an ID card profile")
def delete_id_card(
    card_id: int,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.delete_id_card(db, staff, card_id)
    _audit(db, staff, "ID_CARD_DELETE", "ID_CARDS",
           f"ID card profile #{card_id} deleted.",
           "id_card_profile", card_id)
    return result


# ---------------------------------------------------------------------------
# Admit cards
# ---------------------------------------------------------------------------

@admit_cards_router.post("/bulk", response_model=AdmitCardBulkResponse,
                         status_code=status.HTTP_201_CREATED,
                         summary="Bulk-generate admit cards for a class "
                                 "and exam term")
def bulk_generate_admit_cards(
    payload: AdmitCardBulkRequest,
    staff: User = Depends(require_cashier_or_admin),
    db: Session = Depends(get_db),
):
    result = svc.bulk_generate_admit_cards(db, staff, payload)
    _audit(db, staff, "ADMIT_CARD_BULK_GENERATE", "ADMIT_CARDS",
           f"Admit cards for {payload.class_name}"
           f"{' ' + payload.section if payload.section else ''}: "
           f"{result.created} created, {result.updated} updated "
           f"(exam term #{payload.exam_term_id}).",
           "admit_card", None)
    return result


@admit_cards_router.get("", response_model=List[AdmitCardResponse],
                        summary="List admit cards for an exam term")
def list_admit_cards(
    exam_term_id: int,
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return svc.list_admit_cards(db, staff, exam_term_id, class_name,
                                section, status_filter)


@admit_cards_router.get("/print.pdf",
                        summary="Bulk admit card print sheet PDF")
def admit_cards_pdf(
    exam_term_id: int,
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    lang: str = "en",
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    pdf, _count = svc.admit_cards_bulk_pdf(db, staff, exam_term_id,
                                           class_name, section, lang=lang)
    return _pdf_response(pdf, f"admit-cards-term-{exam_term_id}.pdf")


@admit_cards_router.get("/print-sheet.html", response_class=HTMLResponse,
                        summary="Bulk admit card print sheet (HTML)")
def admit_cards_html(
    exam_term_id: int,
    class_name: Optional[str] = None,
    section: Optional[str] = None,
    lang: str = "en",
    staff: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return HTMLResponse(svc.admit_cards_sheet_html(
        db, staff, exam_term_id, class_name, section, lang=lang))
