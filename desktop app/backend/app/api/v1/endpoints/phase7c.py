"""Phase 7C endpoints: auto timetable generator, behaviour/skills,
question bank + paper generator, online MCQ exams (auto-marked).

Integration (coordinator, shared files): register models in db/base.py,
migration 013_phase7c, mount in api.py:
    api_router.include_router(phase7c.timetable_generator_router, prefix="/timetable-generator", tags=["Timetable Generator (Phase 7C)"])
    api_router.include_router(phase7c.behaviour_router, prefix="/behaviour", tags=["Behaviour & Skills (Phase 7C)"])
    api_router.include_router(phase7c.question_bank_router, prefix="/question-bank", tags=["Question Bank & Papers (Phase 7C)"])
    api_router.include_router(phase7c.online_exams_router, prefix="/online-exams", tags=["Online Exams (Phase 7C)"])
    api_router.include_router(phase7c.teacher_exams_router, prefix="/teacher", tags=["Teacher Online Exams & Question Bank"])
    api_router.include_router(phase7c.student_exams_router, prefix="/student", tags=["Student Online Exams"])
    api_router.include_router(phase7c.parent_exams_router, prefix="/parent", tags=["Parent Online Exam Results"])
Reads = active user, writes = cashier-or-admin, deletes = admin (existing
pattern). Student exam fetch/attempt by exam code requires the
student's own portal sign-in: the exam code alone never opens an exam
or records an attempt in another student's name. Correct answers are
never sent to students. Every staff query is explicitly scoped to
the active school.
"""
import html as html_lib
import json
import random
import re
import secrets
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (get_current_active_user, require_admin,
                                        require_cashier_or_admin)
from backend.app.core.class_names import canonical_class_name, class_aliases
from backend.app.core.parent_auth import get_current_parent
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.parent_portal import ParentStudentLink
from backend.app.models.phase4c import TimetableEntry
from backend.app.models.phase7c import (BehaviourRecord, GeneratedPaper,
                                        OnlineExam, OnlineExamAttempt,
                                        QuestionBankItem, TimetableGenerationRun)
from backend.app.models.student import Student
from backend.app.models.user import User
from backend.app.services.phase7c_service import auto_mark, find_clashes, generate_schedule
from backend.app.api.v1.endpoints.phase7a import (get_current_student,
                                                  get_current_teacher,
                                                  teacher_scope)

timetable_generator_router = APIRouter()
behaviour_router = APIRouter()
question_bank_router = APIRouter()
online_exams_router = APIRouter()
# Portal routers, mounted by api.py under /teacher, /student and
# /parent alongside role_portals (paths here do not collide with it).
teacher_exams_router = APIRouter()
student_exams_router = APIRouter()
parent_exams_router = APIRouter()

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
# Class names are stored canonically ("5th", "Class 5" and "5" all
# become "Grade 5"); comparisons canonicalize both sides so legacy
# rows and student/assignment records in older spellings still match.
_ORDINAL_CLASS = re.compile(r"^(?:class|grade)?\s*[-_]?\s*(\d{1,2})(?:st|nd|rd|th)$", re.I)
_PLAIN_CLASS = re.compile(r"^(\d{1,2})$")


def _canon_class(name):
    if name is None:
        return None
    text = " ".join(str(name).strip().split())
    if not text:
        return None
    m = _ORDINAL_CLASS.match(text) or _PLAIN_CLASS.match(text)
    if m:
        return f"Grade {int(m.group(1))}"
    return canonical_class_name(text)


def _class_alias_set(name):
    canon = _canon_class(name)
    if not canon:
        return set()
    aliases = set(class_aliases(canon)) | {canon, str(name).strip()}
    m = re.match(r"^Grade (\d{1,2})$", canon)
    if m:
        n = int(m.group(1))
        suffix = "th" if 11 <= n <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
        aliases |= {f"{n}{suffix}", str(n), f"Class {n}", f"Grade {n}"}
    return {a for a in aliases if a}


def _same_class(a, b):
    ca, cb = _canon_class(a), _canon_class(b)
    return ca is not None and ca == cb


def _clean_text(value):
    return str(value).strip() if value is not None else ""


class QuestionIn(BaseModel):
    subject: Optional[str] = Field(None, max_length=100)
    class_name: Optional[str] = None
    chapter: Optional[str] = None
    difficulty: str = Field("medium", pattern="^(easy|medium|hard)$")
    question_type: str = Field("mcq", pattern="^(mcq|short|long|true_false|fill_blank)$")
    question_text: Optional[str] = None
    options: List[str] = []
    correct_answer: Optional[str] = None
    marks: Optional[float] = 1.0
    explanation: Optional[str] = None
    is_active: bool = True


class QuestionUpdate(BaseModel):
    subject: Optional[str] = Field(None, max_length=100)
    class_name: Optional[str] = None
    chapter: Optional[str] = None
    difficulty: Optional[str] = Field(None, pattern="^(easy|medium|hard)$")
    question_type: Optional[str] = Field(None, pattern="^(mcq|short|long|true_false|fill_blank)$")
    question_text: Optional[str] = None
    options: Optional[List[str]] = None
    correct_answer: Optional[str] = None
    marks: Optional[float] = None
    explanation: Optional[str] = None
    is_active: Optional[bool] = None


def _validate_question(qtype, options, correct):
    if qtype == "mcq":
        opts = [str(o).strip() for o in (options or []) if str(o).strip()]
        if len(opts) < 2:
            raise HTTPException(422, "MCQ questions need at least 2 options.")
        if not correct or not str(correct).strip():
            raise HTTPException(422, "MCQ questions need a correct answer.")
        if len({o.lower() for o in opts}) != len(opts):
            raise HTTPException(422, "MCQ options must be different from each other.")
        ans = str(correct).strip()
        letter_ok = len(ans) == 1 and ans.isalpha() and 0 <= ord(ans.upper()) - 65 < len(opts)
        index_ok = ans.isdigit() and 0 <= int(ans) < len(opts)
        text_ok = ans.lower() in {o.lower() for o in opts}
        if not (letter_ok or index_ok or text_ok):
            raise HTTPException(
                422, "The correct answer must be an option letter, index, or exact option text.")


def _validate_marks(marks, label="Question marks"):
    if marks is None or not (0.5 <= float(marks) <= 100):
        raise HTTPException(422, f"{label} must be between 0.5 and 100.")
    return float(marks)


def _clean_question_values(subject, class_name, chapter, difficulty,
                           question_type, question_text, options,
                           correct_answer, marks, explanation, is_active):
    """Validate + normalize one question; returns column values."""
    subject = _clean_text(subject)
    if not subject:
        raise HTTPException(422, "Subject is required.")
    question_text = _clean_text(question_text)
    if not question_text:
        raise HTTPException(422, "Question text is required.")
    marks = _validate_marks(marks)
    options = [str(o).strip() for o in (options or []) if str(o).strip()]
    correct = _clean_text(correct_answer) or None
    _validate_question(question_type, options, correct)
    return {"subject": subject, "class_name": _canon_class(class_name),
            "chapter": _clean_text(chapter) or None,
            "difficulty": difficulty, "question_type": question_type,
            "question_text": question_text,
            "options_json": json.dumps(options), "correct_answer": correct,
            "marks": marks,
            "explanation": _clean_text(explanation) or None,
            "is_active": True if is_active is None else bool(is_active)}


def _q_out(q):
    return {"id": q.id, "subject": q.subject, "class_name": q.class_name,
            "chapter": q.chapter, "difficulty": q.difficulty,
            "question_type": q.question_type, "question_text": q.question_text,
            "options": _loads(q.options_json, []), "correct_answer": q.correct_answer,
            "marks": q.marks, "explanation": q.explanation, "is_active": q.is_active,
            "school_id": q.school_id}


def _create_question(db, school, payload):
    values = _clean_question_values(
        payload.subject, payload.class_name, payload.chapter,
        payload.difficulty, payload.question_type, payload.question_text,
        payload.options, payload.correct_answer, payload.marks,
        payload.explanation, payload.is_active)
    q = QuestionBankItem(school_id=school, **values)
    db.add(q); db.commit(); db.refresh(q)
    return q


def _question_query(db, school, subject=None, class_name=None, chapter=None,
                    difficulty=None, question_type=None, search=None,
                    allowed_classes=None):
    q = db.query(QuestionBankItem).filter(QuestionBankItem.school_id == school)
    if subject:
        q = q.filter(QuestionBankItem.subject == _clean_text(subject))
    if class_name:
        q = q.filter(QuestionBankItem.class_name.in_(
            sorted(_class_alias_set(class_name))))
    if chapter:
        q = q.filter(QuestionBankItem.chapter == _clean_text(chapter))
    if difficulty:
        q = q.filter(QuestionBankItem.difficulty == difficulty)
    if question_type:
        q = q.filter(QuestionBankItem.question_type == question_type)
    if search:
        q = q.filter(QuestionBankItem.question_text.ilike(f"%{search}%"))
    rows = q.order_by(QuestionBankItem.id.desc()).all()
    if allowed_classes is not None:
        # Teacher view: own classes plus unclassed (general) questions.
        rows = [r for r in rows if r.class_name is None
                or _canon_class(r.class_name) in allowed_classes]
    return rows


def _question_summary(rows):
    def count(attr):
        c = defaultdict(int)
        for r in rows:
            c[getattr(r, attr) or "—"] += 1
        return dict(sorted(c.items()))
    return {"total": len(rows), "by_subject": count("subject"),
            "by_difficulty": count("difficulty"), "by_type": count("question_type"),
            "by_chapter": count("chapter"),
            "by_class": count("class_name")}


@question_bank_router.post("/questions", status_code=201)
def create_question(payload: QuestionIn, db: Session = Depends(get_db),
                    u: User = Depends(require_cashier_or_admin)):
    return _q_out(_create_question(db, _school(db, u), payload))


@question_bank_router.get("/questions")
def list_questions(subject: Optional[str] = None, class_name: Optional[str] = None,
                   chapter: Optional[str] = None, difficulty: Optional[str] = None,
                   question_type: Optional[str] = None, search: Optional[str] = None,
                   limit: int = Query(500, ge=1, le=500),
                   offset: int = Query(0, ge=0),
                   db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    rows = _question_query(db, _school(db, u), subject, class_name, chapter,
                           difficulty, question_type, search)
    return [_q_out(x) for x in rows[offset:offset + limit]]


@question_bank_router.get("/summary")
def question_summary(db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    rows = (db.query(QuestionBankItem)
            .filter(QuestionBankItem.school_id == _school(db, u),
                    QuestionBankItem.is_active.is_(True)).all())
    return _question_summary(rows)


@question_bank_router.get("/questions/{qid}")
def get_question(qid: int, db: Session = Depends(get_db),
                 u: User = Depends(get_current_active_user)):
    return _q_out(_get(db, QuestionBankItem, qid, _school(db, u), "Question"))


@question_bank_router.put("/questions/{qid}")
def update_question(qid: int, payload: QuestionUpdate, db: Session = Depends(get_db),
                    u: User = Depends(require_cashier_or_admin)):
    q = _get(db, QuestionBankItem, qid, _school(db, u), "Question")
    data = payload.model_dump(exclude_unset=True)
    merged = {"subject": q.subject, "class_name": q.class_name,
              "chapter": q.chapter, "difficulty": q.difficulty,
              "question_type": q.question_type,
              "question_text": q.question_text,
              "options": _loads(q.options_json, []),
              "correct_answer": q.correct_answer, "marks": q.marks,
              "explanation": q.explanation, "is_active": q.is_active}
    merged.update(data)
    values = _clean_question_values(
        merged["subject"], merged["class_name"], merged["chapter"],
        merged["difficulty"], merged["question_type"],
        merged["question_text"], merged["options"],
        merged["correct_answer"], merged["marks"], merged["explanation"],
        merged["is_active"])
    for k, v in values.items():
        setattr(q, k, v)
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
    count: Optional[int] = None
    marks_each: Optional[float] = None


class PaperIn(BaseModel):
    title: Optional[str] = Field(None, max_length=250)
    subject: Optional[str] = None
    class_name: Optional[str] = None
    exam_date: Optional[str] = None
    duration_minutes: Optional[int] = None
    instructions: Optional[str] = None
    blueprint: List[BlueprintSection] = []
    question_ids: List[int] = []
    seed: int = 42


def _marks_override(paper):
    for entry in _loads(paper.blueprint_json, []):
        if isinstance(entry, dict) and isinstance(entry.get("marks_override"), dict):
            return {int(k): v for k, v in entry["marks_override"].items()}
    return {}


def _paper_out(p, db, school):
    ids = _loads(p.question_ids_json, [])
    qs = {q.id: q for q in db.query(QuestionBankItem).filter(
        QuestionBankItem.school_id == school, QuestionBankItem.id.in_(ids or [0])).all()}
    override = _marks_override(p)
    questions = []
    for i in ids:
        if i in qs:
            out = _q_out(qs[i])
            if i in override:
                out["marks"] = override[i]
            questions.append(out)
    return {"id": p.id, "title": p.title, "subject": p.subject, "class_name": p.class_name,
            "exam_date": p.exam_date, "duration_minutes": p.duration_minutes,
            "total_marks": p.total_marks,
            "blueprint": [b for b in _loads(p.blueprint_json, [])
                          if not (isinstance(b, dict) and "marks_override" in b)],
            "question_ids": ids, "instructions": p.instructions,
            "questions": questions, "school_id": p.school_id}


@question_bank_router.post("/papers/generate", status_code=201)
def generate_paper(payload: PaperIn, db: Session = Depends(get_db),
                   u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    title = _clean_text(payload.title)
    if not title:
        raise HTTPException(422, "Paper title is required.")
    subject = _clean_text(payload.subject)
    if not subject:
        raise HTTPException(422, "Subject is required.")
    class_name = _canon_class(payload.class_name)
    if payload.duration_minutes is not None and payload.duration_minutes < 1:
        raise HTTPException(422, "Paper duration must be at least 1 minute.")
    if not payload.blueprint and not payload.question_ids:
        raise HTTPException(
            422, "Add at least one blueprint section or select questions for the paper.")
    for section in payload.blueprint:
        if section.count is None or not (1 <= section.count <= 100):
            raise HTTPException(
                422, "Each blueprint section must ask for between 1 and 100 questions.")
        if section.marks_each is not None:
            _validate_marks(section.marks_each, "Marks per question")
        if section.question_type and section.question_type not in QUESTION_TYPES:
            raise HTTPException(422, "Question type is not valid.")
        if section.difficulty and section.difficulty not in DIFFICULTIES:
            raise HTTPException(422, "Difficulty must be easy, medium, or hard.")
    rng = random.Random(payload.seed)
    selected, used = [], set()
    marks_override = {}
    for qid in dict.fromkeys(payload.question_ids):
        q = _get(db, QuestionBankItem, qid, school, "Question")
        selected.append(q); used.add(q.id)
    for section in payload.blueprint:
        pool_q = db.query(QuestionBankItem).filter(
            QuestionBankItem.school_id == school, QuestionBankItem.is_active.is_(True),
            QuestionBankItem.subject == subject)
        if class_name:
            pool_q = pool_q.filter(
                (QuestionBankItem.class_name.in_(sorted(_class_alias_set(class_name)))) |
                (QuestionBankItem.class_name.is_(None)))
        if section.question_type:
            pool_q = pool_q.filter(QuestionBankItem.question_type == section.question_type)
        if section.difficulty:
            pool_q = pool_q.filter(QuestionBankItem.difficulty == section.difficulty)
        if section.chapter:
            pool_q = pool_q.filter(QuestionBankItem.chapter == _clean_text(section.chapter))
        pool = [q for q in pool_q.all() if q.id not in used]
        if len(pool) < section.count:
            type_label = {"mcq": "MCQ", "true_false": "true/false",
                          "fill_blank": "fill-in-the-blank"}.get(
                              section.question_type, section.question_type or "")
            parts = [str(section.count)]
            if type_label:
                parts.append(type_label)
            if section.difficulty:
                parts.append(section.difficulty)
            message = (f"Need {' '.join(parts)} questions, only {len(pool)} "
                       "available. Add questions or reduce the count.")
            raise HTTPException(422, {
                "message": message,
                "section": {"question_type": section.question_type,
                            "difficulty": section.difficulty,
                            "chapter": section.chapter,
                            "count": section.count,
                            "marks_each": section.marks_each},
                "available": len(pool), "needed": section.count})
        rng.shuffle(pool)
        for q in pool[:section.count]:
            selected.append(q); used.add(q.id)
            if section.marks_each is not None:
                marks_override[q.id] = float(section.marks_each)
    if not selected:
        raise HTTPException(
            422, "Add at least one blueprint section or select questions for the paper.")
    total = round(sum(marks_override.get(q.id, q.marks) for q in selected), 2)
    blueprint = [s.model_dump() for s in payload.blueprint]
    if marks_override:
        blueprint.append({"marks_override": {str(k): v for k, v in marks_override.items()}})
    paper = GeneratedPaper(school_id=school, title=title, subject=subject,
                           class_name=class_name, exam_date=payload.exam_date,
                           duration_minutes=payload.duration_minutes, total_marks=total,
                           blueprint_json=json.dumps(blueprint),
                           question_ids_json=json.dumps([q.id for q in selected]),
                           instructions=payload.instructions, created_by_user_id=u.id)
    db.add(paper); db.commit(); db.refresh(paper)
    return _paper_out(paper, db, school)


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


def _paper_html(paper, questions, answer_key=False, lang="en"):
    # Labels translate; paper title/subject/instructions/questions
    # are school-authored and print exactly as written (dir=auto so
    # Urdu-authored papers shape RTL in the browser).
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    L = lambda t: pdf_i18n.translate_label(t, lang)
    esc = html_lib.escape
    title = esc(paper.title) + (f" — {L('ANSWER KEY')}" if answer_key else "")
    head = (f"<h1 dir='auto'>{title}</h1><p dir='auto'>{esc(paper.subject)}"
            f"{' · ' + esc(paper.class_name) if paper.class_name else ''}"
            f"{' · ' + esc(paper.exam_date) if paper.exam_date else ''}"
            f" · {L('Total marks')}: {paper.total_marks:g}"
            f"{' · ' + L('Time') + ': ' + str(paper.duration_minutes) + ' ' + L('minutes') if paper.duration_minutes else ''}</p>")
    if not answer_key:
        head += (f"<p>{L('Name')}: ______________________ &nbsp; "
                 f"{L('Class')}: __________ &nbsp; "
                 f"{L('Roll No')}: __________</p>")
    if paper.instructions and not answer_key:
        head += f"<p dir='auto'><em>{esc(paper.instructions)}</em></p>"
    items = []
    for i, q in enumerate(questions, 1):
        opts = "".join(f"<li>{chr(64 + j)}. {esc(str(o))}</li>"
                       for j, o in enumerate(q["options"], 1)) if q["options"] else ""
        ans = (f"<p dir='auto'><strong>{L('Answer')}:</strong> {esc(str(q['correct_answer'] or '—'))}"
               f"{'<br>' + esc(q['explanation']) if q.get('explanation') else ''}</p>"
               if answer_key else "")
        items.append(f"<li><p dir='auto'>{esc(q['question_text'])} <strong>[{q['marks']:g}]</strong></p>"
                     f"{'<ol style=\"list-style:none\">' + opts + '</ol>' if opts else ''}{ans}</li>")
    return ("<!doctype html><html " + pdf_i18n.html_attrs(lang) +
            "><head><meta charset='utf-8'>"
            f"<title>{title}</title><style>body{{font-family:"
            f"{pdf_i18n.html_font_family(lang, 'Georgia,serif')};max-width:800px;"
            "margin:24px auto;padding:0 16px;line-height:1.5}h1{text-align:center}"
            "@media print{button{display:none}}</style></head><body>"
            f"<button onclick='window.print()'>{L('Print / Save as PDF')}</button>"
            f"{head}<ol>{''.join(items)}</ol></body></html>")


@question_bank_router.get("/papers/{paper_id}/print", response_class=HTMLResponse)
def print_paper(paper_id: int, lang: str = "en",
                db: Session = Depends(get_db),
                u: User = Depends(get_current_active_user)):
    school = _school(db, u)
    paper = _get(db, GeneratedPaper, paper_id, school, "Paper")
    return _paper_html(paper, _paper_out(paper, db, school)["questions"],
                       answer_key=False, lang=lang)


@question_bank_router.get("/papers/{paper_id}/answer-key", response_class=HTMLResponse)
def print_answer_key(paper_id: int, lang: str = "en",
                     db: Session = Depends(get_db),
                     u: User = Depends(require_cashier_or_admin)):
    school = _school(db, u)
    paper = _get(db, GeneratedPaper, paper_id, school, "Paper")
    return _paper_html(paper, _paper_out(paper, db, school)["questions"],
                       answer_key=True, lang=lang)


@question_bank_router.delete("/papers/{paper_id}")
def delete_paper(paper_id: int, db: Session = Depends(get_db),
                 u: User = Depends(require_admin)):
    p = _get(db, GeneratedPaper, paper_id, _school(db, u), "Paper")
    db.delete(p); db.commit()
    return {"success": True}


# ============================ online exams ============================
class OnlineExamIn(BaseModel):
    title: Optional[str] = Field(None, max_length=250)
    subject: Optional[str] = None
    class_name: Optional[str] = None
    exam_code: Optional[str] = Field(None, max_length=30)
    starts_at: Optional[str] = None
    ends_at: Optional[str] = None
    duration_minutes: Optional[int] = None
    pass_percentage: Optional[float] = 40.0
    negative_marking: Optional[float] = 0.0
    max_attempts: Optional[int] = 1
    is_published: bool = True
    show_result_immediately: bool = True
    question_ids: List[int] = []
    # Inline MCQs: [{question_text, options, correct_answer, marks}]
    questions: List[Dict[str, Any]] = []


class AttemptIn(BaseModel):
    # Identity comes from the student portal token; student_code is
    # accepted for compatibility and must match the signed-in student.
    student_code: Optional[str] = None
    school_id: Optional[int] = None
    answers: Any = {}
    started_at: Optional[str] = None


def _normalise_answers(raw):
    """Accept {question_id: answer} or [{question_id, answer}, ...]."""
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, list):
        out = {}
        for item in raw:
            if isinstance(item, dict) and "question_id" in item:
                out[str(item["question_id"])] = item.get("answer")
        return out
    return {}


def _parse_dt(s, label="date and time"):
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(str(s).strip().replace("Z", "+00:00"))
    except Exception:
        raise HTTPException(422, f"Exam {label} must be a valid date and time.")
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _exam_out(e, include_answers=True):
    questions = _loads(e.questions_snapshot_json, [])
    if not include_answers:
        questions = [{k: v for k, v in q.items() if k not in ("correct_answer", "explanation")}
                     for q in questions]
    return {"id": e.id, "title": e.title, "subject": e.subject, "class_name": e.class_name,
            "exam_code": e.exam_code, "starts_at": e.starts_at, "ends_at": e.ends_at,
            "duration_minutes": e.duration_minutes, "duration": e.duration_minutes,
            "total_marks": e.total_marks,
            "pass_percentage": e.pass_percentage, "negative_marking": e.negative_marking,
            "max_attempts": e.max_attempts, "is_published": e.is_published,
            "show_result_immediately": e.show_result_immediately,
            "question_count": len(questions), "questions": questions, "school_id": e.school_id}


def _window_status(e, now=None):
    """Backend window values: not_started (upcoming), open, ended
    (closed); the frontend maps these to its own labels."""
    now = now or datetime.now(timezone.utc)
    start = _parse_dt(e.starts_at, "start time") if e.starts_at else None
    end = _parse_dt(e.ends_at, "end time") if e.ends_at else None
    if start and now < start:
        return "not_started"
    if end and now > end:
        return "ended"
    return "open"


_WINDOW_STATE = {"not_started": "upcoming", "open": "open", "ended": "closed"}


# --- exam code strength -------------------------------------------------
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no I, L, O, 0, 1
_COMMON_CODE_WORDS = ("PASSWORD", "PASSWD", "QWERTY", "EXAM", "TEST",
                      "QUIZ", "SCHOOL", "ADMIN", "WELCOME", "LETMEIN",
                      "STUDENT", "TEACHER", "SECRET", "LOGIN")


def _is_weak_code(code):
    if len(set(code)) == 1:
        return True
    # Repeated pattern, e.g. ABABAB, ABCABC, 121212.
    for period in range(1, len(code) // 2 + 1):
        if all(code[i] == code[i % period] for i in range(len(code))):
            return True
    # Common word alone or followed by digits, e.g. EXAM123, PASSWORD.
    for word in _COMMON_CODE_WORDS:
        if code == word or (code.startswith(word)
                            and code[len(word):].isdigit()):
            return True
    if "PASSWORD" in code or "QWERTY" in code:
        return True
    # Sequential runs: the whole code is one run (123456, ABCDEF,
    # 654321) or consecutive runs of 3+ (ABC123, XYZ789).
    def _step(a, b):
        if a.isalpha() and b.isalpha():
            return ord(b) - ord(a)
        if a.isdigit() and b.isdigit():
            return ord(b) - ord(a)
        return None
    runs, run = [], 1
    for i in range(1, len(code)):
        step = _step(code[i - 1], code[i])
        if step in (1, -1) and (run == 1 or step == _step(code[i - 2], code[i - 1])):
            run += 1
        else:
            runs.append(run); run = 1
    runs.append(run)
    if len(runs) == 1 and runs[0] == len(code):
        return True
    if sum(runs) == len(code) and all(r >= 3 for r in runs) and len(runs) > 1:
        return True
    if any(r >= 5 for r in runs):
        return True
    return False


def _resolve_exam_code(db, school, raw_code):
    code = _clean_text(raw_code).upper()
    if not code:
        for _ in range(100):
            candidate = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(8))
            if _is_weak_code(candidate):
                continue
            if not db.query(OnlineExam).filter(
                    OnlineExam.school_id == school,
                    OnlineExam.exam_code == candidate).first():
                return candidate
        raise HTTPException(409, "Could not generate a unique exam code, please try again.")
    if not (6 <= len(code) <= 12) or not code.isalnum():
        raise HTTPException(422, "Exam code must be 6 to 12 letters or numbers.")
    if _is_weak_code(code):
        raise HTTPException(
            422, "This exam code is too easy to guess, please choose a less predictable code.")
    if db.query(OnlineExam).filter(OnlineExam.school_id == school,
                                   OnlineExam.exam_code == code).first():
        raise HTTPException(409, f"Exam code {code} already exists in this school.")
    return code


def _create_exam(db, school, payload, created_by_user_id=None,
                 allowed_classes=None):
    """Shared staff/teacher exam creation with full validation.
    Every validation message is one clear sentence for translation."""
    title = _clean_text(payload.title)
    if not title:
        raise HTTPException(422, "Exam title is required.")
    subject = _clean_text(payload.subject)
    if not subject:
        raise HTTPException(422, "Subject is required.")
    class_name = _canon_class(payload.class_name)
    if not class_name:
        raise HTTPException(422, "Class is required.")
    if allowed_classes is not None and class_name not in allowed_classes:
        raise HTTPException(
            403, "This class is not assigned to you, so you cannot create an exam for it.")
    if not _clean_text(payload.starts_at):
        raise HTTPException(422, "Exam start time is required.")
    if not _clean_text(payload.ends_at):
        raise HTTPException(422, "Exam end time is required.")
    start = _parse_dt(payload.starts_at, "start time")
    end = _parse_dt(payload.ends_at, "end time")
    if end <= start:
        raise HTTPException(422, "Exam end time must be after the start time.")
    if payload.duration_minutes is None:
        raise HTTPException(422, "Exam duration is required.")
    if not (1 <= payload.duration_minutes <= 600):
        raise HTTPException(422, "Exam duration must be between 1 and 600 minutes.")
    window_minutes = (end - start).total_seconds() / 60
    if payload.duration_minutes > window_minutes:
        raise HTTPException(
            422, "Exam duration must fit inside the exam window "
                 f"of {int(window_minutes)} minutes.")
    pass_percentage = 40.0 if payload.pass_percentage is None else float(payload.pass_percentage)
    if not (1 <= pass_percentage <= 100):
        raise HTTPException(422, "Pass percentage must be between 1 and 100.")
    negative = 0.0 if payload.negative_marking is None else float(payload.negative_marking)
    if not (0 <= negative <= 2):
        raise HTTPException(
            422, "Negative marking must be between 0 and 2 marks deducted per wrong answer.")
    max_attempts = 1 if payload.max_attempts is None else payload.max_attempts
    if not (1 <= max_attempts <= 5):
        raise HTTPException(422, "Maximum attempts must be between 1 and 5.")
    if len(payload.question_ids) != len(set(payload.question_ids)):
        raise HTTPException(422, "The same question cannot be added to an exam twice.")
    snapshot = []
    for qid in payload.question_ids:
        q = _get(db, QuestionBankItem, qid, school, "Question")
        if q.question_type != "mcq":
            raise HTTPException(
                422, "Online exams can only contain MCQ questions.")
        snapshot.append({"question_id": q.id, "question_text": q.question_text,
                         "options": _loads(q.options_json, []),
                         "correct_answer": q.correct_answer, "marks": q.marks,
                         "explanation": q.explanation})
    for i, q in enumerate(payload.questions or []):
        if not isinstance(q, dict):
            raise HTTPException(422, "Each exam question must include its text and options.")
        text = _clean_text(q.get("question_text") or q.get("text"))
        if not text:
            raise HTTPException(422, "Question text is required.")
        opts = [str(o).strip() for o in (q.get("options") or []) if str(o).strip()]
        _validate_question("mcq", opts, q.get("correct_answer"))
        marks = _validate_marks(1 if q.get("marks") is None else q.get("marks"))
        snapshot.append({"question_id": f"inline-{i + 1}",
                         "question_text": text, "options": opts,
                         "correct_answer": _clean_text(q.get("correct_answer")),
                         "marks": marks, "explanation": q.get("explanation")})
    if not snapshot:
        raise HTTPException(422, "Add at least one MCQ question to the exam.")
    code = _resolve_exam_code(db, school, payload.exam_code)
    exam = OnlineExam(school_id=school, title=title, subject=subject,
                      class_name=class_name, exam_code=code,
                      starts_at=_clean_text(payload.starts_at),
                      ends_at=_clean_text(payload.ends_at),
                      duration_minutes=payload.duration_minutes,
                      total_marks=round(sum(q["marks"] for q in snapshot), 2),
                      pass_percentage=pass_percentage,
                      negative_marking=negative,
                      max_attempts=max_attempts, is_published=payload.is_published,
                      show_result_immediately=payload.show_result_immediately,
                      questions_snapshot_json=json.dumps(snapshot),
                      created_by_user_id=created_by_user_id)
    db.add(exam); db.commit(); db.refresh(exam)
    out = _exam_out(exam)
    out["window_status"] = _window_status(exam)
    out["window_state"] = _WINDOW_STATE[out["window_status"]]
    return out


@online_exams_router.post("", status_code=201)
def create_exam(payload: OnlineExamIn, db: Session = Depends(get_db),
                u: User = Depends(require_cashier_or_admin)):
    return _create_exam(db, _school(db, u), payload, created_by_user_id=u.id)


def _exam_list_item(db, e):
    d = _exam_out(e, include_answers=False)
    d.pop("questions")
    d["window_status"] = _window_status(e)
    d["window_state"] = _WINDOW_STATE[d["window_status"]]
    d["attempt_count"] = db.query(OnlineExamAttempt).filter(
        OnlineExamAttempt.exam_id == e.id,
        OnlineExamAttempt.school_id == e.school_id).count()
    return d


@online_exams_router.get("")
def list_exams(db: Session = Depends(get_db), u: User = Depends(get_current_active_user)):
    rows = (db.query(OnlineExam).filter(OnlineExam.school_id == _school(db, u))
            .order_by(OnlineExam.id.desc()).limit(200).all())
    return [_exam_list_item(db, e) for e in rows]


@online_exams_router.get("/{exam_id}")
def get_exam(exam_id: int, db: Session = Depends(get_db),
             u: User = Depends(get_current_active_user)):
    e = _get(db, OnlineExam, exam_id, _school(db, u), "Online exam")
    status_ = _window_status(e)
    return {**_exam_out(e), "window_status": status_,
            "window_state": _WINDOW_STATE[status_]}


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
        raise HTTPException(404, "Exam not found for this code.")
    if len(rows) > 1:
        raise HTTPException(409, "This exam code exists in more than one school.")
    return rows[0]


def _signed_in_student(db, account):
    student = (db.query(Student)
               .filter(Student.id == account.student_id,
                       Student.school_id == account.school_id).first())
    if student is None:
        raise HTTPException(404, "Student record not found.")
    return student


def _check_student_exam_access(student, e):
    """Class + window gate shared by by-code and student-portal routes."""
    if e.class_name and not _same_class(student.class_name, e.class_name):
        raise HTTPException(
            403, f"This exam is for {_canon_class(e.class_name)}, "
                 f"not {_canon_class(student.class_name) or 'your class'}.")
    status_ = _window_status(e)
    if status_ == "not_started":
        raise HTTPException(403, "This exam has not opened yet.")
    if status_ == "ended":
        raise HTTPException(403, "This exam has closed.")
    return status_


def _student_attempts(db, exam, student):
    return (db.query(OnlineExamAttempt)
            .filter(OnlineExamAttempt.exam_id == exam.id,
                    OnlineExamAttempt.school_id == exam.school_id,
                    (OnlineExamAttempt.student_id == student.id) |
                    (OnlineExamAttempt.student_code == student.student_id))
            .order_by(OnlineExamAttempt.id).all())


def _attempt_summary(a):
    if a is None:
        return None
    return {"id": a.id, "score": a.score, "total_marks": a.total_marks,
            "percentage": a.percentage, "passed": a.passed,
            "correct_count": a.correct_count, "wrong_count": a.wrong_count,
            "unanswered_count": a.unanswered_count,
            "submitted_at": a.submitted_at.isoformat() if a.submitted_at else None}


@online_exams_router.get("/by-code/{code}")
def student_fetch_exam(code: str, school_id: Optional[int] = None,
                       db: Session = Depends(get_db),
                       account=Depends(get_current_student)):
    """Signed-in student opens exam by code. No answers included."""
    student = _signed_in_student(db, account)
    e = _exam_by_code(db, code, account.school_id)
    status_ = _check_student_exam_access(student, e)
    return {**_exam_out(e, include_answers=False), "window_status": status_,
            "window_state": _WINDOW_STATE[status_]}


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


def _submit_attempt(db, student, e, payload):
    """Marking/attempts/window/duration rules shared by by-code and
    student-portal submission. Identity is the signed-in student."""
    if payload.student_code and payload.student_code != student.student_id:
        raise HTTPException(403, "You can only submit an exam for yourself.")
    _check_student_exam_access(student, e)
    prior = _student_attempts(db, e, student)
    if len(prior) >= e.max_attempts:
        raise HTTPException(
            409, f"You have used all {e.max_attempts} attempt(s) for this exam.")
    if e.duration_minutes and payload.started_at:
        started = _parse_dt(payload.started_at, "start time")
        elapsed_min = (datetime.now(timezone.utc) - started).total_seconds() / 60
        if elapsed_min > e.duration_minutes + 2:  # 2-minute grace
            raise HTTPException(422, "The time limit for this attempt has ended.")
    questions = _loads(e.questions_snapshot_json, [])
    answers = _normalise_answers(payload.answers)
    result = auto_mark(questions, answers, e.negative_marking, e.pass_percentage)
    attempt = OnlineExamAttempt(
        school_id=e.school_id, exam_id=e.id, student_id=student.id,
        student_code=student.student_id,
        student_name=f"{student.first_name} {student.last_name or ''}".strip(),
        class_name=student.class_name, answers_json=json.dumps(answers),
        detail_json=json.dumps(result["detail"]), score=result["score"],
        total_marks=result["total_marks"], correct_count=result["correct_count"],
        wrong_count=result["wrong_count"], unanswered_count=result["unanswered_count"],
        percentage=result["percentage"], passed=result["passed"],
        started_at=payload.started_at)
    db.add(attempt); db.commit(); db.refresh(attempt)
    if not e.show_result_immediately:
        return {"id": attempt.id, "exam_id": e.id, "status": "Submitted",
                "message": "Submitted. Results will be announced by your teacher."}
    return _attempt_out(attempt)


@online_exams_router.post("/by-code/{code}/attempt", status_code=201)
def student_attempt(code: str, payload: AttemptIn,
                    db: Session = Depends(get_db),
                    account=Depends(get_current_student)):
    """Signed-in student submits by exam code; auto-marked. The
    attempt is always recorded for the signed-in student."""
    student = _signed_in_student(db, account)
    e = _exam_by_code(db, code, account.school_id)
    return _submit_attempt(db, student, e, payload)


def _results_payload(db, school, e):
    rows = (db.query(OnlineExamAttempt)
            .filter(OnlineExamAttempt.exam_id == e.id,
                    OnlineExamAttempt.school_id == school)
            .order_by(OnlineExamAttempt.score.desc()).all())
    attempts = [_attempt_out(a, detail=False) for a in rows]
    for i, a in enumerate(attempts, 1):
        a["rank"] = i
    n = len(rows)
    exam = {k: v for k, v in _exam_out(e, include_answers=False).items()
            if k != "questions"}
    exam["window_status"] = _window_status(e)
    exam["window_state"] = _WINDOW_STATE[exam["window_status"]]
    return {"exam": exam,
            "attempt_count": n,
            "average_percentage": round(sum(a.percentage for a in rows) / n, 2) if n else 0,
            "highest_score": max((a.score for a in rows), default=0),
            "lowest_score": min((a.score for a in rows), default=0),
            "pass_count": sum(1 for a in rows if a.passed),
            "fail_count": sum(1 for a in rows if not a.passed),
            "attempts": attempts}


@online_exams_router.get("/{exam_id}/results")
def exam_results(exam_id: int, db: Session = Depends(get_db),
                 u: User = Depends(get_current_active_user)):
    school = _school(db, u)
    e = _get(db, OnlineExam, exam_id, school, "Online exam")
    return _results_payload(db, school, e)


# ============================ teacher portal ============================
def _teacher_classes(db, account):
    """Canonical assigned classes: TeacherClassAssignment UNION
    timetable-derived classes (phase7a.teacher_scope)."""
    return {_canon_class(cls) for (cls, _section) in teacher_scope(db, account)
            if _canon_class(cls)}


def _require_teacher_class(db, account, class_name):
    if _canon_class(class_name) not in _teacher_classes(db, account):
        raise HTTPException(
            403, "This class is not assigned to you. Ask the administrator to assign it.")


@teacher_exams_router.get("/online-exams")
def teacher_list_exams(db: Session = Depends(get_db),
                       account=Depends(get_current_teacher)):
    allowed = _teacher_classes(db, account)
    rows = (db.query(OnlineExam)
            .filter(OnlineExam.school_id == account.school_id)
            .order_by(OnlineExam.id.desc()).limit(200).all())
    return [_exam_list_item(db, e) for e in rows
            if _canon_class(e.class_name) in allowed]


@teacher_exams_router.post("/online-exams", status_code=201)
def teacher_create_exam(payload: OnlineExamIn, db: Session = Depends(get_db),
                        account=Depends(get_current_teacher)):
    return _create_exam(db, account.school_id, payload,
                        created_by_user_id=None,
                        allowed_classes=_teacher_classes(db, account))


@teacher_exams_router.get("/online-exams/{exam_id}/results")
def teacher_exam_results(exam_id: int, db: Session = Depends(get_db),
                         account=Depends(get_current_teacher)):
    e = _get(db, OnlineExam, exam_id, account.school_id, "Online exam")
    _require_teacher_class(db, account, e.class_name)
    return _results_payload(db, account.school_id, e)


@teacher_exams_router.get("/question-bank/questions")
def teacher_list_questions(subject: Optional[str] = None,
                           class_name: Optional[str] = None,
                           chapter: Optional[str] = None,
                           difficulty: Optional[str] = None,
                           question_type: Optional[str] = None,
                           search: Optional[str] = None,
                           limit: int = Query(500, ge=1, le=500),
                           offset: int = Query(0, ge=0),
                           db: Session = Depends(get_db),
                           account=Depends(get_current_teacher)):
    allowed = _teacher_classes(db, account)
    if class_name:
        _require_teacher_class(db, account, class_name)
    rows = _question_query(db, account.school_id, subject, class_name,
                           chapter, difficulty, question_type, search,
                           allowed_classes=allowed)
    return [_q_out(x) for x in rows[offset:offset + limit]]


@teacher_exams_router.post("/question-bank/questions", status_code=201)
def teacher_create_question(payload: QuestionIn, db: Session = Depends(get_db),
                            account=Depends(get_current_teacher)):
    if _clean_text(payload.class_name):
        _require_teacher_class(db, account, payload.class_name)
    return _q_out(_create_question(db, account.school_id, payload))


@teacher_exams_router.get("/question-bank/summary")
def teacher_question_summary(db: Session = Depends(get_db),
                             account=Depends(get_current_teacher)):
    allowed = _teacher_classes(db, account)
    rows = [r for r in db.query(QuestionBankItem).filter(
                QuestionBankItem.school_id == account.school_id,
                QuestionBankItem.is_active.is_(True)).all()
            if r.class_name is None or _canon_class(r.class_name) in allowed]
    return _question_summary(rows)


# ============================ student portal ============================
@student_exams_router.get("/online-exams")
def student_list_exams(db: Session = Depends(get_db),
                       account=Depends(get_current_student)):
    student = _signed_in_student(db, account)
    rows = (db.query(OnlineExam)
            .filter(OnlineExam.school_id == account.school_id,
                    OnlineExam.is_published.is_(True))
            .order_by(OnlineExam.starts_at, OnlineExam.id).all())
    out = []
    for e in rows:
        if not _same_class(e.class_name, student.class_name):
            continue
        attempts = _student_attempts(db, e, student)
        best = max(attempts, key=lambda a: (a.score, a.id), default=None)
        last = attempts[-1] if attempts else None
        status_ = _window_status(e)
        out.append({
            "id": e.id, "title": e.title, "subject": e.subject,
            "class_name": e.class_name, "exam_code": e.exam_code,
            "starts_at": e.starts_at, "ends_at": e.ends_at,
            "duration_minutes": e.duration_minutes,
            "duration": e.duration_minutes,
            "total_marks": e.total_marks,
            "pass_percentage": e.pass_percentage,
            "negative_marking": e.negative_marking,
            "max_attempts": e.max_attempts,
            "question_count": len(_loads(e.questions_snapshot_json, [])),
            "window_status": status_,
            "window_state": _WINDOW_STATE[status_],
            "attempts_used": len(attempts),
            "attempts_left": max(0, e.max_attempts - len(attempts)),
            "best_result": _attempt_summary(best),
            "last_result": _attempt_summary(last),
        })
    return out


def _student_exam_or_404(db, account, exam_id):
    e = (db.query(OnlineExam)
         .filter(OnlineExam.id == exam_id,
                 OnlineExam.school_id == account.school_id,
                 OnlineExam.is_published.is_(True)).first())
    if e is None:
        raise HTTPException(404, "Online exam not found.")
    return e


@student_exams_router.get("/online-exams/{exam_id}")
def student_get_exam(exam_id: int, db: Session = Depends(get_db),
                     account=Depends(get_current_student)):
    student = _signed_in_student(db, account)
    e = _student_exam_or_404(db, account, exam_id)
    status_ = _check_student_exam_access(student, e)
    attempts = _student_attempts(db, e, student)
    return {**_exam_out(e, include_answers=False),
            "window_status": status_,
            "window_state": _WINDOW_STATE[status_],
            "attempts_used": len(attempts),
            "attempts_left": max(0, e.max_attempts - len(attempts))}


@student_exams_router.post("/online-exams/{exam_id}/attempt", status_code=201)
def student_submit_exam(exam_id: int, payload: AttemptIn,
                        db: Session = Depends(get_db),
                        account=Depends(get_current_student)):
    student = _signed_in_student(db, account)
    e = _student_exam_or_404(db, account, exam_id)
    return _submit_attempt(db, student, e, payload)


# ============================ parent portal ============================
@parent_exams_router.get("/children/{child_id}/online-exam-results")
def parent_child_online_exam_results(child_id: int,
                                     db: Session = Depends(get_db),
                                     parent=Depends(get_current_parent)):
    linked = (db.query(ParentStudentLink)
              .filter(ParentStudentLink.school_id == parent.school_id,
                      ParentStudentLink.parent_account_id == parent.id,
                      ParentStudentLink.student_id == child_id).first())
    child = None
    if linked is not None:
        child = (db.query(Student)
                 .filter(Student.id == child_id,
                         Student.school_id == parent.school_id).first())
    if child is None:
        # Other child / other school: reveal nothing (role_portals pattern).
        raise HTTPException(404, "Child not found for this parent account.")
    rows = (db.query(OnlineExamAttempt, OnlineExam)
            .join(OnlineExam, OnlineExamAttempt.exam_id == OnlineExam.id)
            .filter(OnlineExamAttempt.school_id == parent.school_id,
                    OnlineExam.school_id == parent.school_id,
                    (OnlineExamAttempt.student_id == child.id) |
                    (OnlineExamAttempt.student_code == child.student_id))
            .order_by(OnlineExamAttempt.id.desc()).all())
    return [{
        "id": a.id, "exam_id": e.id, "exam_title": e.title,
        "title": e.title, "subject": e.subject, "class_name": e.class_name,
        "score": a.score, "total_marks": a.total_marks,
        "percentage": a.percentage, "passed": a.passed,
        "correct_count": a.correct_count, "wrong_count": a.wrong_count,
        "unanswered_count": a.unanswered_count, "status": a.status,
        "submitted_at": a.submitted_at.isoformat() if a.submitted_at else None,
    } for a, e in rows]
