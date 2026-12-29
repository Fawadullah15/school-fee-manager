"""Phase 4 stream D: Urdu (lang=ur) backend PDFs.

Covers: lang normalization (default en, invalid -> en), label
translation with values unchanged, Nastaliq shaping availability,
ID/admit card sheets, certificate PDF, custom voucher tile, and
the request schemas carrying lang. English output must stay the
old behaviour (no Urdu image labels).
"""
import io
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.services import pdf_i18n
from backend.app.services import phase6a_service as svc6


def test_normalize_lang_defaults_safely():
    assert pdf_i18n.normalize_lang("ur") == "ur"
    assert pdf_i18n.normalize_lang("UR") == "ur"
    assert pdf_i18n.normalize_lang("en") == "en"
    assert pdf_i18n.normalize_lang(None) == "en"
    assert pdf_i18n.normalize_lang("") == "en"
    assert pdf_i18n.normalize_lang("fr") == "en"
    assert pdf_i18n.normalize_lang("urdu") == "en"


def test_translate_label_keeps_values_unchanged():
    assert pdf_i18n.translate_label("Student Name", "ur") == \
        "طالب علم کا نام"
    assert pdf_i18n.translate_label("Student Name: Ali Demo", "ur") == \
        "طالب علم کا نام: Ali Demo"
    assert pdf_i18n.translate_label("TOTAL AMOUNT PAYABLE:", "ur") == \
        "کل واجب الادا رقم:"
    assert pdf_i18n.translate_label("Admit Card - First Term", "ur") == \
        "داخلہ کارڈ — First Term"
    # English and unknown/custom text pass through untouched.
    assert pdf_i18n.translate_label("Student Name: Ali", "en") == \
        "Student Name: Ali"
    assert pdf_i18n.translate_label("Bright Future School", "ur") == \
        "Bright Future School"
    assert pdf_i18n.translate_label("Student Name: Ali", "xx") == \
        "Student Name: Ali"


def test_embedded_font_text_assets_decode_to_original_ttfs():
    # Fonts ship as zlib+base64 text (no binary in the repo); the
    # decoded cache file must be byte-identical to the original TTF.
    import hashlib
    for bold, name in ((False, "NotoNastaliqUrdu-Regular.ttf"),
                       (True, "NotoNastaliqUrdu-Bold.ttf")):
        path = pdf_i18n._urdu_font_path(bold=bold)
        assert path and Path(path).exists()
        digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()
        assert digest == pdf_i18n._FONT_SHA256[name]


def test_urdu_shaping_available_and_renders():
    assert pdf_i18n.urdu_available(), \
        "Pillow/raqm + bundled Nastaliq font must shape Urdu"
    rendered = pdf_i18n.render_line_image(
        "طالب علم کا نام: Ali Demo", 11, bold=True)
    assert rendered is not None
    png, w_pt, h_pt = rendered
    assert png.startswith(b"\x89PNG")
    assert w_pt > 40 and h_pt > 20  # tall Nastaliq line box


def _demo_cards():
    return [{
        "heading": "Student Identity Card",
        "name": "Ali Demo",
        "lines": [("Class", "Grade 5 - A"), ("Father", "Ahmed Demo"),
                  ("Admission No", "ST-1001"),
                  ("Valid Until", "2027-05-31")],
        "photo_url": None, "qr_payload": "SFM|DEMO",
        "footer": "Card No: IDC-1",
    }]


def test_id_card_sheet_urdu_and_english():
    en = svc6._cards_pdf("Demo School (DEMO DATA)", _demo_cards(),
                         cols=2, rows=4, title="ID Cards", lang="en")
    ur = svc6._cards_pdf("Demo School (DEMO DATA)", _demo_cards(),
                         cols=2, rows=4, title="ID Cards", lang="ur")
    bad = svc6._cards_pdf("Demo School (DEMO DATA)", _demo_cards(),
                          cols=2, rows=4, title="ID Cards", lang="xx")
    assert en.startswith(b"%PDF") and ur.startswith(b"%PDF")
    assert bad.startswith(b"%PDF")  # invalid lang defaults safely
    # Urdu labels are shaped images; English sheet has none for labels
    # (QR is also an image, so compare sizes instead of presence).
    assert len(ur) > len(en)


def test_admit_card_sheet_html_urdu_rtl():
    cards = [{
        "heading": "Admit Card - First Term", "name": "Ali Demo",
        "lines": [("Class", "Grade 5 - A"), ("Roll No", "12")],
        "photo_url": None, "qr_payload": "",
        "footer": "Bring this card to every exam. Admission No: ST-1001",
    }]
    html_ur = svc6._cards_html("Demo School", cards, "Admit Cards", "ur")
    assert 'lang="ur"' in html_ur and 'dir="rtl"' in html_ur
    assert "داخلہ کارڈ" in html_ur and "رول نمبر: 12" in html_ur
    html_en = svc6._cards_html("Demo School", cards, "Admit Cards")
    assert 'lang="en"' in html_en and "Admit Card" in html_en


def test_certificate_pdf_urdu_labels(db):
    from backend.app.core.security import hash_pin
    from backend.app.models.phase6a import IssuedCertificate
    from backend.app.models.school import School
    from backend.app.models.student import Student
    from backend.app.models.user import User

    suffix = uuid.uuid4().hex[:8]
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()
    admin = User(name="Urdu PDF Admin", username=f"urdu_pdf_{suffix}",
                 pin_hash=hash_pin("1234"), role="Administrator",
                 is_active=True, school_id=1, is_super_admin=True)
    student = Student(
        school_id=1, student_id=f"UR-{suffix.upper()}",
        first_name="Ali", last_name="Demo", father_name="Ahmed Demo",
        guardian_phone="03000000000", class_name="Grade 5", section="A",
        admission_date="2026-04-01", monthly_fee=5500, discount=0,
        status="Active")
    db.add_all([admin, student])
    db.commit()
    db.refresh(admin)
    db.refresh(student)
    cert = IssuedCertificate(
        school_id=1, student_id=student.id, cert_type="character",
        serial_number=f"CERT-UR-{suffix.upper()}",
        title="Character Certificate",
        rendered_body="This is to certify that Ali Demo is a student.",
        issue_date="2026-12-20", status="Issued",
        signatory_name="Demo Principal", signatory_title="Principal")
    db.add(cert)
    db.commit()
    db.refresh(cert)

    pdf_en, _ = svc6.certificate_pdf(db, admin, cert.id)
    pdf_ur, _ = svc6.certificate_pdf(db, admin, cert.id, lang="ur")
    pdf_bad, _ = svc6.certificate_pdf(db, admin, cert.id, lang="zz")
    assert pdf_en.startswith(b"%PDF")
    assert pdf_ur.startswith(b"%PDF") and len(pdf_ur) > len(pdf_en)
    assert pdf_bad.startswith(b"%PDF")


def test_custom_voucher_tile_urdu():
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    from backend.app.services.custom_voucher_pdf_service import (
        CustomVoucherPDFService)

    data = {
        "school_name": "Demo School (DEMO DATA)",
        "school_address": "Demo Campus", "school_phone": "03000000000",
        "student_name": "Ali Demo", "father_name": "Ahmed Demo",
        "student_id_str": "ST-1001", "class_section": "Grade 5 - A",
        "billing_month": "December 2026", "tuition_fee": 5500,
        "concession": 0, "late_penalty": 0, "previous_dues": 5500,
        "total_payable": 11000, "due_date": "2026-12-20",
    }
    outputs = {}
    for lang in ("en", "ur", "xx"):
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        CustomVoucherPDFService.render_voucher_tile(
            c, 40, 400, 515, 360, data, {}, [],
            "STUDENT FEE VOUCHER", "Please retain for fee records.", "",
            lang=lang)
        c.showPage()
        c.save()
        outputs[lang] = buf.getvalue()
    assert outputs["en"].startswith(b"%PDF")
    assert outputs["ur"].startswith(b"%PDF")
    assert outputs["xx"].startswith(b"%PDF")
    assert len(outputs["ur"]) > len(outputs["en"])


def test_request_schemas_carry_lang_default_en():
    from backend.app.schemas.payment import BulkReceiptsRequest
    from backend.app.schemas.phase6a import IdCardBulkPrintRequest
    from backend.app.schemas.voucher import VoucherGenerateRequest
    from backend.app.schemas.voucher_template import CustomVoucherPDFRequest

    assert IdCardBulkPrintRequest().lang == "en"
    assert IdCardBulkPrintRequest(lang="ur").lang == "ur"
    assert CustomVoucherPDFRequest().lang == "en"
    assert CustomVoucherPDFRequest(lang="ur").lang == "ur"
    assert BulkReceiptsRequest().lang == "en"
    assert BulkReceiptsRequest(lang="ur").lang == "ur"
    assert VoucherGenerateRequest(student_id=1).lang == "en"
    assert VoucherGenerateRequest(student_id=1, lang="ur").lang == "ur"
    # Invalid values are accepted by the schema and normalized to
    # English by the PDF layer (never a 500, never broken Urdu).
    assert pdf_i18n.normalize_lang(
        CustomVoucherPDFRequest(lang="klingon").lang) == "en"


# ---------------------------------------------------------------------------
# Phase 4 stream E: remaining backend PDFs / print documents.
# Result card, admission letter, job letter (PDFs); payslip, timetable,
# question paper + answer key, date sheet, bank challan (print HTML).
# Each: ur accepted + RTL/Urdu labels, en default unchanged labels,
# invalid lang safely English. Names/amounts/marks never altered.
# ---------------------------------------------------------------------------

def _ensure_school1(db):
    from backend.app.models.school import School
    if not db.query(School).filter(School.id == 1).first():
        db.add(School(id=1, name="Default School", slug="default"))
        db.commit()


def _demo_student(db, suffix, class_name="Grade 5"):
    from backend.app.models.student import Student
    student = Student(
        school_id=1, student_id=f"UR-{suffix.upper()}",
        first_name="Ali", last_name="Demo", father_name="Ahmed Demo",
        guardian_phone="03000000000", class_name=class_name, section="A",
        admission_date="2026-04-01", monthly_fee=5500, discount=0,
        status="Active")
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


def test_result_card_pdf_urdu_english_invalid(db):
    from backend.app.models.attendance_exams import (
        ExamMark, ExamSubject, ExamTerm)
    from backend.app.services import attendance_exam_service as svc

    _ensure_school1(db)
    suffix = uuid.uuid4().hex[:8]
    class_name = f"Grade {suffix[:4]}"
    student = _demo_student(db, suffix, class_name)
    term = ExamTerm(school_id=1, name="First Term (DEMO DATA)")
    db.add(term)
    db.commit()
    db.refresh(term)
    subj = ExamSubject(school_id=1, exam_term_id=term.id,
                       class_name=class_name, section="A",
                       name="Mathematics", total_marks=100, pass_marks=40)
    urdu_subj = ExamSubject(school_id=1, exam_term_id=term.id,
                            class_name=class_name, section="A",
                            name="اردو", total_marks=50, pass_marks=20)
    db.add_all([subj, urdu_subj])
    db.commit()
    db.refresh(subj)
    db.refresh(urdu_subj)
    db.add_all([
        ExamMark(school_id=1, exam_subject_id=subj.id,
                 student_id=student.id, marks_obtained=85),
        ExamMark(school_id=1, exam_subject_id=urdu_subj.id,
                 student_id=student.id, marks_obtained=45)])
    db.commit()

    pdf_en, row = svc.result_card_pdf(db, term.id, student.id)
    pdf_ur, _ = svc.result_card_pdf(db, term.id, student.id, lang="ur")
    pdf_bad, _ = svc.result_card_pdf(db, term.id, student.id, lang="xx")
    assert row["obtained_marks"] == 130  # marks unchanged
    assert pdf_en.startswith(b"%PDF") and pdf_ur.startswith(b"%PDF")
    assert pdf_bad.startswith(b"%PDF")
    assert len(pdf_ur) > len(pdf_en)  # shaped Urdu label images


def test_admission_letter_pdf_urdu_english_invalid(db):
    from backend.app.models.phase7b import AdmissionApplication
    from backend.app.services import phase7b_service as svc

    _ensure_school1(db)
    suffix = uuid.uuid4().hex[:8]
    adm = AdmissionApplication(
        school_id=1, reference_code=f"ADM-UR-{suffix.upper()}",
        child_first_name="Ali", child_last_name="Demo",
        class_applying_for="Grade 5", guardian_name="Ahmed Demo",
        guardian_phone="03000000000", status="Approved")
    db.add(adm)
    db.commit()
    db.refresh(adm)

    pdf_en = svc.admission_letter_pdf(db, 1, adm.id)
    pdf_ur = svc.admission_letter_pdf(db, 1, adm.id, lang="ur")
    pdf_bad = svc.admission_letter_pdf(db, 1, adm.id, lang="zz")
    assert pdf_en.startswith(b"%PDF") and pdf_ur.startswith(b"%PDF")
    assert pdf_bad.startswith(b"%PDF")
    assert len(pdf_ur) > len(pdf_en)


def test_job_letter_pdf_urdu_english_invalid_and_authored_body(db):
    from types import SimpleNamespace
    from backend.app.api.v1.endpoints import phase8b
    from backend.app.models.phase8b import JobLetter

    _ensure_school1(db)
    user = SimpleNamespace(school_id=1)
    letter = JobLetter(
        school_id=1, employee_name="Sara Demo", designation="Teacher",
        letter_type="appointment", joining_date="2027-01-05",
        salary=60000, probation_months=3, issue_date="2026-12-28",
        reference_number="JL-DEMO-1", status="issued")
    authored = JobLetter(
        school_id=1, employee_name="Sara Demo", designation="Teacher",
        letter_type="offer", issue_date="2026-12-28",
        reference_number="JL-DEMO-2", status="issued",
        body="یہ اسکول کی اپنی لکھی ہوئی عبارت ہے۔\nCustom line stays.")
    db.add_all([letter, authored])
    db.commit()
    db.refresh(letter)
    db.refresh(authored)

    en = phase8b.job_letter_pdf(letter.id, db=db, user=user)
    ur = phase8b.job_letter_pdf(letter.id, lang="ur", db=db, user=user)
    bad = phase8b.job_letter_pdf(letter.id, lang="xx", db=db, user=user)
    assert en.body.startswith(b"%PDF") and ur.body.startswith(b"%PDF")
    assert bad.body.startswith(b"%PDF")
    assert len(ur.body) > len(en.body)
    # School-authored Urdu body shapes (image) even in English mode,
    # and is never machine-translated in Urdu mode.
    authored_en = phase8b.job_letter_pdf(authored.id, db=db, user=user)
    authored_ur = phase8b.job_letter_pdf(
        authored.id, lang="ur", db=db, user=user)
    assert authored_en.body.startswith(b"%PDF")
    assert authored_ur.body.startswith(b"%PDF")
    assert len(authored_en.body) > len(en.body)


def test_payslip_and_timetable_print_html_urdu(db):
    from backend.app.models.phase4c import (
        PayrollRun, Payslip, StaffMember, TimetableEntry)
    from backend.app.services import phase4c_service as svc

    _ensure_school1(db)
    suffix = uuid.uuid4().hex[:8]
    staff = StaffMember(school_id=1, name="Sara Demo",
                        designation="Teacher", basic_salary=60000,
                        allowances=5000, deductions=2000)
    run = PayrollRun(school_id=1,
                     payroll_year=2100 + int(suffix[:2], 16),
                     payroll_month=1 + int(suffix[2:4], 16) % 12,
                     status="Finalized", total_amount=63000)
    db.add_all([staff, run])
    db.commit()
    db.refresh(staff)
    db.refresh(run)
    slip = Payslip(school_id=1, payroll_run_id=run.id, staff_id=staff.id,
                   basic_salary=60000, allowances=5000, deductions=2000,
                   bonus=0, net_pay=63000, payment_method="Cash",
                   is_paid=True)
    entry = TimetableEntry(school_id=1, class_name=f"Grade {suffix[:4]}",
                           section="A", day_of_week="Monday",
                           period_number=1, subject="اردو",
                           teacher_name="Sara Demo")
    db.add_all([slip, entry])
    db.commit()
    db.refresh(slip)

    html_ur = svc.payslip_print_html(db, slip.id, lang="ur")
    assert 'lang="ur"' in html_ur and 'dir="rtl"' in html_ur
    assert "تنخواہ کی پرچی" in html_ur and "خالص تنخواہ" in html_ur
    assert "Rs 63,000" in html_ur and "Sara Demo" in html_ur
    html_en = svc.payslip_print_html(db, slip.id)
    assert 'lang="en"' in html_en and "Salary Payslip" in html_en
    assert "Net Pay" in html_en
    html_bad = svc.payslip_print_html(db, slip.id, lang="xx")
    assert 'lang="en"' in html_bad and "Salary Payslip" in html_bad

    tt_ur = svc.timetable_print_html(db, entry.class_name, "A", lang="ur")
    assert 'dir="rtl"' in tt_ur and "ٹائم ٹیبل" in tt_ur
    assert "پیر" in tt_ur and "اردو" in tt_ur  # authored subject kept
    tt_en = svc.timetable_print_html(db, entry.class_name, "A")
    assert "Timetable" in tt_en and "Monday" in tt_en
    tt_bad = svc.timetable_print_html(db, entry.class_name, "A", lang="xx")
    assert "Timetable" in tt_bad and 'dir="rtl"' not in tt_bad


def test_question_paper_and_answer_key_html_urdu():
    from types import SimpleNamespace
    from backend.app.api.v1.endpoints.phase7c import _paper_html

    paper = SimpleNamespace(
        title="Demo Paper (DEMO DATA)", subject="Mathematics",
        class_name="Grade 5", exam_date="2027-01-10", total_marks=50,
        duration_minutes=60, instructions="Attempt all questions.")
    questions = [{"question_text": "2 + 2 = ?", "options": ["3", "4"],
                  "marks": 5, "correct_answer": "4",
                  "explanation": "Basic addition."}]
    ur = _paper_html(paper, questions, lang="ur")
    assert 'lang="ur"' in ur and 'dir="rtl"' in ur
    assert "کل نمبر: 50" in ur and "رول نمبر" in ur
    assert "2 + 2 = ?" in ur  # authored question unchanged
    key_ur = _paper_html(paper, questions, answer_key=True, lang="ur")
    assert "جوابات کی کلید" in key_ur and "جواب" in key_ur
    en = _paper_html(paper, questions)
    assert 'lang="en"' in en and "Total marks: 50" in en
    bad = _paper_html(paper, questions, lang="xx")
    assert 'lang="en"' in bad and "Total marks: 50" in bad


def test_date_sheet_and_challan_print_html_urdu(db):
    from types import SimpleNamespace
    from backend.app.api.v1.endpoints import phase8b
    from backend.app.models.monthly_fee import MonthlyFee
    from backend.app.models.phase8b import DateSheetEntry

    _ensure_school1(db)
    suffix = uuid.uuid4().hex[:8]
    user = SimpleNamespace(school_id=1)
    exam_name = f"First Term {suffix}"
    db.add(DateSheetEntry(
        school_id=1, exam_name=exam_name, class_name="Grade 5",
        section="A", subject="Mathematics", exam_date="2027-01-11",
        start_time="09:00", end_time="11:00", room="R1", max_marks=100))
    student = _demo_student(db, suffix)
    fee = MonthlyFee(
        school_id=1, student_id=student.id, billing_year=2026,
        billing_month=12, billing_period="December 2026",
        class_name="Grade 5", due_date="2026-12-20",
        current_amount=5500, previous_arrears=5500, late_fee=0,
        total_due=11000, paid_amount=0, status="Unpaid")
    db.add(fee)
    db.commit()
    db.refresh(fee)

    ds_ur = phase8b.print_date_sheet(
        exam_name=exam_name, lang="ur", db=db, user=user).body.decode()
    assert 'lang="ur"' in ds_ur and 'dir="rtl"' in ds_ur
    assert "ڈیٹ شیٹ" in ds_ur and "زیادہ سے زیادہ نمبر" in ds_ur
    assert "Mathematics" in ds_ur and "2027-01-11" in ds_ur
    ds_en = phase8b.print_date_sheet(
        exam_name=exam_name, db=db, user=user).body.decode()
    assert "Date Sheet" in ds_en and "Max Marks" in ds_en
    ds_bad = phase8b.print_date_sheet(
        exam_name=exam_name, lang="xx", db=db, user=user).body.decode()
    assert "Date Sheet" in ds_bad and 'dir="rtl"' not in ds_bad

    ch_ur = phase8b.print_challan(
        fee.id, copies=3, lang="ur", db=db, user=user).body.decode()
    assert 'lang="ur"' in ch_ur and 'dir="rtl"' in ch_ur
    assert "فیس چالان" in ch_ur and "واجب الادا رقم" in ch_ur
    assert "11,000" in ch_ur and "Ali Demo" in ch_ur
    ch_en = phase8b.print_challan(fee.id, copies=3, db=db, user=user).body.decode()
    assert "Fee Challan" in ch_en and "Amount Payable" in ch_en
    ch_bad = phase8b.print_challan(
        fee.id, copies=3, lang="xx", db=db, user=user).body.decode()
    assert "Fee Challan" in ch_bad and 'dir="rtl"' not in ch_bad
