"""Phase 4C service: transport, payroll, timetable.

All queries run under Phase 3 session tenancy, so every row is
school-scoped automatically; explicit school checks on FK targets
(student/route/vehicle/staff) rely on the same filtering (cross-school
ids simply do not resolve -> 404).
"""
from backend.app.core.money import D, ZERO, q2
import html
from datetime import date
from fastapi import HTTPException
from sqlalchemy.orm import Session
from backend.app.models.expense import Expense, ExpenseCategory
from backend.app.models.phase4c import (PayrollRun, Payslip, StaffMember,
    StudentTransportAssignment, TimetableEntry, TransportRoute, TransportVehicle)
from backend.app.models.student import Student

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

def _get(db, model, _id, label):
    obj = db.query(model).filter(model.id == _id).first()
    if not obj:
        raise HTTPException(404, f"{label} not found.")
    return obj

# ── Transport ──
def list_vehicles(db): return db.query(TransportVehicle).order_by(TransportVehicle.id).all()
def create_vehicle(db, p):
    v = TransportVehicle(**p.model_dump()); db.add(v); db.commit(); db.refresh(v); return v
def update_vehicle(db, vid, p):
    v = _get(db, TransportVehicle, vid, "Vehicle")
    for k, val in p.model_dump(exclude_unset=True).items(): setattr(v, k, val)
    db.commit(); db.refresh(v); return v
def delete_vehicle(db, vid):
    v = _get(db, TransportVehicle, vid, "Vehicle")
    if db.query(TransportRoute).filter(TransportRoute.vehicle_id == vid).first():
        raise HTTPException(409, "This vehicle is assigned to a route. Remove it from the route first.")
    db.delete(v); db.commit(); return True

def _route_resp(db, r):
    from backend.app.schemas.phase4c import RouteResponse
    data = {c: getattr(r, c) for c in
            ("id","name","start_point","end_point","stops","monthly_fee","vehicle_id","is_active")}
    data["assigned_students"] = db.query(StudentTransportAssignment).filter(
        StudentTransportAssignment.route_id == r.id,
        StudentTransportAssignment.is_active == True).count()  # noqa: E712
    return RouteResponse(**data)

def list_routes(db):
    return [_route_resp(db, r) for r in db.query(TransportRoute).order_by(TransportRoute.id).all()]
def create_route(db, p):
    if p.vehicle_id: _get(db, TransportVehicle, p.vehicle_id, "Vehicle")
    r = TransportRoute(**p.model_dump()); db.add(r); db.commit(); db.refresh(r)
    return _route_resp(db, r)
def update_route(db, rid, p):
    r = _get(db, TransportRoute, rid, "Route")
    if p.vehicle_id: _get(db, TransportVehicle, p.vehicle_id, "Vehicle")
    for k, val in p.model_dump(exclude_unset=True).items(): setattr(r, k, val)
    db.commit(); db.refresh(r); return _route_resp(db, r)
def delete_route(db, rid):
    r = _get(db, TransportRoute, rid, "Route")
    if db.query(StudentTransportAssignment).filter(
            StudentTransportAssignment.route_id == rid).first():
        raise HTTPException(409, "Students are assigned to this route. Remove their assignments first.")
    db.delete(r); db.commit(); return True

def _assign_resp(a):
    from backend.app.schemas.phase4c import AssignmentResponse
    s = a.student
    name = f"{s.first_name} {s.last_name or ''}".strip() if s else ""
    return AssignmentResponse(id=a.id, student_id=a.student_id, student_name=name,
        route_id=a.route_id, route_name=a.route.name if a.route else "",
        pickup_stop=a.pickup_stop, monthly_fee=a.monthly_fee,
        is_active=a.is_active, effective_from=a.effective_from)

def list_assignments(db, route_id=None):
    q = db.query(StudentTransportAssignment)
    if route_id: q = q.filter(StudentTransportAssignment.route_id == route_id)
    return [_assign_resp(a) for a in q.order_by(StudentTransportAssignment.id).all()]

def assign_student(db, p):
    _get(db, Student, p.student_id, "Student")
    route = _get(db, TransportRoute, p.route_id, "Route")
    # Vehicle capacity (0 = not recorded): active assignments across all
    # routes served by this vehicle must not exceed its seats.
    if route.vehicle_id and p.is_active:
        vehicle = db.query(TransportVehicle).filter(
            TransportVehicle.id == route.vehicle_id).first()
        if vehicle and vehicle.capacity and vehicle.capacity > 0:
            route_ids = [r.id for r in db.query(TransportRoute).filter(
                TransportRoute.vehicle_id == vehicle.id).all()]
            taken = db.query(StudentTransportAssignment).filter(
                StudentTransportAssignment.route_id.in_(route_ids),
                StudentTransportAssignment.is_active == True,  # noqa: E712
                StudentTransportAssignment.student_id != p.student_id).count()
            if taken >= vehicle.capacity:
                raise HTTPException(
                    409, f"Vehicle {vehicle.registration_number} is full "
                         f"({vehicle.capacity} seats).")
    existing = db.query(StudentTransportAssignment).filter(
        StudentTransportAssignment.student_id == p.student_id).first()
    data = p.model_dump()
    if data.get("effective_from") is None: data.pop("effective_from")
    if existing:  # one assignment per student: update in place
        for k, val in data.items(): setattr(existing, k, val)
        db.commit(); db.refresh(existing); return _assign_resp(existing)
    a = StudentTransportAssignment(**data); db.add(a); db.commit(); db.refresh(a)
    return _assign_resp(a)

def remove_assignment(db, aid):
    a = _get(db, StudentTransportAssignment, aid, "Assignment")
    db.delete(a); db.commit(); return True

def transport_fee_for_student(db, student_id, billing_date):
    """Active transport charge for fee generation, or None."""
    a = db.query(StudentTransportAssignment).filter(
        StudentTransportAssignment.student_id == student_id,
        StudentTransportAssignment.is_active == True).first()  # noqa: E712
    if not a or not a.route or not a.route.is_active:
        return None
    if a.effective_from and a.effective_from > billing_date:
        return None
    fee = a.monthly_fee
    return fee if fee > 0 else None

# ── Payroll ──
def list_staff(db): return db.query(StaffMember).order_by(StaffMember.name).all()
def create_staff(db, p):
    s = StaffMember(**p.model_dump()); db.add(s); db.commit(); db.refresh(s); return s
def update_staff(db, sid, p):
    s = _get(db, StaffMember, sid, "Staff member")
    for k, val in p.model_dump(exclude_unset=True).items(): setattr(s, k, val)
    db.commit(); db.refresh(s); return s
def delete_staff(db, sid):
    s = _get(db, StaffMember, sid, "Staff member")
    s.is_active = False; db.commit(); return True  # soft-delete: payroll history kept

def _payslip_resp(p):
    from backend.app.schemas.phase4c import PayslipResponse
    return PayslipResponse(id=p.id, payroll_run_id=p.payroll_run_id, staff_id=p.staff_id,
        staff_name=p.staff.name if p.staff else "", designation=p.staff.designation if p.staff else "",
        basic_salary=p.basic_salary, allowances=p.allowances, deductions=p.deductions,
        bonus=p.bonus, net_pay=p.net_pay, payment_method=p.payment_method, is_paid=p.is_paid)

def _run_resp(run):
    from backend.app.schemas.phase4c import PayrollRunResponse
    return PayrollRunResponse(id=run.id, payroll_year=run.payroll_year,
        payroll_month=run.payroll_month, status=run.status, total_amount=run.total_amount,
        expense_id=run.expense_id, payslips=[_payslip_resp(p) for p in run.payslips])

def list_payroll_runs(db):
    return [_run_resp(r) for r in db.query(PayrollRun).order_by(
        PayrollRun.payroll_year.desc(), PayrollRun.payroll_month.desc()).all()]

def create_payroll_run(db, p, user):
    existing = db.query(PayrollRun).filter(
        PayrollRun.payroll_year == p.payroll_year,
        PayrollRun.payroll_month == p.payroll_month).first()
    if existing:
        raise HTTPException(400, "Payroll for this month already exists.")
    staff = db.query(StaffMember).filter(StaffMember.is_active == True).all()  # noqa: E712
    if not staff:
        raise HTTPException(400, "No active staff members found.")
    run = PayrollRun(payroll_year=p.payroll_year, payroll_month=p.payroll_month,
                     created_by=getattr(user, "id", None))
    db.add(run); db.flush()
    total = ZERO
    for s in staff:
        net = s.net_salary
        if net < 0:
            raise HTTPException(400, f"Deductions exceed salary for {s.name}; fix the staff record before payroll.")
        db.add(Payslip(payroll_run_id=run.id, staff_id=s.id, basic_salary=s.basic_salary,
                       allowances=s.allowances, deductions=s.deductions, net_pay=net))
        total += D(net)
    run.total_amount = q2(total)
    db.commit(); db.refresh(run); return _run_resp(run)

def update_payslip(db, pid, p):
    slip = _get(db, Payslip, pid, "Payslip")
    if slip.run and slip.run.status == "Finalized":
        raise HTTPException(400, "Payroll is finalized and cannot be changed.")
    for k, val in p.model_dump(exclude_unset=True).items():
        if val is not None: setattr(slip, k, val)
    slip.net_pay = q2(D(slip.basic_salary) + D(slip.allowances) + D(slip.bonus) - D(slip.deductions))
    if slip.net_pay < 0:
        db.rollback()
        raise HTTPException(400, "Deductions cannot exceed basic salary + allowances + bonus.")
    if slip.run:
        slip.run.total_amount = q2(sum((D(x.net_pay) for x in slip.run.payslips), ZERO))
    db.commit(); db.refresh(slip); return _payslip_resp(slip)

def finalize_payroll_run(db, rid, user):
    run = _get(db, PayrollRun, rid, "Payroll run")
    if run.status == "Finalized":
        raise HTTPException(400, "Payroll is already finalized.")
    run.total_amount = q2(sum((D(x.net_pay) for x in run.payslips), ZERO))
    # Expense integration: one Salaries & Staff expense for the run total.
    cat = db.query(ExpenseCategory).filter(ExpenseCategory.name == "Salaries & Staff").first()
    if not cat:
        cat = ExpenseCategory(name="Salaries & Staff", description="Staff payroll")
        db.add(cat); db.flush()
    month_name = date(run.payroll_year, run.payroll_month, 1).strftime("%B %Y")
    exp = Expense(title=f"Staff Payroll — {month_name}", category_id=cat.id,
                  amount=run.total_amount,
                  expense_date=date(run.payroll_year, run.payroll_month, 1),
                  payment_method="Cash", description=f"Payroll run #{run.id} ({len(run.payslips)} staff)",
                  created_by=getattr(user, "id", None))
    db.add(exp); db.flush()
    run.expense_id = exp.id
    run.status = "Finalized"
    for slip in run.payslips: slip.is_paid = True
    db.commit(); db.refresh(run); return _run_resp(run)

def payslip_print_html(db, pid, lang="en"):
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    L = lambda t: pdf_i18n.translate_label(t, lang)
    slip = _get(db, Payslip, pid, "Payslip")
    run = slip.run
    period = date(run.payroll_year, run.payroll_month, 1).strftime("%B %Y") if run else ""
    e = html.escape
    amt_align = "left" if lang == "ur" else "right"
    rows = "".join(
        f"<tr><td>{L(label)}</td><td style='text-align:{amt_align}'>Rs {val:,.0f}</td></tr>"
        for label, val in [("Basic Salary", slip.basic_salary), ("Allowances", slip.allowances),
                           ("Bonus", slip.bonus), ("Deductions", -slip.deductions)])
    return f"""<!DOCTYPE html><html {pdf_i18n.html_attrs(lang)}><head><meta charset="utf-8"><title>{L('Payslip')}</title>
<style>body{{font-family:{pdf_i18n.html_font_family(lang)};margin:40px}}table{{width:100%;border-collapse:collapse}}
td{{padding:8px;border-bottom:1px solid #ddd}}@media print{{button{{display:none}}}}</style></head>
<body><h2>{L('Salary Payslip')} — {e(period)}</h2>
<p><b>{e(slip.staff.name if slip.staff else '')}</b> ({e(slip.staff.designation if slip.staff else '')})</p>
<table>{rows}<tr><td><b>{L('Net Pay')}</b></td><td style='text-align:{amt_align}'><b>Rs {slip.net_pay:,.0f}</b></td></tr></table>
<p>{L('Payment method')}: {e(L(slip.payment_method or ''))} · {L('Paid' if slip.is_paid else 'Unpaid')}</p>
<button onclick="window.print()">{L('Print')}</button></body></html>"""

# ── Timetable ──
def list_timetable(db, class_name=None, section=None):
    q = db.query(TimetableEntry)
    if class_name: q = q.filter(TimetableEntry.class_name == class_name)
    if section: q = q.filter(TimetableEntry.section == section)
    return q.order_by(TimetableEntry.class_name, TimetableEntry.period_number).all()

def create_timetable_entry(db, p):
    if p.day_of_week not in DAYS:
        raise HTTPException(400, f"day_of_week must be one of {', '.join(DAYS)}.")
    for label, value in (("start_time", p.start_time), ("end_time", p.end_time)):
        if value:
            parts = str(value).strip().split(":")
            ok = len(parts) == 2 and all(x.isdigit() for x in parts) \
                and 0 <= int(parts[0]) <= 23 and 0 <= int(parts[1]) <= 59
            if not ok:
                raise HTTPException(422, f"{label} must be a valid HH:MM time.")
    if p.start_time and p.end_time and \
            (int(p.end_time.split(":")[0]) * 60 + int(p.end_time.split(":")[1])) <= \
            (int(p.start_time.split(":")[0]) * 60 + int(p.start_time.split(":")[1])):
        raise HTTPException(422, "end_time must be after start_time.")
    clash = db.query(TimetableEntry).filter(
        TimetableEntry.class_name == p.class_name, TimetableEntry.section == p.section,
        TimetableEntry.day_of_week == p.day_of_week,
        TimetableEntry.period_number == p.period_number).first()
    if clash:
        raise HTTPException(400, "This class already has a lesson in that period.")
    if p.teacher_name:
        tclash = db.query(TimetableEntry).filter(
            TimetableEntry.teacher_name == p.teacher_name,
            TimetableEntry.day_of_week == p.day_of_week,
            TimetableEntry.period_number == p.period_number).first()
        if tclash:
            raise HTTPException(400, f"{p.teacher_name} already teaches {tclash.class_name} in that period.")
    entry = TimetableEntry(**p.model_dump()); db.add(entry); db.commit(); db.refresh(entry)
    return entry

def delete_timetable_entry(db, eid):
    entry = _get(db, TimetableEntry, eid, "Timetable entry")
    db.delete(entry); db.commit(); return True

def timetable_print_html(db, class_name, section="A", lang="en"):
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    L = lambda t: pdf_i18n.translate_label(t, lang)
    entries = list_timetable(db, class_name, section)
    periods = sorted({e.period_number for e in entries}) or list(range(1, 9))
    by_slot = {(e.day_of_week, e.period_number): e for e in entries}
    e_ = html.escape
    head = "".join(f"<th>{L(d)}</th>" for d in DAYS)
    rows = ""
    for period in periods:
        cells = ""
        for day in DAYS:
            entry = by_slot.get((day, period))
            cells += f"<td dir='auto'>{e_(entry.subject)}<br><small>{e_(entry.teacher_name or '')}</small></td>" if entry else "<td></td>"
        rows += f"<tr><td><b>{period}</b></td>{cells}</tr>"
    return f"""<!DOCTYPE html><html {pdf_i18n.html_attrs(lang)}><head><meta charset="utf-8"><title>{L('Timetable')}</title>
<style>body{{font-family:{pdf_i18n.html_font_family(lang)};margin:30px}}table{{width:100%;border-collapse:collapse}}
th,td{{border:1px solid #ccc;padding:8px;text-align:center}}@media print{{button{{display:none}}}}</style></head>
<body><h2>{L('Timetable')} — {e_(class_name)} ({e_(section)})</h2>
<table><tr><th>{L('Period')}</th>{head}</tr>{rows}</table>
<button onclick="window.print()">{L('Print')}</button></body></html>"""
