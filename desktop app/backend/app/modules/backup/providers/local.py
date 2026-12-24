import os
import sys
import shutil
import sqlite3
import logging
from pathlib import Path
from typing import List, Optional, Tuple, Dict, Any

from backend.app.modules.backup.providers.base import BaseStorageProvider
from backend.app.core.config import get_default_data_dir

logger = logging.getLogger(__name__)


class LocalStorageProvider(BaseStorageProvider):
    """
    Primary storage provider saving verified database snapshots to local disk
    using SQLite's native atomic Online Backup API (sqlite3.Connection.backup).
    """

    def __init__(self, backup_dir: Optional[str] = None):
        if backup_dir:
            p = Path(backup_dir)
            if not p.is_absolute():
                if p.resolve().exists():
                    self.backup_dir = p.resolve()
                else:
                    self.backup_dir = (get_default_data_dir() / backup_dir).resolve()
            else:
                self.backup_dir = p.resolve()
        else:
            if getattr(sys, "frozen", False):
                self.backup_dir = (get_default_data_dir() / "backups").resolve()
            else:
                root_local = Path("backups/local").resolve()
                if root_local.exists():
                    self.backup_dir = root_local
                else:
                    self.backup_dir = (get_default_data_dir() / "backups").resolve()

        self._ensure_dir()


    def _ensure_dir(self):
        try:
            self.backup_dir.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            logger.error(f"Failed to create backup directory {self.backup_dir}: {e}")

    def get_storage_info(self) -> Dict[str, Any]:
        """
        Returns free disk space on the backup drive.
        """
        try:
            total, used, free = shutil.disk_usage(str(self.backup_dir))
            return {
                "is_writable": os.access(str(self.backup_dir), os.W_OK),
                "path": str(self.backup_dir),
                "total_gb": round(total / (1024 ** 3), 2),
                "free_gb": round(free / (1024 ** 3), 2),
                "used_gb": round(used / (1024 ** 3), 2),
            }
        except Exception as e:
            logger.warning(f"Failed to check disk usage: {e}")
            return {
                "is_writable": True,
                "path": str(self.backup_dir),
                "total_gb": 0.0,
                "free_gb": 10.0,
                "used_gb": 0.0,
            }

    def save_backup(
        self,
        source_db_path: str,
        filename: str,
    ) -> Tuple[bool, str, Optional[str]]:
        """
        Atomically backups the live SQLite database into the backup directory.
        """
        self._ensure_dir()
        target_path = self.backup_dir / filename

        # 1. Check disk space (require at least 50MB free)
        storage = self.get_storage_info()
        if storage.get("free_gb", 1) < 0.05:
            return False, "", "Insufficient disk space to create local backup."

        # 2. Perform native SQLite Online Backup
        src_conn = None
        dst_conn = None
        try:
            # Connect to live source database
            src_path_str = str(Path(source_db_path).resolve())
            src_conn = sqlite3.connect(src_path_str)
            dst_conn = sqlite3.connect(str(target_path))

            # Atomic backup with lock protection
            with dst_conn:
                src_conn.backup(dst_conn)

            dst_conn.close()
            src_conn.close()


            logger.info(f"Atomic SQLite backup created successfully at {target_path}")
            return True, str(target_path), None

        except Exception as e:
            logger.error(f"SQLite backup failed for {target_path}: {e}")
            if target_path.exists():
                try:
                    target_path.unlink()
                except Exception:
                    pass
            return False, "", f"Backup creation failed: {str(e)}"
        finally:
            if src_conn:
                try:
                    src_conn.close()
                except Exception:
                    pass
            if dst_conn:
                try:
                    dst_conn.close()
                except Exception:
                    pass

    def list_backups(self) -> List[Dict[str, Any]]:
        self._ensure_dir()
        results = []
        for p in self.backup_dir.glob("*.db"):
            try:
                stat = p.stat()
                results.append({
                    "filename": p.name,
                    "file_path": str(p),
                    "size_bytes": stat.st_size,
                    "created_at": stat.st_mtime,
                })
            except Exception:
                pass
        return sorted(results, key=lambda x: x["created_at"], reverse=True)

    def delete_backup(self, file_identifier: str) -> bool:
        p = Path(file_identifier)
        if not p.is_absolute():
            p = self.backup_dir / file_identifier

        try:
            if p.exists():
                p.unlink()
                logger.info(f"Deleted old backup file {p}")
                return True
            return False
        except Exception as e:
            logger.warning(f"Failed to delete backup file {p}: {e}")
            return False

    def get_backup(self, file_identifier: str, target_local_path: str) -> bool:
        p = Path(file_identifier)
        if not p.is_absolute():
            p = self.backup_dir / file_identifier

        if not p.exists():
            return False

        try:
            with open(p, "rb") as fsrc, open(target_local_path, "wb") as fdst:
                shutil.copyfileobj(fsrc, fdst)
            return True
        except Exception as e:
            logger.error(f"Failed to copy backup file {p} to {target_local_path}: {e}")
            return False

