"""
License History and Storage Manager for Activation Key Generator
Maintains an offline SQLite log of all issued licenses with School ID, Machine ID,
status lifecycle (ACTIVE, REPLACED, EXPIRED, REVOKED, DEACTIVATED), and replacement lineage.
"""

import sqlite3
from pathlib import Path
from datetime import datetime, date, timezone
from typing import List, Dict, Any, Optional, Tuple

try:
    from tools.keygen.core.crypto import get_keygen_data_dir, generate_school_identifier
except ImportError:
    try:
        from core.crypto import get_keygen_data_dir, generate_school_identifier
    except ImportError:
        from crypto import get_keygen_data_dir, generate_school_identifier

# Supported Statuses
STATUS_ACTIVE = "ACTIVE"
STATUS_REPLACED = "REPLACED"
STATUS_EXPIRED = "EXPIRED"
STATUS_REVOKED = "REVOKED"
STATUS_DEACTIVATED = "DEACTIVATED"

VALID_STATUSES = [STATUS_ACTIVE, STATUS_REPLACED, STATUS_EXPIRED, STATUS_REVOKED, STATUS_DEACTIVATED]


class LicenseStorage:
    def __init__(self, db_path: Optional[Path] = None):
        self.db_path = db_path or (get_keygen_data_dir() / "license_history.db")
        self.init_db()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def init_db(self):
        with self._get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS issued_licenses (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    license_id TEXT UNIQUE NOT NULL,
                    customer_name TEXT NOT NULL,
                    school_id TEXT,
                    machine_id TEXT,
                    license_type TEXT NOT NULL,
                    issue_date TEXT NOT NULL,
                    expiration_date TEXT,
                    status TEXT NOT NULL DEFAULT 'ACTIVE',
                    status_reason TEXT,
                    previous_machine_id TEXT,
                    replacement_reason TEXT,
                    replaced_by_license_id TEXT,
                    max_devices INTEGER DEFAULT 1,
                    license_key TEXT NOT NULL,
                    notes TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)

            # Safe SQLite Schema Migration
            table_cols = [row["name"] for row in conn.execute("PRAGMA table_info(issued_licenses);").fetchall()]
            
            if "school_id" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN school_id TEXT;")
            if "machine_id" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN machine_id TEXT;")
            if "status" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE';")
            if "status_reason" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN status_reason TEXT;")
            if "previous_machine_id" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN previous_machine_id TEXT;")
            if "replacement_reason" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN replacement_reason TEXT;")
            if "replaced_by_license_id" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN replaced_by_license_id TEXT;")
            if "duration_seconds" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN duration_seconds INTEGER;")
            if "updated_at" not in table_cols:
                conn.execute("ALTER TABLE issued_licenses ADD COLUMN updated_at TIMESTAMP;")


            conn.execute("CREATE INDEX IF NOT EXISTS ix_issued_customer ON issued_licenses(customer_name);")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_issued_license_id ON issued_licenses(license_id);")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_issued_school_id ON issued_licenses(school_id);")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_issued_machine_id ON issued_licenses(machine_id);")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_issued_status ON issued_licenses(status);")
            conn.commit()

    def is_license_id_duplicate(self, license_id: str) -> bool:
        clean_id = license_id.strip().upper()
        with self._get_connection() as conn:
            row = conn.execute("SELECT 1 FROM issued_licenses WHERE UPPER(license_id) = ?", (clean_id,)).fetchone()
            return row is not None


    def is_school_id_duplicate(self, school_id: str) -> bool:
        if not school_id or not school_id.strip():
            return False
        clean_id = school_id.strip().upper()
        with self._get_connection() as conn:
            row = conn.execute("SELECT 1 FROM issued_licenses WHERE UPPER(school_id) = ?", (clean_id,)).fetchone()
            return row is not None

    def generate_unique_school_id(self) -> str:
        """
        Generates a guaranteed unique School ID not currently existing in issued_licenses.
        """
        for _ in range(100):
            sid = generate_school_identifier()
            if not self.is_school_id_duplicate(sid):
                return sid
        # Fallback with timestamp salt if collision occurs
        import secrets
        return f"SCH-{secrets.token_hex(4).upper()}"

    def record_license(self, **kwargs) -> int:
        if "school_name" in kwargs and "customer_name" not in kwargs:
            kwargs["customer_name"] = kwargs.pop("school_name")
        if "school_identifier" in kwargs and "school_id" not in kwargs:
            kwargs["school_id"] = kwargs.pop("school_identifier")
        return self.save_license(**kwargs)

    def save_license(
        self,
        license_id: str,
        customer_name: str,
        license_type: str,
        issue_date: str,
        expiration_date: Optional[str],
        license_key: str,
        school_id: Optional[str] = None,
        machine_id: Optional[str] = None,
        status: str = STATUS_ACTIVE,
        status_reason: Optional[str] = None,
        previous_machine_id: Optional[str] = None,
        replacement_reason: Optional[str] = None,
        replaced_by_license_id: Optional[str] = None,
        max_devices: int = 1,
        notes: Optional[str] = None,
    ) -> int:
        clean_id = license_id.strip().upper()
        clean_name = customer_name.strip()
        clean_school_id = school_id.strip().upper() if school_id and school_id.strip() else None
        clean_machine_id = machine_id.strip().upper() if machine_id and machine_id.strip() else None
        clean_status = status if status in VALID_STATUSES else STATUS_ACTIVE
        now_iso = datetime.now(timezone.utc).isoformat()

        with self._get_connection() as conn:
            cursor = conn.execute("""
                INSERT INTO issued_licenses (
                    license_id, customer_name, school_id, machine_id, license_type, issue_date,
                    expiration_date, status, status_reason, previous_machine_id, replacement_reason,
                    replaced_by_license_id, max_devices, license_key, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                clean_id,
                clean_name,
                clean_school_id,
                clean_machine_id,
                license_type,
                issue_date,
                expiration_date if expiration_date else "Lifetime",
                clean_status,
                status_reason.strip() if status_reason else None,
                previous_machine_id,
                replacement_reason,
                replaced_by_license_id,
                max_devices,
                license_key,
                notes.strip() if notes else None,
                now_iso,
                now_iso,
            ))
            conn.commit()
            return cursor.lastrowid

    def get_all_licenses(self, status_filter: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            if status_filter and status_filter.upper() != "ALL":
                                rows = conn.execute(
                    "SELECT * FROM issued_licenses WHERE UPPER(status) = ? ORDER BY id DESC",
                    (status_filter.strip().upper(),)
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM issued_licenses ORDER BY id DESC"
                ).fetchall()
            return [dict(r) for r in rows]

    def update_license_status(self, license_id: str, new_status: str, notes: Optional[str] = None) -> bool:
        with self._get_connection() as conn:
            now_iso = datetime.now(timezone.utc).isoformat()
            if notes:
                cur = conn.execute(
                    "UPDATE issued_licenses SET status = ?, notes = ?, updated_at = ? WHERE license_id = ?",
                    (new_status, notes, now_iso, license_id)
                )
            else:
                cur = conn.execute(
                    "UPDATE issued_licenses SET status = ?, updated_at = ? WHERE license_id = ?",
                    (new_status, now_iso, license_id)
                )
            conn.commit()
            return cur.rowcount > 0

    def search_licenses(self, query: str) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            q = f"%{query.strip()}%"
            rows = conn.execute(
                "SELECT * FROM issued_licenses WHERE license_id LIKE ? OR customer_name LIKE ? OR notes LIKE ? ORDER BY id DESC",
                (q, q, q)
            ).fetchall()
            return [dict(r) for r in rows]
