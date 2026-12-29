"""
Unit and Integration Test Suite for Secure Hardware Fingerprint Engine.
Tests all 16 required test cases for normalization, SHA-256 hashing,
component changes, edge cases, missing components, error handling, and comparison.
"""

import sys
import os
import unittest
from pathlib import Path

# Add desktop app to sys.path
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir / "desktop app"))

from backend.app.core.hardware_fingerprint import (
    HardwareFingerprintEngine,
    normalize_identifier,
    hash_component,
    hardware_fingerprint_engine,
)


class TestHardwareFingerprint(unittest.TestCase):
    def setUp(self):
        self.engine = HardwareFingerprintEngine()
        self.mock_machine_1 = {
            "board": "MB-X99-PRO-12345",
            "cpu": "BFEBFBFF000906EA",
            "disk": "4A1B2C3D",
            "machine_guid": "7b8c9d0e-1f2a-3b4c-5d6e-7f8a9b0c1d2e",
        }
        self.mock_machine_2 = {
            "board": "ASUS-Z790-HERO-9988",
            "cpu": "AFEBFBFF000806EA",
            "disk": "9F8E7D6C",
            "machine_guid": "11223344-5566-7788-99aa-bbccddeeff00",
        }

    # Test 1: Fingerprint is deterministic
    def test_01_fingerprint_is_deterministic(self):
        id_1 = self.engine.build_identity_from_raw(self.mock_machine_1)
        id_2 = self.engine.build_identity_from_raw(self.mock_machine_1)
        self.assertEqual(id_1["fingerprint"], id_2["fingerprint"])
        self.assertEqual(len(id_1["fingerprint"]), 64)
        self.assertEqual(id_1["confidence"], "HIGH")
        self.assertEqual(id_1["available_count"], 4)

    # Test 2: Changing motherboard value changes the fingerprint
    def test_02_changing_motherboard_changes_fingerprint(self):
        id_orig = self.engine.build_identity_from_raw(self.mock_machine_1)
        modified = dict(self.mock_machine_1, board="MB-DIFFERENT-BOARD-999")
        id_mod = self.engine.build_identity_from_raw(modified)
        self.assertNotEqual(id_orig["fingerprint"], id_mod["fingerprint"])
        self.assertNotEqual(id_orig["components"]["board"]["hash"], id_mod["components"]["board"]["hash"])
        self.assertEqual(id_orig["components"]["cpu"]["hash"], id_mod["components"]["cpu"]["hash"])

    # Test 3: Changing CPU value changes the fingerprint
    def test_03_changing_cpu_changes_fingerprint(self):
        id_orig = self.engine.build_identity_from_raw(self.mock_machine_1)
        modified = dict(self.mock_machine_1, cpu="CPU-NEW-CORE-ID-777")
        id_mod = self.engine.build_identity_from_raw(modified)
        self.assertNotEqual(id_orig["fingerprint"], id_mod["fingerprint"])
        self.assertNotEqual(id_orig["components"]["cpu"]["hash"], id_mod["components"]["cpu"]["hash"])
        self.assertEqual(id_orig["components"]["board"]["hash"], id_mod["components"]["board"]["hash"])

    # Test 4: Changing disk value changes the fingerprint
    def test_04_changing_disk_changes_fingerprint(self):
        id_orig = self.engine.build_identity_from_raw(self.mock_machine_1)
        modified = dict(self.mock_machine_1, disk="DISK-SERIAL-NEW-DRIVE")
        id_mod = self.engine.build_identity_from_raw(modified)
        self.assertNotEqual(id_orig["fingerprint"], id_mod["fingerprint"])
        self.assertNotEqual(id_orig["components"]["disk"]["hash"], id_mod["components"]["disk"]["hash"])

    # Test 5: Changing MachineGuid changes the fingerprint
    def test_05_changing_machine_guid_changes_fingerprint(self):
        id_orig = self.engine.build_identity_from_raw(self.mock_machine_1)
        modified = dict(self.mock_machine_1, machine_guid="new-guid-8888-9999-aaaa")
        id_mod = self.engine.build_identity_from_raw(modified)
        self.assertNotEqual(id_orig["fingerprint"], id_mod["fingerprint"])
        self.assertNotEqual(id_orig["components"]["machine_guid"]["hash"], id_mod["components"]["machine_guid"]["hash"])

    # Test 6: Changing an unrelated value does not change the fingerprint
    def test_06_unrelated_values_do_not_affect_fingerprint(self):
        id_orig = self.engine.build_identity_from_raw(self.mock_machine_1)
        modified = dict(self.mock_machine_1, hostname="ADMIN-PC-ROOM2", ip="192.168.1.50", user="Principal")
        id_mod = self.engine.build_identity_from_raw(modified)
        self.assertEqual(id_orig["fingerprint"], id_mod["fingerprint"])

    # Test 7: Whitespace normalization works
    def test_07_whitespace_normalization(self):
        raw_clean = "MB-SERIAL-12345"
        raw_whitespace = "   MB-SERIAL-12345 \t \n  "
        self.assertEqual(normalize_identifier(raw_clean), normalize_identifier(raw_whitespace))
        self.assertEqual(hash_component(normalize_identifier(raw_clean)), hash_component(normalize_identifier(raw_whitespace)))

    # Test 8: Case normalization works
    def test_08_case_normalization(self):
        raw_lower = "mb-serial-12345-cpu-abcd"
        raw_upper = "MB-SERIAL-12345-CPU-ABCD"
        raw_mixed = "Mb-SeRiAl-12345-CpU-aBcD"
        self.assertEqual(normalize_identifier(raw_lower), normalize_identifier(raw_upper))
        self.assertEqual(normalize_identifier(raw_mixed), normalize_identifier(raw_upper))

    # Test 9: Placeholder values are handled correctly
    def test_09_placeholder_values_rejected(self):
        placeholders = [
            "UNKNOWN",
            "NONE",
            "N/A",
            "TO BE FILLED BY O.E.M.",
            "TO BE FILLED BY OEM",
            "DEFAULT STRING",
            "SYSTEM SERIAL NUMBER",
            "00000000",
            "000000000000",
            "FFFFFFFF",
            "XXXXXXX",
            "?????",
            "   ",
            "",
            None,
        ]
        for p in placeholders:
            norm = normalize_identifier(p)
            self.assertIsNone(norm, f"Placeholder {p} should have been rejected but got {norm}")

    # Test 10: Missing hardware components do not crash and structured info is returned
    def test_10_missing_components_handled_gracefully(self):
        partial_machine = {
            "board": "VALID-BOARD-SERIAL",
            "cpu": None,
            "disk": "UNKNOWN",
            "machine_guid": "12345678-abcd-ef01-2345-6789abcdef01",
        }
        identity = self.engine.build_identity_from_raw(partial_machine)
        self.assertIsNotNone(identity["fingerprint"])
        self.assertEqual(identity["available_count"], 2)
        self.assertEqual(identity["confidence"], "LOW")
        self.assertTrue(identity["components"]["board"]["available"])
        self.assertFalse(identity["components"]["cpu"]["available"])
        self.assertIsNone(identity["components"]["cpu"]["hash"])
        self.assertFalse(identity["components"]["disk"]["available"])
        self.assertTrue(identity["components"]["machine_guid"]["available"])

    # Test 11: Two different mocked machines produce different fingerprints
    def test_11_different_machines_produce_different_fingerprints(self):
        id_1 = self.engine.build_identity_from_raw(self.mock_machine_1)
        id_2 = self.engine.build_identity_from_raw(self.mock_machine_2)
        self.assertNotEqual(id_1["fingerprint"], id_2["fingerprint"])

    # Test 12: Component comparison correctly identifies which components changed
    def test_12_component_comparison_identifies_changes(self):
        id_a = self.engine.build_identity_from_raw(self.mock_machine_1)
        mod_b = dict(self.mock_machine_1, board="NEW-BOARD-777", disk="NEW-DISK-888")
        id_b = self.engine.build_identity_from_raw(mod_b)

        comp = self.engine.compare_identities(id_a, id_b)
        self.assertFalse(comp["board_match"])
        self.assertTrue(comp["cpu_match"])
        self.assertFalse(comp["disk_match"])
        self.assertTrue(comp["machine_guid_match"])
        self.assertEqual(comp["matched_components"], 2)
        self.assertEqual(comp["comparable_components"], 4)
        self.assertEqual(comp["match_ratio"], 0.5)
        self.assertFalse(comp["fingerprints_identical"])

    # Test 13: Raw hardware values are never included in the returned production fingerprint
    def test_13_raw_values_never_in_fingerprint_or_diagnostics(self):
        raw_board = "CONFIDENTIAL-SERIAL-998877"
        raw_guid = "SECRET-GUID-11223344"
        test_machine = {
            "board": raw_board,
            "cpu": "INTEL-CPU-1234",
            "disk": "DISK-4321",
            "machine_guid": raw_guid,
        }
        identity = self.engine.build_identity_from_raw(test_machine)
        identity_str = str(identity)
        self.assertNotIn(raw_board, identity_str)
        self.assertNotIn(raw_guid, identity_str)
        self.assertNotIn(raw_board, identity["fingerprint"])

    # Test 14: WMI failure is handled gracefully
    def test_14_wmi_failure_graceful_handling(self):
        raw_with_wmi_fail = {
            "board": None,
            "cpu": None,
            "disk": "4A1B2C3D",
            "machine_guid": "7b8c9d0e-1f2a-3b4c-5d6e-7f8a9b0c1d2e",
        }
        identity = self.engine.build_identity_from_raw(raw_with_wmi_fail)
        self.assertIsNotNone(identity["fingerprint"])
        self.assertEqual(identity["available_count"], 2)
        self.assertEqual(identity["confidence"], "LOW")

    # Test 15: Registry failure is handled gracefully
    def test_15_registry_failure_graceful_handling(self):
        raw_with_reg_fail = {
            "board": "MB-X99-PRO-12345",
            "cpu": "BFEBFBFF000906EA",
            "disk": "4A1B2C3D",
            "machine_guid": None,
        }
        identity = self.engine.build_identity_from_raw(raw_with_reg_fail)
        self.assertIsNotNone(identity["fingerprint"])
        self.assertEqual(identity["available_count"], 3)
        self.assertEqual(identity["confidence"], "MEDIUM")
        self.assertFalse(identity["components"]["machine_guid"]["available"])

    # Test 16: Disk query failure is handled gracefully
    def test_16_disk_failure_graceful_handling(self):
        raw_with_disk_fail = {
            "board": "MB-X99-PRO-12345",
            "cpu": "BFEBFBFF000906EA",
            "disk": None,
            "machine_guid": "7b8c9d0e-1f2a-3b4c-5d6e-7f8a9b0c1d2e",
        }
        identity = self.engine.build_identity_from_raw(raw_with_disk_fail)
        self.assertIsNotNone(identity["fingerprint"])
        self.assertEqual(identity["available_count"], 3)
        self.assertEqual(identity["confidence"], "MEDIUM")
        self.assertFalse(identity["components"]["disk"]["available"])

    # Test 17: Live system diagnostics query test (executes on host OS)
    def test_17_live_system_fingerprint_execution(self):
        diag = hardware_fingerprint_engine.get_diagnostics(force_refresh=True)
        self.assertIn("fingerprint", diag)
        self.assertEqual(len(diag["fingerprint"]), 64)
        self.assertIn(diag["confidence"], ["HIGH", "MEDIUM", "LOW", "UNSAFE"])
        self.assertIsInstance(diag["available_count"], int)
        # Live hardware varies: a VM/container may expose zero
        # identifiers, which must report UNSAFE, never fabricate one.
        self.assertGreaterEqual(diag["available_count"], 0)
        if diag["available_count"] == 0:
            self.assertEqual(diag["confidence"], "UNSAFE")


if __name__ == "__main__":
    unittest.main()
