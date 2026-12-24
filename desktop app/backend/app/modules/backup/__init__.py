"""
Isolated, reliable Local-First Backup, Verification & Restore module.
Supports atomic SQLite snapshots, SHA-256 integrity checks, 30-backup retention,
pre-restore safety snapshots, and optional Google Drive cloud sync.
"""

from backend.app.modules.backup.router import router as backup_router
from backend.app.modules.backup.service import backup_service

__all__ = ["backup_router", "backup_service"]
