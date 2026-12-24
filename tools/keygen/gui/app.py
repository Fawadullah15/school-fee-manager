"""
School Fee Manager — License Key Generator GUI
Administrative Desktop Application by QuantumAi
Generates and manages Crockford Base32 cryptographic license activation keys.
"""

import os
import sys
import json
import tkinter as tk
from tkinter import ttk, messagebox, filedialog
from datetime import datetime, date, timedelta
from typing import Optional, Dict, Any, List
from pathlib import Path

# Resolve base paths
_current_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_current_dir))
sys.path.insert(0, str(_current_dir.parent.parent))

try:
    from tools.keygen.core.crypto import (
        KeyManager,
        LicenseSigner,
        generate_school_identifier,
        validate_school_id,
        get_keygen_data_dir,
    )
    from tools.keygen.core.storage import (
        LicenseStorage,
        STATUS_ACTIVE,
        STATUS_EXPIRED,
        STATUS_REVOKED,
        STATUS_DEACTIVATED,
    )
except ImportError:
    try:
        from core.crypto import (
            KeyManager,
            LicenseSigner,
            generate_school_identifier,
            validate_school_id,
            get_keygen_data_dir,
        )
        from core.storage import (
            LicenseStorage,
            STATUS_ACTIVE,
            STATUS_EXPIRED,
            STATUS_REVOKED,
            STATUS_DEACTIVATED,
        )
    except ImportError:
        from crypto import (
            KeyManager,
            LicenseSigner,
            generate_school_identifier,
            validate_school_id,
            get_keygen_data_dir,
        )
        from storage import (
            LicenseStorage,
            STATUS_ACTIVE,
            STATUS_EXPIRED,
            STATUS_REVOKED,
            STATUS_DEACTIVATED,
        )


# Map display label -> (internal type key, expiry description)
DURATION_OPTIONS = [
    ("3 Minutes (Demo)",      "3_MINUTES",  None),
    ("30 Minutes (Demo)",     "30_MINUTES", None),
    ("1 Day",                 "24_HOURS",   None),
    ("3 Days",                "3_DAYS",     None),
    ("15 Days",               "15_DAYS",    None),
    ("30 Days",               "30_DAYS",    None),
    ("2 Months",              "2_MONTHS",   None),
    ("1 Year (Annual)",       "ANNUAL",     "+365 days"),
    ("Lifetime (Perpetual)",  "LIFETIME",   "Lifetime / Never"),
]

DURATION_LABELS = [d[0] for d in DURATION_OPTIONS]


class KeyGenApp(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("School Fee Manager \u2014 License Key Generator")
        self.geometry("960x740")
        self.minsize(860, 660)

        self.set_app_icon()

        self.key_manager = KeyManager()
        self.storage = LicenseStorage()
        self.signer = LicenseSigner(self.key_manager)

        if not self.key_manager.keys_exist():
            try:
                self.key_manager.generate_key_pair(overwrite=False)
            except Exception:
                pass

        self.latest_license: Optional[Dict[str, Any]] = None

        self.setup_styles()
        self.create_widgets()

    def set_app_icon(self):
        candidates = [
            Path(__file__).resolve().parent.parent.parent / "desktop app" / "assets" / "School-Fee-Manager.ico",
            Path(__file__).resolve().parent.parent.parent / "assets" / "School-Fee-Manager.ico",
            Path(getattr(sys, "_MEIPASS", ".")) / "School-Fee-Manager.ico",
        ]
        for ico in candidates:
            if ico.exists():
                try:
                    self.iconbitmap(str(ico))
                    break
                except Exception:
                    pass

    def setup_styles(self):
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass

        BG = "#F8FAFC"
        PRIMARY = "#2563EB"
        PRIMARY_H = "#1D4ED8"
        SUCCESS = "#16A34A"
        DANGER = "#DC2626"
        TEXT = "#0F172A"
        MUTED = "#64748B"

        self.configure(bg=BG)

        style.configure(".", background=BG, font=("Segoe UI", 9))
        style.configure("TFrame", background=BG)
        style.configure("TLabelframe", background=BG, relief="solid", borderwidth=1)
        style.configure("TLabelframe.Label", font=("Segoe UI", 9, "bold"), foreground=TEXT, background=BG)

        style.configure("Header.TLabel",    font=("Segoe UI", 14, "bold"), foreground=TEXT,    background=BG)
        style.configure("SubHeader.TLabel", font=("Segoe UI", 9),          foreground=MUTED,   background=BG)
        style.configure("Badge.TLabel",     font=("Segoe UI", 8, "bold"),  background="#EFF6FF", foreground=PRIMARY, padding=4)

        style.configure("Primary.TButton", font=("Segoe UI", 9, "bold"), background=PRIMARY, foreground="#FFFFFF")
        style.map("Primary.TButton", background=[("active", PRIMARY_H), ("disabled", "#94A3B8")])

        style.configure("Success.TButton", font=("Segoe UI", 9, "bold"), background=SUCCESS, foreground="#FFFFFF")
        style.map("Success.TButton", background=[("active", "#15803D"), ("disabled", "#94A3B8")])

        style.configure("Danger.TButton", font=("Segoe UI", 9, "bold"), background=DANGER, foreground="#FFFFFF")
        style.map("Danger.TButton", background=[("active", "#B91C1C"), ("disabled", "#94A3B8")])

        style.configure("KeyLarge.TLabel",    font=("Consolas", 16, "bold"), foreground="#1E40AF", background="#EFF6FF", padding=8)
        style.configure("FieldLabel.TLabel",  font=("Segoe UI", 9, "bold"), foreground="#334155", background=BG)
        style.configure("ResultLabel.TLabel", font=("Segoe UI", 9, "bold"), foreground="#475569", background=BG)
        style.configure("ResultValue.TLabel", font=("Segoe UI", 9),         foreground=TEXT,       background=BG)

        style.configure("Treeview",         font=("Segoe UI", 9), rowheight=24)
        style.configure("Treeview.Heading", font=("Segoe UI", 9, "bold"))

    def create_widgets(self):
        hf = ttk.Frame(self, padding=(24, 16, 24, 8))
        hf.pack(fill="x")

        tr = ttk.Frame(hf)
        tr.pack(fill="x")
        ttk.Label(tr, text="School Fee Manager \u2014 License Key Generator", style="Header.TLabel").pack(side="left")
        ttk.Label(tr, text="QuantumAi Internal Tool", style="Badge.TLabel").pack(side="right")
        ttk.Label(hf, text="Cryptographic activation key generator for QuantumAi commercial licensing", style="SubHeader.TLabel").pack(anchor="w", pady=(2, 0))

        ttk.Separator(self, orient="horizontal").pack(fill="x", padx=16, pady=(8, 10))

        self.notebook = ttk.Notebook(self)
        self.notebook.pack(fill="both", expand=True, padx=16, pady=(0, 16))

        self.tab_generate = ttk.Frame(self.notebook, padding=16)
        self.tab_history  = ttk.Frame(self.notebook, padding=16)
        self.tab_about    = ttk.Frame(self.notebook, padding=24)

        self.notebook.add(self.tab_generate, text="  \U0001f511 Generate License Key  ")
        self.notebook.add(self.tab_history,  text="  \U0001f4cb License History & Records  ")
        self.notebook.add(self.tab_about,    text="  \u2139\ufe0f About & Security  ")

        self.build_generate_tab()
        self.build_history_tab()
        self.build_about_tab()

    # ─────────────── GENERATE TAB ───────────────

    def build_generate_tab(self):
        container = ttk.Frame(self.tab_generate)
        container.pack(fill="both", expand=True)

        paned = ttk.PanedWindow(container, orient="horizontal")
        paned.pack(fill="both", expand=True)

        lf = ttk.Frame(paned, padding=(0, 0, 10, 0))
        rf = ttk.Frame(paned, padding=(10, 0, 0, 0))
        paned.add(lf, weight=1)
        paned.add(rf, weight=1)

        # School info
        sc = ttk.LabelFrame(lf, text="1. School / Customer Information", padding=12)
        sc.pack(fill="x", pady=(0, 10))

        ttk.Label(sc, text="School Name *:", style="FieldLabel.TLabel").grid(row=0, column=0, sticky="w", pady=4)
        self.ent_school_name = ttk.Entry(sc, width=28)
        self.ent_school_name.insert(0, "The City Grammar School")
        self.ent_school_name.grid(row=0, column=1, columnspan=2, sticky="ew", pady=4, padx=(6, 0))

        ttk.Label(sc, text="School Identifier *:", style="FieldLabel.TLabel").grid(row=1, column=0, sticky="w", pady=4)
        self.ent_school_id = ttk.Entry(sc, width=16)
        self.ent_school_id.grid(row=1, column=1, sticky="w", pady=4, padx=(6, 4))
        ttk.Button(sc, text="\U0001f3b2 Auto-ID", command=self.auto_generate_school_id, width=10).grid(row=1, column=2, sticky="w", pady=4)

        # License params
        pc = ttk.LabelFrame(lf, text="2. License Parameters & Duration", padding=12)
        pc.pack(fill="x", pady=(0, 10))

        ttk.Label(pc, text="License Duration *:", style="FieldLabel.TLabel").grid(row=0, column=0, sticky="w", pady=4)
        self.combo_duration = ttk.Combobox(pc, values=DURATION_LABELS, state="readonly", width=24)
        self.combo_duration.set("Lifetime (Perpetual)")
        self.combo_duration.grid(row=0, column=1, sticky="w", pady=4, padx=(6, 0))
        self.combo_duration.bind("<<ComboboxSelected>>", self.on_duration_preset_change)

        ttk.Label(pc, text="License Plan:", style="FieldLabel.TLabel").grid(row=1, column=0, sticky="w", pady=4)
        self.combo_plan = ttk.Combobox(pc, values=["Standard", "Professional", "Enterprise", "Demo / Testing"], state="readonly", width=22)
        self.combo_plan.set("Standard")
        self.combo_plan.grid(row=1, column=1, sticky="w", pady=4, padx=(6, 0))

        ttk.Label(pc, text="Expiration Mode:", style="FieldLabel.TLabel").grid(row=2, column=0, sticky="w", pady=4)
        self.ent_exp_date = ttk.Entry(pc, width=26)
        self.ent_exp_date.insert(0, "Lifetime / Never")
        self.ent_exp_date.config(state="disabled")
        self.ent_exp_date.grid(row=2, column=1, sticky="w", pady=4, padx=(6, 0))

        ttk.Label(pc, text="Max Devices *:", style="FieldLabel.TLabel").grid(row=3, column=0, sticky="w", pady=4)
        self.combo_devices = ttk.Combobox(pc, values=["1 Device (Single PC)", "3 Devices", "5 Devices (Campus)", "10 Devices", "Unlimited (999)"], state="readonly", width=18)
        self.combo_devices.set("1 Device (Single PC)")
        self.combo_devices.grid(row=3, column=1, sticky="w", pady=4, padx=(6, 0))

        ttk.Label(pc, text="License Status *:", style="FieldLabel.TLabel").grid(row=4, column=0, sticky="w", pady=4)
        self.combo_status = ttk.Combobox(pc, values=["ACTIVE", "TRIAL"], state="readonly", width=18)
        self.combo_status.set("ACTIVE")
        self.combo_status.grid(row=4, column=1, sticky="w", pady=4, padx=(6, 0))

        ttk.Label(pc, text="Admin Notes:", style="FieldLabel.TLabel").grid(row=5, column=0, sticky="w", pady=4)
        self.ent_notes = ttk.Entry(pc, width=24)
        self.ent_notes.insert(0, "Issued by QuantumAi Staff")
        self.ent_notes.grid(row=5, column=1, sticky="ew", pady=4, padx=(6, 0))

        # Buttons
        bb = ttk.Frame(lf)
        bb.pack(fill="x", pady=6)
        self.btn_generate = ttk.Button(bb, text="\U0001f680 Generate License", style="Primary.TButton", command=self.handle_generate_license, padding=8)
        self.btn_generate.pack(side="left", fill="x", expand=True, padx=(0, 6))
        ttk.Button(bb, text="\U0001f504 Reset", command=self.reset_form, padding=8).pack(side="right", padx=(6, 0))

        # Output
        oc = ttk.LabelFrame(rf, text="3. Generated License Details", padding=14)
        oc.pack(fill="both", expand=True)

        self.lbl_status_msg = ttk.Label(oc, text="Fill form and click 'Generate License'", font=("Segoe UI", 9, "italic"), foreground="#64748B")
        self.lbl_status_msg.pack(anchor="w", pady=(0, 8))

        kbf = ttk.Frame(oc, relief="solid", borderwidth=1, padding=6)
        kbf.pack(fill="x", pady=(0, 8))
        self.lbl_license_key = ttk.Label(kbf, text="XXXX-XXXX-XXXX-XXXX", style="KeyLarge.TLabel", justify="center")
        self.lbl_license_key.pack(fill="x", anchor="center")

        kab = ttk.Frame(oc)
        kab.pack(fill="x", pady=(0, 12))
        self.btn_copy   = ttk.Button(kab, text="\U0001f4cb Copy License Key", command=self.copy_key_to_clipboard, style="Success.TButton", state="disabled")
        self.btn_copy.pack(side="left", fill="x", expand=True, padx=(0, 4))
        self.btn_export = ttk.Button(kab, text="\U0001f4be Save (.json)", command=self.export_license_file, state="disabled")
        self.btn_export.pack(side="right", padx=(4, 0))

        dg = ttk.Frame(oc)
        dg.pack(fill="both", expand=True, pady=4)

        self.detail_labels = {}
        for i, (lbl, key) in enumerate([
            ("School Name:",       "lbl_det_school"),
            ("School Identifier:", "lbl_det_id"),
            ("License Plan:",      "lbl_det_plan"),
            ("Issue Date:",        "lbl_det_issue"),
            ("Expiration Date:",   "lbl_det_exp"),
            ("Duration:",          "lbl_det_duration"),
            ("Maximum Devices:",   "lbl_det_devices"),
            ("License Status:",    "lbl_det_status"),
            ("Cryptographic Sig:", "lbl_det_sig"),
        ]):
            ttk.Label(dg, text=lbl, style="ResultLabel.TLabel").grid(row=i, column=0, sticky="w", pady=3)
            v = ttk.Label(dg, text="\u2014", style="ResultValue.TLabel")
            v.grid(row=i, column=1, sticky="w", padx=(10, 0), pady=3)
            self.detail_labels[key] = v

        self.auto_generate_school_id()
        self.on_duration_preset_change()

    def auto_generate_school_id(self):
        sid = self.storage.generate_unique_school_id()
        self.ent_school_id.delete(0, tk.END)
        self.ent_school_id.insert(0, sid)

    def on_duration_preset_change(self, event=None):
        sel   = self.combo_duration.get()
        today = date.today()

        def _set(text):
            self.ent_exp_date.config(state="normal")
            self.ent_exp_date.delete(0, tk.END)
            self.ent_exp_date.insert(0, text)
            self.ent_exp_date.config(state="disabled")

        if   "3 Minutes"  in sel: _set("3 Minutes (starts on activation)")
        elif "30 Minutes" in sel: _set("30 Minutes (starts on activation)")
        elif "1 Day"      in sel: _set("24 Hours (starts on activation)")
        elif "3 Days"     in sel: _set("3 Days (starts on activation)")
        elif "15 Days"    in sel: _set("15 Days (starts on activation)")
        elif "30 Days"    in sel: _set("30 Days (starts on activation)")
        elif "2 Months"   in sel: _set("2 Months / 60 Days (starts on activation)")
        elif "1 Year"     in sel or "Annual" in sel:
            self.ent_exp_date.config(state="normal")
            self.ent_exp_date.delete(0, tk.END)
            self.ent_exp_date.insert(0, (today + timedelta(days=365)).strftime("%Y-%m-%d"))
        elif "Lifetime"   in sel: _set("Lifetime / Never")

    def _target_type(self, label: str) -> str:
        for lbl, key, _ in DURATION_OPTIONS:
            if lbl == label:
                return key
        return "LIFETIME"

    def handle_generate_license(self):
        school_name = self.ent_school_name.get().strip()
        school_id   = self.ent_school_id.get().strip().upper()
        plan        = self.combo_plan.get()
        dur_label   = self.combo_duration.get()
        devices_raw = self.combo_devices.get()
        status      = self.combo_status.get()
        notes       = self.ent_notes.get().strip()

        if not school_name:
            messagebox.showwarning("Validation Error", "Please enter the School Name.")
            self.ent_school_name.focus_set()
            return

        is_valid, clean_id, err = validate_school_id(school_id)
        if not is_valid:
            messagebox.showwarning("Validation Error", err or "Invalid School Identifier format.")
            self.ent_school_id.focus_set()
            return

        iss_date    = date.today().strftime("%Y-%m-%d")
        target_type = self._target_type(dur_label)

        exp_date = None
        if target_type == "ANNUAL":
            exp_date = (date.today() + timedelta(days=365)).strftime("%Y-%m-%d")
        elif target_type == "LIFETIME":
            exp_date = "Lifetime"

        max_devices = 1
        dv = devices_raw
        if "3 D" in dv:  max_devices = 3
        elif "5"  in dv:  max_devices = 5
        elif "10" in dv:  max_devices = 10
        elif "999" in dv or "Unlimited" in dv: max_devices = 999

        base_id = f"FMS-{date.today().year}-{school_id.replace('SCH-', '')}"
        lic_id  = base_id
        n = 1
        while self.storage.is_license_id_duplicate(lic_id):
            n += 1
            lic_id = f"{base_id}-{n:02d}"

        try:
            key_str, payload = self.signer.create_and_sign_license(
                customer_name=school_name,
                license_id=lic_id,
                issue_date=iss_date,
                expiration_date=exp_date if target_type == "ANNUAL" else None,
                license_type=target_type,
                notes=notes,
            )

            self.storage.save_license(
                license_id=lic_id,
                customer_name=school_name,
                school_id=school_id,
                license_type=target_type,
                issue_date=iss_date,
                expiration_date=exp_date,
                status=status,
                max_devices=max_devices,
                license_key=key_str,
                notes=notes,
            )

            self.latest_license = {
                "school_name":     school_name,
                "school_id":       school_id,
                "license_id":      lic_id,
                "license_key":     key_str,
                "plan":            plan,
                "license_type":    target_type,
                "duration":        dur_label,
                "issue_date":      iss_date,
                "expiration_date": exp_date or "Starts on activation",
                "max_devices":     max_devices,
                "status":          status,
                "notes":           notes,
                "generated_at":    datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            }

            self.lbl_license_key.config(text=key_str)
            self.lbl_status_msg.config(text="\u2713 License generated successfully. Ready to send to customer.", foreground="#16A34A")
            self.btn_copy.config(state="normal")
            self.btn_export.config(state="normal")

            self.detail_labels["lbl_det_school"].config(text=school_name)
            self.detail_labels["lbl_det_id"].config(text=school_id)
            self.detail_labels["lbl_det_plan"].config(text=f"{plan} Edition")
            self.detail_labels["lbl_det_issue"].config(text=iss_date)
            self.detail_labels["lbl_det_exp"].config(text=exp_date or "Starts on activation")
            self.detail_labels["lbl_det_duration"].config(text=dur_label)
            self.detail_labels["lbl_det_devices"].config(text=f"{max_devices} Authorized Station(s)")
            self.detail_labels["lbl_det_status"].config(text=status)
            self.detail_labels["lbl_det_sig"].config(text="Verified (HMAC-SHA256 Base32 Tag)")

            self.refresh_history_table()

        except Exception as e:
            messagebox.showerror("Key Generation Error", f"Unable to generate license:\n{e}")

    def copy_key_to_clipboard(self):
        if self.latest_license:
            key = self.latest_license["license_key"]
            self.clipboard_clear()
            self.clipboard_append(key)
            messagebox.showinfo("Copied", f"License Key copied to clipboard:\n\n{key}")

    def export_license_file(self):
        if not self.latest_license:
            return
        slug = self.latest_license["school_id"].replace("SCH-", "").lower()
        fname = f"license_{slug}_{date.today().strftime('%Y%m%d')}.json"
        fp = filedialog.asksaveasfilename(
            defaultextension=".json",
            filetypes=[("JSON License File", "*.json"), ("Text Summary", "*.txt")],
            initialfile=fname,
            title="Save License Details",
        )
        if not fp:
            return
        try:
            if fp.endswith(".json"):
                with open(fp, "w", encoding="utf-8") as f:
                    json.dump(self.latest_license, f, indent=2)
            else:
                with open(fp, "w", encoding="utf-8") as f:
                    f.write("=" * 60 + "\n")
                    f.write("SCHOOL FEE MANAGER \u2014 COMMERCIAL LICENSE KEY\n")
                    f.write("=" * 60 + "\n\n")
                    for k, v in self.latest_license.items():
                        f.write(f"{k.replace('_',' ').title():<20}: {v}\n")
            messagebox.showinfo("Saved", f"License exported to:\n{fp}")
        except Exception as e:
            messagebox.showerror("Export Error", f"Failed to save file:\n{e}")

    def reset_form(self):
        self.ent_school_name.delete(0, tk.END)
        self.ent_school_name.insert(0, "The City Grammar School")
        self.auto_generate_school_id()
        self.combo_plan.set("Standard")
        self.combo_duration.set("Lifetime (Perpetual)")
        self.on_duration_preset_change()
        self.combo_devices.set("1 Device (Single PC)")
        self.combo_status.set("ACTIVE")
        self.ent_notes.delete(0, tk.END)
        self.ent_notes.insert(0, "Issued by QuantumAi Staff")
        self.lbl_license_key.config(text="XXXX-XXXX-XXXX-XXXX")
        self.lbl_status_msg.config(text="Fill form and click 'Generate License'", foreground="#64748B")
        self.btn_copy.config(state="disabled")
        self.btn_export.config(state="disabled")
        for lbl in self.detail_labels.values():
            lbl.config(text="\u2014")
        self.latest_license = None

    # ─────────────── HISTORY TAB ───────────────

    def build_history_tab(self):
        container = ttk.Frame(self.tab_history)
        container.pack(fill="both", expand=True)

        # Filter bar
        fb = ttk.Frame(container)
        fb.pack(fill="x", pady=(0, 8))

        ttk.Label(fb, text="Search:", style="FieldLabel.TLabel").pack(side="left", padx=(0, 4))
        self.ent_search = ttk.Entry(fb, width=26)
        self.ent_search.pack(side="left", padx=(0, 10))
        self.ent_search.bind("<KeyRelease>", lambda e: self.refresh_history_table())

        ttk.Label(fb, text="Status:", style="FieldLabel.TLabel").pack(side="left", padx=(0, 4))
        self.combo_hist_status = ttk.Combobox(fb, values=["ALL", "ACTIVE", "TRIAL", "EXPIRED", "REVOKED"], state="readonly", width=10)
        self.combo_hist_status.set("ALL")
        self.combo_hist_status.pack(side="left", padx=(0, 10))
        self.combo_hist_status.bind("<<ComboboxSelected>>", lambda e: self.refresh_history_table())

        ttk.Button(fb, text="\U0001f504 Refresh", command=self.refresh_history_table).pack(side="right", padx=(6, 0))

        # Treeview
        cols = ("id", "school_name", "school_id", "duration", "issue_date", "expiry_date", "status", "license_key")
        self.tree_history = ttk.Treeview(container, columns=cols, show="headings", selectmode="browse")

        self.tree_history.heading("id",          text="#")
        self.tree_history.heading("school_name", text="School Name")
        self.tree_history.heading("school_id",   text="School ID")
        self.tree_history.heading("duration",    text="Duration / Plan")
        self.tree_history.heading("issue_date",  text="Issued")
        self.tree_history.heading("expiry_date", text="Expires / Mode")
        self.tree_history.heading("status",      text="Status")
        self.tree_history.heading("license_key", text="License Key")

        self.tree_history.column("id",          width=35,  anchor="center")
        self.tree_history.column("school_name", width=165, anchor="w")
        self.tree_history.column("school_id",   width=90,  anchor="center")
        self.tree_history.column("duration",    width=105, anchor="center")
        self.tree_history.column("issue_date",  width=80,  anchor="center")
        self.tree_history.column("expiry_date", width=115, anchor="center")
        self.tree_history.column("status",      width=70,  anchor="center")
        self.tree_history.column("license_key", width=160, anchor="center")

        sy = ttk.Scrollbar(container, orient="vertical", command=self.tree_history.yview)
        self.tree_history.configure(yscrollcommand=sy.set)
        self.tree_history.pack(side="top", fill="both", expand=True)
        sy.pack(side="right", fill="y")

        # Action bar
        ab = ttk.Frame(container, padding=(0, 8, 0, 0))
        ab.pack(fill="x", side="bottom")

        ttk.Button(ab, text="\U0001f4cb Copy Selected Key",  command=self.copy_selected_history_key).pack(side="left", padx=(0, 6))
        ttk.Button(ab, text="\U0001f5d1\ufe0f Delete Record", command=self.delete_selected_history_record).pack(side="left", padx=(0, 6))

        # ── CLEAR ALL LICENSES ──
        ttk.Button(
            ab,
            text="\U0001f9f9 Clear All Licenses",
            style="Danger.TButton",
            command=self.clear_all_licenses,
        ).pack(side="left", padx=(0, 6))

        self.lbl_hist_count = ttk.Label(ab, text="Total Records: 0", font=("Segoe UI", 9, "bold"), foreground="#64748B")
        self.lbl_hist_count.pack(side="right")

        self.refresh_history_table()

    def refresh_history_table(self):
        for item in self.tree_history.get_children():
            self.tree_history.delete(item)

        q  = self.ent_search.get().strip()       if hasattr(self, "ent_search")        else ""
        sf = self.combo_hist_status.get()        if hasattr(self, "combo_hist_status") else "ALL"

        rows = self.storage.search_licenses(q, status_filter=sf) if q else self.storage.get_all_licenses(status_filter=sf)

        for r in rows:
            self.tree_history.insert("", "end", values=(
                r.get("id"),
                r.get("customer_name") or "\u2014",
                r.get("school_id")     or "\u2014",
                r.get("license_type")  or "\u2014",
                r.get("issue_date")    or "\u2014",
                r.get("expiration_date") or "Lifetime",
                r.get("status")        or "ACTIVE",
                r.get("license_key")   or "\u2014",
            ))

        if hasattr(self, "lbl_hist_count"):
            self.lbl_hist_count.config(text=f"Total Records: {len(rows)}")

    def copy_selected_history_key(self):
        sel = self.tree_history.selection()
        if not sel:
            messagebox.showwarning("Select Record", "Please select a license record from the list.")
            return
        key = self.tree_history.item(sel[0], "values")[7]
        self.clipboard_clear()
        self.clipboard_append(key)
        messagebox.showinfo("Copied", f"License Key copied to clipboard:\n\n{key}")

    def delete_selected_history_record(self):
        sel = self.tree_history.selection()
        if not sel:
            messagebox.showwarning("Select Record", "Please select a record to delete.")
            return
        vals   = self.tree_history.item(sel[0], "values")
        rec_id = vals[0]
        school = vals[1]
        if messagebox.askyesno("Confirm Deletion", f"Permanently delete record #{rec_id} for '{school}'?"):
            try:
                with self.storage._get_connection() as conn:
                    conn.execute("DELETE FROM issued_licenses WHERE id = ?", (rec_id,))
                    conn.commit()
                self.refresh_history_table()
                messagebox.showinfo("Deleted", "Record deleted successfully.")
            except Exception as e:
                messagebox.showerror("Error", f"Failed to delete record:\n{e}")

    def clear_all_licenses(self):
        """Permanently erase ALL license history records — double confirmation required."""
        all_rows = self.storage.get_all_licenses(status_filter="ALL")
        count    = len(all_rows)

        if count == 0:
            messagebox.showinfo("Nothing to Clear", "The license history is already empty.")
            return

        # Step 1
        if not messagebox.askyesno(
            "Clear All Licenses \u2014 Step 1 of 2",
            f"\u26a0\ufe0f  You are about to permanently delete ALL {count} license record(s).\n\n"
            "This action CANNOT be undone. The license keys themselves remain valid \u2014\n"
            "only the history log will be erased.\n\n"
            "Are you sure you want to continue?",
            icon="warning",
        ):
            return

        # Step 2
        if not messagebox.askyesno(
            "Clear All Licenses \u2014 FINAL WARNING  \u26a0\ufe0f",
            f"FINAL CONFIRMATION: Delete all {count} records NOW?\n\n"
            "Click YES to permanently clear the history log.\n"
            "Click NO to cancel.",
            icon="warning",
        ):
            return

        try:
            with self.storage._get_connection() as conn:
                conn.execute("DELETE FROM issued_licenses")
                conn.commit()
            self.refresh_history_table()
            messagebox.showinfo("Cleared", f"\u2713 All {count} record(s) permanently deleted.")
        except Exception as e:
            messagebox.showerror("Error", f"Failed to clear history:\n{e}")

    # ─────────────── ABOUT TAB ───────────────

    def build_about_tab(self):
        container = ttk.Frame(self.tab_about)
        container.pack(fill="both", expand=True)

        card = ttk.LabelFrame(container, text="Application Information & Cryptographic Security", padding=20)
        card.pack(fill="both", expand=True)

        ttk.Label(card, text="School Fee Manager \u2014 License Key Generator", font=("Segoe UI", 12, "bold"), foreground="#0F172A").pack(anchor="w", pady=(0, 4))
        ttk.Label(card, text="Version 2.0.0 \u2022 Commercial Licensing Engine", font=("Segoe UI", 9), foreground="#64748B").pack(anchor="w", pady=(0, 16))

        info = (
            "SECURITY NOTICE:\n"
            "This is an internal administrative application developed by QuantumAi.\n"
            "It must NEVER be distributed to customers or installed on client machines.\n\n"
            "AVAILABLE LICENSE DURATIONS:\n"
            "  \u2022 3 Minutes (Demo)   \u2014 180 seconds from activation\n"
            "  \u2022 30 Minutes (Demo)  \u2014 1,800 seconds from activation\n"
            "  \u2022 1 Day              \u2014 86,400 seconds from activation\n"
            "  \u2022 3 Days             \u2014 259,200 seconds from activation\n"
            "  \u2022 15 Days            \u2014 1,296,000 seconds from activation\n"
            "  \u2022 30 Days            \u2014 2,592,000 seconds from activation\n"
            "  \u2022 2 Months           \u2014 5,184,000 seconds from activation\n"
            "  \u2022 1 Year (Annual)    \u2014 Calendar year, date-based\n"
            "  \u2022 Lifetime           \u2014 Never expires\n\n"
            "TECHNICAL SPECIFICATIONS:\n"
            "  \u2022 Format: XXXX-XXXX-XXXX-XXXX (16 Crockford Base32 characters + 3 hyphens)\n"
            "  \u2022 Signature: 50-bit HMAC-SHA256 cryptographic tag\n"
            "  \u2022 Authority: Ed25519 Elliptic Curve signing & verification\n"
            "  \u2022 Storage: Offline SQLite history log (%APPDATA%\\SchoolFeeManagerKeyGen)\n"
        )
        ttk.Label(card, text=info, justify="left", font=("Segoe UI", 9), foreground="#334155").pack(anchor="w", pady=(0, 16))

        pkf = ttk.LabelFrame(card, text="Public Verification Key (Safe to distribute / inspect)", padding=10)
        pkf.pack(fill="x", pady=8)

        pub_pem = self.key_manager.get_public_key_pem()
        ep = ttk.Entry(pkf, width=80)
        ep.insert(0, pub_pem.replace("\n", " ")[:90] + "...")
        ep.config(state="readonly")
        ep.pack(fill="x", side="left", padx=(0, 8))
        ttk.Button(pkf, text="\U0001f4cb Copy Public Key", command=lambda: (
            self.clipboard_clear(), self.clipboard_append(pub_pem),
            messagebox.showinfo("Copied", "Public Key PEM copied to clipboard."),
        )).pack(side="right")


def launch_gui():
    app = KeyGenApp()
    app.mainloop()


def run_gui():
    launch_gui()


if __name__ == "__main__":
    launch_gui()
