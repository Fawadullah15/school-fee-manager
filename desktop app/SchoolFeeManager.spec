# -*- mode: python ; coding: utf-8 -*-
import os
import sys
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules

spec_dir = Path(SPECPATH).resolve()
project_root = spec_dir.parent
website_out = project_root / "website" / "out"
ico_path = spec_dir / "assets" / "School-Fee-Manager.ico"

if not website_out.exists() or not (website_out / "index.html").exists():
    raise RuntimeError(
        f"FATAL BUILD ERROR: The authoritative production frontend directory '{website_out}' does not exist or lacks index.html!\n"
        "You must run 'npm run build' inside the 'website/' directory before packaging."
    )

datas_engine = [
    # Urdu PDF labels: bundled Nastaliq text assets (.zlib.b64,
    # decoded+sha256-verified by pdf_i18n; see assets/fonts/README.md)
    (str(spec_dir / 'backend' / 'app' / 'assets' / 'fonts'), 'app/assets/fonts'),
    (str(website_out), 'frontend/out'),
    (str(ico_path), 'assets'),
]

build_info_p = website_out / "build_info.json"
if build_info_p.exists():
    datas_engine.append((str(build_info_p), '.'))

import _sqlite3
sqlite_pyd = Path(_sqlite3.__file__).resolve()
sqlite_dll = sqlite_pyd.parent / "sqlite3.dll"
binaries_engine = []
if sqlite_dll.exists():
    binaries_engine.append((str(sqlite_dll), '.'))

backend_submodules = collect_submodules('backend')

a_engine = Analysis(
    ['engine_entry.py'],
    pathex=[str(spec_dir), str(project_root)],
    binaries=binaries_engine,
    datas=datas_engine,
    hiddenimports=[
        *backend_submodules,
        'uvicorn.logging',
        'uvicorn.loops',
        'uvicorn.loops.auto',
        'uvicorn.loops.asyncio',
        'uvicorn.protocols',
        'uvicorn.protocols.http',
        'uvicorn.protocols.http.auto',
        'uvicorn.protocols.http.h11_impl',
        'uvicorn.protocols.websockets',
        'uvicorn.protocols.websockets.auto',
        'uvicorn.lifespan',
        'uvicorn.lifespan.on',
        'uvicorn.lifespan.off',
        'email_validator',
        'cryptography',
        'sqlite3',
        '_sqlite3',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)

a_launcher = Analysis(
    ['desktop_launcher.py'],
    pathex=[str(spec_dir), str(project_root)],
    binaries=[],
    datas=[(str(ico_path), 'assets')],
    hiddenimports=[
        'webview',
        'webview.platforms.winforms',
        'webview.platforms.edgechromium',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)

pyz_engine = PYZ(a_engine.pure)
pyz_launcher = PYZ(a_launcher.pure)

exe_launcher = EXE(
    pyz_launcher,
    a_launcher.scripts,
    [],
    exclude_binaries=True,
    name='School Fee Manager',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=[str(ico_path)],
)

exe_engine = EXE(
    pyz_engine,
    a_engine.scripts,
    [],
    exclude_binaries=True,
    name='engine',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=[str(ico_path)],
)

coll = COLLECT(
    exe_launcher,
    a_launcher.binaries,
    a_launcher.datas,
    exe_engine,
    a_engine.binaries,
    a_engine.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='SchoolFeeManager',
)
