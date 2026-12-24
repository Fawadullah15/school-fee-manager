import os
import shutil
import hashlib
import logging
from pathlib import Path
from typing import List, Optional, Tuple, Dict, Any

from backend.app.modules.backup.providers.base import BaseStorageProvider

logger = logging.getLogger(__name__)


class GoogleDriveStorageProvider(BaseStorageProvider):
    """
    Cloud storage provider integrating with Google Drive via Google Drive for Desktop.
    Copies local database backup snapshots directly to the user-configured Google Drive folder,
    where Google Drive for Desktop automatically handles cloud synchronization.
    No OAuth tokens, Google Cloud project, or API credentials required.
    """

    def __init__(
        self,
        folder_path: Optional[str] = None,
    ):
        self.folder_path = (folder_path or "").strip()

    def is_configured(self) -> bool:
        return bool(self.folder_path)

    def is_accessible(self) -> bool:
        if not self.is_configured():
            return False
        try:
            p = Path(self.folder_path)
            return p.exists() and p.is_dir()
        except Exception:
            return False

    def get_storage_info(self) -> Dict[str, Any]:
        is_conf = self.is_configured()
        is_acc = self.is_accessible()
        free_gb = 0.0

        if is_acc:
            try:
                import shutil
                total, used, free = shutil.disk_usage(self.folder_path)
                free_gb = round(free / (1024 ** 3), 2)
            except Exception:
                free_gb = 0.0

        return {
            "is_configured": is_conf,
            "is_accessible": is_acc,
            "folder_path": self.folder_path,
            "free_gb": free_gb,
            "provider": "Google Drive for Desktop",
        }

    def save_backup(
        self,
        source_db_path: str,
        filename: str,
    ) -> Tuple[bool, str, Optional[str]]:
        """
        Copies the exact same verified local database backup file to the configured
        Google Drive for Desktop folder and verifies the copied file integrity.
        """
        if not self.is_configured():
            return False, "", "Google Drive backup folder is not configured."

        src = Path(source_db_path)
        if not src.exists():
            return False, "", f"Source backup snapshot not found at '{source_db_path}'."

        dest_dir = Path(self.folder_path)
        if not dest_dir.exists():
            try:
                dest_dir.mkdir(parents=True, exist_ok=True)
            except Exception as e:
                logger.warning(f"Google Drive folder '{self.folder_path}' unavailable or could not be created: {e}")
                return False, "", f"Google Drive backup folder is unavailable: '{self.folder_path}'"

        if not dest_dir.is_dir():
            return False, "", f"Configured Google Drive path is not a folder: '{self.folder_path}'"

        dest_file = dest_dir / filename

        try:
            # 1. Copy the exact same backup file
            with open(src, "rb") as fsrc, open(dest_file, "wb") as fdst:
                shutil.copyfileobj(fsrc, fdst)

            # 2. Verify destination file exists and matches size
            if not dest_file.exists():
                return False, "", f"Failed to verify copied file in Google Drive folder: '{dest_file}'"

            src_size = src.stat().st_size
            dest_size = dest_file.stat().st_size
            if src_size != dest_size:
                dest_file.unlink(missing_ok=True)
                return False, "", f"File size mismatch after copying to Google Drive folder ({dest_size} vs {src_size} bytes)."

            # 3. Verify SHA-256 checksum match
            src_hash = hashlib.sha256(src.read_bytes()).hexdigest()
            dest_hash = hashlib.sha256(dest_file.read_bytes()).hexdigest()
            if src_hash != dest_hash:
                dest_file.unlink(missing_ok=True)
                return False, "", "Checksum verification failed on Google Drive destination copy."

            dest_path_str = str(dest_file.resolve())
            logger.info(f"Backup snapshot successfully mirrored to Google Drive folder: {dest_path_str}")
            return True, dest_path_str, None

        except Exception as e:
            logger.error(f"Failed to copy backup snapshot to Google Drive folder '{self.folder_path}': {e}")
            return False, "", f"Failed to copy backup to Google Drive folder: {str(e)}"

    def list_backups(self) -> List[Dict[str, Any]]:
        if not self.is_accessible():
            return []
        try:
            p = Path(self.folder_path)
            files = list(p.glob("*.db"))
            return [
                {
                    "filename": f.name,
                    "file_path": str(f.resolve()),
                    "size_bytes": f.stat().st_size,
                    "created_at": f.stat().st_mtime,
                }
                for f in files
            ]
        except Exception:
            return []

    def delete_backup(self, file_identifier: str) -> bool:
        """Removes an expired backup from the Google Drive desktop folder during retention pruning."""
        try:
            p = Path(file_identifier)
            if p.exists() and p.is_file():
                p.unlink(missing_ok=True)
                logger.info(f"Pruned old backup from Google Drive folder: {file_identifier}")
                return True
        except Exception as e:
            logger.warning(f"Could not delete pruned backup from Google Drive folder '{file_identifier}': {e}")
        return False

    def get_backup(self, file_identifier: str, target_local_path: str) -> bool:
        """Copies backup from Google Drive desktop folder into target local path."""
        try:
            src = Path(file_identifier)
            if src.exists() and src.is_file():
                with open(src, "rb") as fsrc, open(target_local_path, "wb") as fdst:
                    shutil.copyfileobj(fsrc, fdst)
                return True
        except Exception as e:
            logger.error(f"Failed to read backup from Google Drive folder: {e}")
        return False



