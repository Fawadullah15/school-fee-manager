"""Bulk student import from CSV / XLSX with preview + duplicate detection.

Columns (header row required): name, father_name, class_name, section,
phone, monthly_fee, discount, gender, date_of_birth, address.
Aliases first_name/last_name, guardian_phone, class and admission_date /
student_id are also accepted. Required per row: name, father_name,
class_name, phone.
"""
import csv
import io
import re
import uuid
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from backend.app.core.errors import AppException
from backend.app.core.class_names import canonical_class_name
from backend.app.models.academic import AcademicYear, StudentEnrollment
from backend.app.models.student import Student

TEMPLATE_COLUMNS = [
    "name", "father_name", "class_name", "section", "phone",
    "monthly_fee", "discount", "gender", "date_of_birth", "address",
]
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_ROWS = 2000

ALIASES = {
    "student_name": "name", "full_name": "name",
    "father": "father_name", "guardian_name": "father_name",
    "class": "class_name", "grade": "class_name",
    "guardian_phone": "phone", "mobile": "phone", "contact": "phone",
    "phone_number": "phone", "whatsapp": "phone",
    "fee": "monthly_fee", "tuition_fee": "monthly_fee",
    "dob": "date_of_birth", "birth_date": "date_of_birth",
}


def template_csv() -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(TEMPLATE_COLUMNS)
    writer.writerow([
        "Ali Ahmed", "Muhammad Ahmed", "Grade 5", "A", "03001234567",
        "5000", "500", "Male", "2015-03-14", "House 1, Main Street",
    ])
    return out.getvalue()


def _norm_header(h: Any) -> str:
    key = re.sub(r"[^a-z0-9]+", "_", str(h or "").strip().lower()).strip("_")
    return ALIASES.get(key, key)


def parse_file(filename: str, content: bytes) -> List[Dict[str, Any]]:
    if len(content) > MAX_FILE_BYTES:
        raise AppException("Import file is too large (maximum 5 MB).", status_code=400)
    name = (filename or "").lower()
    if name.endswith(".csv"):
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = content.decode("latin-1")
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise AppException("CSV file has no header row.", status_code=400)
        raw_rows = [
            {_norm_header(k): v for k, v in row.items() if k is not None}
            for row in reader
        ]
    elif name.endswith(".xlsx"):
        try:
            from openpyxl import load_workbook
        except ImportError:
            raise AppException(
                "Excel import is not available on this server; please upload CSV.",
                status_code=400,
            )
        try:
            wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
            ws = wb.active
            rows_iter = ws.iter_rows(values_only=True)
            headers = [_norm_header(h) for h in next(rows_iter, [])]
            raw_rows = []
            for values in rows_iter:
                row = {}
                for header, value in zip(headers, values):
                    if isinstance(value, (datetime, date)):
                        value = value.strftime("%Y-%m-%d")
                    row[header] = value
                raw_rows.append(row)
            wb.close()
        except AppException:
            raise
        except Exception:
            raise AppException(
                "Could not read this Excel file. Please use the template (.xlsx) or CSV.",
                status_code=400,
            )
    else:
        raise AppException("Please upload a .csv or .xlsx file.", status_code=400)

    rows = [r for r in raw_rows if any(
        v is not None and str(v).strip() != "" for v in r.values()
    )]
    if len(rows) > MAX_ROWS:
        raise AppException(
            f"Import file has too many rows (maximum {MAX_ROWS}).", status_code=400
        )
    return rows


def _clean_str(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def _parse_money(v: Any, field: str, errors: List[str]) -> float:
    if v is None or _clean_str(v) == "":
        return 0.0
    try:
        amount = float(str(v).replace(",", "").replace("Rs", "").strip())
    except ValueError:
        errors.append(f"{field} must be a number")
        return 0.0
    if amount < 0:
        errors.append(f"{field} cannot be negative")
    return amount


def validate_row(raw: Dict[str, Any]) -> Tuple[Dict[str, Any], List[str]]:
    errors: List[str] = []
    name = _clean_str(raw.get("name"))
    if not name:
        first, last = _clean_str(raw.get("first_name")), _clean_str(raw.get("last_name"))
        name = f"{first} {last}".strip()
    father = _clean_str(raw.get("father_name"))
    class_name = canonical_class_name(_clean_str(raw.get("class_name")))
    phone = _clean_str(raw.get("phone"))
    if not name:
        errors.append("name is required")
    if not father:
        errors.append("father_name is required")
    if not class_name:
        errors.append("class_name is required")
    if not phone:
        errors.append("phone is required")
    elif len(re.sub(r"\D", "", phone)) < 7:
        errors.append("phone number looks too short")

    monthly_fee = _parse_money(raw.get("monthly_fee"), "monthly_fee", errors)
    discount = _parse_money(raw.get("discount"), "discount", errors)
    if discount > monthly_fee:
        errors.append("discount cannot exceed monthly_fee")

    gender_raw = _clean_str(raw.get("gender"))
    gender = {"m": "Male", "male": "Male", "f": "Female", "female": "Female",
              "other": "Other"}.get(gender_raw.lower(), gender_raw.title() or None)
    if gender and gender not in ("Male", "Female", "Other"):
        errors.append("gender must be Male, Female or Other")

    dob = _clean_str(raw.get("date_of_birth")) or None
    if dob:
        try:
            dob = datetime.strptime(dob[:10], "%Y-%m-%d").strftime("%Y-%m-%d")
        except ValueError:
            errors.append("date_of_birth must be YYYY-MM-DD")

    admission = _clean_str(raw.get("admission_date")) or date.today().isoformat()
    try:
        admission = datetime.strptime(admission[:10], "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        errors.append("admission_date must be YYYY-MM-DD")
        admission = date.today().isoformat()

    parts = name.split()
    data = {
        "name": name,
        "first_name": parts[0] if parts else "",
        "last_name": " ".join(parts[1:]),
        "father_name": father,
        "class_name": class_name,
        "section": _clean_str(raw.get("section")) or None,
        "phone": phone,
        "monthly_fee": monthly_fee,
        "discount": discount,
        "gender": gender,
        "date_of_birth": dob,
        "address": _clean_str(raw.get("address")) or None,
        "admission_date": admission,
        "student_id": _clean_str(raw.get("student_id")) or None,
    }
    return data, errors


def _identity_key(data: Dict[str, Any]) -> Tuple[str, str, str]:
    return (
        data["name"].strip().lower(),
        data["father_name"].strip().lower(),
        data["class_name"].strip().lower(),
    )


def _phone_key(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else digits


def _existing_index(db: Session):
    by_identity, by_phone = {}, {}
    for s in db.query(Student).all():
        key = (s.full_name.strip().lower(), (s.father_name or "").strip().lower(),
               (s.class_name or "").strip().lower())
        by_identity.setdefault(key, s)
        pk = _phone_key(s.guardian_phone or "")
        if pk:
            by_phone.setdefault(pk, s)
    return by_identity, by_phone


def preview(db: Session, filename: str, content: bytes) -> Dict[str, Any]:
    raw_rows = parse_file(filename, content)
    by_identity, by_phone = _existing_index(db)
    seen_identity, seen_phone = {}, {}
    rows_out = []
    for i, raw in enumerate(raw_rows):
        row_no = i + 2  # header is row 1
        data, errors = validate_row(raw)
        duplicate, duplicate_of, reason = False, None, None
        if not errors:
            ident, pk = _identity_key(data), _phone_key(data["phone"])
            existing = by_identity.get(ident)
            if existing is not None:
                duplicate, duplicate_of = True, existing.student_id
                reason = "same name, father name and class as an existing student"
            elif pk and pk in by_phone:
                duplicate, duplicate_of = True, by_phone[pk].student_id
                reason = "same phone number as an existing student (check siblings)"
            elif ident in seen_identity:
                duplicate, duplicate_of = True, f"row {seen_identity[ident]}"
                reason = "duplicate of an earlier row in this file"
            elif pk and pk in seen_phone:
                duplicate, duplicate_of = True, f"row {seen_phone[pk]}"
                reason = "same phone number as an earlier row in this file"
            seen_identity.setdefault(ident, row_no)
            if pk:
                seen_phone.setdefault(pk, row_no)
        rows_out.append({
            "row": row_no,
            "data": data,
            "valid": not errors,
            "errors": errors,
            "duplicate": duplicate,
            "duplicate_of": duplicate_of,
            "duplicate_reason": reason,
        })
    return {
        "total_rows": len(rows_out),
        "valid_rows": sum(1 for r in rows_out if r["valid"]),
        "invalid_rows": sum(1 for r in rows_out if not r["valid"]),
        "duplicate_rows": sum(1 for r in rows_out if r["duplicate"]),
        "rows": rows_out,
    }


def _new_student_id(db: Session) -> str:
    while True:
        candidate = f"ST-{uuid.uuid4().hex[:8].upper()}"
        if not db.query(Student).filter(Student.student_id == candidate).first():
            return candidate


def import_students(db: Session, filename: str, content: bytes, mode: str,
                    username: str = "Staff", user_id: Optional[int] = None) -> Dict[str, Any]:
    if mode not in ("skip_duplicates", "update"):
        raise AppException(
            "mode must be skip_duplicates or update.", status_code=400
        )
    previewed = preview(db, filename, content)
    by_identity, _ = _existing_index(db)
    curr_ay = (
        db.query(AcademicYear).filter(AcademicYear.is_current == True).first()  # noqa: E712
        or db.query(AcademicYear).order_by(AcademicYear.id.desc()).first()
    )
    created = skipped = updated = 0
    errors_out = []
    try:
        for row in previewed["rows"]:
            if not row["valid"]:
                errors_out.append({"row": row["row"], "errors": row["errors"]})
                continue
            data = row["data"]
            existing = by_identity.get(_identity_key(data))
            if existing is None and row["duplicate"] and row["duplicate_of"] \
                    and not str(row["duplicate_of"]).startswith("row "):
                existing = db.query(Student).filter(
                    Student.student_id == row["duplicate_of"]
                ).first()
            if existing is not None or row["duplicate"]:
                if existing is None:
                    # Duplicate only within this file and already handled above.
                    skipped += 1
                    continue
                if mode == "skip_duplicates":
                    skipped += 1
                    continue
                existing.father_name = data["father_name"]
                existing.class_name = data["class_name"]
                existing.section = data["section"]
                existing.guardian_phone = data["phone"]
                existing.monthly_fee = data["monthly_fee"]
                existing.discount = data["discount"]
                existing.gender = data["gender"]
                existing.date_of_birth = data["date_of_birth"]
                existing.address = data["address"]
                updated += 1
                continue
            student = Student(
                student_id=data["student_id"] or _new_student_id(db),
                first_name=data["first_name"],
                last_name=data["last_name"],
                father_name=data["father_name"],
                guardian_phone=data["phone"],
                class_name=data["class_name"],
                section=data["section"],
                admission_date=data["admission_date"],
                monthly_fee=data["monthly_fee"],
                discount=data["discount"],
                status="Active",
                gender=data["gender"],
                date_of_birth=data["date_of_birth"],
                address=data["address"],
            )
            if data["student_id"] and db.query(Student).filter(
                Student.student_id == data["student_id"]
            ).first():
                errors_out.append({
                    "row": row["row"],
                    "errors": [f"student_id '{data['student_id']}' already exists"],
                })
                continue
            db.add(student)
            db.flush()
            if curr_ay:
                db.add(StudentEnrollment(
                    student_id=student.id,
                    academic_year_id=curr_ay.id,
                    class_name=student.class_name,
                    section=student.section,
                    status="Active",
                ))
            by_identity[_identity_key(data)] = student
            created += 1
        db.commit()
    except AppException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise AppException(
            "Import failed and was rolled back — no students were changed.",
            status_code=400,
        )

    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db, user_id=user_id, username=username,
            action="STUDENTS_IMPORTED", module="STUDENTS",
            details=(f"Bulk import ({mode}): {created} created, {updated} updated, "
                     f"{skipped} duplicates skipped, {len(errors_out)} rows with errors."),
            metadata={"created": created, "updated": updated, "skipped": skipped,
                      "errors": len(errors_out), "mode": mode},
            status="SUCCESS",
        )
    except Exception:
        pass
    return {
        "created": created, "skipped": skipped, "updated": updated,
        "errors": errors_out, "total_rows": previewed["total_rows"],
    }
