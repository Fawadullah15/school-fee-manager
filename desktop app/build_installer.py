"""
Windows Setup Wizard Builder for School Fee Management System
Compiles a standalone Setup .exe (School-Fee-Manager-Setup-v1.0.0.exe)
"""

import os
import sys
import shutil
import subprocess
from pathlib import Path

SETUP_SCRIPT = """import os
import sys
import time
import shutil
import subprocess
import tkinter as tk
from tkinter import ttk, messagebox, filedialog
from pathlib import Path
import winreg

APP_NAME = "School Fee Manager"
APP_VERSION = "1.0.0"
PUBLISHER = "QuantumAi"
EXE_NAME = "School Fee Manager.exe"

DEFAULT_INSTALL_DIR = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Programs", "SchoolFeeManager")

class SetupWizard(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title(f"Setup - {APP_NAME}")
        self.geometry("540x380")
        self.resizable(False, False)
        
        # Center window
        self.eval('tk::PlaceWindow . center')

        # Apply official icon to setup window
        ico_path = Path(getattr(sys, "_MEIPASS", os.path.abspath("."))) / "payload" / "School-Fee-Manager.ico"
        if ico_path.exists():
            try:
                self.iconbitmap(str(ico_path))
            except Exception:
                pass
        
        self.install_dir = tk.StringVar(value=DEFAULT_INSTALL_DIR)
        self.create_desktop_shortcut = tk.BooleanVar(value=True)
        self.create_start_menu = tk.BooleanVar(value=True)
        self.launch_after = tk.BooleanVar(value=True)
        
        self.current_step = 0
        self.pages = [self.create_welcome_page, self.create_dir_page, self.create_tasks_page, self.create_install_page, self.create_finish_page]
        
        self.container = ttk.Frame(self)
        self.container.pack(fill="both", expand=True, padx=20, pady=15)
        
        self.btn_frame = ttk.Frame(self)
        self.btn_frame.pack(fill="x", side="bottom", padx=20, pady=15)
        
        self.btn_cancel = ttk.Button(self.btn_frame, text="Cancel", command=self.destroy)
        self.btn_cancel.pack(side="right", padx=5)
        
        self.btn_next = ttk.Button(self.btn_frame, text="Next >", command=self.next_page)
        self.btn_next.pack(side="right", padx=5)
        
        self.btn_back = ttk.Button(self.btn_frame, text="< Back", command=self.prev_page)
        self.btn_back.pack(side="right", padx=5)
        
        self.show_page(0)

    def clear_container(self):
        for widget in self.container.winfo_children():
            widget.destroy()

    def show_page(self, step):
        self.clear_container()
        self.current_step = step
        self.pages[step]()
        
        if step == 0:
            self.btn_back.config(state="disabled")
            self.btn_next.config(text="Next >", state="normal")
            self.btn_cancel.config(state="normal")
        elif step == 1 or step == 2:
            self.btn_back.config(state="normal")
            self.btn_next.config(text="Next >", state="normal")
            self.btn_cancel.config(state="normal")
        elif step == 3:
            self.btn_back.config(state="disabled")
            self.btn_next.config(text="Install", state="disabled")
            self.btn_cancel.config(state="disabled")
            self.after(500, self.perform_installation)
        elif step == 4:
            self.btn_back.pack_forget()
            self.btn_cancel.pack_forget()
            self.btn_next.config(text="Finish", state="normal", command=self.finish_setup)

    def next_page(self):
        if self.current_step < len(self.pages) - 1:
            self.show_page(self.current_step + 1)

    def prev_page(self):
        if self.current_step > 0:
            self.show_page(self.current_step - 1)

    def create_welcome_page(self):
        title = ttk.Label(self.container, text=f"Welcome to the {APP_NAME} Setup Wizard", font=("Segoe UI", 12, "bold"), wraplength=480)
        title.pack(anchor="w", pady=(0, 15))
        
        desc = ttk.Label(self.container, text=f"This will install {APP_NAME} version {APP_VERSION} on your computer.\\n\\nIt is recommended that you close all other applications before continuing.\\n\\nClick Next to continue, or Cancel to exit Setup.", font=("Segoe UI", 9), wraplength=480)
        desc.pack(anchor="w", pady=5)

    def create_dir_page(self):
        title = ttk.Label(self.container, text="Select Destination Location", font=("Segoe UI", 11, "bold"))
        title.pack(anchor="w", pady=(0, 10))
        
        desc = ttk.Label(self.container, text="Where should School Fee Management System be installed?", font=("Segoe UI", 9))
        desc.pack(anchor="w", pady=(0, 15))
        
        dir_frame = ttk.Frame(self.container)
        dir_frame.pack(fill="x", pady=5)
        
        entry = ttk.Entry(dir_frame, textvariable=self.install_dir, width=45)
        entry.pack(side="left", fill="x", expand=True, padx=(0, 5))
        
        btn_browse = ttk.Button(dir_frame, text="Browse...", command=self.browse_dir)
        btn_browse.pack(side="right")

    def browse_dir(self):
        chosen = filedialog.askdirectory(initialdir=self.install_dir.get(), title="Select Destination Folder")
        if chosen:
            self.install_dir.set(os.path.normpath(chosen))

    def create_tasks_page(self):
        title = ttk.Label(self.container, text="Select Additional Tasks", font=("Segoe UI", 11, "bold"))
        title.pack(anchor="w", pady=(0, 10))
        
        desc = ttk.Label(self.container, text="Select the additional shortcuts you would like Setup to create:", font=("Segoe UI", 9))
        desc.pack(anchor="w", pady=(0, 15))
        
        cb_desktop = ttk.Checkbutton(self.container, text="Create a desktop shortcut", variable=self.create_desktop_shortcut)
        cb_desktop.pack(anchor="w", pady=5)
        
        cb_start = ttk.Checkbutton(self.container, text="Create a Start Menu shortcut", variable=self.create_start_menu)
        cb_start.pack(anchor="w", pady=5)

    def create_install_page(self):
        title = ttk.Label(self.container, text="Installing...", font=("Segoe UI", 11, "bold"))
        title.pack(anchor="w", pady=(0, 10))
        
        self.status_lbl = ttk.Label(self.container, text="Extracting files to destination folder...", font=("Segoe UI", 9))
        self.status_lbl.pack(anchor="w", pady=(0, 15))
        
        self.progress = ttk.Progressbar(self.container, orient="horizontal", mode="determinate", length=480)
        self.progress.pack(fill="x", pady=10)

    def perform_installation(self):
        target_dir = Path(self.install_dir.get())
        target_dir.mkdir(parents=True, exist_ok=True)
        
        src_dir = Path(getattr(sys, "_MEIPASS", os.path.abspath("."))) / "payload"
        
        files_to_copy = ["School Fee Manager.exe", "engine.exe", "School-Fee-Manager.ico"]
        total_files = len(files_to_copy) + 1
        
        for idx, fname in enumerate(files_to_copy):
            src_file = src_dir / fname
            dst_file = target_dir / fname
            if src_file.exists():
                self.status_lbl.config(text=f"Copying {fname}...")
                shutil.copy2(src_file, dst_file)
            self.progress["value"] = ((idx + 1) / total_files) * 80
            self.update()
            time.sleep(0.2)
            
        # Copy frontend static assets if present in payload
        src_frontend = src_dir / "frontend"
        if src_frontend.exists():
            dst_frontend = target_dir / "frontend"
            self.status_lbl.config(text="Extracting frontend static assets...")
            shutil.copytree(src_frontend, dst_frontend, dirs_exist_ok=True)
            
        # Create shortcuts
        exe_path = str(target_dir / EXE_NAME)
        
        if self.create_desktop_shortcut.get():
            self.status_lbl.config(text="Creating desktop shortcut...")
            self.create_shortcut(exe_path, "Desktop", str(target_dir))
            
        if self.create_start_menu.get():
            self.status_lbl.config(text="Creating Start Menu shortcut...")
            self.create_shortcut(exe_path, "StartMenu", str(target_dir))

        # Register uninstaller in Windows Registry
        self.register_uninstall(str(target_dir))
            
        self.progress["value"] = 100
        self.update()
        time.sleep(0.5)
        self.show_page(4)

    def create_shortcut(self, target_exe, location, target_dir_str):
        try:
            ico_file = os.path.join(target_dir_str, "School-Fee-Manager.ico")
            ico_target = ico_file if os.path.exists(ico_file) else f"{target_exe},0"
            ps_script = f'''
            $ws = New-Object -ComObject WScript.Shell
            if ("{location}" -eq "Desktop") {{
                $p = [Environment]::GetFolderPath("Desktop") + "\\\\{APP_NAME}.lnk"
            }} else {{
                $p = [Environment]::GetFolderPath("Programs") + "\\\\{APP_NAME}.lnk"
            }}
            $s = $ws.CreateShortcut($p)
            $s.TargetPath = "{target_exe}"
            $s.WorkingDirectory = "{os.path.dirname(target_exe)}"
            $s.Description = "{APP_NAME}"
            $s.IconLocation = "{ico_target}"
            $s.Save()
            '''
            subprocess.run(["powershell", "-NoProfile", "-Command", ps_script], creationflags=0x08000000, check=True)
        except Exception:
            pass

    def register_uninstall(self, install_path):
        try:
            # 1. Create robust uninstaller script in installation folder
            uninst_script = os.path.join(install_path, "uninstall.cmd")
            uninst_ps1 = os.path.join(install_path, "uninstall.ps1")
            
            ps_content = f'''
            $target = "{install_path}"
            # 1. Terminate running engine or launcher from install directory
            Get-CimInstance Win32_Process | Where-Object {{
                ($_.Name -ieq "engine.exe" -or $_.Name -ieq "School Fee Manager.exe") -and
                ($_.ExecutablePath -like ($target + "*") -or $_.CommandLine -like ("*" + $target + "*"))
            }} | ForEach-Object {{
                try {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }} catch {{}}
            }}
            Start-Sleep -Milliseconds 400

            # 2. Remove desktop and Start Menu shortcuts
            $deskLnk = [Environment]::GetFolderPath("Desktop") + "\\\\{APP_NAME}.lnk"
            $progLnk = [Environment]::GetFolderPath("Programs") + "\\\\{APP_NAME}.lnk"
            if (Test-Path $deskLnk) {{ Remove-Item -Path $deskLnk -Force -ErrorAction SilentlyContinue }}
            if (Test-Path $progLnk) {{ Remove-Item -Path $progLnk -Force -ErrorAction SilentlyContinue }}

            # 3. Delete Application Data (%APPDATA%\\SchoolFeeManager) on Uninstall
            $appDataDir = Join-Path ([Environment]::GetFolderPath("ApplicationData")) "SchoolFeeManager"
            if (Test-Path $appDataDir) {{
                Remove-Item -Path $appDataDir -Recurse -Force -ErrorAction SilentlyContinue
            }}

            # 4. Remove Uninstall Registry Key
            Remove-Item -Path "HKCU:\\\\Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Uninstall\\\\SchoolFeeManager" -Force -ErrorAction SilentlyContinue

            # 5. Remove Installation Directory
            Start-Process -FilePath "cmd.exe" -ArgumentList "/c timeout /t 1 /nobreak >nul & rd /s /q `"$target`"" -WindowStyle Hidden
            '''
            with open(uninst_ps1, "w", encoding="utf-8") as f:
                f.write(ps_content)
                
            cmd_content = "@echo off\\r\\npowershell -NoProfile -ExecutionPolicy Bypass -File \\"" + uninst_ps1 + "\\"\\r\\n"
            with open(uninst_script, "w", encoding="utf-8") as f:
                f.write(cmd_content)


            # 2. Register with Windows Installed Apps
            key_path = r"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SchoolFeeManager"
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key_path) as key:
                winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, APP_NAME)
                winreg.SetValueEx(key, "DisplayVersion", 0, winreg.REG_SZ, APP_VERSION)
                winreg.SetValueEx(key, "Publisher", 0, winreg.REG_SZ, PUBLISHER)
                winreg.SetValueEx(key, "InstallLocation", 0, winreg.REG_SZ, install_path)
                winreg.SetValueEx(key, "UninstallString", 0, winreg.REG_SZ, f'"{uninst_script}"')
                winreg.SetValueEx(key, "QuietUninstallString", 0, winreg.REG_SZ, f'"{uninst_script}"')
                ico_path = os.path.join(install_path, "School-Fee-Manager.ico")
                display_ico = ico_path if os.path.exists(ico_path) else os.path.join(install_path, EXE_NAME)
                winreg.SetValueEx(key, "DisplayIcon", 0, winreg.REG_SZ, display_ico)
        except Exception:
            pass


    def create_finish_page(self):
        title = ttk.Label(self.container, text=f"Completing the {APP_NAME} Setup Wizard", font=("Segoe UI", 12, "bold"), wraplength=480)
        title.pack(anchor="w", pady=(0, 15))
        
        desc = ttk.Label(self.container, text=f"Setup has finished installing {APP_NAME} on your computer.\\n\\nThe application may be launched by selecting the installed shortcuts.\\n\\nClick Finish to exit Setup.", font=("Segoe UI", 9), wraplength=480)
        desc.pack(anchor="w", pady=5)
        
        cb_launch = ttk.Checkbutton(self.container, text=f"Launch {APP_NAME}", variable=self.launch_after)
        cb_launch.pack(anchor="w", pady=15)

    def finish_setup(self):
        if self.launch_after.get():
            target_exe = os.path.join(self.install_dir.get(), EXE_NAME)
            if os.path.exists(target_exe):
                subprocess.Popen([target_exe], cwd=self.install_dir.get())
        self.destroy()

if __name__ == "__main__":
    app = SetupWizard()
    app.mainloop()
"""

def main():
    print("--- Preparing Windows Setup Wizard Build ---")
    payload_dir = Path("build_installer/payload")
    payload_dir.mkdir(parents=True, exist_ok=True)
    
    # Stage binaries, frontend, and official icon for installer packaging
    shutil.copy2("dist/School Fee Manager.exe", payload_dir / "School Fee Manager.exe")
    shutil.copy2("dist/engine.exe", payload_dir / "engine.exe")
    shutil.copy2("assets/School-Fee-Manager.ico", payload_dir / "School-Fee-Manager.ico")
    
    website_out = Path("../website/out")
    if website_out.exists():
        payload_frontend = payload_dir / "frontend" / "out"
        if payload_frontend.exists():
            shutil.rmtree(payload_frontend, ignore_errors=True)
        shutil.copytree(website_out, payload_frontend, dirs_exist_ok=True)
    
    installer_py = Path("build_installer/installer_wizard.py")
    installer_py.write_text(SETUP_SCRIPT, encoding="utf-8")
    
    ico_abs_path = Path("assets/School-Fee-Manager.ico").resolve().as_posix()
    spec_content = f"""# -*- mode: python ; coding: utf-8 -*-
a = Analysis(
    ['{installer_py.resolve().as_posix()}'],
    pathex=[],
    binaries=[],
    datas=[('{payload_dir.resolve().as_posix()}', 'payload')],
    hiddenimports=['winreg', 'tkinter', 'tkinter.ttk', 'tkinter.filedialog', 'tkinter.messagebox'],
    hookspath=[],
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='School-Fee-Manager-Setup-v1.0.0',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],

    runtime_tmpdir=None,
    console=False,
    icon=['{ico_abs_path}'],
)
"""
    spec_file = Path("build_installer/setup_builder.spec")
    spec_file.write_text(spec_content, encoding="utf-8")
    
    print("Compiling School-Fee-Manager-Setup-v1.0.0.exe via PyInstaller...")
    cmd = [sys.executable, "-m", "PyInstaller", str(spec_file), "--clean", "--noconfirm", "--distpath", "../Distributed Software"]
    subprocess.run(cmd, check=True)
    print("Installer compiled successfully into ../Distributed Software/School-Fee-Manager-Setup-v1.0.0.exe!")



if __name__ == "__main__":
    main()


