"""Phase 7B endpoints: customization, website CMS, admissions, enquiries.

Coordinator mounting (api.py)::

    from backend.app.api.v1.endpoints import phase7b
    api_router.include_router(phase7b.public_router, prefix="/public",
                              tags=["Public School Website (Phase 7B)"])
    api_router.include_router(phase7b.customization_router,
                              prefix="/customization", tags=["Customization (Phase 7B)"])
    api_router.include_router(phase7b.website_router, prefix="/website-cms",
                              tags=["School Website CMS (Phase 7B)"])
    api_router.include_router(phase7b.admissions_router, prefix="/admissions",
                              tags=["Online Admissions (Phase 7B)"])
    api_router.include_router(phase7b.enquiries_router, prefix="/enquiries",
                              tags=["Enquiry CRM (Phase 7B)"])

Public routes need no login and are slug-scoped (published content only;
admission submit is honeypot + rate limited). Admin reads need any staff
login; writes need Cashier/Administrator; theme/module/report-layout
writes need Administrator.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (
    get_current_active_user, require_admin, require_cashier_or_admin,
)
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.phase7b import (
    AdmissionConvert, AdmissionPublicSubmit, AdmissionResponse,
    AdmissionReview, CustomFieldCreate, CustomFieldResponse,
    CustomFieldUpdate, CustomValuesUpdate, EnquiryCreate, EnquiryResponse,
    EnquiryUpdate, FollowUpCreate, FollowUpResponse, ModuleCheckRequest,
    ModuleToggleUpdate, ReportLayoutResponse, ReportLayoutUpdate,
    SectionCreate, SectionResponse, SectionUpdate, ThemeResponse,
    ThemeUpdate, WebsiteProfileResponse, WebsiteProfileUpdate,
)
from backend.app.services import phase7b_service as svc

public_router = APIRouter()
customization_router = APIRouter()
website_router = APIRouter()
admissions_router = APIRouter()
enquiries_router = APIRouter()


def _sid(db, user):
    return svc.school_id_for(db, user)


# --- Public (no login, slug-scoped) ---------------------------------------

@public_router.get("/schools/{slug}", summary="Public school page (published only)")
def public_school_page(slug: str, db: Session = Depends(get_db)):
    return svc.public_school_page(db, slug)


@public_router.get("/schools/{slug}/branding",
                   summary="Public school branding for chooser/login theme")
def public_school_branding(slug: str, db: Session = Depends(get_db)):
    """Name, logo and theme only, for an active school named by slug.

    Lets the role chooser/login show the school's own theme on a first
    visit (Phase 2). No student, fee or contact data is exposed; an
    unknown or inactive slug 404s the same way.
    """
    from backend.app.models.school import School
    school = db.query(School).filter(School.slug == slug).first()
    if school is None or not school.is_active:
        from fastapi import HTTPException
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail="School not found.")
    return {
        "school": {"name": school.name, "slug": school.slug,
                   "logo_url": school.logo_url,
                   "primary_color": school.primary_color},
        "theme": svc.get_theme(db, school.id),
    }


@public_router.post("/schools/{slug}/admissions", status_code=status.HTTP_201_CREATED,
                    summary="Submit an online admission application")
def public_submit_admission(slug: str, payload: AdmissionPublicSubmit,
                            request: Request, db: Session = Depends(get_db)):
    from backend.app.core.middleware import client_ip
    ip = client_ip(request)
    return svc.public_submit_admission(db, slug, payload.model_dump(), ip=ip)


# --- Customization: theme / report layout / modules / custom fields -------

@customization_router.get("/theme", response_model=ThemeResponse)
def get_theme(request: Request, db: Session = Depends(get_db)):
    """School theme for every shell (Phase 2).

    Staff tokens resolve through the normal staff dependency (tenant
    context included). Teacher/student/parent portal tokens may read
    only their own school's theme, taken from the signed school_id
    claim, so portals follow the school theme end to end. Writes
    still require a school Administrator (PUT below).
    """
    from backend.app.core.auth_deps import get_current_user as _staff
    from backend.app.core.security import decode_access_token
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    payload = decode_access_token(token) if token else None
    if payload and payload.get("typ") in ("teacher", "student", "parent"):
        sid = payload.get("school_id")
        if sid:
            return svc.get_theme(db, int(sid))
    user = _staff(request=request, token=token or None,
                  x_school_id=request.headers.get("x-school-id"), db=db)
    return svc.get_theme(db, _sid(db, user))


@customization_router.put("/theme", response_model=ThemeResponse)
def update_theme(payload: ThemeUpdate, user: User = Depends(require_admin),
                 db: Session = Depends(get_db)):
    return svc.update_theme(db, _sid(db, user), payload.model_dump())


@customization_router.get("/report-layout", response_model=ReportLayoutResponse)
def get_report_layout(user: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    return svc.get_report_layout(db, _sid(db, user))


@customization_router.put("/report-layout", response_model=ReportLayoutResponse)
def update_report_layout(payload: ReportLayoutUpdate,
                         user: User = Depends(require_admin),
                         db: Session = Depends(get_db)):
    return svc.update_report_layout(db, _sid(db, user), payload.model_dump())


@customization_router.get("/modules", summary="Module toggles for this school")
def get_modules(user: User = Depends(get_current_active_user),
                db: Session = Depends(get_db)):
    sid = _sid(db, user)
    return {"school_id": sid, "modules": svc.get_modules(db, sid)}


@customization_router.get("/modules/portal",
                         summary="Module toggles for portal users")
def get_portal_modules(authorization: Optional[str] = Header(None),
                       db: Session = Depends(get_db)):
    """Teacher/Student/Parent tokens carry school_id; staff tokens
    resolve through their user row. Read-only, own school only."""
    from backend.app.core.security import decode_access_token
    token = (authorization or "").removeprefix("Bearer ").strip()
    payload = decode_access_token(token) if token else None
    if not payload:
        raise HTTPException(status_code=401, detail="Sign in required.")
    school_id = payload.get("school_id")
    if not school_id:
        user = db.query(User).filter(
            User.id == payload.get("uid")).first()
        school_id = user.school_id if user else None
    if not school_id:
        raise HTTPException(status_code=401, detail="Sign in required.")
    return {"school_id": school_id,
            "modules": svc.get_modules(db, school_id)}


@customization_router.put("/modules", summary="Update module toggles (admin)")
def update_modules(payload: ModuleToggleUpdate,
                   user: User = Depends(require_admin),
                   db: Session = Depends(get_db)):
    sid = _sid(db, user)
    return {"school_id": sid,
            "modules": svc.update_modules(db, sid, payload.modules)}


@customization_router.get("/modules/check/{module}",
                          summary="Is one module enabled for this school?")
def check_module(module: str, user: User = Depends(get_current_active_user),
                 db: Session = Depends(get_db)):
    return svc.check_module(db, _sid(db, user), module)


@customization_router.post("/modules/check", summary="Module check (POST form)")
def check_module_post(payload: ModuleCheckRequest,
                      user: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    return svc.check_module(db, _sid(db, user), payload.module)


@customization_router.get("/custom-fields",
                          response_model=List[CustomFieldResponse])
def list_custom_fields(active_only: bool = False,
                       user: User = Depends(get_current_active_user),
                       db: Session = Depends(get_db)):
    return svc.list_custom_fields(db, _sid(db, user), active_only)


@customization_router.post("/custom-fields", response_model=CustomFieldResponse,
                           status_code=status.HTTP_201_CREATED)
def create_custom_field(payload: CustomFieldCreate,
                        user: User = Depends(require_cashier_or_admin),
                        db: Session = Depends(get_db)):
    return svc.create_custom_field(db, _sid(db, user), payload.model_dump())


@customization_router.patch("/custom-fields/{field_id}",
                            response_model=CustomFieldResponse)
def update_custom_field(field_id: int, payload: CustomFieldUpdate,
                        user: User = Depends(require_cashier_or_admin),
                        db: Session = Depends(get_db)):
    return svc.update_custom_field(db, _sid(db, user), field_id,
                                   payload.model_dump())


@customization_router.delete("/custom-fields/{field_id}")
def delete_custom_field(field_id: int,
                        user: User = Depends(require_cashier_or_admin),
                        db: Session = Depends(get_db)):
    return svc.delete_custom_field(db, _sid(db, user), field_id)


@customization_router.get("/students/{student_id}/custom-values",
                          summary="Custom field values for one student")
def get_student_values(student_id: int,
                       user: User = Depends(get_current_active_user),
                       db: Session = Depends(get_db)):
    return svc.get_student_custom_values(db, _sid(db, user), student_id)


@customization_router.put("/students/{student_id}/custom-values",
                          summary="Set custom field values for one student")
def set_student_values(student_id: int, payload: CustomValuesUpdate,
                       user: User = Depends(require_cashier_or_admin),
                       db: Session = Depends(get_db)):
    return svc.set_student_custom_values(db, _sid(db, user), student_id,
                                         payload.values)


# --- Website CMS (admin) ----------------------------------------------------

@website_router.get("/profile", response_model=WebsiteProfileResponse)
def get_profile(user: User = Depends(get_current_active_user),
                db: Session = Depends(get_db)):
    return svc.get_website_profile(db, _sid(db, user))


@website_router.put("/profile", response_model=WebsiteProfileResponse)
def update_profile(payload: WebsiteProfileUpdate,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.update_website_profile(db, _sid(db, user), payload.model_dump())


@website_router.get("/sections", response_model=List[SectionResponse])
def list_sections(user: User = Depends(get_current_active_user),
                  db: Session = Depends(get_db)):
    return svc.list_sections(db, _sid(db, user))


@website_router.post("/sections", response_model=SectionResponse,
                     status_code=status.HTTP_201_CREATED)
def create_section(payload: SectionCreate,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.create_section(db, _sid(db, user), payload.model_dump())


@website_router.patch("/sections/{section_id}", response_model=SectionResponse)
def update_section(section_id: int, payload: SectionUpdate,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.update_section(db, _sid(db, user), section_id,
                              payload.model_dump())


@website_router.delete("/sections/{section_id}")
def delete_section(section_id: int,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.delete_section(db, _sid(db, user), section_id)


# --- Admissions (admin review) ----------------------------------------------

@admissions_router.get("", response_model=List[AdmissionResponse])
def list_admissions(status_filter: Optional[str] = Query(None, alias="status"),
                    search: Optional[str] = None,
                    user: User = Depends(get_current_active_user),
                    db: Session = Depends(get_db)):
    return svc.list_admissions(db, _sid(db, user), status_filter, search)


@admissions_router.get("/{admission_id}", response_model=AdmissionResponse)
def get_admission(admission_id: int,
                  user: User = Depends(get_current_active_user),
                  db: Session = Depends(get_db)):
    return svc.get_admission(db, _sid(db, user), admission_id)


@admissions_router.post("/{admission_id}/review", response_model=AdmissionResponse)
def review_admission(admission_id: int, payload: AdmissionReview,
                     user: User = Depends(require_cashier_or_admin),
                     db: Session = Depends(get_db)):
    return svc.review_admission(db, _sid(db, user), admission_id, user,
                                payload.model_dump())


@admissions_router.post("/{admission_id}/convert",
                        summary="Convert an application into a student")
def convert_admission(admission_id: int, payload: AdmissionConvert,
                      user: User = Depends(require_cashier_or_admin),
                      db: Session = Depends(get_db)):
    return svc.convert_admission(db, _sid(db, user), admission_id,
                                 payload.model_dump())


@admissions_router.get("/{admission_id}/letter.pdf",
                       summary="Admission offer letter PDF (approved only)")
def admission_letter(admission_id: int, lang: str = "en",
                     user: User = Depends(get_current_active_user),
                     db: Session = Depends(get_db)):
    pdf = svc.admission_letter_pdf(db, _sid(db, user), admission_id,
                                   lang=lang)
    return Response(content=pdf, media_type="application/pdf", headers={
        "Content-Disposition":
            f'inline; filename="admission-letter-{admission_id}.pdf"'})


# --- Enquiry CRM --------------------------------------------------------------

@enquiries_router.get("", response_model=List[EnquiryResponse])
def list_enquiries(stage: Optional[str] = None, search: Optional[str] = None,
                   due_before: Optional[str] = None,
                   user: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    return svc.list_enquiries(db, _sid(db, user), stage, search, due_before)


@enquiries_router.get("/pipeline", summary="Enquiry counts per pipeline stage")
def enquiry_pipeline(user: User = Depends(get_current_active_user),
                     db: Session = Depends(get_db)):
    return svc.enquiry_pipeline(db, _sid(db, user))


@enquiries_router.post("", response_model=EnquiryResponse,
                       status_code=status.HTTP_201_CREATED)
def create_enquiry(payload: EnquiryCreate,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.create_enquiry(db, _sid(db, user), payload.model_dump())


@enquiries_router.get("/{enquiry_id}", response_model=EnquiryResponse)
def get_enquiry(enquiry_id: int, user: User = Depends(get_current_active_user),
                db: Session = Depends(get_db)):
    return svc.get_enquiry(db, _sid(db, user), enquiry_id)


@enquiries_router.patch("/{enquiry_id}", response_model=EnquiryResponse)
def update_enquiry(enquiry_id: int, payload: EnquiryUpdate,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.update_enquiry(db, _sid(db, user), enquiry_id,
                              payload.model_dump())


@enquiries_router.delete("/{enquiry_id}")
def delete_enquiry(enquiry_id: int,
                   user: User = Depends(require_cashier_or_admin),
                   db: Session = Depends(get_db)):
    return svc.delete_enquiry(db, _sid(db, user), enquiry_id)


@enquiries_router.get("/{enquiry_id}/follow-ups",
                      response_model=List[FollowUpResponse])
def list_follow_ups(enquiry_id: int,
                    user: User = Depends(get_current_active_user),
                    db: Session = Depends(get_db)):
    return svc.list_follow_ups(db, _sid(db, user), enquiry_id)


@enquiries_router.post("/{enquiry_id}/follow-ups",
                       response_model=FollowUpResponse,
                       status_code=status.HTTP_201_CREATED)
def add_follow_up(enquiry_id: int, payload: FollowUpCreate,
                  user: User = Depends(require_cashier_or_admin),
                  db: Session = Depends(get_db)):
    return svc.add_follow_up(db, _sid(db, user), enquiry_id, user,
                             payload.model_dump())


@enquiries_router.post("/{enquiry_id}/convert",
                       summary="Convert enquiry to an admission application")
def convert_enquiry(enquiry_id: int,
                    user: User = Depends(require_cashier_or_admin),
                    db: Session = Depends(get_db)):
    return svc.convert_enquiry(db, _sid(db, user), enquiry_id)
