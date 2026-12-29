# -*- mode: python ; coding: utf-8 -*-

import os

import sys

from pathlib import Path



spec_dir = Path(SPECPATH).resolve()

project_root = spec_dir.parent

website_out = project_root / "website" / "out"



# Permanent Architectural Guard: Ensure no obsolete desktop app/frontend exists

obsolete_frontend = spec_dir / "frontend"

if obsolete_frontend.exists():

    raise RuntimeError(

        f"FATAL BUILD ERROR: Obsolete directory '{obsolete_frontend}' detected!\n"

        "The single authoritative frontend source of truth is 'website/'. "

        "Delete 'desktop app/frontend/' before proceeding."

    )



# Stale-Build & Missing Frontend Validation

if not website_out.exists() or not (website_out / "index.html").exists():

    raise RuntimeError(

        f"FATAL BUILD ERROR: The authoritative production frontend directory '{website_out}' does not exist or lacks index.html!\n"

        "You must run 'npm run build' inside the 'website/' directory before packaging engine.exe."

    )





print(f"--> [engine.spec] Packaging authoritative frontend from: {website_out}")



datas_list = [
    # Urdu PDF labels: bundled Nastaliq text assets (.zlib.b64,
    # decoded+sha256-verified by pdf_i18n; see assets/fonts/README.md)
    (str(spec_dir / 'backend' / 'app' / 'assets' / 'fonts'), 'app/assets/fonts'),

    (str(website_out), 'frontend/out'),

]



# Include build_info.json if present

build_info_p = website_out / "build_info.json"

if build_info_p.exists():

    datas_list.append((str(build_info_p), '.'))



import _sqlite3

sqlite_pyd = Path(_sqlite3.__file__).resolve()

sqlite_dll = sqlite_pyd.parent / "sqlite3.dll"

binaries_list = []

if sqlite_dll.exists():

    binaries_list.append((str(sqlite_dll), '.'))



from PyInstaller.utils.hooks import collect_submodules



backend_submodules = collect_submodules('backend')



a = Analysis(

    ['engine_entry.py'],

    pathex=[str(spec_dir), str(project_root)],

    binaries=binaries_list,

    datas=datas_list,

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

pyz = PYZ(a.pure)



exe = EXE(

    pyz,

    a.scripts,

    a.binaries,

    a.datas,

    [],

    name='engine',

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

    icon=['assets/School-Fee-Manager.ico'],

)




