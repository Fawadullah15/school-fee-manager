"""
Eden School System - Comprehensive Database Seeder & Fee Voucher Template Builder
================================================================================
Generates:
1. Eden School System profile & settings
2. Reusable Fee Voucher Template (exact layout matching Eden School System voucher)
3. 13 Classes & 39 Sections (Play Group to 10th, Sections A, B, C)
4. Class-wise Fee Structures & Fee Heads (Tuition, Security Fee, Late Fee, New Charges)
5. Academic Year (2026-27)
6. Exactly 500 realistic dummy students distributed across all classes/sections
7. Student enrollments for 2026-27
8. 4 Months of realistic fee records (May, June, July, August 2026) with diverse scenarios:
   - Fully paid (Up to date)
   - Unpaid current month
   - Arrears + Current month (including exact match for reference voucher: Muhammad Jasim 1st08)
   - Accrued late fee
   - New charges / Security fees
   - Partially paid
   - Chronic multi-month arrears
9. Itemized monthly fee items (Tuition, Security Fee, Late Fee, New Charges)
10. Valid payments, payment allocations, and receipt sequences
"""

import os
import sys
import json
import random
import sqlite3
from datetime import datetime, date, timedelta, timezone
from pathlib import Path

# Seed random for reproducible yet realistic data
random.seed(42)

CLASSES = [
    ("Play Group", 1, 2500.0),
    ("Nursery", 2, 2800.0),
    ("KG", 3, 3000.0),
    ("1st", 4, 3750.0),
    ("2nd", 5, 3800.0),
    ("3rd", 6, 3900.0),
    ("4th", 7, 4000.0),
    ("5th", 8, 4200.0),
    ("6th", 9, 4500.0),
    ("7th", 10, 4800.0),
    ("8th", 11, 5000.0),
    ("9th", 12, 5500.0),
    ("10th", 13, 6000.0),
]

SECTIONS = ["A", "B", "C"]

FIRST_NAMES_MALE = [
    "Muhammad", "Ahmed", "Ali", "Jasim", "Hamza", "Abdullah", "Bilal", "Usman",
    "Umar", "Hassan", "Hussain", "Ibrahim", "Saad", "Rayan", "Zain", "Haris",
    "Shahmeer", "Arham", "Daniyal", "Faizan", "Taimoor", "Subhan", "Mustafa",
    "Ayan", "Huzaifa", "Farhan", "Zohaib", "Talha", "Waleed", "Shoaib", "Rohail",
    "Owais", "Shahzaib", "Adeel", "Sameer", "Adan", "Moeez", "Hasnain", "Rehan"
]

FIRST_NAMES_FEMALE = [
    "Fatima", "Ayesha", "Zainab", "Maryam", "Khadija", "Noor", "Hania", "Manahil",
    "Dua", "Anaya", "Eshal", "Zunaira", "Hoorain", "Maham", "Syeda", "Sara",
    "Amna", "Minahil", "Rida", "Bareera", "Iqra", "Kinza", "Laiba", "Mehak",
    "Nimra", "Sadia", "Tahira", "Uzma", "Warda", "Yumna", "Zoya", "Alishba"
]

LAST_NAMES = [
    "Khan", "Ali", "Ahmed", "Hussain", "Shah", "Tariq", "Mehmood", "Iqbal",
    "Rehman", "Nawaz", "Akhtar", "Zia", "Saeed", "Afzal", "Rashid", "Farooq",
    "Jamil", "Malik", "Yousaf", "Anwar", "Bibi", "Gul", "Jan", "Shinwari", "Khattak"
]

FATHER_NAMES = [
    "Shahid Ali", "Muhammad Tariq", "Tariq Mehmood", "Asif Khan", "Khalid Nawaz",
    "Rashid Minhas", "Zahid Hussain", "Farooq Ahmed", "Naveed Akhtar", "Imran Shah",
    "Junaid Khan", "Sohail Anjum", "Waqas Ali", "Sajid Mehmood", "Kamran Yousaf",
    "Nasir Iqbal", "Amjad Ali", "Liaquat Khan", "Shaukat Hayat", "Pervez Akhtar",
    "Inamullah Khan", "Fakhar Zaman", "Irfan Ullah", "Gulzar Ahmed", "Habib Ur Rehman",
    "Matiullah Khan", "Qaiser Mehmood", "Sher Zaman", "Zafar Iqbal", "Mushtaq Ahmed"
]

ADDRESSES = [
    "Haithan, Mardan", "Baghdada, Mardan", "Par Hoti, Mardan", "Sheikh Maltoon Town, Sector B, Mardan",
    "Cantt Area, Mardan", "Toru Road, Mardan", "Gujjar Garhi, Mardan", "Takht Bhai Road, Mardan",
    "Nowshera Road, Mardan", "Sugar Mills Colony, Mardan", "Dost Muhammad Colony, Mardan",
    "Chamtar, Mardan", "Katlang Road, Mardan", "Labor Colony, Mardan", "Rustam Chowk, Mardan",
    "Bicket Ganj, Mardan", "Mayar, Mardan", "Gari Kapoora, Mardan", "Sowari Road, Mardan"
]

def generate_pakistani_phone() -> str:
    prefixes = ["0347", "0300", "0312", "0333", "0345", "0346", "0321", "0302", "0334", "0348"]
    pfx = random.choice(prefixes)
    rest = f"{random.randint(1000000, 9999999):07d}"
    return f"{pfx}{rest}"


def build_eden_voucher_template_data() -> dict:
    """Builds the complete dictionary representation of the Eden School System voucher template."""
    styling_config = {
        "primary_color": "#0F5132",
        "secondary_color": "#E8F5E9",
        "accent_color": "#15803D",
        "text_color": "#0F172A",
        "border_color": "#0F5132",
        "border_style": "solid",
        "border_width_pt": 1.0,
        "font_family": "Helvetica",
        "font_size_base": 9.0,
        "title_font_size": 18.0,
        "header_font_size": 12.0,
        "table_font_size": 9.0,
        "show_student_box": True,
        "show_signature_section": False,
        "show_footer_notice": True,
        "school_branding": {
            "school_name": "Eden School System",
            "campus_name": "Haithan Campus, Mardan",
            "logo_text": "EDEN SCHOOL SYSTEM",
            "theme": "forest_green",
        },
        "canvas_elements": [
            {
                "id": "el_school_logo",
                "element_type": "school_logo",
                "label": "Eden School Logo",
                "category": "school",
                "x": 12.0,
                "y": 10.0,
                "width": 38.0,
                "height": 30.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 1,
            },
            {
                "id": "el_school_name",
                "element_type": "school_name",
                "label": "Eden School System",
                "category": "school",
                "x": 55.0,
                "y": 14.0,
                "width": 125.0,
                "height": 12.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 2,
                "style": {
                    "font_size_pt": 20.0,
                    "font_weight": "bold",
                    "color": "#0F5132",
                    "text_align": "left",
                    "is_underline": True,
                    "custom_content": "Eden School System",
                },
            },
            {
                "id": "el_campus_name",
                "element_type": "school_address",
                "label": "Campus Name",
                "category": "school",
                "x": 55.0,
                "y": 28.0,
                "width": 125.0,
                "height": 8.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 3,
                "style": {
                    "font_size_pt": 11.0,
                    "font_weight": "normal",
                    "is_italic": True,
                    "color": "#0F5132",
                    "text_align": "left",
                    "custom_content": "(Haithan Campus, Mardan)",
                },
            },
            {
                "id": "el_student_info_box",
                "element_type": "student_box",
                "label": "Student Information Card",
                "category": "student",
                "x": 10.0,
                "y": 48.0,
                "width": 170.0,
                "height": 34.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 4,
                "style": {
                    "border_mode": "full",
                    "border_style": "solid",
                    "border_width_pt": 1.2,
                    "border_color": "#0F5132",
                    "border_radius_mm": 3.0,
                    "background_color": "#FFFFFF",
                    "padding_top_mm": 3.0,
                    "padding_left_mm": 4.0,
                },
            },
            {
                "id": "el_fee_breakdown_table",
                "element_type": "fee_table",
                "label": "Fee Breakdown Table",
                "category": "fee",
                "x": 10.0,
                "y": 88.0,
                "width": 170.0,
                "height": 52.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 5,
                "style": {
                    "border_mode": "full",
                    "border_style": "solid",
                    "border_width_pt": 1.2,
                    "border_color": "#0F5132",
                    "header_background_color": "#0F5132",
                    "header_text_color": "#FFFFFF",
                    "header_font_weight": "bold",
                    "cell_padding_mm": 2.0,
                },
            },
            {
                "id": "el_summary_box",
                "element_type": "summary_box",
                "label": "Fee Summary Card",
                "category": "fee",
                "x": 10.0,
                "y": 146.0,
                "width": 170.0,
                "height": 38.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 6,
                "style": {
                    "border_mode": "full",
                    "border_style": "solid",
                    "border_width_pt": 1.2,
                    "border_color": "#0F5132",
                    "border_radius_mm": 3.0,
                    "background_color": "#FFFFFF",
                },
            },
            {
                "id": "el_note_box",
                "element_type": "note_box",
                "label": "Late Fee Note Box",
                "category": "other",
                "x": 10.0,
                "y": 190.0,
                "width": 170.0,
                "height": 22.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 7,
                "style": {
                    "border_mode": "full",
                    "border_style": "solid",
                    "border_width_pt": 1.0,
                    "border_color": "#0F5132",
                    "border_radius_mm": 3.0,
                    "background_color": "#F8FAFC",
                    "note_title": "Note :",
                    "note_text": "Fine of Rs. 200 will be charged after 10th of the running month.",
                },
            },
            {
                "id": "el_provider_footer",
                "element_type": "provider_footer",
                "label": "Software Provider Footer",
                "category": "other",
                "x": 10.0,
                "y": 260.0,
                "width": 170.0,
                "height": 8.0,
                "is_visible": True,
                "is_locked": False,
                "z_index": 8,
                "style": {
                    "font_size_pt": 8.0,
                    "color": "#334155",
                    "text_align": "center",
                    "prefix_label": "Software by:",
                    "provider_info": "ITechnologies Pakistan - 0346-9012676",
                },
            },
            {
                "id": "el_quantumai_footer",
                "element_type": "quantumai_footer",
                "label": "🔒 QuantumAi Footer",
                "category": "other",
                "x": 10.0,
                "y": 270.0,
                "width": 170.0,
                "height": 6.0,
                "is_visible": True,
                "is_locked": False,
                "is_protected": True,
                "z_index": 9,
                "style": {
                    "custom_content": "Powered by QuantumAi | +92 314 1976210",
                    "font_family": "Helvetica",
                    "font_size_pt": 7.0,
                    "font_weight": "normal",
                    "is_italic": False,
                    "is_underline": False,
                    "text_align": "center",
                    "color": "#64748B",
                },
            },
        ],
    }

    fields_config = [
        {"field_id": "school_logo", "label": "Eden School Logo", "is_visible": True, "display_order": 1, "category": "school"},
        {"field_id": "school_name", "label": "Eden School System", "is_visible": True, "display_order": 2, "category": "school"},
        {"field_id": "school_address", "label": "Haithan Campus, Mardan", "is_visible": True, "display_order": 3, "category": "school"},
        {"field_id": "student_name", "label": "Name", "is_visible": True, "display_order": 4, "category": "student"},
        {"field_id": "father_name", "label": "F/Name", "is_visible": True, "display_order": 5, "category": "student"},
        {"field_id": "class_section", "label": "Grade", "is_visible": True, "display_order": 6, "category": "student"},
        {"field_id": "roll_number", "label": "Reg No.", "is_visible": True, "display_order": 7, "category": "student"},
        {"field_id": "due_date", "label": "Due Date", "is_visible": True, "display_order": 8, "category": "fee"},
        {"field_id": "guardian_phone", "label": "Contact #", "is_visible": True, "display_order": 9, "category": "student"},
        {"field_id": "security_fee", "label": "Security Fee", "is_visible": True, "display_order": 10, "category": "fee"},
        {"field_id": "tuition_fee", "label": "Tuition Fee", "is_visible": True, "display_order": 11, "category": "fee"},
        {"field_id": "late_penalty", "label": "Late Fee Charges", "is_visible": True, "display_order": 12, "category": "fee"},
        {"field_id": "new_charges", "label": "New Charges", "is_visible": True, "display_order": 13, "category": "fee"},
        {"field_id": "billing_month", "label": "Fee Month(s)", "is_visible": True, "display_order": 14, "category": "fee"},
        {"field_id": "previous_dues", "label": "Total Arrears", "is_visible": True, "display_order": 15, "category": "fee"},
        {"field_id": "current_amount", "label": "Current Month Fee", "is_visible": True, "display_order": 16, "category": "fee"},
        {"field_id": "total_payable", "label": "Grand Total", "is_visible": True, "display_order": 17, "category": "fee"},
        {"field_id": "custom_notes", "label": "Note", "is_visible": True, "display_order": 18, "category": "other"},
        {"field_id": "footer_notice", "label": "Software Provider", "is_visible": True, "display_order": 19, "category": "other"},
    ]

    return {
        "name": "Eden School System Voucher Template",
        "template_type": "FEE_VOUCHER",
        "is_default": True,
        "is_active": True,
        "school_identifier": "default",
        "paper_size": "A4",
        "orientation": "portrait",
        "custom_paper_width_mm": None,
        "custom_paper_height_mm": None,
        "margin_top_mm": 8.0,
        "margin_bottom_mm": 8.0,
        "margin_left_mm": 8.0,
        "margin_right_mm": 8.0,
        "voucher_width_mm": 194.0,
        "voucher_height_mm": 281.0,
        "gap_horizontal_mm": 0.0,
        "gap_vertical_mm": 0.0,
        "vouchers_per_page": 1,
        "styling_config": json.dumps(styling_config),
        "fields_config": json.dumps(fields_config),
        "header_text": "Eden School System - (Haithan Campus, Mardan)",
        "footer_text": "Software by: ITechnologies Pakistan - 0346-9012676",
        "custom_notes": "Fine of Rs. 200 will be charged after 10th of the running month.",
    }


def seed_database(db_path: Path):
    print("=" * 70)
    print(f"SEEDING DATABASE: {db_path}")
    print("=" * 70)

    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    # Enable foreign keys
    cur.execute("PRAGMA foreign_keys = ON;")

    # -------------------------------------------------------------
    # 0. Clean Existing Test Data Safely (Idempotent execution)
    # -------------------------------------------------------------
    print("-> Cleaning old student and fee transaction tables...")
    cur.execute("DELETE FROM payment_allocations;")
    cur.execute("DELETE FROM payments;")
    cur.execute("DELETE FROM monthly_fee_items;")
    cur.execute("DELETE FROM monthly_fees;")
    cur.execute("DELETE FROM fee_generation_batches;")
    cur.execute("DELETE FROM student_concessions;")
    cur.execute("DELETE FROM student_enrollments;")
    cur.execute("DELETE FROM student_siblings;")
    cur.execute("DELETE FROM sibling_groups;")
    cur.execute("DELETE FROM students;")
    cur.execute("DELETE FROM fee_structure_items;")
    cur.execute("DELETE FROM fee_structures;")
    cur.execute("DELETE FROM school_sections;")
    cur.execute("DELETE FROM school_classes;")
    cur.execute("DELETE FROM fee_heads;")
    cur.execute("DELETE FROM voucher_templates;")

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    # -------------------------------------------------------------
    # 1. School Settings & System Profile
    # -------------------------------------------------------------
    print("-> Configuring Eden School System profile and settings...")
    school_profile_data = {
        "school_name": "Eden School System",
        "short_name": "ESS",
        "address": "Haithan Campus, Mardan",
        "phone": "0346-9012676",
        "email": "edenschoolsystem.mardan@gmail.com",
        "website": "www.edenschool.edu.pk",
        "principal_name": "Principal",
        "currency": "PKR",
        "country": "Pakistan",
        "timezone": "Asia/Karachi",
        "receipt_header": "Eden School System",
        "receipt_footer": "Software by: ITechnologies Pakistan - 0346-9012676",
    }
    cur.execute("""
        INSERT OR REPLACE INTO system_settings (key, value, updated_at)
        VALUES (?, ?, ?)
    """, ("school_profile", json.dumps(school_profile_data), now_iso))

    school_settings_data = {
        "name": "Eden School System",
        "address": "Haithan Campus, Mardan",
        "phone": "0346-9012676",
        "email": "edenschoolsystem.mardan@gmail.com",
        "currency_symbol": "Rs. ",
        "logo_path": "Eden-School-System.png",
        "footer_text": "Software by: ITechnologies Pakistan - 0346-9012676"
    }
    cur.execute("""
        INSERT OR REPLACE INTO system_settings (key, value, updated_at)
        VALUES (?, ?, ?)
    """, ("school_settings", json.dumps(school_settings_data), now_iso))

    # -------------------------------------------------------------
    # 2. Academic Year
    # -------------------------------------------------------------
    print("-> Setting up Academic Year 2026-27...")
    cur.execute("UPDATE academic_years SET is_current = 0;")
    cur.execute("""
        INSERT OR REPLACE INTO academic_years (id, name, start_date, end_date, is_current, is_active, description, created_at, updated_at)
        VALUES (1, '2026-27', '2026-04-01', '2027-03-31', 1, 1, 'Eden School Session 2026-2027', ?, ?)
    """, (now_iso, now_iso))
    academic_year_id = 1

    # -------------------------------------------------------------
    # 3. Classes and Sections
    # -------------------------------------------------------------
    print("-> Creating 13 School Classes and 39 Sections...")
    class_id_map = {}
    for name, order, base_fee in CLASSES:
        cur.execute("""
            INSERT INTO school_classes (name, description, display_order, is_active, created_at, updated_at)
            VALUES (?, ?, ?, 1, ?, ?)
        """, (name, f"Eden School {name}", order, now_iso, now_iso))
        class_id = cur.lastrowid
        class_id_map[name] = (class_id, base_fee)

        for s_order, sec_name in enumerate(SECTIONS, 1):
            cur.execute("""
                INSERT INTO school_sections (class_id, name, capacity, display_order, is_active, created_at, updated_at)
                VALUES (?, ?, 40, ?, 1, ?, ?)
            """, (class_id, sec_name, s_order, now_iso, now_iso))

    # -------------------------------------------------------------
    # 4. Fee Heads & Fee Structures
    # -------------------------------------------------------------
    print("-> Creating Fee Heads and Class Fee Structures...")
    fee_heads = [
        (1, "Tuition Fee", "Monthly academic tuition fee", "Recurring", 3750.0),
        (2, "Security Fee", "Refundable security deposit", "One-Time", 0.0),
        (3, "Late Fee Charges", "Late payment fine / surcharge", "Recurring", 200.0),
        (4, "New Charges", "Additional / Misc institutional charges", "One-Time", 0.0),
        (5, "Admission Fee", "One-time enrollment & registration fee", "One-Time", 5000.0),
        (6, "Annual Charges", "Annual development and stationery charges", "One-Time", 3000.0),
        (7, "Exam Fee", "Term examination fee", "One-Time", 1500.0),
    ]
    fee_head_map = {}
    for fh_id, name, desc, ftype, def_amt in fee_heads:
        cur.execute("""
            INSERT INTO fee_heads (id, name, description, fee_type, default_amount, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
        """, (fh_id, name, desc, ftype, def_amt, now_iso, now_iso))
        fee_head_map[name] = fh_id

    # Create Fee Structure for each class
    for name, order, base_fee in CLASSES:
        cur.execute("""
            INSERT INTO fee_structures (class_name, name, effective_from, effective_to, is_active, remarks, created_at, updated_at)
            VALUES (?, ?, '2026-04-01', '2027-03-31', 1, ?, ?, ?)
        """, (name, f"{name} Fee Schedule 2026-27", f"Standard fee structure for {name}", now_iso, now_iso))
        struct_id = cur.lastrowid

        # Attach Tuition Fee Item
        cur.execute("""
            INSERT INTO fee_structure_items (fee_structure_id, fee_head_id, amount, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
        """, (struct_id, fee_head_map["Tuition Fee"], base_fee, now_iso, now_iso))

    # -------------------------------------------------------------
    # 5. Voucher Template (Eden School System Custom Template)
    # -------------------------------------------------------------
    print("-> Inserting Eden School System Fee Voucher Template...")
    vch_data = build_eden_voucher_template_data()
    cur.execute("""
        INSERT INTO voucher_templates (
            id, name, template_type, is_default, is_active, school_identifier,
            paper_size, orientation, custom_paper_width_mm, custom_paper_height_mm,
            margin_top_mm, margin_bottom_mm, margin_left_mm, margin_right_mm,
            voucher_width_mm, voucher_height_mm, gap_horizontal_mm, gap_vertical_mm,
            vouchers_per_page, styling_config, fields_config, header_text, footer_text, custom_notes,
            created_at, updated_at
        ) VALUES (
            1, ?, ?, 1, 1, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?,
            ?, ?
        )
    """, (
        vch_data["name"], vch_data["template_type"], vch_data["school_identifier"],
        vch_data["paper_size"], vch_data["orientation"], vch_data["custom_paper_width_mm"], vch_data["custom_paper_height_mm"],
        vch_data["margin_top_mm"], vch_data["margin_bottom_mm"], vch_data["margin_left_mm"], vch_data["margin_right_mm"],
        vch_data["voucher_width_mm"], vch_data["voucher_height_mm"], vch_data["gap_horizontal_mm"], vch_data["gap_vertical_mm"],
        vch_data["vouchers_per_page"], vch_data["styling_config"], vch_data["fields_config"],
        vch_data["header_text"], vch_data["footer_text"], vch_data["custom_notes"],
        now_iso, now_iso
    ))

    # -------------------------------------------------------------
    # 6. Seed Exactly 500 Students
    # -------------------------------------------------------------
    print("-> Seeding exactly 500 fake students across 13 classes...")
    students_per_class = {
        "Play Group": 38,
        "Nursery": 38,
        "KG": 38,
        "1st": 40,   # Has Muhammad Jasim (1st08) + 39 others
        "2nd": 38,
        "3rd": 38,
        "4th": 38,
        "5th": 38,
        "6th": 38,
        "7th": 38,
        "8th": 38,
        "9th": 40,
        "10th": 40,
    }
    # Total = 38*10 + 40*3 = 380 + 120 = 500 exactly!

    student_records = []
    student_index = 1
    reg_numbers_set = set()

    for class_name, count in students_per_class.items():
        base_fee = class_id_map[class_name][1]

        for i in range(1, count + 1):
            sec = SECTIONS[(i - 1) % len(SECTIONS)]
            adm_no_int = student_index
            student_code = f"ESS-2026-{adm_no_int:04d}"

            # Format registration number
            # Special case: Muhammad Jasim as 1st08 in class 1st - Section A
            if class_name == "1st" and i == 8:
                first_name = "Muhammad"
                last_name = "Jasim"
                father_name = "Shahid Ali"
                gender = "Male"
                reg_no = "1st08"
                sec = "A"
                phone = "03470087547"
                address = "Haithan, Mardan"
                dob = "2019-03-15"
                adm_date = "2024-04-05"
            else:
                gender = "Male" if random.random() < 0.58 else "Female"
                first_name = random.choice(FIRST_NAMES_MALE if gender == "Male" else FIRST_NAMES_FEMALE)
                last_name = random.choice(LAST_NAMES)
                father_name = random.choice(FATHER_NAMES)
                phone = generate_pakistani_phone()
                address = random.choice(ADDRESSES)
                
                # Class prefix for reg number
                if class_name == "Play Group": pfx = "PG"
                elif class_name == "Nursery": pfx = "NUR"
                elif class_name == "KG": pfx = "KG"
                else: pfx = class_name
                reg_no = f"{pfx}{i:02d}"

                # Calculate realistic DOB based on grade
                grade_idx = [c[0] for c in CLASSES].index(class_name)
                birth_year = 2026 - (3 + grade_idx)
                birth_month = random.randint(1, 12)
                birth_day = random.randint(1, 28)
                dob = f"{birth_year}-{birth_month:02d}-{birth_day:02d}"
                adm_date = f"{random.choice([2024, 2025, 2026])}-04-{random.randint(1, 20):02d}"

            while reg_no in reg_numbers_set:
                reg_no = f"{reg_no}X"
            reg_numbers_set.add(reg_no)

            status = "Active"
            if student_index > 490:
                status = "Left" if student_index % 2 == 0 else "Graduated"

            # Insert student
            cur.execute("""
                INSERT INTO students (
                    student_id, first_name, last_name, father_name,
                    guardian_phone, emergency_contact, class_name, section,
                    admission_date, monthly_fee, discount,
                    sibling_concession_type, sibling_concession_value,
                    status, gender, date_of_birth, address, remarks,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 'None', 0.0, ?, ?, ?, ?, ?, ?, ?)
            """, (
                student_code, first_name, last_name, father_name,
                phone, phone, class_name, sec,
                adm_date, base_fee,
                status, gender, dob, address, f"Reg No: {reg_no}",
                now_iso, now_iso
            ))
            s_id = cur.lastrowid

            # Insert Student Enrollment
            cur.execute("""
                INSERT INTO student_enrollments (
                    student_id, academic_year_id, class_name, section,
                    roll_number, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, 'Active', ?, ?)
            """, (s_id, academic_year_id, class_name, sec, reg_no, now_iso, now_iso))

            student_records.append({
                "id": s_id,
                "student_id": student_code,
                "reg_no": reg_no,
                "first_name": first_name,
                "last_name": last_name,
                "full_name": f"{first_name} {last_name}",
                "father_name": father_name,
                "class_name": class_name,
                "section": sec,
                "base_fee": base_fee,
                "status": status,
                "phone": phone,
                "is_jasim": (class_name == "1st" and reg_no == "1st08"),
            })
            student_index += 1

    print(f"-> Total Students Created: {len(student_records)}")

    # -------------------------------------------------------------
    # 7. Seed 4 Billing Months (May, June, July, August 2026)
    # -------------------------------------------------------------
    print("-> Generating 4 Months of realistic fee records (May, June, July, August 2026)...")
    months = [
        (2026, 5, "May 2026", "2026-05-10", "2026-05-08"),
        (2026, 6, "June 2026", "2026-06-10", "2026-06-07"),
        (2026, 7, "July 2026", "2026-07-10", "2026-07-06"),
        (2026, 8, "August 2026", "2026-08-05", "2026-08-04"),  # Due date Aug 05 matching voucher!
    ]

    receipt_counter = 1
    total_fee_records = 0
    total_payment_records = 0

    # Assign each student a permanent testing scenario profile
    # Profile 1: Always Paid (Scenario A) -> ~40%
    # Profile 2: Current Unpaid, no arrears (Scenario B) -> ~25%
    # Profile 3: 1 Month Arrears + Current Unpaid (Scenario C - Jasim profile) -> ~15%
    # Profile 4: Late Fee Accrued (Scenario D) -> ~8%
    # Profile 5: New Charges / Security Fee (Scenario E) -> ~5%
    # Profile 6: Partially Paid Current (Scenario F) -> ~4%
    # Profile 7: Chronic Arrears 3 Months (Scenario G) -> ~3%

    student_profiles = {}
    for st in student_records:
        if st["is_jasim"]:
            # Muhammad Jasim: Profile 3 (Arrears Rs 3750 + Aug Fee Rs 3850 = Grand Total Rs 7600)
            student_profiles[st["id"]] = "PROFILE_JASIM"
        else:
            r = random.random()
            if r < 0.40:
                student_profiles[st["id"]] = "ALWAYS_PAID"
            elif r < 0.65:
                student_profiles[st["id"]] = "CURRENT_UNPAID"
            elif r < 0.80:
                student_profiles[st["id"]] = "ONE_MONTH_ARREARS"
            elif r < 0.88:
                student_profiles[st["id"]] = "LATE_FEE"
            elif r < 0.93:
                student_profiles[st["id"]] = "NEW_CHARGES"
            elif r < 0.97:
                student_profiles[st["id"]] = "PARTIALLY_PAID"
            else:
                student_profiles[st["id"]] = "CHRONIC_ARREARS"

    # Running arrears ledger per student
    student_arrears = {st["id"]: 0.0 for st in student_records}

    for b_year, b_month, b_period, due_dt, pay_dt in months:
        # Create Fee Generation Batch
        cur.execute("""
            INSERT INTO fee_generation_batches (
                billing_year, billing_month, billing_period, target_class,
                students_eligible, fees_generated, already_existed, exceptions_count,
                total_current_amount, total_arrears_amount, total_due_amount,
                status, remarks, created_at
            ) VALUES (?, ?, ?, 'All', ?, ?, 0, 0, 0.0, 0.0, 0.0, 'Completed', ?, ?)
        """, (b_year, b_month, b_period, len(student_records), len(student_records), f"Batch for {b_period}", now_iso))
        batch_id = cur.lastrowid

        batch_curr = 0.0
        batch_arr = 0.0
        batch_due = 0.0

        for st in student_records:
            s_id = st["id"]
            base_fee = st["base_fee"]
            profile = student_profiles[s_id]

            prev_arr = student_arrears[s_id]
            curr_amt = base_fee
            late_fee_amt = 0.0
            security_fee_amt = 0.0
            new_charges_amt = 0.0

            # Month-specific profile logic
            if profile == "PROFILE_JASIM":
                # Muhammad Jasim:
                # May: Paid (3750)
                # June: Paid (3750)
                # July: Unpaid (3750) -> becomes arrears for August
                # August: Base 3750 + New Charges 100 = 3850, Arrears 3750 -> Total 7600
                if b_month == 5 or b_month == 6:
                    paid_amt = curr_amt
                    stat = "Paid"
                    prev_arr = 0.0
                elif b_month == 7:
                    paid_amt = 0.0
                    stat = "Unpaid"
                    prev_arr = 0.0
                    student_arrears[s_id] = 3750.0  # Leaves 3750 as arrears for August
                elif b_month == 8:
                    prev_arr = 3750.0
                    new_charges_amt = 100.0  # Makes August Current Fee = 3850!
                    curr_amt = base_fee + new_charges_amt  # 3750 + 100 = 3850
                    paid_amt = 0.0
                    stat = "Unpaid"

            elif profile == "ALWAYS_PAID":
                # Paid in full every month
                prev_arr = 0.0
                paid_amt = curr_amt
                stat = "Paid"
                student_arrears[s_id] = 0.0

            elif profile == "CURRENT_UNPAID":
                if b_month < 8:
                    prev_arr = 0.0
                    paid_amt = curr_amt
                    stat = "Paid"
                    student_arrears[s_id] = 0.0
                else:
                    # August is unpaid
                    prev_arr = 0.0
                    paid_amt = 0.0
                    stat = "Unpaid"
                    student_arrears[s_id] = curr_amt

            elif profile == "ONE_MONTH_ARREARS":
                if b_month < 7:
                    prev_arr = 0.0
                    paid_amt = curr_amt
                    stat = "Paid"
                    student_arrears[s_id] = 0.0
                elif b_month == 7:
                    prev_arr = 0.0
                    paid_amt = 0.0
                    stat = "Unpaid"
                    student_arrears[s_id] = curr_amt
                else:
                    # August
                    prev_arr = student_arrears[s_id]
                    paid_amt = 0.0
                    stat = "Unpaid"
                    student_arrears[s_id] = prev_arr + curr_amt

            elif profile == "LATE_FEE":
                if b_month < 8:
                    prev_arr = 0.0
                    paid_amt = curr_amt
                    stat = "Paid"
                    student_arrears[s_id] = 0.0
                else:
                    prev_arr = 0.0
                    late_fee_amt = 200.0
                    paid_amt = 0.0
                    stat = "Unpaid"

            elif profile == "NEW_CHARGES":
                if b_month < 8:
                    prev_arr = 0.0
                    paid_amt = curr_amt
                    stat = "Paid"
                else:
                    new_charges_amt = 500.0
                    security_fee_amt = 1000.0 if st["class_name"] == "Play Group" else 0.0
                    curr_amt = base_fee + new_charges_amt + security_fee_amt
                    paid_amt = 0.0
                    stat = "Unpaid"

            elif profile == "PARTIALLY_PAID":
                if b_month < 8:
                    prev_arr = 0.0
                    paid_amt = curr_amt
                    stat = "Paid"
                else:
                    prev_arr = 0.0
                    paid_amt = round(curr_amt / 2.0, -1)
                    stat = "Partially Paid"
                    student_arrears[s_id] = curr_amt - paid_amt

            elif profile == "CHRONIC_ARREARS":
                # Unpaid across all months
                prev_arr = student_arrears[s_id]
                paid_amt = 0.0
                stat = "Unpaid"
                student_arrears[s_id] = prev_arr + curr_amt

            total_due = curr_amt + prev_arr + late_fee_amt

            batch_curr += curr_amt
            batch_arr += prev_arr
            batch_due += total_due

            # Insert Monthly Fee Voucher Record
            cur.execute("""
                INSERT INTO monthly_fees (
                    student_id, billing_year, billing_month, billing_period,
                    class_name, due_date, current_amount, previous_arrears,
                    late_fee, total_due, paid_amount, is_penalty_waived,
                    waived_late_fee, status, batch_id, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0.0, ?, ?, ?, ?)
            """, (
                s_id, b_year, b_month, b_period,
                st["class_name"], due_dt, curr_amt, prev_arr,
                late_fee_amt, total_due, paid_amt, stat, batch_id, now_iso, now_iso
            ))
            mf_id = cur.lastrowid
            total_fee_records += 1

            # Insert Breakdown Items
            # 1. Tuition Fee Item
            cur.execute("""
                INSERT INTO monthly_fee_items (
                    monthly_fee_id, fee_head_id, head_name, fee_type,
                    amount, concession_amount, final_amount, created_at, updated_at
                ) VALUES (?, ?, 'Tuition Fee', 'Recurring', ?, 0.0, ?, ?, ?)
            """, (mf_id, fee_head_map["Tuition Fee"], base_fee, base_fee, now_iso, now_iso))

            # 2. Security Fee (if present)
            if security_fee_amt > 0:
                cur.execute("""
                    INSERT INTO monthly_fee_items (
                        monthly_fee_id, fee_head_id, head_name, fee_type,
                        amount, concession_amount, final_amount, created_at, updated_at
                    ) VALUES (?, ?, 'Security Fee', 'One-Time', ?, 0.0, ?, ?, ?)
                """, (mf_id, fee_head_map["Security Fee"], security_fee_amt, security_fee_amt, now_iso, now_iso))

            # 3. New Charges (if present)
            if new_charges_amt > 0:
                cur.execute("""
                    INSERT INTO monthly_fee_items (
                        monthly_fee_id, fee_head_id, head_name, fee_type,
                        amount, concession_amount, final_amount, created_at, updated_at
                    ) VALUES (?, ?, 'New Charges', 'One-Time', ?, 0.0, ?, ?, ?)
                """, (mf_id, fee_head_map["New Charges"], new_charges_amt, new_charges_amt, now_iso, now_iso))

            # 4. Late Fee Item (if present)
            if late_fee_amt > 0:
                cur.execute("""
                    INSERT INTO monthly_fee_items (
                        monthly_fee_id, fee_head_id, head_name, fee_type,
                        amount, concession_amount, final_amount, created_at, updated_at
                    ) VALUES (?, ?, 'Late Fee Charges', 'Recurring', ?, 0.0, ?, ?, ?)
                """, (mf_id, fee_head_map["Late Fee Charges"], late_fee_amt, late_fee_amt, now_iso, now_iso))

            # Record Payment & Allocation if payment occurred
            if paid_amt > 0:
                receipt_no = f"REC-2026-{receipt_counter:05d}"
                receipt_counter += 1
                cur.execute("""
                    INSERT INTO payments (
                        receipt_number, student_id, payment_date, amount,
                        payment_method, reference_number, notes, is_reversed,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, 'Cash', 'COUNTER', ?, 0, ?, ?)
                """, (receipt_no, s_id, pay_dt, paid_amt, f"Fee payment for {b_period}", now_iso, now_iso))
                pay_id = cur.lastrowid
                total_payment_records += 1

                cur.execute("""
                    INSERT INTO payment_allocations (
                        payment_id, monthly_fee_id, allocated_amount, created_at
                    ) VALUES (?, ?, ?, ?)
                """, (pay_id, mf_id, paid_amt, now_iso))

        # Update batch summary amounts
        cur.execute("""
            UPDATE fee_generation_batches
            SET total_current_amount = ?, total_arrears_amount = ?, total_due_amount = ?
            WHERE id = ?
        """, (batch_curr, batch_arr, batch_due, batch_id))

    # Update Receipt Sequence Tracker
    cur.execute("""
        INSERT OR REPLACE INTO receipt_sequences (series, last_sequence, updated_at)
        VALUES ('REC-2026', ?, ?)
    """, (receipt_counter - 1, now_iso))

    conn.commit()
    conn.close()

    print(f"-> Fee Records Created: {total_fee_records}")
    print(f"-> Payment Receipts Created: {total_payment_records}")
    print("-> Database Seeding Finished Successfully!")
    return total_fee_records, total_payment_records


def main():
    target_dbs = [
        Path(r"desktop app\backend\data\school_fees.db").resolve(),
        Path(r"data\school_fees.db").resolve(),
    ]
    
    appdata = os.getenv("APPDATA")
    if appdata:
        target_dbs.append(Path(appdata) / "SchoolFeeManager" / "data" / "school_fees.db")

    for db_file in target_dbs:
        seed_database(db_file)

    print("\n" + "=" * 70)
    print("ALL TARGET DATABASES SEEDED AND SYNCHRONIZED SUCCESSFULLY!")
    print("=" * 70)

if __name__ == "__main__":
    main()
