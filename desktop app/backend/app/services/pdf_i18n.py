"""Urdu (RTL) support for backend-generated PDFs.

Why images: the installed stack has reportlab + Pillow but no
arabic_reshaper / python-bidi, and reportlab's TTFont does not shape
Arabic script (letters would render disconnected and reversed).
Pillow built with libraqm (``features.check('raqm')``) shapes and
bidi-orders Nastaliq correctly, so an Urdu label is rendered to a
transparent PNG with the self-hosted Noto Nastaliq Urdu font and
placed into the PDF as an image. Latin runs inside the same line
(names, amounts, dates, codes) are composited with reportlab's
bundled Bitstream Vera TTF, because the Nastaliq subset font has no
Latin glyphs. Amounts/dates/names themselves are never altered.

If Pillow/raqm or the font is unavailable, ``draw_text`` falls back
to plain reportlab text (English labels still print; Urdu would not
shape) rather than failing the PDF.

Language contract: ``lang="en"`` (default) is byte-for-byte the old
behaviour; ``lang="ur"`` translates known labels; anything else
normalizes safely to English.
"""
import base64
import hashlib
import io
import os
import re
import sys
import tempfile
import zlib
from pathlib import Path

_ARABIC = r"؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿"
_ARABIC_RE = re.compile(f"[{_ARABIC}]")
# Arabic runs (internal spaces included) vs Latin runs (internal
# spaces included, so "Ali Demo" / "Rs. 11,000" keep word order).
_SEGMENT_RE = re.compile(
    f"[{_ARABIC}]+(?:[ \\u200c]+[{_ARABIC}]+)*"
    f"|[^\\s{_ARABIC}]+(?: +[^\\s{_ARABIC}]+)*| +")

# English PDF label -> Urdu. Keys are matched exactly, then with a
# trailing colon, then as a "Label: value" prefix (value unchanged).
LABELS_UR = {
    # Certificates / cards
    "Character Certificate": "کردار کا سرٹیفکیٹ",
    "Bonafide Certificate": "بونافائیڈ سرٹیفکیٹ",
    "School Leaving Certificate": "اسکول چھوڑنے کا سرٹیفکیٹ",
    "Certificate of Merit": "اعزازی سرٹیفکیٹ",
    "Certificate": "سرٹیفکیٹ",
    "ID": "نمبر",
    "Tel": "فون",
    "Fee Concession": "فیس میں رعایت",
    "Late Payment Surcharge": "تاخیر سے ادائیگی کا اضافی چارج",
    "Previous Arrears / Dues": "گزشتہ بقایاجات",
    "Monthly Tuition Fee": "ماہانہ ٹیوشن فیس",
    "STUDENT FEE VOUCHER": "طالب علم فیس واؤچر",
    "Serial No": "سیریل نمبر",
    "Date of issue": "تاریخِ اجراء",
    "Principal": "پرنسپل",
    "REVOKED": "منسوخ شدہ",
    "Student Identity Card": "طالب علم شناختی کارڈ",
    "Staff Identity Card": "عملہ شناختی کارڈ",
    "Identity Card": "شناختی کارڈ",
    "Admit Card": "داخلہ کارڈ",
    "Class": "جماعت",
    "Father": "والد کا نام",
    "Admission No": "داخلہ نمبر",
    "Designation": "عہدہ",
    "Staff ID": "عملہ نمبر",
    "Blood Group": "بلڈ گروپ",
    "Contact": "رابطہ نمبر",
    "Valid Until": "میعاد تک",
    "Card No": "کارڈ نمبر",
    "Roll No": "رول نمبر",
    "Room": "کمرہ",
    "Seat": "نشست نمبر",
    "Exam Dates": "امتحان کی تاریخیں",
    "Subjects": "مضامین",
    "Bring this card to every exam": "یہ کارڈ ہر امتحان میں ساتھ لائیں",
    "ID Cards": "شناختی کارڈز",
    "Admit Cards": "داخلہ کارڈز",
    # Voucher / receipt
    "STUDENT FEE VOUCHER": "طالب علم فیس واؤچر",
    "Fee Voucher": "فیس واؤچر",
    "PAYMENT RECEIPT": "ادائیگی کی رسید",
    "Payment Receipt": "ادائیگی کی رسید",
    "Receipt": "رسید",
    "VOUCHER NO": "واؤچر نمبر",
    "Voucher No": "واؤچر نمبر",
    "Receipt #": "رسید نمبر",
    "DATE ISSUED": "تاریخِ اجراء",
    "Date Issued": "تاریخِ اجراء",
    "Date": "تاریخ",
    "BILLING PERIOD": "فیس کی مدت",
    "Billing Period": "فیس کی مدت",
    "Fee Period": "فیس کی مدت",
    "GUARDIAN CONTACT": "سرپرست کا رابطہ",
    "STUDENT NAME": "طالب علم کا نام",
    "Student Name": "طالب علم کا نام",
    "Student": "طالب علم",
    "ADMISSION ID": "داخلہ نمبر",
    "Admission ID": "داخلہ نمبر",
    "Roll / ID": "رول / نمبر",
    "FATHER / GUARDIAN": "والد / سرپرست",
    "Father / Guardian": "والد / سرپرست",
    "Father's Name": "والد کا نام",
    "CLASS / GRADE": "جماعت",
    "Class / Grade": "جماعت",
    "DESCRIPTION": "تفصیل",
    "Description": "تفصیل",
    "AMOUNT DUE": "واجب الادا رقم",
    "Amount Due": "واجب الادا رقم",
    "Amount": "رقم",
    "Monthly Fee": "ماہانہ فیس",
    "Tuition Fee": "ٹیوشن فیس",
    "Fee Head": "فیس کی مد",
    "Discount": "رعایت",
    "Concession": "رعایت",
    "Late Penalty": "تاخیر کا جرمانہ",
    "Late Fee": "تاخیر کی فیس",
    "Waived": "معاف شدہ",
    "Overdue Surcharge": "تاخیر کا اضافی چارج",
    "Previous Due": "گزشتہ بقایا",
    "Prior Unpaid Arrears": "گزشتہ غیر ادا شدہ بقایاجات",
    "Prior Arrears": "گزشتہ بقایاجات",
    "Previous Arrears": "گزشتہ بقایاجات",
    "Total Payable": "کل واجب الادا",
    "Total Net Payable": "کل خالص واجب الادا",
    "TOTAL AMOUNT PAYABLE": "کل واجب الادا رقم",
    "Total Amount Paid": "کل ادا شدہ رقم",
    "Amount Paid": "ادا شدہ رقم",
    "NET OUTSTANDING BALANCE": "خالص بقایا بیلنس",
    "PAYABLE": "واجب الادا",
    "Due": "آخری تاریخ",
    "Due Date": "آخری تاریخ",
    "Accounts Officer / Cashier": "اکاؤنٹس افسر / کیشیئر",
    "Parent / Depositor Signature": "والدین / جمع کنندہ کے دستخط",
    "Cashier Signature": "کیشیئر کے دستخط",
    "Parent Signature": "والدین کے دستخط",
    "Authorized Signature": "مجاز دستخط",
    "Accounts Department": "اکاؤنٹس شعبہ",
    "FEE PARTICULARS": "فیس کی تفصیلات",
    "AMOUNT (PKR)": "رقم (روپے)",
    "STUDENT INFORMATION": "طالب علم کی معلومات",
    "Student Information": "طالب علم کی معلومات",
    "PAYMENT DETAILS": "ادائیگی کی تفصیلات",
    "Payment Details": "ادائیگی کی تفصیلات",
    "Payment Particulars": "ادائیگی کی تفصیلات",
    "Payment Mode": "ادائیگی کا طریقہ",
    "Ref / Slip #": "حوالہ / پرچی نمبر",
    "Reference / Slip #": "حوالہ / پرچی نمبر",
    "Current Fee": "موجودہ فیس",
    "Total Due": "کل واجب الادا",
    "Remaining Bal": "باقی بیلنس",
    "Remaining Balance": "باقی بیلنس",
    "Voucher Balance": "واؤچر بیلنس",
    "PREVIOUS BALANCE": "گزشتہ بیلنس",
    "Previous Balance": "گزشتہ بیلنس",
    "TOTAL AMOUNT RECEIVED": "کل وصول شدہ رقم",
    "REMAINING BALANCE": "باقی بیلنس",
    "Phone": "فون",
    "Email": "ای میل",
    "Web": "ویب",
    "Notice": "نوٹس",
    "Verified & Committed": "تصدیق شدہ اور محفوظ",
    "Cash": "نقد",
    "Bank": "بینک",
    "Transport / Lab": "ٹرانسپورٹ / لیب",
    "Transport Fee": "ٹرانسپورٹ فیس",
    "Admission Fee": "داخلہ فیس",
    "Exam Fee": "امتحانی فیس",
    "Annual Charges": "سالانہ چارجز",
    "Security Deposit": "ضمانتی رقم",
    "Miscellaneous": "متفرق",
    "Other": "دیگر",
    "Total": "کل",
    "Balance": "بیلنس",
    "Paid": "ادا شدہ",
    "Unpaid": "غیر ادا شدہ",
    "Section": "سیکشن",
    "Sec": "سیکشن",
    "Roll": "رول نمبر",
    "Time": "وقت",
    "Please retain for fee records": "براہ کرم فیس ریکارڈ کے لیے سنبھال کر رکھیں",
    "Name": "نام",
    "School Copy": "اسکول کاپی",
    "Student Copy": "طالب علم کاپی",
    "Bank Copy": "بینک کاپی",
    "Office Copy": "دفتر کاپی",
    "Parent Copy": "والدین کاپی",
    # Result card
    "Result Card": "نتیجہ کارڈ",
    "Subject": "مضمون",
    "Obtained": "حاصل کردہ نمبر",
    "Grade": "گریڈ",
    "Result": "نتیجہ",
    "Pass": "پاس",
    "Fail": "فیل",
    "Absent": "غیر حاضر",
    "Percentage": "فیصد",
    "Class Position": "جماعت میں پوزیشن",
    "Total Marks": "کل نمبر",
    "Total marks": "کل نمبر",
    "Pass Marks": "پاس نمبر",
    "Max Marks": "زیادہ سے زیادہ نمبر",
    # Admission / job letters
    "Admission Offer Letter": "داخلہ پیشکش خط",
    "Reference": "حوالہ",
    "Ref": "حوالہ",
    "Appointment Letter": "تقرری کا خط",
    "Offer Letter": "پیشکش کا خط",
    "Experience Certificate": "تجربہ سرٹیفکیٹ",
    "Confirmation Letter": "تصدیقی خط",
    "Principal / Authorised Signature": "پرنسپل / مجاز دستخط",
    # Payslip / timetable
    "Salary Payslip": "تنخواہ کی پرچی",
    "Payslip": "تنخواہ پرچی",
    "Basic Salary": "بنیادی تنخواہ",
    "Allowances": "الاؤنسز",
    "Bonus": "بونس",
    "Deductions": "کٹوتیاں",
    "Net Pay": "خالص تنخواہ",
    "Payment method": "ادائیگی کا طریقہ",
    "Timetable": "ٹائم ٹیبل",
    "Period": "پیریڈ",
    "Monday": "پیر",
    "Tuesday": "منگل",
    "Wednesday": "بدھ",
    "Thursday": "جمعرات",
    "Friday": "جمعہ",
    "Saturday": "ہفتہ",
    "Sunday": "اتوار",
    # Question paper / answer key / date sheet
    "ANSWER KEY": "جوابات کی کلید",
    "Answer Key": "جوابات کی کلید",
    "Answer": "جواب",
    "minutes": "منٹ",
    "Print / Save as PDF": "پرنٹ / PDF محفوظ کریں",
    "Print": "پرنٹ کریں",
    "Exam Date Sheet": "امتحان کی ڈیٹ شیٹ",
    "Date Sheet": "ڈیٹ شیٹ",
    "No entries yet": "ابھی کوئی اندراج نہیں",
    "Students must reach 15 minutes before the paper. "
    "Bring your roll number slip":
        "طلبہ کو پرچے سے 15 منٹ پہلے پہنچنا چاہیے۔ "
        "اپنا رول نمبر سلپ ساتھ لائیں",
    # Bank challan
    "Fee Challan": "فیس چالان",
    "Challan No": "چالان نمبر",
    "Month": "مہینہ",
    "Amount (Rs)": "رقم (روپے)",
    "Already Paid": "پہلے سے ادا شدہ",
    "Amount Payable": "واجب الادا رقم",
    "In words": "الفاظ میں",
    "Deposit in": "جمع کرائیں",
    "Account Title": "اکاؤنٹ کا عنوان",
    "Account No": "اکاؤنٹ نمبر",
    "IBAN": "آئی بی اے این",
    "Previous arrears": "گزشتہ بقایاجات",
    "Late fee": "تاخیر کی فیس",
    "Depositor Signature": "جمع کنندہ کے دستخط",
    "Bank Stamp": "بینک کی مہر",
    "Bank details not configured yet - pay at the school office":
        "بینک کی تفصیلات ابھی درج نہیں ہیں - اسکول دفتر میں ادائیگی کریں",
}


def normalize_lang(lang):
    """'ur' stays Urdu; everything else (incl. invalid) is English."""
    return "ur" if str(lang or "").strip().lower() == "ur" else "en"


def has_arabic(text):
    return bool(text) and bool(_ARABIC_RE.search(str(text)))


def translate_label(text, lang="en"):
    """Translate a known English PDF label; values stay unchanged.

    Handles exact labels, ``Label:`` and ``Label: value`` forms, and
    ``Label - value`` headings (admit card term name). Unknown text
    (school names, custom template wording, fee head names entered
    by the school) passes through unchanged.
    """
    if normalize_lang(lang) != "ur" or not isinstance(text, str):
        return text
    stripped = text.strip()
    if stripped.startswith("(") and stripped.endswith(")"):
        inner = translate_label(stripped[1:-1], lang)
        if inner != stripped[1:-1]:
            return f"({inner})"
    if stripped in LABELS_UR:
        return LABELS_UR[stripped]
    if stripped.endswith(":") and stripped[:-1].strip() in LABELS_UR:
        return LABELS_UR[stripped[:-1].strip()] + ":"
    if " • " in stripped:
        return " • ".join(translate_label(part, lang)
                           for part in stripped.split(" • "))
    for sep in (": ", " - "):
        if sep in stripped:
            head, _, tail = stripped.partition(sep)
            if head.strip() in LABELS_UR:
                joiner = ": " if sep == ": " else " — "
                return LABELS_UR[head.strip()] + joiner + tail
    if stripped.endswith(".") and stripped[:-1] in LABELS_UR:
        return LABELS_UR[stripped[:-1]] + "۔"
    # "Bring this card to every exam. Admission No: X" (admit footer)
    if ". " in stripped:
        head, _, tail = stripped.partition(". ")
        if head in LABELS_UR:
            return LABELS_UR[head] + "۔ " + translate_label(tail, lang)
    return text


def _font_dirs():
    here = Path(__file__).resolve()
    dirs = []
    env = os.environ.get("SFM_URDU_FONT_DIR")
    if env:
        dirs.append(Path(env))
    dirs.append(here.parent.parent / "assets" / "fonts")
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        dirs.append(Path(meipass) / "app" / "assets" / "fonts")
        dirs.append(Path(meipass) / "assets" / "fonts")
    return dirs


# The Nastaliq TTFs ship as zlib-compressed base64 TEXT assets
# (assets/fonts/<name>.zlib.b64) so the whole repository stays
# UTF-8 text for the snapshot push; binary files cannot ship that
# way. On first use the asset is decoded to a cache file and its
# sha256 must match the original TTF exactly, or it is not used.
# Fully offline and deterministic: no download, ever. See
# assets/fonts/README.md for provenance and regeneration.
_FONT_SHA256 = {
    "NotoNastaliqUrdu-Regular.ttf":
        "fe24c4a05b19482beac11e4b90a0f6754214f1cb5e925cf9e86b48283ac37522",
    "NotoNastaliqUrdu-Bold.ttf":
        "6b81290dc928bac40fa4b71370f4ef260ad8c33d17be38eab05376490077ebc4",
}
_font_path_cache = {}


def _sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _embedded_font_path(name):
    """Decode the embedded text asset to a verified cache file."""
    expected = _FONT_SHA256[name]
    cache_root = os.environ.get("SFM_FONT_CACHE_DIR") or \
        tempfile.gettempdir()
    cache_dir = (Path(cache_root) / "school-fee-manager-fonts"
                 / expected[:16])
    cached = cache_dir / name
    try:
        if cached.exists() and _sha256_file(cached) == expected:
            return str(cached)
    except OSError:
        pass
    raw = None
    for d in _font_dirs():
        asset = d / (name + ".zlib.b64")
        if asset.exists():
            try:
                raw = zlib.decompress(base64.b64decode(
                    asset.read_text(encoding="ascii")))
            except Exception:
                raw = None
            break
    if raw is None or hashlib.sha256(raw).hexdigest() != expected:
        return None
    try:
        cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = cache_dir / (name + ".tmp-%d" % os.getpid())
        tmp.write_bytes(raw)
        os.replace(tmp, cached)  # atomic; safe under concurrency
    except OSError:
        return None
    return str(cached)


def _urdu_font_path(bold=False):
    name = ("NotoNastaliqUrdu-Bold.ttf" if bold
            else "NotoNastaliqUrdu-Regular.ttf")
    if name in _font_path_cache:
        return _font_path_cache[name]
    path = None
    # A real TTF placed/bundled next to the app still wins (desktop
    # installer, SFM_URDU_FONT_DIR override); otherwise decode the
    # embedded text asset.
    for d in _font_dirs():
        p = d / name
        if p.exists():
            path = str(p)
            break
    if path is None:
        path = _embedded_font_path(name)
    if path is not None:
        _font_path_cache[name] = path
    return path


def _latin_font_path(bold=False):
    try:
        import reportlab
        base = Path(reportlab.__file__).resolve().parent / "fonts"
        p = base / ("VeraBd.ttf" if bold else "Vera.ttf")
        if p.exists():
            return str(p)
    except Exception:
        pass
    return None


def urdu_available():
    """True when Urdu can be shaped correctly (raqm + font present)."""
    try:
        from PIL import features
        return bool(features.check("raqm")) and bool(_urdu_font_path())
    except Exception:
        return False


_SCALE = 4  # render at 4x for crisp print


def render_line_image(text, font_size_pt, bold=False, color="#000000"):
    """Render one (possibly mixed Urdu/Latin) line to a PNG.

    Returns (png_bytes, width_pt, height_pt) or None when shaping
    is unavailable. Segments are laid out right-to-left: the first
    logical segment is rightmost, Latin runs keep their order.
    """
    text = str(text or "")
    if not text.strip():
        return None
    urdu_path = _urdu_font_path(bold)
    if not urdu_path:
        return None
    try:
        from PIL import Image, ImageDraw, ImageFont, features
        if not features.check("raqm"):
            return None
    except Exception:
        return None
    px = max(8, int(round(font_size_pt * _SCALE)))
    urdu_font = ImageFont.truetype(urdu_path, px)
    latin_path = _latin_font_path(bold)
    latin_font = (ImageFont.truetype(latin_path, int(px * 0.92))
                  if latin_path else urdu_font)
    probe = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    segments = []  # (text, is_arabic, width_px)
    raw_segments = [m.group(0) for m in _SEGMENT_RE.finditer(text)]
    # A Latin run starting with punctuation (": Ali Demo") must keep
    # the colon next to the Urdu label, not at the far left: split
    # leading punctuation+space into its own neutral segment.
    split_segments = []
    for seg in raw_segments:
        m = re.match(r"^([:\-—–•·|/()#]+\s*)(.+)$", seg, re.S)
        if m and not _ARABIC_RE.search(seg):
            split_segments.extend([m.group(1), m.group(2)])
        else:
            split_segments.append(seg)
    for seg in split_segments:
        if not seg:
            continue
        is_ar = bool(_ARABIC_RE.search(seg))
        font = urdu_font if is_ar else latin_font
        kwargs = {"direction": "rtl", "language": "ur"} if is_ar else {}
        w = probe.textlength(seg, font=font, **kwargs)
        segments.append((seg, is_ar, w))
    if not segments:
        return None
    width_px = int(sum(w for _, _, w in segments)) + 2 * _SCALE
    # Nastaliq needs a tall box: ~1.55em above and ~1.05em below
    # the baseline at these sizes, or ascenders/descenders clip.
    height_px = int(px * 2.6)
    baseline = int(px * 1.55)
    img = Image.new("RGBA", (max(1, width_px), height_px), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # Right-to-left: walk logical segments from the right edge.
    cursor = width_px - _SCALE
    for seg, is_ar, w in segments:
        font = urdu_font if is_ar else latin_font
        if is_ar:
            draw.text((cursor, baseline), seg, font=font, fill=color,
                      anchor="rs", direction="rtl", language="ur")
        else:
            draw.text((cursor - w, baseline), seg, font=font,
                      fill=color, anchor="ls")
        cursor -= w
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue(), width_px / _SCALE, height_px / _SCALE


def text_width_pt(text, font_name, font_size_pt, bold=False):
    """Width of a line in points (Urdu image width or reportlab)."""
    if has_arabic(text):
        rendered = render_line_image(text, font_size_pt, bold=bold)
        if rendered:
            return rendered[1]
    from reportlab.pdfbase.pdfmetrics import stringWidth
    return stringWidth(str(text or ""), font_name, font_size_pt)


def draw_text(canvas, text, x, y_baseline, font_name="Helvetica",
              font_size=9, align="left", bold=False, color=None):
    """Draw one line at a baseline; Urdu via shaped image, else text.

    ``align`` is left/right/center relative to ``x``. Returns the
    width drawn in points.
    """
    text = str(text or "")
    if has_arabic(text):
        hex_color = "#000000"
        if color is not None:
            try:
                hex_color = color.hexval() if hasattr(color, "hexval") \
                    else str(color)
                if hex_color.startswith("0x"):
                    hex_color = "#" + hex_color[2:].zfill(6)
            except Exception:
                hex_color = "#000000"
        rendered = render_line_image(text, font_size, bold=bold,
                                     color=hex_color)
        if rendered:
            png, w_pt, h_pt = rendered
            from reportlab.lib.utils import ImageReader
            if align == "right":
                img_x = x - w_pt
            elif align == "center":
                img_x = x - w_pt / 2
            else:
                img_x = x
            # Image baseline sits 1.55em from its top.
            img_y = y_baseline - (h_pt - font_size * 1.55)
            canvas.drawImage(ImageReader(io.BytesIO(png)), img_x, img_y,
                             width=w_pt, height=h_pt, mask="auto")
            return w_pt
    canvas.setFont(font_name, font_size)
    if align == "right":
        canvas.drawRightString(x, y_baseline, text)
    elif align == "center":
        canvas.drawCentredString(x, y_baseline, text)
    else:
        canvas.drawString(x, y_baseline, text)
    from reportlab.pdfbase.pdfmetrics import stringWidth
    return stringWidth(text, font_name, font_size)


URDU_HTML_FONT = ("'Noto Nastaliq Urdu','Noto Naskh Arabic',"
                  "'Traditional Arabic',serif")


def html_attrs(lang="en"):
    """<html> attributes for print pages: Urdu is RTL, else English."""
    return 'lang="ur" dir="rtl"' if normalize_lang(lang) == "ur" \
        else 'lang="en"'


def html_font_family(lang="en", base="Arial,sans-serif"):
    """Font stack for print HTML (browser shapes Nastaliq natively)."""
    return f"{URDU_HTML_FONT},{base}" if normalize_lang(lang) == "ur" \
        else base


def paragraph(text, style, lang="en", align=None, bold=None,
              max_width=470):
    """Platypus flowable for a label line.

    English (or untranslatable) text is a normal Paragraph. Urdu
    text becomes a shaped image flowable sized from the style's
    fontSize, aligned per ``align``/style alignment (RTL default
    right). Multi-line Urdu wraps by measured width into stacked
    images. Urdu-authored text (school name, custom body) shapes
    correctly even in English mode; English labels are unchanged.
    """
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
    from reportlab.platypus import Image as RLImage, Paragraph, Table, TableStyle

    translated = translate_label(str(text or ""), lang)
    if not has_arabic(translated):
        return Paragraph(translated, style)
    # Strip simple reportlab markup (<b> etc.) for image rendering.
    plain = re.sub(r"</?[a-zA-Z][^>]*>", "", translated)
    plain = plain.replace("&amp;", "&").replace("&lt;", "<") \
        .replace("&gt;", ">")
    is_bold = bold if bold is not None else (
        "Bold" in (getattr(style, "fontName", "") or ""))
    color = getattr(style, "textColor", None)
    hex_color = "#000000"
    if color is not None:
        try:
            hex_color = "#" + format(color.hexval() & 0xFFFFFF, "06x")
        except Exception:
            pass
    font_size = getattr(style, "fontSize", 10) or 10
    # Wrap long Urdu lines (letter/certificate body) by measured
    # width so the shaped image never overflows the page frame.
    font_name = getattr(style, "fontName", "Helvetica") or "Helvetica"
    lines = []
    for raw in plain.split("\n"):
        cur = ""
        for word in raw.split():
            candidate = f"{cur} {word}".strip()
            if cur and text_width_pt(candidate, font_name, font_size,
                                     bold=is_bold) > max_width:
                lines.append(cur)
                cur = word
            else:
                cur = candidate
        if cur:
            lines.append(cur)
    images = []
    for line in lines or [plain]:
        rendered = render_line_image(line, font_size, bold=is_bold,
                                     color=hex_color)
        if not rendered:
            return Paragraph(translated, style)
        png, w_pt, h_pt = rendered
        if w_pt > max_width:  # one very long word/name: scale to fit
            h_pt *= max_width / w_pt
            w_pt = max_width
        images.append(RLImage(io.BytesIO(png), width=w_pt, height=h_pt))
    style_align = getattr(style, "alignment", None)
    if align is not None:
        alignment = align
    elif style_align == TA_CENTER:
        alignment = TA_CENTER
    elif normalize_lang(lang) == "ur":
        alignment = TA_RIGHT  # RTL body/labels start from the right
    elif style_align in (TA_LEFT, TA_RIGHT):
        alignment = style_align
    else:
        alignment = TA_LEFT
    if alignment == TA_LEFT:
        halign = "LEFT"
    elif alignment == TA_CENTER:
        halign = "CENTER"
    else:
        halign = "RIGHT"
    if len(images) == 1:
        images[0].hAlign = halign
        return images[0]
    table = Table([[img] for img in images],
                  colWidths=[max(img.drawWidth for img in images)])
    table.setStyle(TableStyle([
        ("ALIGN", (0, 0), (-1, -1), halign),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    table.hAlign = halign
    return table
