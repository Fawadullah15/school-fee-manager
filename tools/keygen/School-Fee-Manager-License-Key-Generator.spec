# -*- mode: python ; coding: utf-8 -*-


a = Analysis(
    ['E:\\Antigravity IDE\\Antigravity IDE\\tools\\keygen\\main.py'],
    pathex=['E:\\Antigravity IDE\\Antigravity IDE\\tools\\keygen', 'E:\\Antigravity IDE\\Antigravity IDE'],
    binaries=[('C:\\Program Files\\WindowsApps\\PythonSoftwareFoundation.Python.3.13_3.13.3824.0_x64__qbz5n2kfra8p0\\DLLs\\sqlite3.dll', '.')],
    datas=[('E:\\Antigravity IDE\\Antigravity IDE\\tools\\keygen\\core', 'core'), ('E:\\Antigravity IDE\\Antigravity IDE\\tools\\keygen\\gui', 'gui')],
    hiddenimports=['gui', 'gui.app', 'core', 'core.crypto', 'core.storage', 'tools.keygen.gui.app', 'tools.keygen.core.crypto', 'tools.keygen.core.storage', 'cryptography', 'cryptography.hazmat.primitives.asymmetric.ed25519', 'cryptography.hazmat.primitives.serialization', 'tkinter', 'tkinter.ttk', 'tkinter.filedialog', 'tkinter.messagebox', 'sqlite3', '_sqlite3'],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='School-Fee-Manager-License-Key-Generator',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=['E:\\Antigravity IDE\\Antigravity IDE\\desktop app\\assets\\School-Fee-Manager.ico'],
)
