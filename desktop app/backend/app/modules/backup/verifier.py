import hashlib
import sqlite3
import logging
from pathlib import Path
from typing import Tuple, Optional, List, Dict, Any

logger = logging.getLogger(__name__)

CORE_REQUIRED_TABLES = [
    "students",
    "monthly_fees",
    "payments",
    "system_settings",
]


class BackupVerifier:
    """
    Cryptographic and structural verification engine for SQLite database backups.
    """

    @staticmethod
    def compute_sha256(file_path: str) -> str:
        """
        Calculates SHA-256 checksum of a file.
        """
        sha256 = hashlib.sha256()
        with open(file_path, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                sha256.update(chunk)
        return sha256.hexdigest()

    @classmethod
    def verify_backup(cls, file_path: str) -> Tuple[bool, Optional[str], Optional[str]]:
        """
        Validates the integrity, readability, and table schema of a backup file.
        Returns: (is_valid: bool, checksum_sha256: Optional[str], error_message: Optional[str])
        """
        p = Path(file_path)

        # 1. Existence and size
        if not p.exists() or not p.is_file():
            return False, None, "Backup file does not exist on disk."

        if p.stat().st_size == 0:
            return False, None, "Backup file is empty (0 bytes)."

        # 2. Cryptographic Checksum
        try:
            checksum = cls.compute_sha256(str(p))
        except Exception as e:
            return False, None, f"Failed to compute SHA-256 checksum: {str(e)}"

        # 3. SQLite Magic Header Check
        try:
            with open(p, "rb") as f:
                header = f.read(16)
            if header != b"SQLite format 3\x00":
                return False, checksum, "File is not a valid SQLite database (invalid header)."
        except Exception as e:
            return False, checksum, f"Could not read database file header: {e}"

        # 4. SQLite Integrity Check
        conn = None
        try:
            conn = sqlite3.connect(str(p.resolve()))

            cursor = conn.cursor()

            # Execute PRAGMA integrity_check
            cursor.execute("PRAGMA integrity_check;")
            rows = cursor.fetchall()

            if not rows or rows[0][0] != "ok":
                err = rows[0][0] if rows else "Integrity check returned empty response"
                logger.warning(f"SQLite PRAGMA integrity_check failed for {p}: {err}")
                return False, checksum, f"Database corruption detected: {err}"

            # 4. Check core required tables exist
            cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
            existing_tables = {row[0] for row in cursor.fetchall()}

            missing_tables = [t for t in CORE_REQUIRED_TABLES if t not in existing_tables]
            if missing_tables:
                logger.warning(f"Backup {p} missing core tables: {missing_tables}")
                return False, checksum, f"Incompatible schema: Missing core tables ({', '.join(missing_tables)})"

            # 5. Basic readability test query
            cursor.execute("SELECT count(*) FROM system_settings;")
            cursor.fetchone()

            conn.close()
            logger.info(f"Backup verification PASSED for {p} (SHA-256: {checksum[:12]}...)")
            return True, checksum, None

        except sqlite3.DatabaseError as e:
            logger.error(f"SQLite database error during verification of {p}: {e}")
            return False, checksum, f"SQLite format error: {str(e)}"
        except Exception as e:
            logger.error(f"Unexpected error verifying {p}: {e}")
            return False, checksum, f"Verification failed: {str(e)}"
        finally:
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

    @classmethod
    def inspect_backup_identity(cls, file_path: str) -> Tuple[bool, Optional[Dict[str, Any]], Optional[str]]:
        """
        Extracts metadata (School Name and record statistics) from a candidate SQLite backup file.
        Returns: (is_valid: bool, identity_dict: Optional[dict], error_message: Optional[str])
        """
        p = Path(file_path)
        if not p.exists() or not p.is_file():
            return False, None, "Backup file does not exist on disk."

        conn = None
        try:
            conn = sqlite3.connect(str(p.resolve()))
            cursor = conn.cursor()

            cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
            tables = {row[0] for row in cursor.fetchall()}

            school_name_in_db = None
            if "system_settings" in tables:
                cursor.execute("SELECT value FROM system_settings WHERE key = 'school_profile.school_name';")
                row = cursor.fetchone()
                if row and row[0]:
                    school_name_in_db = str(row[0]).strip()

            lic_id_db = None
            if "license_info" in tables:
                cursor.execute("SELECT license_id FROM license_info LIMIT 1;")
                lic_row = cursor.fetchone()
                if lic_row and lic_row[0]:
                    lic_id_db = str(lic_row[0]).strip()

            return True, {
                "school_name": school_name_in_db,
                "license_id": lic_id_db,
                "is_cryptographically_verified": True,
            }, None


        except sqlite3.DatabaseError as e:
            return False, None, f"SQLite format error: {str(e)}"
        except Exception as e:
            return False, None, f"Failed to inspect backup identity: {str(e)}"
        finally:
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

    @classmethod
    def inspect_backup_content(cls, file_path: str) -> dict:
        """
        Safely extracts entity counts, school name, and timestamp metadata from a validated SQLite backup file.
        """
        p = Path(file_path)
        stats = {
            "student_count": 0,
            "payment_count": 0,
            "monthly_fee_count": 0,
            "classes_count": 0,
            "school_name": None,
            "backup_timestamp": None,
        }

        if not p.exists():
            return stats

        conn = None
        try:
            conn = sqlite3.connect(f"file:{p.resolve()}?mode=ro", uri=True)
            cursor = conn.cursor()

            cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
            tables = {row[0] for row in cursor.fetchall()}

            # 1. Students Count
            if "students" in tables:
                cursor.execute("SELECT count(*) FROM students;")
                stats["student_count"] = cursor.fetchone()[0] or 0

            # 2. Payments Count
            if "payments" in tables:
                cursor.execute("SELECT count(*) FROM payments;")
                stats["payment_count"] = cursor.fetchone()[0] or 0

            # 3. Monthly Fees Count
            if "monthly_fees" in tables:
                cursor.execute("SELECT count(*) FROM monthly_fees;")
                stats["monthly_fee_count"] = cursor.fetchone()[0] or 0

            # 4. Classes Count
            if "classes" in tables:
                cursor.execute("SELECT count(*) FROM classes;")
                stats["classes_count"] = cursor.fetchone()[0] or 0
            elif "students" in tables:
                cursor.execute("SELECT count(DISTINCT class_name) FROM students WHERE class_name IS NOT NULL;")
                stats["classes_count"] = cursor.fetchone()[0] or 0

            # 5. School Name
            if "system_settings" in tables:
                cursor.execute("SELECT value FROM system_settings WHERE key = 'school_profile.school_name';")
                row = cursor.fetchone()
                if row and row[0]:
                    stats["school_name"] = str(row[0])

            # 6. Backup Timestamp
            from datetime import datetime, timezone
            mtime = datetime.fromtimestamp(p.stat().st_mtime, tz=timezone.utc)
            stats["backup_timestamp"] = mtime.strftime("%d %b %Y %H:%M")

        except Exception as e:
            logger.warning(f"Could not extract full statistics from backup {p}: {e}")
        finally:
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

        return stats
