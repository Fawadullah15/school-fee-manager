"""Phase 4B service: attendance marking/summary + exams/results.

All queries run through the tenant-filtered session, so cross-school
rows are invisible and detail lookups 404 (Phase 3 tenancy).
"""
import io
import re
import urllib.parse
from datetime import date
from collections import defaultdict

from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.app.core.whatsapp_utils import normalize_phone_number, WhatsAppNumberError
from backend.app.models.attendance_exams import (
    AttendanceRecord, ExamMark, ExamSubject, ExamTerm)
from backend.app.models.student import Student
from backend.app.core.class_names import canonical_class_name, class_aliases


def grade_for(percentage: float) -> str:
    for cut, grade in [(90, "A+"), (80, "A"), (70, "B"), (60, "C"),
                       (50, "D"), (40, "E")]:
        if percentage >= cut:
            return grade
    return "F"


def _valid_date(value, label="date"):
    try:
        return date.fromisoformat(str(value))
    except (ValueError, TypeError):
        raise HTTPException(422, f"Invalid {label}: use YYYY-MM-DD.")


def _class_students(db: Session, class_name, section=None):
    q = db.query(Student).filter(Student.class_name.in_(class_aliases(class_name)),
                                 Student.status == "Active")
    if section:
        q = q.filter(Student.section == section)
    return q.order_by(Student.first_name, Student.last_name).all()


def _student_dict(s):
    return {"id": s.id, "student_id": s.student_id, "full_name": s.full_name,
            "father_name": s.father_name, "class_name": s.class_name,
            "section": s.section, "guardian_phone": s.guardian_phone}


# ── Attendance ────────────────────────────────────────────────────────
def day_roster(db, class_name, attendance_date, section=None):
    _valid_date(attendance_date, "attendance_date")
    students = _class_students(db, class_name, section)
    records = {r.student_id: r for r in db.query(AttendanceRecord).filter(
        AttendanceRecord.class_name.in_(class_aliases(class_name)),
        AttendanceRecord.attendance_date == attendance_date).all()}
    rows, counts = [], {"Present": 0, "Absent": 0, "Leave": 0, "Unmarked": 0}
    for s in students:
        r = records.get(s.id)
        status = r.status if r else None
        counts[status or "Unmarked"] += 1
        rows.append({**_student_dict(s), "status": status,
                     "remarks": r.remarks if r else None})
    return {"class_name": canonical_class_name(class_name), "section": section,
            "attendance_date": attendance_date, "counts": counts,
            "students": rows}


def mark_attendance(db, payload, marked_by=None):
    if _valid_date(payload.attendance_date, "attendance_date") > date.today():
        raise HTTPException(422, "Attendance cannot be marked for a future date.")
    ids = [e.student_id for e in payload.entries]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Duplicate student entries in one attendance submission.")
    students = {s.id: s for s in _class_students(
        db, payload.class_name, payload.section)}
    saved = 0
    for entry in payload.entries:
        student = students.get(entry.student_id)
        if student is None:
            raise HTTPException(404, f"Student {entry.student_id} not found in this class")
        rec = db.query(AttendanceRecord).filter(
            AttendanceRecord.student_id == entry.student_id,
            AttendanceRecord.attendance_date == payload.attendance_date).first()
        if rec is None:
            rec = AttendanceRecord(student_id=entry.student_id,
                                   attendance_date=payload.attendance_date)
            db.add(rec)
        rec.class_name = canonical_class_name(student.class_name)
        rec.section = student.section
        rec.status = entry.status
        rec.remarks = entry.remarks
        rec.marked_by = marked_by
        saved += 1
    db.commit()
    return {"saved": saved,
            **day_roster(db, payload.class_name, payload.attendance_date,
                         payload.section)}


def monthly_summary(db, class_name, month, section=None):
    """month = YYYY-MM. Per-student present/absent/leave + attendance %."""
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", str(month or "")):
        raise HTTPException(422, "Invalid month: use YYYY-MM.")
    students = _class_students(db, class_name, section)
    records = db.query(AttendanceRecord).filter(
        AttendanceRecord.class_name.in_(class_aliases(class_name)),
        AttendanceRecord.attendance_date.like(f"{month}-%")).all()
    by_student = defaultdict(lambda: {"Present": 0, "Absent": 0, "Leave": 0})
    school_days = set()
    for r in records:
        by_student[r.student_id][r.status] += 1
        school_days.add(r.attendance_date)
    rows = []
    for s in students:
        c = by_student[s.id]
        marked = c["Present"] + c["Absent"] + c["Leave"]
        pct = round(100.0 * c["Present"] / marked, 1) if marked else None
        rows.append({**_student_dict(s), "present": c["Present"],
                     "absent": c["Absent"], "leave": c["Leave"],
                     "marked_days": marked, "attendance_percentage": pct})
    return {"class_name": canonical_class_name(class_name), "section": section, "month": month,
            "school_days": len(school_days), "students": rows}


def absent_list(db, attendance_date, class_name=None):
    _valid_date(attendance_date, "attendance_date")
    q = db.query(AttendanceRecord).filter(
        AttendanceRecord.attendance_date == attendance_date,
        AttendanceRecord.status == "Absent")
    if class_name:
        q = q.filter(AttendanceRecord.class_name.in_(class_aliases(class_name)))
    rows = []
    for r in q.all():
        s = r.student
        if s is None:
            continue
        link = None
        try:
            phone = normalize_phone_number(s.guardian_phone)
            msg = (f"Assalam o Alaikum, {s.full_name} ({s.class_name}) "
                   f"was absent from school on {attendance_date}. "
                   f"Please inform the school office. Shukriya.")
            link = f"https://wa.me/{phone}?text={urllib.parse.quote(msg)}"
        except WhatsAppNumberError:
            link = None
        rows.append({**_student_dict(s), "attendance_date": attendance_date,
                     "remarks": r.remarks, "whatsapp_link": link})
    return {"attendance_date": attendance_date, "absent_count": len(rows),
            "students": rows}


# ── Exams ─────────────────────────────────────────────────────────────
def create_exam_term(db, payload):
    dup = db.query(ExamTerm).filter(
        ExamTerm.name.ilike(payload.name.strip()),
        ExamTerm.academic_year == payload.academic_year).first()
    if dup:
        raise HTTPException(409, "An exam term with this name already exists for this academic year.")
    term = ExamTerm(**payload.model_dump())
    db.add(term); db.commit(); db.refresh(term)
    return _term_dict(term)


def list_exam_terms(db):
    return [_term_dict(t) for t in db.query(ExamTerm)
            .order_by(ExamTerm.id.desc()).all()]


def _term_dict(t):
    return {"id": t.id, "name": t.name, "academic_year": t.academic_year,
            "start_date": t.start_date, "end_date": t.end_date,
            "is_active": t.is_active,
            "subject_count": len(t.subjects) if t.subjects else 0}


def create_exam_subject(db, payload):
    if not db.query(ExamTerm).filter(ExamTerm.id == payload.exam_term_id).first():
        raise HTTPException(404, "Exam term not found")
    if payload.total_marks <= 0 or payload.pass_marks < 0 \
            or payload.pass_marks > payload.total_marks:
        raise HTTPException(422, "Invalid total/pass marks")
    dup = db.query(ExamSubject).filter(
        ExamSubject.exam_term_id == payload.exam_term_id,
        ExamSubject.class_name == payload.class_name,
        ExamSubject.section == payload.section,
        ExamSubject.name.ilike(payload.name.strip())).first()
    if dup:
        raise HTTPException(409, "This subject already exists for this class in this exam term.")
    subj = ExamSubject(**payload.model_dump())
    db.add(subj); db.commit(); db.refresh(subj)
    return _subject_dict(subj)


def list_exam_subjects(db, exam_term_id, class_name=None):
    q = db.query(ExamSubject).filter(ExamSubject.exam_term_id == exam_term_id)
    if class_name:
        q = q.filter(ExamSubject.class_name == class_name)
    return [_subject_dict(s) for s in q.order_by(ExamSubject.id).all()]


def _subject_dict(s):
    return {"id": s.id, "exam_term_id": s.exam_term_id,
            "class_name": s.class_name, "section": s.section,
            "name": s.name, "total_marks": s.total_marks,
            "pass_marks": s.pass_marks}


def marks_sheet(db, exam_subject_id):
    subj = db.query(ExamSubject).filter(ExamSubject.id == exam_subject_id).first()
    if subj is None:
        raise HTTPException(404, "Exam subject not found")
    marks = {m.student_id: m for m in subj.marks}
    rows = []
    for s in _class_students(db, subj.class_name, subj.section):
        m = marks.get(s.id)
        rows.append({**_student_dict(s),
                     "marks_obtained": m.marks_obtained if m else None,
                     "is_absent": bool(m.is_absent) if m else False,
                     "remarks": m.remarks if m else None})
    return {"subject": _subject_dict(subj), "students": rows}


def save_marks(db, payload):
    subj = db.query(ExamSubject).filter(
        ExamSubject.id == payload.exam_subject_id).first()
    if subj is None:
        raise HTTPException(404, "Exam subject not found")
    valid = {s.id for s in _class_students(db, subj.class_name, subj.section)}
    ids = [e.student_id for e in payload.entries]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Duplicate student entries in one marks submission.")
    saved = 0
    for entry in payload.entries:
        if entry.student_id not in valid:
            raise HTTPException(404, f"Student {entry.student_id} not found in this class")
        if entry.marks_obtained is not None and not (
                0 <= entry.marks_obtained <= subj.total_marks):
            raise HTTPException(
                422, f"Marks for student {entry.student_id} must be "
                     f"between 0 and {subj.total_marks}")
        mark = db.query(ExamMark).filter(
            ExamMark.exam_subject_id == subj.id,
            ExamMark.student_id == entry.student_id).first()
        if mark is None:
            mark = ExamMark(exam_subject_id=subj.id, student_id=entry.student_id)
            db.add(mark)
        mark.marks_obtained = None if entry.is_absent else entry.marks_obtained
        mark.is_absent = entry.is_absent
        mark.remarks = entry.remarks
        saved += 1
    db.commit()
    return {"saved": saved, **marks_sheet(db, subj.id)}


def class_results(db, exam_term_id, class_name, section=None):
    term = db.query(ExamTerm).filter(ExamTerm.id == exam_term_id).first()
    if term is None:
        raise HTTPException(404, "Exam term not found")
    subjects = [s for s in term.subjects if s.class_name == class_name
                and (not section or s.section == section)]
    students = _class_students(db, class_name, section)
    rows = []
    for s in students:
        subject_rows, obtained, total, passed_all = [], 0.0, 0.0, True
        for subj in subjects:
            mark = next((m for m in subj.marks if m.student_id == s.id), None)
            got = None if (mark is None or mark.is_absent) else mark.marks_obtained
            passed = bool(got is not None and got >= subj.pass_marks)
            if not passed:
                passed_all = False
            if got is not None:
                obtained += got
            total += subj.total_marks
            subject_rows.append({
                "subject_id": subj.id, "subject": subj.name,
                "total_marks": subj.total_marks, "pass_marks": subj.pass_marks,
                "marks_obtained": got,
                "is_absent": bool(mark.is_absent) if mark else False,
                "passed": passed,
                "grade": grade_for(100.0 * got / subj.total_marks)
                         if got is not None and subj.total_marks else None})
        pct = round(100.0 * obtained / total, 2) if total else 0.0
        rows.append({**_student_dict(s), "subjects": subject_rows,
                     "obtained_marks": obtained, "total_marks": total,
                     "percentage": pct, "grade": grade_for(pct),
                     "result": "Pass" if passed_all and subjects else "Fail"})
    rows.sort(key=lambda r: (-r["percentage"], r["full_name"]))
    position, last_pct = 0, None
    for i, row in enumerate(rows, start=1):
        if row["percentage"] != last_pct:
            position, last_pct = i, row["percentage"]
        row["position"] = position
    return {"exam_term": _term_dict(term), "class_name": class_name,
            "section": section, "students": rows}


def result_card_pdf(db, exam_term_id, student_id, lang="en"):
    student = db.query(Student).filter(Student.id == student_id).first()
    if student is None:
        raise HTTPException(404, "Student not found")
    results = class_results(db, exam_term_id, student.class_name,
                            student.section)
    row = next((r for r in results["students"] if r["id"] == student_id), None)
    if row is None:
        raise HTTPException(404, "Result not found for this student")
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import (Paragraph, SimpleDocTemplate, Spacer,
                                    Table, TableStyle)
    from backend.app.services import pdf_i18n
    lang = pdf_i18n.normalize_lang(lang)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=15 * mm,
                            bottomMargin=15 * mm)
    styles = getSampleStyleSheet()
    head_style = ParagraphStyle(
        "rcHead", parent=styles["Normal"], fontName="Helvetica-Bold",
        textColor=colors.white, alignment=TA_CENTER)
    cell_style = ParagraphStyle(
        "rcCell", parent=styles["Normal"], alignment=TA_CENTER)
    bold_style = ParagraphStyle(
        "rcBold", parent=cell_style, fontName="Helvetica-Bold")

    def cell(text, style=cell_style):
        # English cells stay plain strings (old layout); Urdu labels
        # and Urdu-authored subject names become shaped images.
        if lang == "ur" or pdf_i18n.has_arabic(text):
            return pdf_i18n.paragraph(str(text), style, lang,
                                      align=TA_CENTER, max_width=110)
        return text

    if lang == "ur":
        info = [pdf_i18n.paragraph(
                    f"Student: {row['full_name']} ({row['student_id']})",
                    styles["Normal"], lang),
                pdf_i18n.paragraph(f"Father: {row['father_name']}",
                                   styles["Normal"], lang),
                pdf_i18n.paragraph(
                    f"Class: {row['class_name']}"
                    f"{' - ' + row['section'] if row['section'] else ''}",
                    styles["Normal"], lang)]
    else:
        info = [Paragraph(f"<b>Student:</b> {row['full_name']} "
                          f"({row['student_id']})<br/>"
                          f"<b>Father:</b> {row['father_name']}<br/>"
                          f"<b>Class:</b> {row['class_name']}"
                          f"{' - ' + row['section'] if row['section'] else ''}",
                          styles["Normal"])]
    story = [pdf_i18n.paragraph("Result Card", styles["Title"], lang),
             pdf_i18n.paragraph(results["exam_term"]["name"],
                                styles["Heading2"], lang),
             Spacer(1, 4 * mm), *info, Spacer(1, 6 * mm)]
    data = [[cell(h, head_style) for h in
             ("Subject", "Total", "Pass", "Obtained", "Grade", "Result")]]
    for s in row["subjects"]:
        data.append([cell(s["subject"]), f"{s['total_marks']:g}",
                     f"{s['pass_marks']:g}",
                     cell("Absent") if s["is_absent"] else
                     (f"{s['marks_obtained']:g}"
                      if s["marks_obtained"] is not None else "-"),
                     s["grade"] or "-",
                     cell("Pass" if s["passed"] else "Fail")])
    data.append([cell("Total", bold_style), f"{row['total_marks']:g}", "",
                 f"{row['obtained_marks']:g}", row["grade"],
                 cell(row["result"], bold_style)])
    if lang == "ur":
        data = [list(reversed(row)) for row in data]  # RTL column order
    table = Table(data, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a5f")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("ALIGN", (1, 0), (-1, -1), "CENTER"),
    ]))
    if lang == "ur":
        summary = pdf_i18n.paragraph(
            f"Percentage: {row['percentage']}% • Grade: {row['grade']} • "
            f"Class Position: {row['position']} • "
            f"Result: {pdf_i18n.translate_label(row['result'], lang)}",
            styles["Normal"], lang)
    else:
        summary = Paragraph(
            f"<b>Percentage:</b> {row['percentage']}% &nbsp; "
            f"<b>Grade:</b> {row['grade']} &nbsp; "
            f"<b>Class Position:</b> {row['position']} &nbsp; "
            f"<b>Result:</b> {row['result']}", styles["Normal"])
    story += [table, Spacer(1, 6 * mm), summary]
    doc.build(story)
    return buf.getvalue(), row
