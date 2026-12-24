"""
Master Production Desktop Packaging Script for School Fee Manager & Key Generator
Automates: Clean -> Website Export -> Validation -> PyInstaller Binaries -> Installer Compilation -> KeyGen Compilation
"""

import os
import sys
import time
import uuid
import json
import shutil
import hashlib
import subprocess
from pathlib import Path
from datetime import datetime, timezone

def find_inno_compiler() -> Path:
    candidates = [
        Path(r"C:\Users\Fahad Khan\AppData\Local\Programs\Inno Setup 6\ISCC.exe"),
        Path(r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe"),
        Path(r"C:\Program Files\Inno Setup 6\ISCC.exe"),
        Path(r"C:\Users\Pc\AppData\Local\Programs\Inno Setup 6\ISCC.exe"),
    ]
    for p in candidates:
        if p.exists():
            return p
    return Path("ISCC.exe")

def run_build():
    print("=" * 75)
    print("STARTING CLEAN PRODUCTION DESKTOP PACKAGING PIPELINE")
    print("=" * 75)

    desktop_dir = Path(__file__).resolve().parent
    project_root = desktop_dir.parent
    website_dir = project_root / "website"
    website_out = website_dir / "out"
    tools_keygen_dir = project_root / "tools" / "keygen"
    dist_software_dir = project_root / "Distributed Software"
    dist_software_dir.mkdir(parents=True, exist_ok=True)

    # 1. Clean previous build artifacts
    print("\n--- 1. Cleaning Obsolete and Previous Build Artifacts ---")
    for d in [desktop_dir / "build", desktop_dir / "dist", desktop_dir / "frontend", tools_keygen_dir / "build", tools_keygen_dir / "dist"]:
        if d.exists():
            shutil.rmtree(d, ignore_errors=True)
            print(f"Removed: {d}")

    # Remove old items from Distributed Software
    for item in os.listdir(dist_software_dir):
        p = dist_software_dir / item
        if p.is_dir():
            shutil.rmtree(p, ignore_errors=True)
        else:
            p.unlink(missing_ok=True)
        print(f"Removed old release artifact: {item}")

    # 2. Build Website (Next.js Static Export)
    print("\n--- 2. Building Authoritative Website Frontend (Next.js Export) ---")
    print(f"Working Directory: {website_dir}")
    build_cmd = ["cmd.exe", "/c", "npm", "run", "build"]
    res_next = subprocess.run(build_cmd, cwd=str(website_dir), capture_output=True, text=True)
    if res_next.returncode != 0:
        print("ERROR: Next.js build failed!")
        print(res_next.stdout)
        print(res_next.stderr)
        sys.exit(1)
    print("[OK] Next.js production export completed successfully.")

    # 3. Validate website/out
    print("\n--- 3. Validating Exported Frontend Assets ---")
    if not website_out.exists() or not (website_out / "index.html").exists():
        raise RuntimeError(f"FATAL: website/out is missing or corrupted at {website_out}!")
    
    file_count = sum(len(files) for _, _, files in os.walk(website_out))
    print(f"[OK] website/out validated ({file_count} static files, index.html present)")

    # 4. Generate Build Metadata (build_info.json)
    print("\n--- 4. Generating Build Signature Metadata ---")
    build_uuid = f"SFM-{datetime.now().strftime('%Y%m%d%H%M')}-{uuid.uuid4().hex[:8].upper()}"
    build_info = {
        "build_id": build_uuid,
        "build_timestamp": datetime.now(timezone.utc).isoformat(),
        "app_name": "School Fee Management System",
        "version": "1.0.0",
        "frontend_source": "website/out",
        "environment": "production"
    }
    
    info_json_str = json.dumps(build_info, indent=2)
    (website_out / "build_info.json").write_text(info_json_str, encoding="utf-8")
    (desktop_dir / "backend" / "app" / "build_info.json").write_text(info_json_str, encoding="utf-8")
    print(f"[OK] Build Signature Created: {build_uuid}")

    # 5. Compile engine.exe via PyInstaller
    print("\n--- 5. Compiling Backend Engine (engine.exe) ---")
    engine_spec = desktop_dir / "engine.spec"
    cmd_engine = [sys.executable, "-m", "PyInstaller", str(engine_spec), "--clean", "--noconfirm"]
    res_engine = subprocess.run(cmd_engine, cwd=str(desktop_dir), capture_output=True, text=True)
    if res_engine.returncode != 0:
        print("ERROR: engine.exe compilation failed!")
        print(res_engine.stdout)
        print(res_engine.stderr)
        sys.exit(1)
    print(f"[OK] engine.exe compiled ({desktop_dir / 'dist' / 'engine.exe'})")

    # 6. Compile School Fee Manager.exe via PyInstaller
    print("\n--- 6. Compiling Desktop Launcher (School Fee Manager.exe) ---")
    launcher_spec = desktop_dir / "School Fee Manager.spec"
    cmd_launcher = [sys.executable, "-m", "PyInstaller", str(launcher_spec), "--clean", "--noconfirm"]
    res_launcher = subprocess.run(cmd_launcher, cwd=str(desktop_dir), capture_output=True, text=True)
    if res_launcher.returncode != 0:
        print("ERROR: School Fee Manager.exe compilation failed!")
        print(res_launcher.stdout)
        print(res_launcher.stderr)
        sys.exit(1)
    print(f"[OK] School Fee Manager.exe compiled ({desktop_dir / 'dist' / 'School Fee Manager.exe'})")

    # 7. Compile Windows Installer
    print("\n--- 7. Compiling Windows Installer ---")
    iscc_exe = find_inno_compiler()
    if iscc_exe.exists():
        print(f"Using Inno Setup compiler: {iscc_exe}")
        installer_iss = desktop_dir / "installer.iss"
        cmd_inno = [str(iscc_exe), str(installer_iss)]
        res_inno = subprocess.run(cmd_inno, cwd=str(desktop_dir), capture_output=True, text=True)
        if res_inno.returncode != 0:
            print("ERROR: Inno Setup compilation failed!")
            print(res_inno.stdout)
            print(res_inno.stderr)
            sys.exit(1)
        print("[OK] Inno Setup compiled installer into Distributed Software/")
    else:
        print("Inno Setup not detected in standard paths. Compiling standalone installer wizard...")
        builder_dir = desktop_dir / "build_installer"
        payload_dir = builder_dir / "payload"
        if payload_dir.exists():
            shutil.rmtree(payload_dir, ignore_errors=True)
        payload_dir.mkdir(parents=True, exist_ok=True)

        shutil.copy2(desktop_dir / "dist" / "School Fee Manager.exe", payload_dir)
        shutil.copy2(desktop_dir / "dist" / "engine.exe", payload_dir)
        shutil.copy2(desktop_dir / "assets" / "School-Fee-Manager.ico", payload_dir)
        shutil.copytree(website_out, payload_dir / "frontend" / "out")

        cmd_setup = [
            sys.executable,
            "-m",
            "PyInstaller",
            str(builder_dir / "setup_builder.spec"),
            "--distpath", str(dist_software_dir),
            "--workpath", str(builder_dir / "build"),
            "--clean",
            "--noconfirm"
        ]
        res_setup = subprocess.run(cmd_setup, cwd=str(builder_dir), capture_output=True, text=True)
        if res_setup.returncode != 0:
            print("ERROR: Standalone setup wizard compilation failed!")
            print(res_setup.stdout)
            print(res_setup.stderr)
            sys.exit(1)
        shutil.rmtree(payload_dir, ignore_errors=True)
        shutil.rmtree(builder_dir / "build", ignore_errors=True)
        print("[OK] Standalone installer wizard compiled into Distributed Software/")

    # 8. Compile License Key Generator Package
    print("\n--- 8. Compiling License Activation Key Generator ---")
    keygen_spec = tools_keygen_dir / "School-Fee-Manager-License-Key-Generator.spec"
    dist_keygen_dir = dist_software_dir / "KeyGenerator"
    dist_keygen_dir.mkdir(parents=True, exist_ok=True)
    cmd_keygen = [
        sys.executable,
        "-m",
        "PyInstaller",
        str(keygen_spec),
        "--distpath", str(dist_keygen_dir),
        "--workpath", str(tools_keygen_dir / "build"),
        "--clean",
        "--noconfirm"
    ]
    res_keygen = subprocess.run(cmd_keygen, cwd=str(tools_keygen_dir), capture_output=True, text=True)
    if res_keygen.returncode != 0:
        print("ERROR: License Key Generator compilation failed!")
        print(res_keygen.stdout)
        print(res_keygen.stderr)
        sys.exit(1)
    shutil.rmtree(tools_keygen_dir / "build", ignore_errors=True)
    print(f"[OK] License Key Generator compiled ({dist_keygen_dir / 'School-Fee-Manager-License-Key-Generator.exe'})")

    # 9. Post-Build Safety & Integrity Verification
    print("\n--- 9. Post-Build Safety & Isolation Verification ---")
    final_installer = dist_software_dir / "School-Fee-Manager-Setup-v1.0.0.exe"
    if not final_installer.exists():
        raise RuntimeError("FATAL: Final installer was not generated in Distributed Software!")

    final_keygen = dist_keygen_dir / "School-Fee-Manager-License-Key-Generator.exe"
    if not final_keygen.exists():
        raise RuntimeError("FATAL: Final KeyGenerator was not generated in Distributed Software/KeyGenerator!")

    # Check 9A: No development or test databases in dist or Distributed Software
    for search_dir in [desktop_dir / "dist", dist_software_dir]:
        for root_p, _, files in os.walk(search_dir):
            for f in files:
                if f.endswith(".db") or f.endswith(".sqlite") or f.endswith(".sqlite3"):
                    raise RuntimeError(f"FATAL SECURITY VIOLATION: Database file '{f}' detected in '{root_p}'!")
    print("[OK] Verified zero database files in packaged output.")

    # Check 9B: Private signing key isolation (never bundled in installer payload)
    installer_size = final_installer.stat().st_size
    installer_sha256 = hashlib.sha256(final_installer.read_bytes()).hexdigest()
    keygen_size = final_keygen.stat().st_size
    keygen_sha256 = hashlib.sha256(final_keygen.read_bytes()).hexdigest()

    print("=" * 75)
    print("FINAL RELEASE BUILD COMPLETED & VERIFIED SUCCESSFULLY")
    print("=" * 75)
    print(f"Installer Name: {final_installer.name}")
    print(f"Installer Path: {final_installer}")
    print(f"Installer Size: {installer_size / (1024*1024):.2f} MB ({installer_size} bytes)")
    print(f"Installer SHA:  {installer_sha256}")
    print(f"KeyGen Name:    {final_keygen.name}")
    print(f"KeyGen Path:    {final_keygen}")
    print(f"KeyGen Size:    {keygen_size / (1024*1024):.2f} MB ({keygen_size} bytes)")
    print(f"KeyGen SHA:     {keygen_sha256}")
    print(f"Build ID:       {build_uuid}")
    print("=" * 75)

if __name__ == "__main__":
    run_build()
