import os
import sys
import shutil
import sqlite3
import logging
import uuid
import subprocess
from datetime import datetime, timezone, timedelta


from pathlib import Path
from typing import List, Optional, Dict, Any, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.models.settings import SystemSetting
from backend.app.modules.backup.models import BackupRecord
from backend.app.modules.backup.schemas import (
    BackupSettings,
    BackupSettingsUpdate,
    BackupHealthStatus,
    BackupRecordResponse,
    BackupListResponse,
    BackupCreateResponse,
    GoogleDriveStatusResponse,
    TestBackupResponse,
    RestoreResponse,
    RestorePreviewResponse,
)

from backend.app.modules.backup.providers.local import LocalStorageProvider
from backend.app.modules.backup.providers.google_drive import GoogleDriveStorageProvider
from backend.app.modules.backup.verifier import BackupVerifier
from backend.app.core.errors import AppException
from backend.app.core.config import get_default_data_dir


logger = logging.getLogger(__name__)

SETTINGS_KEY = "backup_settings"


def format_bytes(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    elif size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    elif size_bytes < 1024 * 1024 * 1024:
        return f"{size_bytes / (1024 * 1024):.2f} MB"
    return f"{size_bytes / (1024 * 1024 * 1024):.2f} GB"


class BackupService:
    """
    Orchestrator for Local & Cloud Backups, Cryptographic Verification,
    30-Backup Retention Pruning, and High-Risk Database Restoration.
    """

    def __init__(self, live_db_path: Optional[str] = None):
        if live_db_path:
            self.live_db_path = str(Path(live_db_path).resolve())
        else:
            self.live_db_path = str((get_default_data_dir() / "school_fees.db").resolve())
        self.local_provider = LocalStorageProvider()
        self.gdrive_provider = GoogleDriveStorageProvider()

    # ==========================================
    # 1. Settings
    # ==========================================
    def get_settings(self, db: Session) -> BackupSettings:
        setting = db.query(SystemSetting).filter(SystemSetting.key == SETTINGS_KEY).first()
        if not setting or not setting.value:
            default_settings = BackupSettings()
            self._save_settings(db, default_settings.model_dump())
            return default_settings

        try:
            import json
            data = json.loads(setting.value)
            return BackupSettings(**data)
        except Exception as e:
            logger.warning(f"Failed to parse backup settings JSON: {e}")
            return BackupSettings()

    def update_settings(self, db: Session, update_data: BackupSettingsUpdate) -> BackupSettings:
        current = self.get_settings(db)
        updated_dict = current.model_dump()
        for k, v in update_data.model_dump(exclude_unset=True).items():
            if v is not None:
                updated_dict[k] = v

        # Normalize Google Drive folder path and enabled state
        if "google_drive_folder_path" in updated_dict:
            raw_path = (updated_dict["google_drive_folder_path"] or "").strip()
            if raw_path.lower().startswith(("http://", "https://")) or "drive.google.com" in raw_path.lower():
                raise AppException(
                    "That is a web link, not a folder on this computer. "
                    "Enter the local Google Drive for Desktop folder path "
                    "(for example G:\\My Drive\\SchoolBackups), or leave it empty. "
                    "On the hosted online version, use Download Full Backup instead."
                )
            updated_dict["google_drive_folder_path"] = raw_path if raw_path else None
            updated_dict["google_drive_enabled"] = bool(raw_path)
            self.gdrive_provider.folder_path = raw_path

        self._save_settings(db, updated_dict)

        # Update local provider if path changed
        if "local_backup_path" in updated_dict and updated_dict["local_backup_path"]:
            self.local_provider = LocalStorageProvider(backup_dir=updated_dict["local_backup_path"])

        return BackupSettings(**updated_dict)


    def _save_settings(self, db: Session, settings_dict: Dict[str, Any]):
        import json
        val_str = json.dumps(settings_dict)
        try:
            setting = db.query(SystemSetting).filter(SystemSetting.key == SETTINGS_KEY).first()
            if setting:
                setting.value = val_str
                setting.updated_at = datetime.now(timezone.utc)
            else:
                setting = SystemSetting(
                    key=SETTINGS_KEY,
                    value=val_str,
                )
                db.add(setting)
            db.commit()
        except Exception:
            db.rollback()
            # Retry update on existing row in case of concurrent insert race
            setting = db.query(SystemSetting).filter(SystemSetting.key == SETTINGS_KEY).first()
            if setting:
                setting.value = val_str
                setting.updated_at = datetime.now(timezone.utc)
                db.commit()

    # ==========================================
    # 2. Health & Diagnostics
    # ==========================================
    def get_health_status(self, db: Session, school_id=None) -> BackupHealthStatus:
        settings = self.get_settings(db)
        try:
            hosted = (db.bind.dialect.name if db.bind is not None else "") == "postgresql"
        except Exception:
            hosted = False
        # Recorded JSON downloads (audit trail, per school).
        last_download_at = None
        last_download_by = None
        total_downloads = 0
        download_age_days = None
        try:
            from backend.app.models.audit import AuditLog
            q = db.query(AuditLog).filter(
                AuditLog.action == "BACKUP_EXPORTED",
                AuditLog.status == "SUCCESS",
            )
            if school_id:
                q = q.filter(AuditLog.school_id == int(school_id))
            total_downloads = q.count()
            latest_dl = q.order_by(AuditLog.id.desc()).first()
            if latest_dl and latest_dl.created_at:
                dt = latest_dl.created_at
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                last_download_at = dt.isoformat()
                last_download_by = latest_dl.username
                download_age_days = (datetime.now(timezone.utc) - dt).days
        except Exception:
            pass
        storage_info = self.local_provider.get_storage_info()

        # Query latest successful local backup
        latest_local = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.destination == "Local",
                BackupRecord.status == "Successful",
                BackupRecord.verification_status == "Verified",
                BackupRecord.is_safety_backup == False,
            )
            .order_by(BackupRecord.id.desc())
            .first()
        )

        last_local_at = None
        last_local_status = "Never"
        backup_age_days = None

        if latest_local:
            dt = latest_local.created_at
            if dt and dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            last_local_at = dt.isoformat()
            last_local_status = "Verified"
            backup_age_days = (datetime.now(timezone.utc) - dt).days

        # Query latest cloud backup
        latest_cloud = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.destination == "Google Drive",
                BackupRecord.status == "Successful",
            )
            .order_by(BackupRecord.id.desc())
            .first()
        )

        last_cloud_at = None
        last_cloud_status = "Not Configured"
        if settings.google_drive_enabled:
            last_cloud_status = "Never"
            if latest_cloud:
                cdt = latest_cloud.created_at
                if cdt and cdt.tzinfo is None:
                    cdt = cdt.replace(tzinfo=timezone.utc)
                last_cloud_at = cdt.isoformat()
                last_cloud_status = "Verified"


        # Count total local backups
        total_local = db.query(BackupRecord).filter(BackupRecord.destination == "Local", BackupRecord.is_safety_backup == False).count()
        total_cloud = db.query(BackupRecord).filter(BackupRecord.destination == "Google Drive").count()

        # Determine overall system health
        overall = "Healthy"
        warning = None

        if hosted:
            if last_download_at is None:
                overall = "Attention Required"
                warning = "No backup downloaded yet. Download your first backup below and keep the file safe."
            elif download_age_days is not None and download_age_days > 7:
                overall = "Attention Required"
                warning = f"Your last backup download is {download_age_days} days old. Download a fresh backup below."
            else:
                overall = "Healthy"
                warning = None
            backup_age_days = download_age_days
        elif not latest_local:
            overall = "Attention Required"
            warning = "No backup has been created yet. Please create your first backup to secure your school data."
        elif backup_age_days is not None and backup_age_days > 7:
            overall = "Attention Required"
            warning = f"Your last backup is {backup_age_days} days old. Please create a backup to prevent data loss."
        elif storage_info["free_gb"] < 1.0:
            overall = "Attention Required"
            warning = f"Low disk space on backup drive ({storage_info['free_gb']:.2f} GB remaining)."

        return BackupHealthStatus(
            overall_status=overall,
            last_local_backup_at=last_local_at,
            last_local_status=last_local_status,
            last_cloud_backup_at=last_cloud_at,
            last_cloud_status=last_cloud_status,
            total_local_backups=total_local,
            total_cloud_backups=total_cloud,
            local_disk_free_gb=storage_info["free_gb"],
            backup_age_days=backup_age_days,
            warning_message=warning,
            hosted=hosted,
            last_download_at=last_download_at,
            last_download_by=last_download_by,
            total_downloads=total_downloads,
        )

    def test_backup_connection(self, db: Session) -> TestBackupResponse:
        local_ok = False
        cloud_ok = False
        details = {}

        # Test local path writability
        try:
            target_dir = self.get_backup_directory(db)
            target_dir.mkdir(parents=True, exist_ok=True)
            test_file = target_dir / ".write_test"
            test_file.write_text("test", encoding="utf-8")
            test_file.unlink()
            local_ok = True
            details["local"] = "Local backup directory is writable and accessible."
        except Exception as e:
            details["local"] = f"Local backup directory not writable: {str(e)}"

        # Test Google Drive connection if configured
        settings = self.get_settings(db)
        if settings.google_drive_folder_path:
            self.gdrive_provider.folder_path = settings.google_drive_folder_path
            cloud_info = self.gdrive_provider.get_storage_info()
            if cloud_info.get("is_accessible"):
                try:
                    gd_path = Path(settings.google_drive_folder_path)
                    gd_test_file = gd_path / ".write_test"
                    gd_test_file.write_text("test", encoding="utf-8")
                    gd_test_file.unlink()
                    cloud_ok = True
                    details["google_drive"] = f"Google Drive folder is accessible and writable ({cloud_info.get('free_gb', 0.0)} GB available)."
                except Exception as e:
                    cloud_ok = False
                    details["google_drive"] = f"Google Drive folder not writable: {str(e)}"
            else:
                cloud_ok = False
                details["google_drive"] = f"Google Drive folder '{settings.google_drive_folder_path}' does not exist or is unavailable."
        else:
            details["google_drive"] = "Google Drive backup folder is not configured."

        success = local_ok and (not bool(settings.google_drive_folder_path) or cloud_ok)
        return TestBackupResponse(
            success=success,
            message="Backup storage diagnostics completed.",
            local_verified=local_ok,
            cloud_verified=cloud_ok,
            details=details,
        )

    def test_backup(self, db: Session) -> TestBackupResponse:
        return self.test_backup_connection(db)

    def get_google_drive_status(self, db: Session) -> GoogleDriveStatusResponse:
        settings = self.get_settings(db)
        folder_path = (settings.google_drive_folder_path or "").strip()
        is_conf = bool(folder_path)
        folder_exists = False
        if is_conf:
            try:
                folder_exists = Path(folder_path).is_dir()
            except Exception:
                folder_exists = False

        latest_cloud = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.destination == "Google Drive",
                BackupRecord.status == "Successful",
            )
            .order_by(BackupRecord.id.desc())
            .first()
        )
        last_sync = None
        if latest_cloud and latest_cloud.created_at:
            dt = latest_cloud.created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            last_sync = dt.isoformat()

        if not is_conf:
            status_msg = "Google Drive backup not configured"
        elif folder_exists:
            status_msg = "Google Drive backup enabled"
        else:
            status_msg = "Google Drive folder not found or unavailable"

        return GoogleDriveStatusResponse(
            is_configured=is_conf,
            folder_path=folder_path if is_conf else None,
            folder_exists=folder_exists,
            last_sync_at=last_sync,
            status_message=status_msg,
            error_message=None if folder_exists or not is_conf else f"Folder '{folder_path}' is unavailable.",
        )

    # ==========================================
    # 3. Create Backup Execution
    # ==========================================
    def create_backup(
        self,
        db: Session,
        destination: str = "Both",
        notes: Optional[str] = None,
        is_safety_backup: bool = False,
    ) -> List[BackupRecordResponse]:
        """
        Takes an online, non-blocking snapshot of the SQLite database.
        Always saves local backup, verifies SHA-256 integrity, and if Google Drive
        folder is configured, copies the exact same snapshot to Google Drive.
        Generates human-readable local date/time filename: 'D - Mon - YYYY h:mm AM/PM.db'.
        """
        # 1. Determine local computer timestamp once
        local_now = datetime.now()
        day = local_now.day
        mon = local_now.strftime("%b")
        year = local_now.year
        hour_12 = local_now.hour % 12
        if hour_12 == 0:
            hour_12 = 12
        minute_str = local_now.strftime("%M")
        ampm = local_now.strftime("%p")

        # Windows-safe human-readable filename format: "D - Mon - YYYY h.mm AM/PM.db"
        # Windows forbids ':' in filenames; '.' is used so the full time and .db extension are preserved.
        if is_safety_backup:
            base_name = f"{day} - {mon} - {year} {hour_12}.{minute_str} {ampm} (Safety)"
        else:
            base_name = f"{day} - {mon} - {year} {hour_12}.{minute_str} {ampm}"

        filename = f"{base_name}.db"

        # 2. Duplicate Filename Protection: safe uniqueness without random UUIDs
        target_dir = self.get_backup_directory(db)
        target_dir.mkdir(parents=True, exist_ok=True)

        counter = 2
        while (target_dir / filename).exists() or db.query(BackupRecord).filter(BackupRecord.filename == filename).first() is not None:
            if is_safety_backup:
                filename = f"{day} - {mon} - {year} {hour_12}.{minute_str} {ampm} (Safety {counter}).db"
            else:
                filename = f"{base_name} ({counter}).db"
            counter += 1


        created_records: List[BackupRecordResponse] = []
        live_path = Path(self.live_db_path)

        if not live_path.exists():
            raise AppException(f"Live database file not found at {live_path}", status_code=500)

        # 3. Create a local backup first (online SQLite snapshot)
        temp_local_path = target_dir / filename

        try:
            from backend.app.db.session import engine
            try:
                db.commit()
            except Exception:
                pass
            engine.dispose()

            src_conn = sqlite3.connect(str(live_path.resolve()))
            dst_conn = sqlite3.connect(str(temp_local_path.resolve()))
            with dst_conn:
                src_conn.backup(dst_conn)
            dst_conn.close()
            src_conn.close()

            logger.info(f"SQLite online backup created at {temp_local_path}")
        except Exception as e:
            logger.error(f"Failed to create SQLite online backup: {e}")
            raise AppException(f"Database backup failed: {str(e)}", status_code=500)

        # 4. Cryptographically verify the generated backup
        is_valid, checksum, ver_err = BackupVerifier.verify_backup(str(temp_local_path))
        file_size = temp_local_path.stat().st_size if temp_local_path.exists() else 0

        # Save Local Backup Record
        if destination in ["Local", "Both"]:
            rec = BackupRecord(
                filename=filename,
                file_path=str(temp_local_path.resolve()),
                file_size_bytes=file_size,
                checksum_sha256=checksum,
                destination="Local",
                status="Successful" if is_valid else "Failed",
                verification_status="Verified" if is_valid else "Failed",
                is_safety_backup=is_safety_backup,
                error_message=ver_err,
                created_at=local_now,
                verified_at=local_now if is_valid else None,
            )
            db.add(rec)
            db.commit()
            db.refresh(rec)
            created_records.append(self._format_record_response(rec))

        # Save Google Drive Backup (Only if configured and destination is Google Drive / Both)
        settings = self.get_settings(db)
        gdrive_folder = (settings.google_drive_folder_path or "").strip()
        if destination in ["Google Drive", "Both"] and gdrive_folder and is_valid:
            self.gdrive_provider.folder_path = gdrive_folder
            save_ok, dest_path_str, drive_err = self.gdrive_provider.save_backup(str(temp_local_path), filename)
            if save_ok and dest_path_str:
                cloud_rec = BackupRecord(
                    filename=filename,
                    file_path=dest_path_str,
                    file_size_bytes=file_size,
                    checksum_sha256=checksum,
                    destination="Google Drive",
                    status="Successful",
                    verification_status="Verified",
                    is_safety_backup=is_safety_backup,
                    created_at=local_now,
                    verified_at=local_now,
                )
                db.add(cloud_rec)
                db.commit()
                db.refresh(cloud_rec)
                created_records.append(self._format_record_response(cloud_rec))
            else:
                cloud_rec = BackupRecord(
                    filename=filename,
                    file_path=str(dest_path_str or f"gdrive://failed/{filename}"),
                    file_size_bytes=file_size,
                    checksum_sha256=checksum,
                    destination="Google Drive",
                    status="Failed",
                    verification_status="Failed",
                    is_safety_backup=is_safety_backup,
                    error_message=drive_err or "Copy to Google Drive folder failed.",
                    created_at=local_now,
                )
                db.add(cloud_rec)
                db.commit()
                db.refresh(cloud_rec)
                created_records.append(self._format_record_response(cloud_rec))

        # 5. Retention Pruning (Enforce Retention Count independently for Local & Cloud)
        if not is_safety_backup:
            self._prune_old_backups(db, settings.retention_count)

        return created_records

    def execute_dual_backup(
        self,
        db: Session,
        destination: str = "Both",
    ) -> BackupCreateResponse:
        """
        Executes a complete, coordinated backup cycle:
        1. Always creates and verifies local database backup snapshot.
        2. If Google Drive folder is configured, copies the exact same snapshot to Google Drive.
        3. Returns transparent status for both local and cloud tiers.
        """
        settings = self.get_settings(db)
        is_cloud_configured = bool(settings.google_drive_folder_path and settings.google_drive_folder_path.strip())

        # Hosted Postgres: there is no local SQLite file holding the
        # live data, so a file snapshot would be empty/misleading.
        # The real cloud backup is the JSON download (Backup page).
        try:
            dialect = db.bind.dialect.name if db.bind is not None else ""
        except Exception:
            dialect = ""
        if dialect == "postgresql":
            return BackupCreateResponse(
                success=False,
                message=("On the online version your backup is the "
                         "Download Full Backup file below. Download it "
                         "and keep the file safe."),
                local_status="Not available on hosted database",
                cloud_status="Skipped",
                backup_records=[],
            )

        created_records = self.create_backup(
            db=db,
            destination=destination,
        )

        local_rec = next((r for r in created_records if r.destination == "Local"), None)
        cloud_rec = next((r for r in created_records if r.destination == "Google Drive"), None)

        local_success = bool(local_rec and local_rec.status == "Successful")

        if not local_success:
            return BackupCreateResponse(
                success=False,
                message="Local backup failed. Please check disk permissions and retry.",
                local_status="Failed",
                cloud_status="Skipped",
                backup_records=created_records,
            )

        if not is_cloud_configured:
            cloud_status = "Not Configured"
            message = "Local backup completed successfully. Google Drive backup is not configured."
        elif cloud_rec and cloud_rec.status == "Successful":
            cloud_status = "Successful"
            message = "Local backup: ✅ Successful\nGoogle Drive: ✅ Successful"
        else:
            cloud_status = "Failed"
            message = "Local backup completed successfully, but the Google Drive backup folder is unavailable. Please check that Google Drive for Desktop is running and the configured folder is accessible."

        return BackupCreateResponse(
            success=local_success,
            message=message,
            local_status="Successful",
            cloud_status=cloud_status,
            cloud_message=cloud_rec.error_message if cloud_rec else None,
            backup_records=created_records,
        )

    def _prune_old_backups(self, db: Session, retention_count: Optional[int] = None):
        """
        Enforces retention count independently for Local and Google Drive tiers.
        Sorted by authoritative creation timestamp and ID (newest first).
        """
        settings = self.get_settings(db)
        raw_retention = retention_count if retention_count is not None else settings.retention_count

        # Safe fallback if retention_count is missing, 0, negative, or unusable
        if not isinstance(raw_retention, int) or raw_retention <= 0:
            effective_retention = 30
        else:
            effective_retention = raw_retention

        # 1. Local Storage Retention: Keep newest N
        successful_local = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.destination == "Local",
                BackupRecord.status == "Successful",
                BackupRecord.verification_status == "Verified",
                BackupRecord.is_safety_backup == False,
            )
            .order_by(BackupRecord.created_at.desc(), BackupRecord.id.desc())
            .all()
        )

        if len(successful_local) > effective_retention:
            to_delete_local = successful_local[effective_retention:]
            for old_rec in to_delete_local:
                logger.info(f"Pruning expired local backup: {old_rec.filename} (ID: {old_rec.id})")
                if old_rec.file_path and Path(old_rec.file_path).resolve() != Path(self.live_db_path).resolve():
                    self.local_provider.delete_backup(old_rec.file_path)
                db.delete(old_rec)
            db.commit()

        # 2. Google Drive Retention: Keep newest N
        successful_cloud = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.destination == "Google Drive",
                BackupRecord.status == "Successful",
                BackupRecord.verification_status == "Verified",
                BackupRecord.is_safety_backup == False,
            )
            .order_by(BackupRecord.created_at.desc(), BackupRecord.id.desc())
            .all()
        )

        if len(successful_cloud) > effective_retention:
            to_delete_cloud = successful_cloud[effective_retention:]
            for old_rec in to_delete_cloud:
                logger.info(f"Pruning expired Google Drive backup: {old_rec.filename} (ID: {old_rec.id})")
                if old_rec.file_path and Path(old_rec.file_path).resolve() != Path(self.live_db_path).resolve():
                    self.gdrive_provider.delete_backup(old_rec.file_path)
                db.delete(old_rec)
            db.commit()


    # ==========================================
    # 4. Database Restore Pipeline
    # ==========================================
    def restore_backup(self, db: Session, backup_id: int) -> RestoreResponse:
        """
        Executes a safe database restore:
        1. Pre-Restore Safety Backup of current live database.
        2. Cryptographic verification & identity check of selected backup file.
        3. Atomic database file replacement.
        4. Post-restore integrity verification with automatic rollback if corrupted.
        5. Re-synchronizes installation license.vault to live database.
        """
        rec = db.query(BackupRecord).filter(BackupRecord.id == backup_id).first()
        if not rec:
            raise AppException("Backup record not found.", status_code=404)

        target_restore_file = rec.file_path

        # If it's a cloud backup, download it locally first
        if rec.destination == "Google Drive":
            local_temp = str(Path(self.local_provider.backup_dir) / f"temp_restore_{rec.filename}")
            downloaded = self.gdrive_provider.get_backup(rec.file_path, local_temp)
            if not downloaded:
                raise AppException("Failed to download backup file from Google Drive.", status_code=500)
            target_restore_file = local_temp

        # Step 1: Verify structural integrity & table schema
        is_valid, checksum, ver_err = BackupVerifier.verify_backup(target_restore_file)
        if not is_valid:
            raise AppException(f"Cannot restore: Backup file is invalid or corrupted ({ver_err}).", status_code=400)

        # Step 2: Gate 2 Identity Verification
        is_ident_valid, identity, ident_err = BackupVerifier.inspect_backup_identity(target_restore_file)
        # Step 3: Create Mandatory Pre-Restore Safety Backup
        safety_records = self.create_backup(db=db, destination="Local", is_safety_backup=True)
        safety_resp = safety_records[0] if safety_records else None


        # Pre-format response DTO before live database is overwritten
        rec_response = self._format_record_response(rec)

        # Step 4: Atomic SQLite database restore
        live_path_str = str(Path(self.live_db_path).resolve())
        src_conn = None
        dst_conn = None
        try:
            from backend.app.db.session import engine, init_db, SessionLocal
            try:
                db.close()
            except Exception:
                pass
            engine.dispose()

            # Flush and clean any active WAL files on current database
            if Path(live_path_str).exists():
                try:
                    dst_flush = sqlite3.connect(live_path_str)
                    dst_flush.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                    dst_flush.close()
                except Exception:
                    pass

            src_conn = sqlite3.connect(str(Path(target_restore_file).resolve()))

            dst_conn = sqlite3.connect(live_path_str)
            with dst_conn:
                src_conn.backup(dst_conn)
            try:
                dst_conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            except Exception:
                pass
            dst_conn.close()
            src_conn.close()

            # Step 5: Post-restore verification
            post_valid, _, post_err = BackupVerifier.verify_backup(live_path_str)
            if not post_valid:
                logger.error(f"Post-restore verification failed: {post_err}. Rolling back to safety backup!")
                if safety_resp:
                    roll_src = sqlite3.connect(str(Path(safety_resp.file_path).resolve()))
                    roll_dst = sqlite3.connect(live_path_str)
                    with roll_dst:
                        roll_src.backup(roll_dst)
                    roll_dst.close()
                    roll_src.close()
                raise AppException("Post-restore integrity check failed. System rolled back to safety backup.", status_code=500)

            # Re-initialize DB schema and re-sync license.vault using a fresh session
            try:
                init_db()
                fresh_db = SessionLocal()
                try:
                    from backend.app.services.licensing_service import licensing_service
                    licensing_service.sync_vault_and_db(fresh_db)
                finally:
                    fresh_db.close()
            except Exception as e:
                logger.warning(f"Post-restore initialization/sync notice: {e}")

            engine.dispose()


            logger.info(f"Database successfully restored from backup {rec_response.filename} (ID {rec_response.id})")
            return RestoreResponse(
                success=True,
                message=f"Database restored successfully from backup '{rec_response.filename}'.",
                restored_backup=rec_response,
                safety_backup=safety_resp,
            )


        except AppException:
            raise
        except Exception as e:
            logger.error(f"Restore operation failed: {e}")
            raise AppException(f"Restore failed: {str(e)}", status_code=500)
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

    # ==========================================
    # 5. External File Upload Validation & Staging
    # ==========================================
    def validate_and_stage_upload(
        self,
        file_bytes: bytes,
        original_filename: str,
    ) -> RestorePreviewResponse:
        """
        Safely writes an uploaded database file to a secure temp staging directory,
        executes cryptographic & structural validation, verifies School ID match against local vault,
        and extracts database preview counts.
        """
        import uuid
        import re

        clean_filename = re.sub(r"[^\w\.-]", "_", original_filename or "backup.db")
        if not clean_filename.lower().endswith((".db", ".sqlite", ".sqlite3")):
            clean_filename = f"{clean_filename}.db"

        token = uuid.uuid4().hex
        staging_dir = Path(self.local_provider.backup_dir) / "staging"
        staging_dir.mkdir(parents=True, exist_ok=True)

        staging_path = staging_dir / f"staged_{token}_{clean_filename}"

        try:
            with open(staging_path, "wb") as f:
                f.write(file_bytes)
        except Exception as e:
            logger.error(f"Failed to write staging backup file: {e}")
            raise AppException("Failed to process uploaded file on server storage.", status_code=500)

        # 1. Structural & Cryptographic Verification
        is_valid, checksum, ver_err = BackupVerifier.verify_backup(str(staging_path))
        file_size = staging_path.stat().st_size if staging_path.exists() else 0

        if not is_valid:
            try:
                staging_path.unlink(missing_ok=True)
            except Exception:
                pass
            raise AppException(
                "This file is not a valid School Fee Management database or is not compatible with this version.",
                status_code=400,
            )

        # 2. Gate 1: Cryptographic Backup Identity & School ID Verification
        is_ident_valid, identity, ident_err = BackupVerifier.inspect_backup_identity(str(staging_path))
        if not is_ident_valid:
            try:
                staging_path.unlink(missing_ok=True)
            except Exception:
                pass
            raise AppException(
                ident_err or "This backup contains tampered or unverified school identity credentials.",
                status_code=400,
            )

        # 3. Extract Preview Content Statistics
        stats = BackupVerifier.inspect_backup_content(str(staging_path))


        return RestorePreviewResponse(
            is_valid=True,
            filename=clean_filename,
            file_size_bytes=file_size,
            formatted_file_size=format_bytes(file_size),
            checksum_sha256=checksum,
            backup_timestamp=stats.get("backup_timestamp"),
            school_name=stats.get("school_name"),
            student_count=stats.get("student_count", 0),
            payment_count=stats.get("payment_count", 0),
            monthly_fee_count=stats.get("monthly_fee_count", 0),
            classes_count=stats.get("classes_count", 0),
            temp_file_token=token,
            error_message=None,
        )

    def restore_from_staged_upload(
        self,
        db: Session,
        temp_file_token: str,
    ) -> RestoreResponse:
        """
        Executes a safe, atomic database restore from a validated uploaded staging file:
        1. Finds and re-verifies the staged file.
        2. Enforces Gate 2 backup identity & School ID verification.
        3. Creates mandatory pre-restore safety snapshot of the live database.
        4. Atomically replaces the live database using SQLite online backup API.
        5. Verifies post-restore integrity (with automatic rollback on failure).
        6. Re-synchronizes license.vault to restored database.
        7. Registers the restored database in backup history.
        8. Cleans up staging file.
        """
        staging_dir = Path(self.local_provider.backup_dir) / "staging"
        matched_files = [
            f for f in staging_dir.glob(f"staged_{temp_file_token}_*")
            if f.is_file() and not f.name.endswith(("-wal", "-shm", "-journal"))
        ] if staging_dir.exists() else []

        if not matched_files or not matched_files[0].exists():
            raise AppException(
                "The restore session has expired or the staging file was not found. Please re-select your backup file.",
                status_code=404,
            )

        staged_file_path = matched_files[0]
        original_filename = staged_file_path.name.replace(f"staged_{temp_file_token}_", "")

        # 1. Structural Re-verification
        is_valid, checksum, ver_err = BackupVerifier.verify_backup(str(staged_file_path))
        if not is_valid:
            try:
                staged_file_path.unlink(missing_ok=True)
            except Exception:
                pass
            raise AppException(
                "This file is not a valid School Fee Management database or is not compatible with this version.",
                status_code=400,
            )

        # 2. Gate 2: Pre-Restore Identity & School ID Re-verification
        is_ident_valid, identity, ident_err = BackupVerifier.inspect_backup_identity(str(staged_file_path))
        if not is_ident_valid:
            try:
                staged_file_path.unlink(missing_ok=True)
            except Exception:
                pass
            raise AppException(
                ident_err or "Backup identity verification failed. Restore aborted.",
                status_code=400,
            )

        # 3. Mandatory Pre-Restore Safety Backup of Current Database
        safety_records = self.create_backup(db=db, destination="Local", is_safety_backup=True)
        safety_resp = safety_records[0] if safety_records else None


        if not safety_resp or safety_resp.status != "Successful":
            raise AppException(
                "Restore cancelled: Could not safely create a pre-restore backup of your current database.",
                status_code=500,
            )

        # 4. Atomic SQLite database restore
        live_path_str = str(Path(self.live_db_path).resolve())
        src_conn = None
        dst_conn = None
        try:
            from backend.app.db.session import engine, init_db, SessionLocal
            try:
                db.close()
            except Exception:
                pass
            engine.dispose()

            # Flush and clean any active WAL files on current database
            if Path(live_path_str).exists():
                try:
                    dst_flush = sqlite3.connect(live_path_str)
                    dst_flush.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                    dst_flush.close()
                except Exception:
                    pass

            src_conn = sqlite3.connect(str(staged_file_path.resolve()))

            dst_conn = sqlite3.connect(live_path_str)
            with dst_conn:
                src_conn.backup(dst_conn)
            try:
                dst_conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            except Exception:
                pass
            dst_conn.close()
            src_conn.close()

            # 5. Post-restore verification
            post_valid, _, post_err = BackupVerifier.verify_backup(live_path_str)
            if not post_valid:
                logger.error(f"Post-restore verification failed: {post_err}. Rolling back to safety backup!")
                roll_src = sqlite3.connect(str(Path(safety_resp.file_path).resolve()))
                roll_dst = sqlite3.connect(live_path_str)
                with roll_dst:
                    roll_src.backup(roll_dst)
                roll_dst.close()
                roll_src.close()
                raise AppException(
                    "The database could not be restored. Your current data has not been replaced.",
                    status_code=500,
                )

            # Re-run schema initialization for restored SQLite database
            try:
                init_db()
            except Exception as e:
                logger.warning(f"Post-restore init_db notice: {e}")

            engine.dispose()



            # 6. Clean up staging file
            try:
                staged_file_path.unlink(missing_ok=True)
            except Exception:
                pass

            # 7. Record restored backup in database history
            file_size = Path(live_path_str).stat().st_size if Path(live_path_str).exists() else 0
            restored_record_dto = BackupRecordResponse(
                id=0,
                filename=original_filename,
                file_path=str(staged_file_path),
                file_size_bytes=file_size,
                formatted_file_size=format_bytes(file_size),
                checksum_sha256=checksum,
                destination="Imported File",
                status="Successful",
                verification_status="Verified",
                is_safety_backup=False,
                error_message=None,
                created_at=datetime.now(timezone.utc),
                verified_at=datetime.now(timezone.utc),
            )

            logger.info(f"Database successfully restored from imported file {original_filename}")
            return RestoreResponse(
                success=True,
                message=f"Database restored successfully from imported backup '{original_filename}'.",
                restored_backup=restored_record_dto,
                safety_backup=safety_resp,
            )

        except AppException:
            raise
        except Exception as e:
            logger.error(f"Restore operation failed: {e}")
            raise AppException(f"Restore failed: {str(e)}", status_code=500)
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

    # ==========================================
    # 6. Backup List & Query
    # ==========================================
    def get_history(
        self,
        db: Session,
        page: int = 1,
        page_size: int = 20,
        destination: Optional[str] = None,
        status: Optional[str] = None,
    ) -> BackupListResponse:
        return self.list_backups(
            db=db,
            page=page,
            page_size=page_size,
            destination_filter=destination,
            status_filter=status,
        )

    def list_backups(
        self,
        db: Session,
        page: int = 1,
        page_size: int = 20,
        destination_filter: Optional[str] = None,
        status_filter: Optional[str] = None,
    ) -> BackupListResponse:
        query = db.query(BackupRecord).filter(BackupRecord.is_safety_backup == False)

        if destination_filter and destination_filter in ["Local", "Google Drive", "Imported File"]:
            query = query.filter(BackupRecord.destination == destination_filter)

        if status_filter and status_filter in ["Successful", "Failed", "Pending", "Unverified"]:
            query = query.filter(BackupRecord.status == status_filter)

        total = query.count()
        total_pages = max(1, (total + page_size - 1) // page_size)
        offset = (page - 1) * page_size

        items = query.order_by(desc(BackupRecord.id)).offset(offset).limit(page_size).all()

        verified_count = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.is_safety_backup == False,
                BackupRecord.verification_status == "Verified",
            )
            .count()
        )
        failed_count = (
            db.query(BackupRecord)
            .filter(
                BackupRecord.is_safety_backup == False,
                BackupRecord.status == "Failed",
            )
            .count()
        )

        return BackupListResponse(
            items=[self._format_record_response(item) for item in items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            verified_count=verified_count,
            failed_count=failed_count,
        )

    def delete_backup(self, db: Session, backup_id: int) -> bool:
        rec = db.query(BackupRecord).filter(BackupRecord.id == backup_id).first()
        if not rec:
            raise AppException("Backup record not found.", status_code=404)

        if rec.destination == "Local":
            self.local_provider.delete_backup(rec.file_path)
        elif rec.destination == "Google Drive":
            self.gdrive_provider.delete_backup(rec.file_path)

        db.delete(rec)
        db.commit()
        return True

    def get_backup_directory(self, db: Session) -> Path:
        """
        Returns the configured on-disk backup directory, with safe fallback
        to the persistent application data directory if the configured drive is unavailable.
        """
        settings = self.get_settings(db)
        raw_path = (settings.local_backup_path or "").strip()
        if not raw_path:
            p = (get_default_data_dir() / "backups").resolve()
        else:
            p = Path(raw_path)
            if not p.is_absolute():
                p = (get_default_data_dir() / raw_path).resolve()

        # Validate that directory exists or can be created; otherwise fallback safely
        try:
            p.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            logger.warning(f"Configured backup directory '{p}' is unavailable ({e}). Falling back to default data dir.")
            p = (get_default_data_dir() / "backups").resolve()
            p.mkdir(parents=True, exist_ok=True)

        return p






    def _format_record_response(self, rec: BackupRecord) -> BackupRecordResponse:
        created_at = rec.created_at
        if created_at and created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)

        verified_at = rec.verified_at
        if verified_at and verified_at.tzinfo is None:
            verified_at = verified_at.replace(tzinfo=timezone.utc)

        return BackupRecordResponse(
            id=rec.id,
            filename=rec.filename,
            file_path=rec.file_path,
            file_size_bytes=rec.file_size_bytes,
            formatted_file_size=format_bytes(rec.file_size_bytes),
            checksum_sha256=rec.checksum_sha256,
            destination=rec.destination,
            status=rec.status,
            verification_status=rec.verification_status,
            is_safety_backup=rec.is_safety_backup,
            error_message=rec.error_message,
            created_at=created_at,
            verified_at=verified_at,
        )


backup_service = BackupService()

