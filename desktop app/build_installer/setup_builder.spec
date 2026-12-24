# -*- mode: python ; coding: utf-8 -*-
import os
import sys
from pathlib import Path

spec_dir = Path(SPECPATH).resolve()
desktop_dir = spec_dir.parent
payload_dir = spec_dir / "payload"
ico_path = desktop_dir / "assets" / "School-Fee-Manager.ico"
icon_arg = [str(ico_path)] if ico_path.exists() else []

a = Analysis(
    [str(spec_dir / "installer_wizard.py")],
    pathex=[str(spec_dir), str(desktop_dir)],
    binaries=[],
    datas=[(str(payload_dir), "payload")],
    hiddenimports=["winreg", "tkinter", "tkinter.ttk", "tkinter.filedialog", "tkinter.messagebox"],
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
    name="School-Fee-Manager-Setup-v1.0.0",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    icon=icon_arg,
)
