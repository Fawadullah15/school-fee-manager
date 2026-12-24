"""
Standalone PyInstaller Build Script for Fee Management Activation Key Generator
Builds release/KeyGenerator/Fee-Management-Key-Generator.exe
"""

import os
import sys
import subprocess
from pathlib import Path

def main():
    keygen_dir = Path(__file__).resolve().parent
    entry_point = keygen_dir / "main.py"
    output_dir = keygen_dir / "dist"
    work_dir = keygen_dir / "build"
    output_dir.mkdir(parents=True, exist_ok=True)
    icon_path = keygen_dir.parent.parent / "desktop app" / "assets" / "School-Fee-Manager.ico"

    print("--- Building Standalone Activation Key Generator Executable ---")
    print(f"Entry point: {entry_point}")
    print(f"Output directory: {output_dir}")

    import _sqlite3
    sqlite_pyd = Path(_sqlite3.__file__).resolve()
    sqlite_dll = sqlite_pyd.parent / "sqlite3.dll"
    if not sqlite_dll.exists():
        for root, dirs, files in os.walk(sys.base_prefix):
            if "sqlite3.dll" in files:
                sqlite_dll = Path(root) / "sqlite3.dll"
                break

    binaries_flags = []
    if sqlite_dll.exists():
        binaries_flags = [f"--add-binary={sqlite_dll};."]

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        str(entry_point),
        "--name=School-Fee-Manager-License-Key-Generator",
        "--onefile",
        "--windowed",
        "--noupx",
        "--clean",
        "--noconfirm",
        f"--distpath={output_dir}",
        f"--workpath={work_dir}",
        f"--paths={keygen_dir}",
        f"--paths={keygen_dir.parent.parent}",
        f"--icon={icon_path}",
        f"--add-data={keygen_dir / 'core'};core",
        f"--add-data={keygen_dir / 'gui'};gui",
        *binaries_flags,
        "--hidden-import=gui",
        "--hidden-import=gui.app",
        "--hidden-import=core",
        "--hidden-import=core.crypto",
        "--hidden-import=core.storage",
        "--hidden-import=tools.keygen.gui.app",
        "--hidden-import=tools.keygen.core.crypto",
        "--hidden-import=tools.keygen.core.storage",
        "--hidden-import=cryptography",
        "--hidden-import=cryptography.hazmat.primitives.asymmetric.ed25519",
        "--hidden-import=cryptography.hazmat.primitives.serialization",
        "--hidden-import=tkinter",
        "--hidden-import=tkinter.ttk",
        "--hidden-import=tkinter.filedialog",
        "--hidden-import=tkinter.messagebox",
        "--hidden-import=sqlite3",
        "--hidden-import=_sqlite3",
    ]

    subprocess.run(cmd, cwd=str(keygen_dir), check=True)
    exe_file = output_dir / "School-Fee-Manager-License-Key-Generator.exe"
    print("\nSUCCESS: Standalone License Key Generator compiled successfully!")
    print(f"Binary location: {exe_file}")

    # Copy to Distributed Software/KeyGenerator
    dist_keygen_dir = keygen_dir.parent.parent / "Distributed Software" / "KeyGenerator"
    dist_keygen_dir.mkdir(parents=True, exist_ok=True)
    import shutil
    target_dist_exe = dist_keygen_dir / "School-Fee-Manager-License-Key-Generator.exe"
    shutil.copy2(exe_file, target_dist_exe)
    print(f"Copied release package to: {target_dist_exe}")





if __name__ == "__main__":
    main()


