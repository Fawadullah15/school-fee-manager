from typing import Optional
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import get_current_user, require_cashier_or_admin
from backend.app.db.session import get_db
from backend.app.models.user import User
from backend.app.schemas.attendance_exams import (
    ExamSubjectCreate, ExamTermCreate, MarksBulkRequest)
from backend.app.services import attendance_exam_service as svc
from backend.app.services import role_flow_service as flow

router = APIRouter()


@router.get("/terms", summary="List exam terms")
def list_terms(db: Session = Depends(get_db),
               current_user: User = Depends(get_current_user)):
    return svc.list_exam_terms(db)


@router.post("/terms", status_code=201, summary="Create exam term")
def create_term(payload: ExamTermCreate, db: Session = Depends(get_db),
                current_user: User = Depends(require_cashier_or_admin)):
    return svc.create_exam_term(db, payload)


@router.get("/subjects", summary="List exam subjects for a term")
def list_subjects(exam_term_id: int, class_name: Optional[str] = None,
                  db: Session = Depends(get_db),
                  current_user: User = Depends(get_current_user)):
    return svc.list_exam_subjects(db, exam_term_id, class_name)


@router.post("/subjects", status_code=201, summary="Add subject to exam term")
def create_subject(payload: ExamSubjectCreate, db: Session = Depends(get_db),
                   current_user: User = Depends(require_cashier_or_admin)):
    return svc.create_exam_subject(db, payload)


@router.get("/marks-sheet", summary="Class roster with marks for a subject")
def marks_sheet(exam_subject_id: int, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    return svc.marks_sheet(db, exam_subject_id)


@router.post("/marks", summary="Save marks in bulk (upsert)")
def save_marks(payload: MarksBulkRequest, db: Session = Depends(get_db),
               current_user: User = Depends(require_cashier_or_admin)):
    result = svc.save_marks(db, payload)
    flow.safe(flow.on_marks_saved, db, current_user.school_id or 1,
              payload.exam_subject_id,
              [(e.student_id, e.marks_obtained) for e in payload.entries])
    return result


@router.get("/results", summary="Class results with grade and position")
def results(exam_term_id: int, class_name: str,
            section: Optional[str] = None, db: Session = Depends(get_db),
            current_user: User = Depends(get_current_user)):
    return svc.class_results(db, exam_term_id, class_name, section)


@router.get("/result-card/{student_id}.pdf",
            summary="Printable result card PDF for one student")
def result_card(student_id: int, exam_term_id: int, lang: str = "en",
                db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    pdf, row = svc.result_card_pdf(db, exam_term_id, student_id, lang=lang)
    return Response(content=pdf, media_type="application/pdf", headers={
        "Content-Disposition":
            f'inline; filename="result-card-{row["student_id"]}.pdf"'})
