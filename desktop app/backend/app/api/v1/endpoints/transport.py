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

@router.get("/vehicles", response_model=List[VehicleResponse])
def vehicles(db: Session = Depends(get_db), u: User = Depends(get_current_user)): return svc.list_vehicles(db)
@router.post("/vehicles", response_model=VehicleResponse, status_code=201)
def add_vehicle(p: VehicleCreate, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.create_vehicle(db, p)
@router.put("/vehicles/{vid}", response_model=VehicleResponse)
def edit_vehicle(vid: int, p: VehicleCreate, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.update_vehicle(db, vid, p)
@router.delete("/vehicles/{vid}")
def del_vehicle(vid: int, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return {"success": svc.delete_vehicle(db, vid)}
@router.get("/routes", response_model=List[RouteResponse])
def routes(db: Session = Depends(get_db), u: User = Depends(get_current_user)): return svc.list_routes(db)
@router.post("/routes", response_model=RouteResponse, status_code=201)
def add_route(p: RouteCreate, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.create_route(db, p)
@router.put("/routes/{rid}", response_model=RouteResponse)
def edit_route(rid: int, p: RouteCreate, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.update_route(db, rid, p)
@router.delete("/routes/{rid}")
def del_route(rid: int, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return {"success": svc.delete_route(db, rid)}
@router.get("/assignments", response_model=List[AssignmentResponse])
def assignments(route_id: Optional[int] = None, db: Session = Depends(get_db), u: User = Depends(get_current_user)): return svc.list_assignments(db, route_id)
@router.post("/assignments", response_model=AssignmentResponse, status_code=201)
def assign(p: AssignmentCreate, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return svc.assign_student(db, p)
@router.delete("/assignments/{aid}")
def unassign(aid: int, db: Session = Depends(get_db), u: User = Depends(require_cashier_or_admin)): return {"success": svc.remove_assignment(db, aid)}
