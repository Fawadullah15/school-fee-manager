"""Phase 7C endpoints: auto timetable generator, behaviour/skills,
question bank + paper generator, online MCQ exams (auto-marked).

Integration (coordinator, shared files): register models in db/base.py,
migration 013_phase7c, mount in api.py:
    api_router.include_router(phase7c.timetable_generator_router, prefix="/timetable-generator", tags=["Timetable Generator (Phase 7C)"])
    api_router.include_router(phase7c.behaviour_router, prefix="/behaviour", tags=["Behaviour & Skills (Phase 7C)"])
    api_router.include_router(phase7c.question_bank_router, prefix="/question-bank", tags=["Question Bank & Papers (Phase 7C)"])
    api_router.include_router(phase7c.online_exams_router, prefix="/online-exams", tags=["Online Exams (Phase 7C)"])
Reads = active user, writes = cashier-or-admin, deletes = admin (existing
pattern). Student exam fetch/attempt by exam code + student id is public
by design, scoped to the exam's school and its time window; correct
answers are never sent to students. Every staff query is explicitly
scoped to the active school.
"""
import html as html_lib
import json
import random
import secrets
import string
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (get_current_active_user, require_admin,
                                        require_cashier_or_admin)
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.phase4c import TimetableEntry
from backend.app.models.phase7c import (BehaviourRecord, GeneratedPaper,
                                        OnlineExam, OnlineExamAttempt,
                                        QuestionBankItem, TimetableGenerationRun)
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.phase7c_service import auto_mark, find_clashes, generate_schedule

timetable_generator_router = APIRouter()
behaviour_router = APIRouter()
question_bank_router = APIRouter()
online_exams_router = APIRouter()

DOMAINS = ["behaviour", "punctuality", "discipline", "teamwork", "communication",
           "creativity", "leadership", "participation", "responsibility", "respect"]
DIFFICULTIES = ("easy", "medium", "hard")
QUESTION_TYPES = ("mcq", "short", "long", "true_false", "fill_blank")


def _school(db, user):
    return active_tenant(db) or getattr(user, "school_id", None) or 1


def _get(db, model, row_id, school, label):
    row = db.query(model).filter(model.id == row_id, model.school_id == school).first()
    if not row:
        raise HTTPException(404, f"{label} not found")
    return row


def _loads(s, default):
    try:
        return json.loads(s) if s else default
    except Exception:
        return default


# ============================ timetable generator ============================
class GenerateIn(BaseModel):
    name: Optional[str] = None
    classes: List[Dict[str, Any]] = []
    requirements: List[Dict[str, Any]] = []
    days: Optional[List[str]] = None
    periods_per_day: int = Field(8, ge=1, le=20)
    periods: Optional[List[int]] = None
    period_times: List[Dict[str, Any]] = []
    constraints: Dict[str, Any] = {}
    seed: int = 42


class ApplyIn(BaseModel):
    replace_existing: bool = True
    entries: Optional[List[Dict[str, Any]]] = None  # for direct apply


def _run_out(r):
    return {"id": r.id, "name": r.name, "status": r.status,
            "entries": _loads(r.proposal_json, []),
            "unplaced": _loads(r.unplaced_json, []),
            "applied_count": r.applied_count, "school_id": r.school_id,
            "created_at": r.created_at.isoformat() if r.created_at else None}


@timetable_generator_router.post("/generate", status_code=201)
def generate(payload: GenerateIn, db: Session = Depends(get_db),
             u: User = Depends(require_cashier_or_admin)):
    if not payload.classes and not payload.requirements:
        raise HTTPException(422, "Provide classes (with subjects) or requirements")
    _days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    if payload.days:
        bad = [d for d in payload.days if d not in _days]
        if bad:
            raise HTTPException(422, f"Invalid day(s): {', '.join(map(str, bad))}. Use Monday-Sunday.")
    result = generate_schedule(payload.model_dump())
    if not result["entries"] and not result["unplaced"]:
        raise HTTPException(422, "No lessons to schedule (check periods_per_week)")
    run = TimetableGenerationRun(
        school_id=_school(db, u), name=payload.name,
        inputs_json=json.dumps(payload.model_dump()),
        proposal_json=json.dumps(result["entries"]),
        unplaced_json=json.dumps(result["unplaced"]),
        created_by_user_id=u.id)
    db.add(run); db.commit(); db.refresh(run)
    return {**_run_out(run), "placed_count": result["placed_count"],
            "unplaced_count": result["unplaced_count"],
            "clash_free": result["clash_free"], "complete": result["complete"]}


@timetable_generator_router.get("/runs")
def list_runs(db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    rows = (db.query(TimetableGenerationRun)
            .filter(TimetableGenerationRun.school_id == _school(db, u))
            .order_by(TimetableGenerationRun.id.desc()).limit(100).all())
    return [_run_out(r) for r in rows]


@timetable_generator_router.get("/runs/{run_id}")
def get_run(run_id: int, db: Session = Depends(get_db),
            u: User = Depends(get_current_active_user)):
    return _run_out(_get(db, TimetableGenerationRun, run_id, _school(db, u), "Generation run"))


def _apply_entries(db, school, entries, replace_existing):
    clashes = find_clashes(entries)
    if clashes:
        raise HTTPException(422, {"message": "Proposal has clashes", "clashes": clashes})
    class_keys = {(e["class_name"], e.get("section") or "A") for e in entries}
    existing = db.query(TimetableEntry).filter(TimetableEntry.school_id == school).all()
    if replace_existing:
        for e in existing:
            if (e.class_name, e.section or "A") in class_keys:
                db.delete(e)
        db.flush()
    else:
        taken_class = {(e.class_name, e.section or "A", e.day_of_week, e.period_number) for e in existing}
        taken_teacher = {(e.teacher_name, e.day_of_week, e.period_number)
                         for e in existing if e.teacher_name}
        conflicts = [e for e in entries
                     if (e["class_name"], e.get("section") or "A", e["day_of_week"], e["period_number"]) in taken_class
                     or (e.get("teacher_name") and (e["teacher_name"], e["day_of_week"], e["period_number"]) in taken_teacher)]
        if conflicts:
            raise HTTPException(409, {"message": "Conflicts with existing timetable "
                                      "(use replace_existing to overwrite those classes)",
                                      "conflicts": conflicts})
    for e in entries:
        db.add(TimetableEntry(
            school_id=school, class_name=e["class_name"], section=e.get("section") or "A",
            day_of_week=e["day_of_week"], period_number=int(e["period_number"]),
            start_time=e.get("start_time"), end_time=e.get("end_time"),
            subject=e["subject"], teacher_name=e.get("teacher_name"), room=e.get("room")))
    db.commit()
    return len(entries)


@timetable_generator_router.post("/runs/{run_id}/apply")
def apply_run(run_id: int, payload: ApplyIn, db: Session = Depends(get_db),
              u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    run = _get(db, TimetableGenerationRun, run_id, school, "Generation run")
    entries = _loads(run.proposal_json, [])
    if not entries:
        raise HTTPException(422, "Proposal has no entries to apply")
    count = _apply_entries(db, school, entries, payload.replace_existing)
    run.status = "Applied"; run.applied_count = count
    db.commit()
    return {"success": True, "run_id": run.id, "applied_count": count, "status": run.status}


@timetable_generator_router.post("/apply")
def apply_direct(payload: ApplyIn, db: Session = Depends(get_db),
                 u: User = Depends(require_cashier_or_admin)):
    if not payload.entries:
        raise HTTPException(422, "entries are required")
    count = _apply_entries(db, _school(db, u), payload.entries, payload.replace_existing)
    return {"success": True, "applied_count": count}


# ============================ behaviour / skills ============================
class BehaviourIn(BaseModel):
    student_id: Optional[int] = None
    student_code: Optional[str] = None
    student_name: Optional[str] = None
    class_name: Optional[str] = None
    section: Optional[str] = None
    term: str = "Term 1"
    domain: str = Field(..., min_length=1, max_length=60)
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None
    assessed_by: Optional[str] = None
    assessment_date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class BehaviourUpdate(BaseModel):
    rating: Optional[int] = Field(None, ge=1, le=5)
    comment: Optional[str] = None
    domain: Optional[str] = None
    term: Optional[str] = None
    assessed_by: Optional[str] = None


def _behav_out(r):
    return {"id": r.id, "student_id": r.student_id, "student_code": r.student_code,
            "student_name": r.student_name, "class_name": r.class_name,
            "section": r.section, "term": r.term, "domain": r.domain,
            "rating": r.rating, "comment": r.comment, "assessed_by": r.assessed_by,
            "assessment_date": r.assessment_date, "school_id": r.school_id}


def _resolve_student(db, school, student_id, student_code):
    q = db.query(Student).filter(Student.school_id == school)
    if student_id:
        return q.filter(Student.id == student_id).first()
    if student_code:
        found = q.filter(Student.student_id == student_code).first()
        if not found and str(student_code).strip().isdigit():
            # People type the numeric ID (e.g. 12) where the admission
            # code (DEMO-012) is expected; accept both.
            found = q.filter(Student.id == int(student_code)).first()
        return found
    return None


@behaviour_router.get("/domains")
def domains(u: User = Depends(get_current_active_user)):
    return {"domains": DOMAINS, "rating_scale": {"1": "Needs improvement", "2": "Developing",
            "3": "Good", "4": "Very good", "5": "Excellent"}}


@behaviour_router.post("", status_code=201)
def create_behaviour(payload: BehaviourIn, db: Session = Depends(get_db),
                     u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    student = _resolve_student(db, school, payload.student_id, payload.student_code)
    if (payload.student_id or payload.student_code) and not student:
        raise HTTPException(404, "Student not found in this school")
    name = payload.student_name or (f"{student.first_name} {student.last_name or ''}".strip() if student else None)
    if not name:
        raise HTTPException(422, "student_id, student_code or student_name is required")
    row = BehaviourRecord(
        school_id=school, student_id=student.id if student else None,
        student_code=(student.student_id if student else payload.student_code),
        student_name=name,
        class_name=payload.class_name or (student.class_name if student else None),
        section=payload.section or (student.section if student else None),
        term=payload.term, domain=payload.domain.strip().lower(), rating=payload.rating,
        comment=payload.comment, assessed_by=payload.assessed_by or u.name,
        assessment_date=payload.assessment_date or date.today().isoformat())
    db.add(row); db.commit(); db.refresh(row)
    return _behav_out(row)


@behaviour_router.get("")
def list_behaviour(student_id: Optional[int] = None, student_code: Optional[str] = None,
                   class_name: Optional[str] = None, term: Optional[str] = None,
                   domain: Optional[str] = None, db: Session = Depends(get_db),
                   u: User = Depends(get_current_active_user)):
    q = db.query(BehaviourRecord).filter(BehaviourRecord.school_id == _school(db, u))
    for col, val in [(BehaviourRecord.student_id, student_id),
                     (BehaviourRecord.student_code, student_code),
                     (BehaviourRecord.class_name, class_name),
                     (BehaviourRecord.term, term), (BehaviourRecord.domain, domain)]:
        if val is not None:
            q = q.filter(col == val)
    return [_behav_out(r) for r in q.order_by(BehaviourRecord.id.desc()).limit(500).all()]


@behaviour_router.put("/{record_id}")
def update_behaviour(record_id: int, payload: BehaviourUpdate, db: Session = Depends(get_db),
                     u: User = Depends(require_cashier_or_admin)):
    row = _get(db, BehaviourRecord, record_id, _school(db, u), "Behaviour record")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(row, k, v.lower() if k == "domain" and v else v)
    db.commit(); db.refresh(row)
    return _behav_out(row)


@behaviour_router.delete("/{record_id}")
def delete_behaviour(record_id: int, db: Session = Depends(get_db),
                     u: User = Depends(require_admin)):
    row = _get(db, BehaviourRecord, record_id, _school(db, u), "Behaviour record")
    db.delete(row); db.commit()
    return {"success": True}


def _label(avg):
    return ("Excellent" if avg >= 4.5 else "Very good" if avg >= 3.5 else
            "Good" if avg >= 2.5 else "Developing" if avg >= 1.5 else "Needs improvement")


@behaviour_router.get("/report/student")
def student_report(student_id: Optional[int] = None, student_code: Optional[str] = None,
                   term: Optional[str] = None, db: Session = Depends(get_db),
                   u: User = Depends(get_current_active_user)):
    if not student_id and not student_code:
        raise HTTPException(422, "student_id or student_code is required")
    rows = list_behaviour(student_id, student_code, None, term, None, db, u)
    if not rows:
        raise HTTPException(404, "No behaviour records for this student")
    by_domain = defaultdict(list)
    for r in rows:
        by_domain[r["domain"]].append(r["rating"])
    domains_out = [{"domain": d, "average": round(sum(v) / len(v), 2),
                    "count": len(v), "label": _label(sum(v) / len(v))}
                   for d, v in sorted(by_domain.items())]
    overall = round(sum(r["rating"] for r in rows) / len(rows), 2)
    return {"student_id": rows[0]["student_id"], "student_code": rows[0]["student_code"],
            "student_name": rows[0]["student_name"], "class_name": rows[0]["class_name"],
            "term": term, "domains": domains_out, "overall_average": overall,
            "overall_label": _label(overall), "record_count": len(rows), "records": rows}


@behaviour_router.get("/report/class")
def class_report(class_name: str, term: Optional[str] = None, db: Session = Depends(get_db),
                 u: User = Depends(get_current_active_user)):
    rows = list_behaviour(None, None, class_name, term, None, db, u)
    by_student = defaultdict(list)
    for r in rows:
        by_student[(r["student_code"], r["student_name"])].append(r["rating"])
    students = [{"student_code": k[0], "student_name": k[1],
                 "overall_average": round(sum(v) / len(v), 2),
                 "label": _label(sum(v) / len(v)), "record_count": len(v)}
                for k, v in by_student.items()]
    students.sort(key=lambda s: -s["overall_average"])
    by_domain = defaultdict(list)
    for r in rows:
        by_domain[r["domain"]].append(r["rating"])
    return {"class_name": class_name, "term": term, "students": students,
            "domain_averages": {d: round(sum(v) / len(v), 2) for d, v in sorted(by_domain.items())},
            "record_count": len(rows)}


# ============================ question bank + papers ============================
class QuestionIn(BaseModel):
    subject: str = Field(..., min_length=1, max_length=100)
    class_name: Optional[str] = None
    chapter: Optional[str] = None
    difficulty: str = Field("medium", pattern="^(easy|medium|hard)$")
    question_type: str = Field("mcq", pattern="^(mcq|short|long|true_false|fill_blank)$")
    question_text: str = Field(..., min_length=1)
    options: List[str] = []
    correct_answer: Optional[str] = None
    marks: float = Field(1.0, gt=0)
    explanation: Optional[str] = None
    is_active: bool = True


class QuestionUpdate(BaseModel):
    subject: Optional[str] = None
    class_name: Optional[str] = None
    chapter: Optional[str] = None
    difficulty: Optional[str] = Field(None, pattern="^(easy|medium|hard)$")
    question_type: Optional[str] = Field(None, pattern="^(mcq|short|long|true_false|fill_blank)$")
    question_text: Optional[str] = None
    options: Optional[List[str]] = None
    correct_answer: Optional[str] = None
    marks: Optional[float] = Field(None, gt=0)
    explanation: Optional[str] = None
    is_active: Optional[bool] = None


def _validate_question(qtype, options, correct):
    if qtype == "mcq":
        if len([o for o in options if str(o).strip()]) < 2:
            raise HTTPException(422, "MCQ needs at least 2 options")
        if not correct:
            raise HTTPException(422, "MCQ needs a correct_answer (letter, index or option text)")
        opts = [str(o).strip() for o in options if str(o).strip()]
        if len({o.lower() for o in opts}) != len(opts):
            raise HTTPException(422, "MCQ options must be different from each other.")
        ans = str(correct).strip()
        letter_ok = len(ans) == 1 and ans.isalpha() and 0 <= ord(ans.upper()) - 65 < len(opts)
        index_ok = ans.isdigit() and 0 <= int(ans) < len(opts)
        text_ok = ans.lower() in {o.lower() for o in opts}
        if not (letter_ok or index_ok or text_ok):
            raise HTTPException(422, "correct_answer must be an option letter, index, or exact option text.")


def _q_out(q):
    return {"id": q.id, "subject": q.subject, "class_name": q.class_name,
            "chapter": q.chapter, "difficulty": q.difficulty,
            "question_type": q.question_type, "question_text": q.question_text,
            "options": _loads(q.options_json, []), "correct_answer": q.correct_answer,
            "marks": q.marks, "explanation": q.explanation, "is_active": q.is_active,
            "school_id": q.school_id}


@question_bank_router.post("/questions", status_code=201)
def create_question(payload: QuestionIn, db: Session = Depends(get_db),
                    u: User = Depends(require_cashier_or_admin)):
    _validate_question(payload.question_type, payload.options, payload.correct_answer)
    q = QuestionBankItem(school_id=_school(db, u), subject=payload.subject,
                         class_name=payload.class_name, chapter=payload.chapter,
                         difficulty=payload.difficulty, question_type=payload.question_type,
                         question_text=payload.question_text,
                         options_json=json.dumps(payload.options),
                         correct_answer=payload.correct_answer, marks=payload.marks,
                         explanation=payload.explanation, is_active=payload.is_active)
    db.add(q); db.commit(); db.refresh(q)
    return _q_out(q)


@question_bank_router.get("/questions")
def list_questions(subject: Optional[str] = None, class_name: Optional[str] = None,
                   chapter: Optional[str] = None, difficulty: Optional[str] = None,
                   question_type: Optional[str] = None, search: Optional[str] = None,
                   limit: int = Query(500, ge=1, le=500),
                   offset: int = Query(0, ge=0),
                   db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    q = db.query(QuestionBankItem).filter(QuestionBankItem.school_id == _school(db, u))
    for col, val in [(QuestionBankItem.subject, subject), (QuestionBankItem.class_name, class_name),
                     (QuestionBankItem.chapter, chapter), (QuestionBankItem.difficulty, difficulty),
                     (QuestionBankItem.question_type, question_type)]:
        if val:
            q = q.filter(col == val)
    if search:
        q = q.filter(QuestionBankItem.question_text.ilike(f"%{search}%"))
    return [_q_out(x) for x in q.order_by(QuestionBankItem.id.desc())
            .offset(offset).limit(limit).all()]


@question_bank_router.get("/summary")
def question_summary(db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    rows = (db.query(QuestionBankItem)
            .filter(QuestionBankItem.school_id == _school(db, u),
                    QuestionBankItem.is_active.is_(True)).all())
    def count(attr):
        c = defaultdict(int)
        for r in rows:
            c[getattr(r, attr) or "—"] += 1
        return dict(sorted(c.items()))
    return {"total": len(rows), "by_subject": count("subject"),
            "by_difficulty": count("difficulty"), "by_type": count("question_type"),
            "by_chapter": count("chapter")}


@question_bank_router.get("/questions/{qid}")
def get_question(qid: int, db: Session = Depends(get_db),
                 u: User = Depends(get_current_active_user)):
    return _q_out(_get(db, QuestionBankItem, qid, _school(db, u), "Question"))


@question_bank_router.put("/questions/{qid}")
def update_question(qid: int, payload: QuestionUpdate, db: Session = Depends(get_db),
                    u: User = Depends(require_cashier_or_admin)):
    q = _get(db, QuestionBankItem, qid, _school(db, u), "Question")
    data = payload.model_dump(exclude_unset=True)
    if "options" in data:
        q.options_json = json.dumps(data.pop("options") or [])
    for k, v in data.items():
        setattr(q, k, v)
    _validate_question(q.question_type, _loads(q.options_json, []), q.correct_answer)
    db.commit(); db.refresh(q)
    return _q_out(q)


@question_bank_router.delete("/questions/{qid}")
def delete_question(qid: int, db: Session = Depends(get_db),
                    u: User = Depends(require_admin)):
    q = _get(db, QuestionBankItem, qid, _school(db, u), "Question")
    db.delete(q); db.commit()
    return {"success": True}


class BlueprintSection(BaseModel):
    question_type: Optional[str] = None
    difficulty: Optional[str] = None
    chapter: Optional[str] = None
    count: int = Field(..., ge=1, le=500)
    marks_each: Optional[float] = Field(None, gt=0)


class PaperIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=250)
    subject: str = Field(..., min_length=1)
    class_name: Optional[str] = None
    exam_date: Optional[str] = None
    duration_minutes: Optional[int] = Field(None, ge=1)
    instructions: Optional[str] = None
    blueprint: List[BlueprintSection] = []
    question_ids: List[int] = []
    seed: int = 42


def _paper_out(p, db, school):
    ids = _loads(p.question_ids_json, [])
    qs = {q.id: q for q in db.query(QuestionBankItem).filter(
        QuestionBankItem.school_id == school, QuestionBankItem.id.in_(ids or [0])).all()}
    return {"id": p.id, "title": p.title, "subject": p.subject, "class_name": p.class_name,
            "exam_date": p.exam_date, "duration_minutes": p.duration_minutes,
            "total_marks": p.total_marks, "blueprint": _loads(p.blueprint_json, []),
            "question_ids": ids, "instructions": p.instructions,
            "questions": [_q_out(qs[i]) for i in ids if i in qs],
            "school_id": p.school_id}


@question_bank_router.post("/papers/generate", status_code=201)
def generate_paper(payload: PaperIn, db: Session = Depends(get_db),
                   u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    rng = random.Random(payload.seed)
    selected, used = [], set()
    marks_override = {}
    if payload.question_ids:
        for qid in payload.question_ids:
            selected.append(_get(db, QuestionBankItem, qid, school, "Question"))
    for section in payload.blueprint:
        pool_q = db.query(QuestionBankItem).filter(
            QuestionBankItem.school_id == school, QuestionBankItem.is_active.is_(True),
            QuestionBankItem.subject == payload.subject)
        if payload.class_name:
            pool_q = pool_q.filter((QuestionBankItem.class_name == payload.class_name) |
                                   (QuestionBankItem.class_name.is_(None)))
        if section.question_type:
            pool_q = pool_q.filter(QuestionBankItem.question_type == section.question_type)
        if section.difficulty:
            pool_q = pool_q.filter(QuestionBankItem.difficulty == section.difficulty)
        if section.chapter:
            pool_q = pool_q.filter(QuestionBankItem.chapter == section.chapter)
        pool = [q for q in pool_q.all() if q.id not in used and q not in selected]
        if len(pool) < section.count:
            raise HTTPException(422, {"message": "Not enough questions in bank for blueprint section",
                                      "section": section.model_dump(),
                                      "available": len(pool), "needed": section.count})
        rng.shuffle(pool)
        for q in pool[:section.count]:
            selected.append(q); used.add(q.id)
            if section.marks_each:
                marks_override[q.id] = section.marks_each
    if not selected:
        raise HTTPException(422, "Provide a blueprint or question_ids")
    total = round(sum(marks_override.get(q.id, q.marks) for q in selected), 2)
    blueprint = [s.model_dump() for s in payload.blueprint]
    if marks_override:
        blueprint.append({"marks_override": {str(k): v for k, v in marks_override.items()}})
    paper = GeneratedPaper(school_id=school, title=payload.title, subject=payload.subject,
                           class_name=payload.class_name, exam_date=payload.exam_date,
                           duration_minutes=payload.duration_minutes, total_marks=total,
                           blueprint_json=json.dumps(blueprint),
                           question_ids_json=json.dumps([q.id for q in selected]),
                           instructions=payload.instructions, created_by_user_id=u.id)
    db.add(paper); db.commit(); db.refresh(paper)
    out = _paper_out(paper, db, school)
    for q in out["questions"]:
        if q["id"] in marks_override:
            q["marks"] = marks_override[q["id"]]
    return out


@question_bank_router.get("/papers")
def list_papers(db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    school = _school(db, u)
    rows = (db.query(GeneratedPaper).filter(GeneratedPaper.school_id == school)
            .order_by(GeneratedPaper.id.desc()).limit(100).all())
    return [{k: v for k, v in _paper_out(p, db, school).items() if k != "questions"} for p in rows]


@question_bank_router.get("/papers/{paper_id}")
def get_paper(paper_id: int, db: Session = Depends(get_db),
              u: User = Depends(get_current_active_user)):
    school = _school(db, u)
    return _paper_out(_get(db, GeneratedPaper, paper_id, school, "Paper"), db, school)


def _paper_html(paper, questions, answer_key=False):
    esc = html_lib.escape
    title = esc(paper.title) + (" — ANSWER KEY" if answer_key else "")
    head = (f"<h1>{title}</h1><p>{esc(paper.subject)}"
            f"{' · ' + esc(paper.class_name) if paper.class_name else ''}"
            f"{' · ' + esc(paper.exam_date) if paper.exam_date else ''}"
            f" · Total marks: {paper.total_marks:g}"
            f"{' · Time: ' + str(paper.duration_minutes) + ' minutes' if paper.duration_minutes else ''}</p>")
    if not answer_key:
        head += "<p>Name: ______________________ &nbsp; Class: __________ &nbsp; Roll No: __________</p>"
    if paper.instructions and not answer_key:
        head += f"<p><em>{esc(paper.instructions)}</em></p>"
    items = []
    for i, q in enumerate(questions, 1):
        opts = "".join(f"<li>{chr(64 + j)}. {esc(str(o))}</li>"
                       for j, o in enumerate(q["options"], 1)) if q["options"] else ""
        ans = (f"<p><strong>Answer:</strong> {esc(str(q['correct_answer'] or '—'))}"
               f"{'<br>' + esc(q['explanation']) if q.get('explanation') else ''}</p>"
               if answer_key else "")
        items.append(f"<li><p>{esc(q['question_text'])} <strong>[{q['marks']:g}]</strong></p>"
                     f"{'<ol style=\"list-style:none\">' + opts + '</ol>' if opts else ''}{ans}</li>")
    return ("<!doctype html><html><head><meta charset='utf-8'>"
            f"<title>{title}</title><style>body{{font-family:Georgia,serif;max-width:800px;"
            "margin:24px auto;padding:0 16px;line-height:1.5}h1{text-align:center}"
            "@media print{button{display:none}}</style></head><body>"
            "<button onclick='window.print()'>Print / Save as PDF</button>"
            f"{head}<ol>{''.join(items)}</ol></body></html>")


@question_bank_router.get("/papers/{paper_id}/print", response_class=HTMLResponse)
def print_paper(paper_id: int, db: Session = Depends(get_db),
                u: User = Depends(get_current_active_user)):
    school = _school(db, u)
    paper = _get(db, GeneratedPaper, paper_id, school, "Paper")
    return _paper_html(paper, _paper_out(paper, db, school)["questions"], answer_key=False)


@question_bank_router.get("/papers/{paper_id}/answer-key", response_class=HTMLResponse)
def print_answer_key(paper_id: int, db: Session = Depends(get_db),
                     u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    paper = _get(db, GeneratedPaper, paper_id, school, "Paper")
    return _paper_html(paper, _paper_out(paper, db, school)["questions"], answer_key=True)


@question_bank_router.delete("/papers/{paper_id}")
def delete_paper(paper_id: int, db: Session = Depends(get_db),
                 u: User = Depends(require_admin)):
    p = _get(db, GeneratedPaper, paper_id, _school(db, u), "Paper")
    db.delete(p); db.commit()
    return {"success": True}


# ============================ online exams ============================
class OnlineExamIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=250)
    subject: Optional[str] = None
    class_name: Optional[str] = None
    exam_code: Optional[str] = Field(None, max_length=30)
    starts_at: Optional[str] = None
    ends_at: Optional[str] = None
    duration_minutes: Optional[int] = Field(None, ge=1)
    pass_percentage: float = Field(40.0, ge=0, le=100)
    negative_marking: float = Field(0.0, ge=0)
    max_attempts: int = Field(1, ge=1, le=20)
    is_published: bool = True
    show_result_immediately: bool = True
    question_ids: List[int] = []
    # Inline MCQs: [{question_text, options, correct_answer, marks}]
    questions: List[Dict[str, Any]] = []


class AttemptIn(BaseModel):
    student_code: str = Field(..., min_length=1)
    school_id: Optional[int] = None
    answers: Dict[str, Any] = {}
    started_at: Optional[str] = None


def _parse_dt(s):
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except Exception:
        raise HTTPException(422, f"Invalid datetime: {s!r} (expected ISO format)")
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _exam_out(e, include_answers=True):
    questions = _loads(e.questions_snapshot_json, [])
    if not include_answers:
        questions = [{k: v for k, v in q.items() if k not in ("correct_answer", "explanation")}
                     for q in questions]
    return {"id": e.id, "title": e.title, "subject": e.subject, "class_name": e.class_name,
            "exam_code": e.exam_code, "starts_at": e.starts_at, "ends_at": e.ends_at,
            "duration_minutes": e.duration_minutes, "total_marks": e.total_marks,
            "pass_percentage": e.pass_percentage, "negative_marking": e.negative_marking,
            "max_attempts": e.max_attempts, "is_published": e.is_published,
            "show_result_immediately": e.show_result_immediately,
            "question_count": len(questions), "questions": questions, "school_id": e.school_id}


def _window_status(e, now=None):
    now = now or datetime.now(timezone.utc)
    start, end = _parse_dt(e.starts_at), _parse_dt(e.ends_at)
    if start and now < start:
        return "not_started"
    if end and now > end:
        return "ended"
    return "open"


@online_exams_router.post("", status_code=201)
def create_exam(payload: OnlineExamIn, db: Session = Depends(get_db),
                u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    start, end = _parse_dt(payload.starts_at), _parse_dt(payload.ends_at)
    if start and end and end <= start:
        raise HTTPException(422, "ends_at must be after starts_at")
    if len(payload.question_ids) != len(set(payload.question_ids)):
        raise HTTPException(422, "Duplicate question_ids in online exam.")
    snapshot = []
    for qid in payload.question_ids:
        q = _get(db, QuestionBankItem, qid, school, "Question")
        if q.question_type != "mcq":
            raise HTTPException(422, f"Question {qid} is not MCQ; online exams are MCQ only")
        snapshot.append({"question_id": q.id, "question_text": q.question_text,
                         "options": _loads(q.options_json, []),
                         "correct_answer": q.correct_answer, "marks": q.marks,
                         "explanation": q.explanation})
    for i, q in enumerate(payload.questions):
        opts = q.get("options") or []
        _validate_question("mcq", opts, q.get("correct_answer"))
        snapshot.append({"question_id": f"inline-{i + 1}",
                         "question_text": q.get("question_text") or q.get("text") or "",
                         "options": opts, "correct_answer": q.get("correct_answer"),
                         "marks": float(q.get("marks") or 1),
                         "explanation": q.get("explanation")})
    if not snapshot:
        raise HTTPException(422, "Provide question_ids (MCQ from question bank) or inline questions")
    code = (payload.exam_code or "".join(secrets.choice(string.ascii_uppercase + string.digits)
                                         for _ in range(6))).strip().upper()
    if db.query(OnlineExam).filter(OnlineExam.school_id == school,
                                   OnlineExam.exam_code == code).first():
        raise HTTPException(409, f"Exam code {code} already exists in this school")
    exam = OnlineExam(school_id=school, title=payload.title, subject=payload.subject,
                      class_name=payload.class_name, exam_code=code,
                      starts_at=payload.starts_at, ends_at=payload.ends_at,
                      duration_minutes=payload.duration_minutes,
                      total_marks=round(sum(q["marks"] for q in snapshot), 2),
                      pass_percentage=payload.pass_percentage,
                      negative_marking=payload.negative_marking,
                      max_attempts=payload.max_attempts, is_published=payload.is_published,
                      show_result_immediately=payload.show_result_immediately,
                      questions_snapshot_json=json.dumps(snapshot), created_by_user_id=u.id)
    db.add(exam); db.commit(); db.refresh(exam)
    return _exam_out(exam)


@online_exams_router.get("")
def list_exams(db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    rows = (db.query(OnlineExam).filter(OnlineExam.school_id == _school(db, u))
            .order_by(OnlineExam.id.desc()).limit(200).all())
    out = []
    for e in rows:
        d = _exam_out(e, include_answers=False)
        d.pop("questions"); d["window_status"] = _window_status(e)
        d["attempt_count"] = db.query(OnlineExamAttempt).filter(
            OnlineExamAttempt.exam_id == e.id).count()
        out.append(d)
    return out


@online_exams_router.get("/{exam_id}")
def get_exam(exam_id: int, db: Session = Depends(get_db),
             u: User = Depends(get_current_active_user)):
    e = _get(db, OnlineExam, exam_id, _school(db, u), "Online exam")
    return {**_exam_out(e), "window_status": _window_status(e)}


@online_exams_router.delete("/{exam_id}")
def delete_exam(exam_id: int, db: Session = Depends(get_db),
                u: User = Depends(require_admin)):
    e = _get(db, OnlineExam, exam_id, _school(db, u), "Online exam")
    db.delete(e); db.commit()
    return {"success": True}


def _exam_by_code(db, code, school_id=None):
    q = db.query(OnlineExam).filter(OnlineExam.exam_code == code.strip().upper(),
                                    OnlineExam.is_published.is_(True))
    if school_id:
        q = q.filter(OnlineExam.school_id == school_id)
    rows = q.all()
    if not rows:
        raise HTTPException(404, "Exam not found for this code")
    if len(rows) > 1:
        raise HTTPException(409, "Exam code exists in more than one school; provide school_id")
    return rows[0]


@online_exams_router.get("/by-code/{code}")
def student_fetch_exam(code: str, school_id: Optional[int] = None,
                       db: Session = Depends(get_db)):
    """Public: student opens exam by code. No correct answers included."""
    e = _exam_by_code(db, code, school_id)
    status_ = _window_status(e)
    if status_ != "open":
        raise HTTPException(403, f"Exam is {status_.replace('_', ' ')}"
                            f" (window: {e.starts_at or 'any time'} to {e.ends_at or 'no end'})")
    return {**_exam_out(e, include_answers=False), "window_status": status_}


def _attempt_out(a, detail=True):
    out = {"id": a.id, "exam_id": a.exam_id, "student_id": a.student_id,
           "student_code": a.student_code, "student_name": a.student_name,
           "class_name": a.class_name, "score": a.score, "total_marks": a.total_marks,
           "correct_count": a.correct_count, "wrong_count": a.wrong_count,
           "unanswered_count": a.unanswered_count, "percentage": a.percentage,
           "passed": a.passed, "status": a.status,
           "submitted_at": a.submitted_at.isoformat() if a.submitted_at else None}
    if detail:
        out["detail"] = _loads(a.detail_json, [])
    return out


@online_exams_router.post("/by-code/{code}/attempt", status_code=201)
def student_attempt(code: str, payload: AttemptIn, db: Session = Depends(get_db)):
    """Public: student submits by exam code + student id; auto-marked."""
    e = _exam_by_code(db, code, payload.school_id)
    status_ = _window_status(e)
    if status_ != "open":
        raise HTTPException(403, f"Exam is {status_.replace('_', ' ')}; submissions closed")
    student = (db.query(Student).filter(Student.school_id == e.school_id,
                                        Student.student_id == payload.student_code).first())
    if not student:
        raise HTTPException(404, "Student id not found in this school")
    if e.class_name and student.class_name and student.class_name != e.class_name:
        raise HTTPException(403, f"This exam is for {e.class_name}, not {student.class_name}")
    prior = db.query(OnlineExamAttempt).filter(
        OnlineExamAttempt.exam_id == e.id,
        OnlineExamAttempt.student_code == payload.student_code).count()
    if prior >= e.max_attempts:
        raise HTTPException(409, f"Maximum attempts ({e.max_attempts}) reached")
    if e.duration_minutes and payload.started_at:
        started = _parse_dt(payload.started_at)
        elapsed_min = (datetime.now(timezone.utc) - started).total_seconds() / 60
        if elapsed_min > e.duration_minutes + 2:  # 2-minute grace
            raise HTTPException(422, "Time limit exceeded for this attempt")
    questions = _loads(e.questions_snapshot_json, [])
    result = auto_mark(questions, payload.answers, e.negative_marking, e.pass_percentage)
    attempt = OnlineExamAttempt(
        school_id=e.school_id, exam_id=e.id, student_id=student.id,
        student_code=payload.student_code,
        student_name=f"{student.first_name} {student.last_name or ''}".strip(),
        class_name=student.class_name, answers_json=json.dumps(payload.answers),
        detail_json=json.dumps(result["detail"]), score=result["score"],
        total_marks=result["total_marks"], correct_count=result["correct_count"],
        wrong_count=result["wrong_count"], unanswered_count=result["unanswered_count"],
        percentage=result["percentage"], passed=result["passed"],
        started_at=payload.started_at)
    db.add(attempt); db.commit(); db.refresh(attempt)
    if not e.show_result_immediately:
        return {"id": attempt.id, "status": "Submitted",
                "message": "Submitted. Results will be announced by your teacher."}
    return _attempt_out(attempt)


@online_exams_router.get("/{exam_id}/results")
def exam_results(exam_id: int, db: Session = Depends(get_db),
                 u: User = Depends(get_current_active_user)):
    school = _school(db, u)
    e = _get(db, OnlineExam, exam_id, school, "Online exam")
    rows = (db.query(OnlineExamAttempt)
            .filter(OnlineExamAttempt.exam_id == e.id,
                    OnlineExamAttempt.school_id == school)
            .order_by(OnlineExamAttempt.score.desc()).all())
    attempts = [_attempt_out(a, detail=False) for a in rows]
    for i, a in enumerate(attempts, 1):
        a["rank"] = i
    n = len(rows)
    return {"exam": {k: v for k, v in _exam_out(e, include_answers=False).items()
                     if k != "questions"},
            "attempt_count": n,
            "average_percentage": round(sum(a.percentage for a in rows) / n, 2) if n else 0,
            "highest_score": max((a.score for a in rows), default=0),
            "lowest_score": min((a.score for a in rows), default=0),
            "pass_count": sum(1 for a in rows if a.passed),
            "fail_count": sum(1 for a in rows if not a.passed),
            "attempts": attempts}
