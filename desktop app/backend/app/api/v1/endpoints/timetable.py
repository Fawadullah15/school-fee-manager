from typing import List, Optional
from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from backend.app.db.session import get_db
from backend.app.core.auth_deps import get_current_user, require_admin, require_cashier_or_admin
from backend.app.models.user import User
from backend.app.schemas.phase4c import *
from backend.app.services import phase4c_service as svc
router = APIRouter()

@router.get("", response_model=List[TimetableResponse])
def entries(class_name: Optional[str] = None, section: Optional[str] = None, db: Session = Depends(get_db), u: User = Depends(get_current_user)): return svc.list_timetable(db, class_name, section)
@router.post("", response_model=TimetableResponse, status_code=201)
def add_entry(p: TimetableCreate, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.create_timetable_entry(db, p)
@router.delete("/{eid}")
def del_entry(eid: int, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return {"success": svc.delete_timetable_entry(db, eid)}
@router.get("/print", response_class=HTMLResponse)
def print_grid(class_name: str, section: str = "A", lang: str = "en", db: Session = Depends(get_db), u: User = Depends(get_current_user)): return svc.timetable_print_html(db, class_name, section, lang=lang)
