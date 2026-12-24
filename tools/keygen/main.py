"""
Fee Management — Activation Key Generator
Main entry point to launch GUI or command line generator.
"""

import os
import sys
import json
import argparse
from pathlib import Path

# Initialize stdout/stderr for windowed executables
if sys.stdout is None:
    try:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    except Exception:
        pass
if sys.stderr is None:
    try:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")
    except Exception:
        pass

# Add current dir and parents to sys.path
_current_dir = Path(__file__).resolve().parent
sys.path.insert(0, str(_current_dir))
sys.path.insert(0, str(_current_dir.parent.parent))

try:
    from tools.keygen.core.crypto import KeyManager, LicenseSigner, generate_school_identifier
    from tools.keygen.core.storage import LicenseStorage, STATUS_ACTIVE, STATUS_REPLACED, STATUS_REVOKED, STATUS_DEACTIVATED
except ImportError:
    try:
        from core.crypto import KeyManager, LicenseSigner, generate_school_identifier
        from core.storage import LicenseStorage, STATUS_ACTIVE, STATUS_REPLACED, STATUS_REVOKED, STATUS_DEACTIVATED
    except ImportError:
        from crypto import KeyManager, LicenseSigner, generate_school_identifier
        from storage import LicenseStorage, STATUS_ACTIVE, STATUS_REPLACED, STATUS_REVOKED, STATUS_DEACTIVATED


def run_cli():
    parser = argparse.ArgumentParser(description="Fee Management Activation Key Generator (CLI)")
    parser.add_argument("--school", "-s", default="Licensed School", help="School / Customer Name (Optional)")
    parser.add_argument("--id", "-i", default=None, help="License ID (e.g. FMS-2026-0001)")
    parser.add_argument(
        "--type",
        "-t",
        default="Lifetime",
        choices=["3min", "30min", "1hour", "24hour", "lifetime", "annual", "3_minutes", "30_minutes", "1_hour", "24_hours", "Lifetime", "Annual"],
        help="License Type / Duration",
    )
    parser.add_argument("--issue", default=None, help="Issue date YYYY-MM-DD (defaults to today)")
    parser.add_argument("--expire", default=None, help="Expiration date YYYY-MM-DD (or omitted for Lifetime/Demo)")
    parser.add_argument("--notes", "-n", default=None, help="Administrative notes")
    parser.add_argument("--revoke", default=None, help="Revoke license by License ID")
    parser.add_argument("--deactivate", default=None, help="Deactivate license by License ID")
    parser.add_argument("--reason", default=None, help="Reason for revocation or deactivation")
    parser.add_argument("--search", default=None, help="Search issued licenses by license ID, school name, or notes")
    parser.add_argument("--export-public-key", action="store_true", help="Print public key PEM and exit")
    parser.add_argument("--output-file", "-o", default=None, help="File to write generated license result into")

    args = parser.parse_args()

    km = KeyManager()
    if not km.keys_exist():
        try:
            print("Generating initial Ed25519 key pair...")
        except Exception:
            pass
        km.generate_key_pair(overwrite=False)

    if args.export_public_key:
        pem = km.get_public_key_pem()
        try:
            print("=== ED25519 PUBLIC KEY PEM ===")
            print(pem)
        except Exception:
            pass
        if args.output_file:
            Path(args.output_file).write_text(pem, encoding="utf-8")
        return

    storage = LicenseStorage()

    if args.search:
        results = storage.search_licenses(args.search)
        try:
            print(f"Found {len(results)} license(s) matching '{args.search}':")
            for r in results:
                print(f" - [{r['status']}] {r['license_id']} | {r['school_name']} | {r['license_type']} | Key: {r['license_key']} | Exp: {r['expiration_date'] or 'N/A'}")
        except Exception:
            pass
        if args.output_file:
            Path(args.output_file).write_text(json.dumps(results, indent=2), encoding="utf-8")
        return

    if args.revoke:
        success = storage.revoke_license(args.revoke, reason=args.reason)
        msg = f"License {args.revoke} revoked successfully." if success else f"License {args.revoke} not found."
        try:
            print(msg)
        except Exception:
            pass
        if args.output_file:
            Path(args.output_file).write_text(json.dumps({"success": success, "message": msg}), encoding="utf-8")
        return

    if args.deactivate:
        success = storage.deactivate_license(args.deactivate, reason=args.reason)
        msg = f"License {args.deactivate} deactivated successfully." if success else f"License {args.deactivate} not found."
        try:
            print(msg)
        except Exception:
            pass
        if args.output_file:
            Path(args.output_file).write_text(json.dumps({"success": success, "message": msg}), encoding="utf-8")
        return

    # Generate License
    signer = LicenseSigner(km)
    key, payload = signer.generate_license_key(
        school_name=args.school,
        license_type=args.type,
        issue_date_str=args.issue,
        expiration_date_str=args.expire,
    )

    lic_id = args.id or payload.get("license_id", "FMS-2026-AUTO")
    sch_id = generate_school_identifier(args.school)
    iss_dt = payload.get("issue_date")
    exp_dt = payload.get("expiration_date")

    # Record in local KeyGen history
    storage.record_license(
        license_id=lic_id,
        license_key=key,
        school_name=args.school,
        school_identifier=sch_id,
        license_type=args.type,
        issue_date=iss_dt,
        expiration_date=exp_dt,
        status=STATUS_ACTIVE,
        notes=args.notes or f"Generated via CLI for {args.school}",
    )

    out_obj = {
        "success": True,
        "school": args.school,
        "license_id": lic_id,
        "plan": payload.get("license_label", args.type),
        "expires": exp_dt or ("Never (Lifetime)" if payload.get("is_lifetime") else "Demo timer starts on activation"),
        "key": key,
    }

    try:
        print("\n========================================================")
        print("    FEE MANAGEMENT — ACTIVATION KEY GENERATED           ")
        print("========================================================")
        print(f"School Name:     {args.school}")
        print(f"License ID:      {lic_id}")
        print(f"Plan / Duration: {payload.get('license_label', args.type)}")
        print(f"Expires:         {exp_dt or ('Never (Lifetime)' if payload.get('is_lifetime') else 'Demo timer starts on activation')}")
        print(f"Status:          ACTIVE")
        print("--------------------------------------------------------")
        print(f"Activation Key:  {key}")
        print("========================================================\n")
    except Exception:
        pass

    if args.output_file:
        Path(args.output_file).write_text(json.dumps(out_obj, indent=2), encoding="utf-8")
    
    sys.exit(0)


def main():
    if len(sys.argv) > 1 and not sys.argv[1].startswith("--gui"):
        run_cli()
    else:
        try:
            from tools.keygen.gui.app import launch_gui
        except ImportError:
            try:
                from gui.app import launch_gui
            except ImportError:
                from app import launch_gui
        launch_gui()


if __name__ == "__main__":
    main()
