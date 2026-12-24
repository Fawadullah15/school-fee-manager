"""
Comprehensive Test Suite for the Quantum AI Ed25519 License Generator.

Validates:
1. KeyManager private/public key loading and cryptographic match
2. Key pair mismatch failure safety
3. Fixed-duration and Lifetime license generation
4. Machine-bound and Unbound license generation
5. Custom module entitlements
6. Input validation (School ID, Branch ID, Machine ID, Product ID)
7. Mandatory self-verification on generation
8. File export (.lic) and file inspection/verification
9. Tampered payload and signature rejection
10. License history database auditing (zero private key leaks)
11. Private key security and zero-disclosure rules
"""

import os
import sys
import json
import base64
import pytest
from pathlib import Path
from datetime import datetime, timezone, timedelta

# Ensure tools/keygen is in sys.path
keygen_root = Path(__file__).resolve().parent.parent
if str(keygen_root) not in sys.path:
    sys.path.insert(0, str(keygen_root))

from core.crypto import (
    KeyManager,
    LicenseSigner,
    SUPPORTED_MODULES,
    PRODUCT_ID,
    DEFAULT_KEY_ID,
    validate_school_id,
    validate_branch_id,
    validate_machine_id,
    canonicalize_payload,
    LicenseVerificationResult,
)
from core.storage import LicenseHistoryStorage
from cryptography.hazmat.primitives.asymmetric import ed25519
from cryptography.hazmat.primitives import serialization


@pytest.fixture
def keygen_fixture(tmp_path):
    """Sets up an isolated KeyManager, Signer, and History Storage environment."""
    keys_dir = tmp_path / "keys"
    keys_dir.mkdir(parents=True, exist_ok=True)
    exports_dir = tmp_path / "exports"
    exports_dir.mkdir(parents=True, exist_ok=True)
    db_path = tmp_path / "test_history.db"

    # Generate a fresh test key pair
    priv_key = ed25519.Ed25519PrivateKey.generate()
    pub_key = priv_key.public_key()

    priv_pem = priv_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    pub_pem = pub_key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )

    (keys_dir / "production_private_key.pem").write_bytes(priv_pem)
    (keys_dir / "production_public_key.pem").write_bytes(pub_pem)

    km = KeyManager(keys_dir=keys_dir, key_id="test-ed25519-v1")
    signer = LicenseSigner(km)
    storage = LicenseHistoryStorage(db_path=db_path)

    return {
        "keys_dir": keys_dir,
        "exports_dir": exports_dir,
        "km": km,
        "signer": signer,
        "storage": storage,
        "priv_pem": priv_pem.decode("utf-8"),
        "pub_pem": pub_pem.decode("utf-8"),
    }


# ==============================================================================
# 1. Key Manager & Security Safety Tests
# ==============================================================================

def test_01_key_manager_loads_valid_keypair(keygen_fixture):
    """Verify KeyManager correctly loads matching Ed25519 private and public keys."""
    km = keygen_fixture["km"]
    assert km.private_key is not None
    assert km.public_key is not None
    assert km.key_id == "test-ed25519-v1"


def test_02_key_manager_missing_key_fails_safely(tmp_path):
    """Verify KeyManager raises FileNotFoundError if private key is missing."""
    empty_dir = tmp_path / "empty_keys"
    empty_dir.mkdir(parents=True, exist_ok=True)
    with pytest.raises(FileNotFoundError):
        KeyManager(keys_dir=empty_dir)


def test_03_key_manager_mismatched_keypair_fails(tmp_path):
    """Verify KeyManager refuses to start if public and private keys do not match."""
    keys_dir = tmp_path / "mismatch_keys"
    keys_dir.mkdir(parents=True, exist_ok=True)

    # Key pair 1
    priv1 = ed25519.Ed25519PrivateKey.generate()
    # Key pair 2
    priv2 = ed25519.Ed25519PrivateKey.generate()
    pub2 = priv2.public_key()

    priv1_pem = priv1.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    pub2_pem = pub2.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )

    (keys_dir / "production_private_key.pem").write_bytes(priv1_pem)
    (keys_dir / "production_public_key.pem").write_bytes(pub2_pem)

    with pytest.raises(RuntimeError, match="SECURITY MISMATCH"):
        KeyManager(keys_dir=keys_dir)


# ==============================================================================
# 2. License Generation Tests
# ==============================================================================

def test_04_generate_fixed_duration_license(keygen_fixture):
    """Verify generating a standard 1-year signed license."""
    signer = keygen_fixture["signer"]
    exp_date = (datetime.now(timezone.utc) + timedelta(days=365)).strftime("%Y-%m-%dT23:59:59Z")

    lic = signer.create_and_sign_license(
        school_id="ALPHA-SCHOOL-01",
        branch_id="MAIN",
        expiry_date=exp_date,
        is_lifetime=False,
    )

    assert "payload" in lic
    assert "signature" in lic
    assert lic["key_id"] == "test-ed25519-v1"

    p = lic["payload"]
    assert p["school_id"] == "ALPHA-SCHOOL-01"
    assert p["branch_id"] == "MAIN"
    assert p["product_id"] == PRODUCT_ID
    assert p["expiry_date"] == exp_date
    assert p["machine_id"] is None
    assert len(p["enabled_modules"]) == len(SUPPORTED_MODULES)


def test_05_generate_lifetime_license(keygen_fixture):
    """Verify generating a lifetime license sets expiry_date to null."""
    signer = keygen_fixture["signer"]
    lic = signer.create_and_sign_license(
        school_id="BETA-ACADEMY-02",
        branch_id="CAMPUS-A",
        is_lifetime=True,
    )

    p = lic["payload"]
    assert p["expiry_date"] is None
    assert p["school_id"] == "BETA-ACADEMY-02"


def test_06_generate_machine_bound_license(keygen_fixture):
    """Verify generating a machine-bound license embeds normalized machine_id."""
    signer = keygen_fixture["signer"]
    mid = "a" * 64
    lic = signer.create_and_sign_license(
        school_id="GAMMA-INSTITUTE",
        branch_id="MAIN",
        machine_id=mid,
        is_lifetime=True,
    )

    p = lic["payload"]
    assert p["machine_id"] == mid


def test_07_generate_custom_module_license(keygen_fixture):
    """Verify specifying a subset of enabled modules."""
    signer = keygen_fixture["signer"]
    custom_mods = ["fees", "students", "reports"]

    lic = signer.create_and_sign_license(
        school_id="DELTA-COLLEGE",
        branch_id="MAIN",
        enabled_modules=custom_mods,
        is_lifetime=True,
    )

    p = lic["payload"]
    assert p["enabled_modules"] == sorted(custom_mods)


# ==============================================================================
# 3. Input Validation Tests
# ==============================================================================

def test_08_invalid_school_id_rejected(keygen_fixture):
    """Verify invalid school ID formats are rejected."""
    signer = keygen_fixture["signer"]
    with pytest.raises(ValueError, match="School ID"):
        signer.create_and_sign_license(school_id="", branch_id="MAIN")

    with pytest.raises(ValueError, match="School ID"):
        signer.create_and_sign_license(school_id="AB", branch_id="MAIN")  # Too short


def test_09_invalid_branch_id_rejected(keygen_fixture):
    """Verify invalid branch ID formats are rejected."""
    signer = keygen_fixture["signer"]
    with pytest.raises(ValueError, match="Branch ID"):
        signer.create_and_sign_license(school_id="SCHOOL-01", branch_id="")


def test_10_invalid_machine_id_rejected(keygen_fixture):
    """Verify malformed machine ID is rejected."""
    signer = keygen_fixture["signer"]
    with pytest.raises(ValueError, match="Machine ID"):
        signer.create_and_sign_license(
            school_id="SCHOOL-01",
            branch_id="MAIN",
            machine_id="short_invalid_hash",
        )


def test_11_unsupported_product_id_rejected(keygen_fixture):
    """Verify unsupported product ID is rejected."""
    signer = keygen_fixture["signer"]
    with pytest.raises(ValueError, match="Unsupported Product ID"):
        signer.create_and_sign_license(
            school_id="SCHOOL-01",
            branch_id="MAIN",
            product_id="WRONG_PRODUCT_APP",
        )


def test_12_empty_modules_list_rejected(keygen_fixture):
    """Verify license with zero enabled modules is rejected."""
    signer = keygen_fixture["signer"]
    with pytest.raises(ValueError, match="module"):
        signer.create_and_sign_license(
            school_id="SCHOOL-01",
            branch_id="MAIN",
            enabled_modules=[],
        )


# ==============================================================================
# 4. Cryptographic Verification & Tamper Detection Tests
# ==============================================================================

def test_13_generated_license_verifies_successfully(keygen_fixture):
    """Verify verify_license passes for legitimate license."""
    signer = keygen_fixture["signer"]
    lic = signer.create_and_sign_license(
        school_id="VERIFY-SCH-01",
        branch_id="MAIN",
        is_lifetime=True,
    )

    res: LicenseVerificationResult = signer.verify_license(lic)
    assert res.valid is True
    assert res.reason == "VALID"
    assert res.school_id == "VERIFY-SCH-01"


def test_14_tampered_payload_rejected(keygen_fixture):
    """Verify altering any field in payload fails verification."""
    signer = keygen_fixture["signer"]
    lic = signer.create_and_sign_license(
        school_id="ORIGINAL-SCH",
        branch_id="MAIN",
        is_lifetime=True,
    )

    lic["payload"]["school_id"] = "TAMPERED-SCH"
    res = signer.verify_license(lic)
    assert res.valid is False
    assert res.reason == "INVALID_SIGNATURE"


def test_15_tampered_signature_rejected(keygen_fixture):
    """Verify corrupted signature is rejected."""
    signer = keygen_fixture["signer"]
    lic = signer.create_and_sign_license(
        school_id="ORIGINAL-SCH",
        branch_id="MAIN",
        is_lifetime=True,
    )

    lic["signature"] = base64.b64encode(os.urandom(64)).decode("utf-8")
    res = signer.verify_license(lic)
    assert res.valid is False
    assert res.reason == "INVALID_SIGNATURE"


# ==============================================================================
# 5. File Export and Re-Verification Tests
# ==============================================================================

def test_16_export_and_reverify_file(keygen_fixture):
    """Verify exporting a .lic file and reloading it for verification."""
    signer = keygen_fixture["signer"]
    exports_dir = keygen_fixture["exports_dir"]

    lic = signer.create_and_sign_license(
        school_id="EXPORT-SCH-01",
        branch_id="BRANCH-1",
        is_lifetime=True,
    )

    file_path = signer.export_license_file(lic, output_dir=exports_dir)
    assert file_path.exists()
    assert file_path.suffix == ".lic"

    file_content = file_path.read_text(encoding="utf-8")
    res = signer.verify_license(file_content)
    assert res.valid is True
    assert res.school_id == "EXPORT-SCH-01"


# ==============================================================================
# 6. License History Storage & Security Isolation Tests
# ==============================================================================

def test_17_storage_records_and_searches_licenses(keygen_fixture):
    """Verify storage records licenses and supports search."""
    storage = keygen_fixture["storage"]

    storage.record_license(
        license_id="LIC-TEST-001",
        school_id="SCH-HIST-01",
        branch_id="MAIN",
        product_id=PRODUCT_ID,
        issue_date="2026-09-02T00:00:00Z",
        expiry_date=None,
        is_lifetime=True,
        machine_id=None,
        enabled_modules=["fees", "students"],
        key_id="test-ed25519-v1",
        school_name="History Test School",
    )

    records = storage.get_all_records()
    assert len(records) == 1
    assert records[0]["license_id"] == "LIC-TEST-001"
    assert records[0]["school_name"] == "History Test School"

    found = storage.search_records("HIST-01")
    assert len(found) == 1


def test_18_zero_private_key_leak_in_lic_file_or_db(keygen_fixture):
    """Verify that neither .lic files nor the history DB contain private key strings."""
    signer = keygen_fixture["signer"]
    exports_dir = keygen_fixture["exports_dir"]
    storage = keygen_fixture["storage"]

    lic = signer.create_and_sign_license(
        school_id="SECRET-TEST-SCH",
        branch_id="MAIN",
        is_lifetime=True,
    )
    fpath = signer.export_license_file(lic, output_dir=exports_dir)

    lic_text = fpath.read_text(encoding="utf-8")
    assert "PRIVATE KEY" not in lic_text
    assert "private" not in lic_text.lower() or "private_key" not in lic_text

    db_path = storage.db_path
    db_bytes = db_path.read_bytes()
    assert b"PRIVATE KEY" not in db_bytes
    assert b"BEGIN PRIVATE KEY" not in db_bytes
