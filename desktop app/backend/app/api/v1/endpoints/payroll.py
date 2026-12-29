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

@router.get("/staff", response_model=List[StaffResponse])
def staff(db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.list_staff(db)
@router.post("/staff", response_model=StaffResponse, status_code=201)
def add_staff(p: StaffCreate, db: Session = Depends(get_db), u: User = Depends(require_admin)): return svc.create_staff(db, p)
@router.put("/staff/{sid}", response_model=StaffResponse)
def edit_staff(sid: int, p: StaffCreate, db: Session = Depends(get_db), u: User = Depends(require_admin)): return svc.update_staff(db, sid, p)
@router.delete("/staff/{sid}")
def del_staff(sid: int, db: Session = Depends(get_db), u: User = Depends(require_admin)): return {"success": svc.delete_staff(db, sid)}
@router.get("/runs", response_model=List[PayrollRunResponse])
def runs(db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.list_payroll_runs(db)
@router.post("/runs", response_model=PayrollRunResponse, status_code=201)
def add_run(p: PayrollRunCreate, db: Session = Depends(get_db), u: User = Depends(require_admin)): return svc.create_payroll_run(db, p, u)
@router.post("/runs/{rid}/finalize", response_model=PayrollRunResponse)
def finalize(rid: int, db: Session = Depends(get_db), u: User = Depends(require_admin)): return svc.finalize_payroll_run(db, rid, u)
@router.put("/payslips/{pid}", response_model=PayslipResponse)
def edit_payslip(pid: int, p: PayslipUpdate, db: Session = Depends(get_db), u: User = Depends(require_admin)): return svc.update_payslip(db, pid, p)
@router.get("/payslips/{pid}/print", response_class=HTMLResponse)
def print_payslip(pid: int, lang: str = "en", db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.payslip_print_html(db, pid, lang=lang)
