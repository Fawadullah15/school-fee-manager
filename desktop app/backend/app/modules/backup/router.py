from typing import Optional
from fastapi import APIRouter, Depends, Query, Path, status, UploadFile, File
from fastapi import HTTPException
from fastapi.responses import RedirectResponse, Response
from sqlalchemy.orm import Session
from pydantic import BaseModel
from backend.app.db.session import get_db
from backend.app.core.auth_deps import require_admin
from backend.app.models.user import User

from backend.app.modules.backup.schemas import (
    BackupSettings,
    BackupSettingsUpdate,
    BackupHealthStatus,
    BackupCreateRequest,
    BackupCreateResponse,
    BackupListResponse,
    RestoreRequest,
    RestoreResponse,
    TestBackupResponse,
    GoogleDriveStatusResponse,
    RestorePreviewResponse,
    RestoreUploadedFileRequest,
)
from backend.app.modules.backup.service import backup_service

router = APIRouter()


@router.get(
    "/status",
    response_model=BackupHealthStatus,
    summary="Get overall backup system health, age, and storage capacity",
)
def get_backup_health(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BackupHealthStatus:
    return backup_service.get_health_status(db=db, school_id=getattr(current_user, 'school_id', None))


@router.get(
    "/settings",
    response_model=BackupSettings,
    summary="Get backup configuration and retention parameters",
)
def get_backup_settings(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BackupSettings:
    return backup_service.get_settings(db=db)


@router.put(
    "/settings",
    response_model=BackupSettings,
    summary="Update backup settings (Frequency, Retention Limit, Path, Cloud Sync)",
)
def update_backup_settings(
    update_data: BackupSettingsUpdate,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BackupSettings:
    res = backup_service.update_settings(db=db, update_data=update_data)
    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db,
            user_id=current_user.id if current_user else None,
            username=current_user.username if current_user else "Administrator",
            action="BACKUP_SETTINGS_UPDATED",
            module="BACKUP",
            details="Updated system backup settings & retention policies.",
            new_value=update_data.model_dump(exclude_unset=True),
            status="SUCCESS",
        )
    except Exception:
        pass
    return res


@router.post(
    "/create",
    response_model=BackupCreateResponse,
    summary="Create an immediate verified backup snapshot",
)
def create_backup_now(
    payload: BackupCreateRequest = BackupCreateRequest(),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BackupCreateResponse:
    res = backup_service.execute_dual_backup(
        db=db,
        destination=payload.destination,
    )
    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db,
            user_id=current_user.id if current_user else None,
            username=current_user.username if current_user else "Administrator",
            action="BACKUP_CREATED",
            module="BACKUP",
            details=f"Created backup snapshot ({payload.destination or 'Dual Destination'}). Status: {res.overall_status}.",
            metadata={"destination": payload.destination, "status": res.overall_status},
            status="SUCCESS" if res.overall_status == "Successful" else "FAILED",
        )
    except Exception:
        pass
    return res



@router.get(
    "/history",
    response_model=BackupListResponse,
    summary="Get paginated list of local and cloud backup records",
)
def get_backup_history(
    destination: Optional[str] = Query(None, description="Filter by destination: Local, Google Drive"),
    status: Optional[str] = Query(None, description="Filter by status: Successful, Failed, Pending"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BackupListResponse:
    return backup_service.get_history(
        db=db,
        destination=destination,
        status=status,
        page=page,
        page_size=page_size,
    )






@router.post(
    "/{backup_id}/restore",
    response_model=RestoreResponse,
    summary="Restore database from a verified backup (with mandatory pre-restore safety snapshot)",
)
def restore_database(
    backup_id: int = Path(..., ge=1, le=2147483647, description="Backup record database ID"),
    payload: RestoreRequest = ...,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> RestoreResponse:
    res = backup_service.restore_backup(db=db, backup_id=backup_id)
    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db,
            user_id=current_user.id if current_user else None,
            username=current_user.username if current_user else "Administrator",
            action="BACKUP_RESTORED",
            module="BACKUP",
            details=f"Restored database from verified backup #{backup_id}. Message: {res.message}",
            metadata={"backup_id": backup_id, "success": res.success},
            status="SUCCESS" if res.success else "FAILED",
        )
    except Exception:
        pass
    return res


@router.post(
    "/upload-preview",
    response_model=RestorePreviewResponse,
    summary="Upload an external backup database file, validate its structure, and preview its contents",
)
def upload_backup_preview(
    file: UploadFile = File(...),
    current_user: Optional[User] = Depends(require_admin),
) -> RestorePreviewResponse:
    contents = file.file.read()
    return backup_service.validate_and_stage_upload(
        file_bytes=contents,
        original_filename=file.filename or "backup.db",
    )



@router.post(
    "/restore-from-upload",
    response_model=RestoreResponse,
    summary="Atomically restore database from a previously validated uploaded staging file",
)
def restore_from_uploaded_file(
    payload: RestoreUploadedFileRequest,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> RestoreResponse:
    res = backup_service.restore_from_staged_upload(
        db=db,
        temp_file_token=payload.temp_file_token,
    )
    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db,
            user_id=current_user.id if current_user else None,
            username=current_user.username if current_user else "Administrator",
            action="BACKUP_RESTORED",
            module="BACKUP",
            details=f"Restored database from uploaded external backup file. Message: {res.message}",
            metadata={"success": res.success},
            status="SUCCESS" if res.success else "FAILED",
        )
    except Exception:
        pass
    return res



@router.post(
    "/test",
    response_model=TestBackupResponse,
    summary="Execute a safe non-destructive test backup and verification cycle",
)
def test_backup_system(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> TestBackupResponse:
    return backup_service.test_backup(db=db)


@router.get(
    "/google-drive/status",
    response_model=GoogleDriveStatusResponse,
    summary="Get Google Drive for Desktop folder connection and sync status",
)
def get_google_drive_status(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GoogleDriveStatusResponse:
    return backup_service.get_google_drive_status(db=db)


@router.post(
    "/google-drive/set-folder",
    response_model=GoogleDriveStatusResponse,
    summary="Configure the Google Drive for Desktop local folder path for automated cloud sync",
)
def set_google_drive_folder(
    folder_path: str = Query(..., description="Local folder path synced by Google Drive for Desktop"),
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GoogleDriveStatusResponse:
    backup_service.update_settings(
        db=db,
        update_data=BackupSettingsUpdate(
            google_drive_folder_path=folder_path.strip(),
        ),
    )
    return backup_service.get_google_drive_status(db=db)


@router.post(
    "/google-drive/clear-folder",
    response_model=GoogleDriveStatusResponse,
    summary="Clear and disable Google Drive cloud backup folder",
)
def clear_google_drive_folder(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GoogleDriveStatusResponse:
    backup_service.update_settings(
        db=db,
        update_data=BackupSettingsUpdate(
            google_drive_folder_path="",
        ),
    )
    return backup_service.get_google_drive_status(db=db)


def build_backup_bundle(current_user, db):
    """Full JSON backup bundle (shared by download and Drive upload).

    Works on Postgres (cloud) and SQLite (desktop) alike. Secrets are
    never exported: PIN hashes, license key material and Google Drive
    tokens are redacted (token setting key carries the token marker).
    """
    import json
    from datetime import date, datetime, timezone
    from decimal import Decimal

    from sqlalchemy import text

    import backend.app.db.base  # noqa: F401  (registers all models)
    from backend.app.db.base import Base as AppBase

    # Multi-school safety: the super-admin gets the full bundle. A
    # school admin gets a school-scoped bundle (only their school's
    # rows) so a client school can always export its own data for
    # backup/exit without depending on the platform owner.
    from backend.app.models.school import School
    is_super = bool(getattr(current_user, "is_super_admin", False))
    scoped_school_id = None
    if not is_super and db.query(School).count() > 1:
        scoped_school_id = getattr(current_user, "school_id", None) or 1
    # Push subscriptions: endpoint + auth key together let anyone send
    # notifications to that device, so they never leave in a backup.
    # Single source of truth shared with restore (never drift apart).
    from backend.app.services.backup_restore_service import (
        REDACTED_COLUMNS as redacted_columns,
        SENSITIVE_SETTING_MARKERS as sensitive_markers)

    def _clean(value):
        if isinstance(value, (datetime, date)):
            return value.isoformat()
        if isinstance(value, Decimal):
            return float(value)
        if isinstance(value, (bytes, bytearray)):
            return None
        return value

    tables = {}
    counts = {}
    for table_name in sorted(AppBase.metadata.tables.keys()):
        # Core select on the metadata table object -- no interpolated SQL.
        table = AppBase.metadata.tables[table_name]
        stmt = table.select()
        if scoped_school_id is not None:
            if table_name in ("revoked_tokens", "license_info",
                              "backup_records", "alembic_version"):
                tables[table_name] = []
                counts[table_name] = 0
                continue
            if "school_id" in table.c:
                stmt = stmt.where(table.c.school_id == scoped_school_id)
            elif table_name == "schools":
                stmt = stmt.where(table.c.id == scoped_school_id)
            elif table_name == "system_settings":
                # Only this school's settings rows leave in a scoped
                # export (filtered below once rows are read); global
                # and other schools' keys never do.
                pass
        rows = db.execute(stmt).mappings().all()
        if scoped_school_id is not None and table_name == "system_settings":
            from backend.app.db.tenancy import setting_belongs_to_school
            rows = [r for r in rows if setting_belongs_to_school(
                r.get("key"), scoped_school_id)]
        cleaned = []
        for row in rows:
            item = {
                key: (None if key in redacted_columns else _clean(value))
                for key, value in dict(row).items()
            }
            # system_settings holds secrets as key/value rows: redact the
            # value of any sensitive key so it never leaves in a backup.
            if table_name == "system_settings" and isinstance(item.get("key"), str) \
                    and any(m in item["key"].lower() for m in sensitive_markers):
                item["value"] = None
            cleaned.append(item)
        tables[table_name] = cleaned
        counts[table_name] = len(cleaned)

    bundle = {
        "app": "School Fee Management System",
        "backup_format": "json-bundle-v1",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "exported_by": current_user.username if current_user else "Administrator",
        "scoped_school_id": scoped_school_id,
        "table_counts": counts,
        "tables": tables,
    }
    return bundle


def _audit_backup(db, current_user, details):
    try:
        from backend.app.services.audit_service import audit_service
        audit_service.log_event(
            db=db,
            user_id=current_user.id if current_user else None,
            username=current_user.username if current_user else "Administrator",
            action="BACKUP_EXPORTED",
            module="BACKUP",
            details=details,
            status="SUCCESS",
        )
    except Exception:
        pass


@router.get(
    "/export",
    summary="Download a full JSON backup bundle of school data (Administrator only)",
)
def export_backup_bundle(
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    import json
    from datetime import datetime, timezone
    bundle = build_backup_bundle(current_user, db)
    _audit_backup(db, current_user, "Downloaded full JSON backup bundle.")
    # Optional auto-upload to the school's connected Google Drive.
    # Download must never fail because Drive failed.
    try:
        from backend.app.modules.backup import google_drive_oauth as drive
        school_id = getattr(current_user, "school_id", None) or 1
        conn = drive.load_connection(db, school_id) or {}
        if conn.get("auto_upload") and conn.get("refresh_token_encrypted"):
            stamp0 = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
            drive.upload_backup(
                db, school_id, f"school-fee-backup-{stamp0}.json",
                json.dumps(bundle, ensure_ascii=False, default=str).encode())
    except Exception:
        pass
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    return Response(
        content=json.dumps(bundle, ensure_ascii=False, default=str),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="school-fee-backup-{stamp}.json"'
        },
    )


# --- Online Google Drive backup (per school OAuth, drive.file) ---

class DriveAutoUploadRequest(BaseModel):
    enabled: bool


def _drive_school_id(current_user):
    return getattr(current_user, "school_id", None) or 1


@router.get("/drive/status", summary="Online Google Drive connection status")
def drive_status(current_user: Optional[User] = Depends(require_admin),
                 db: Session = Depends(get_db)):
    from backend.app.modules.backup import google_drive_oauth as drive
    return drive.public_status(db, _drive_school_id(current_user))


@router.post("/drive/connect", summary="Start Google Drive connect (returns Google sign-in URL)")
def drive_connect(current_user: Optional[User] = Depends(require_admin),
                  db: Session = Depends(get_db)):
    from backend.app.modules.backup import google_drive_oauth as drive
    try:
        url = drive.auth_url(_drive_school_id(current_user),
                             current_user.id if current_user else None)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    return {"auth_url": url}


@router.get("/drive/callback", summary="Google OAuth callback")
def drive_callback(code: str = "", state: str = "",
                   db: Session = Depends(get_db)):
    from backend.app.modules.backup import google_drive_oauth as drive
    target = drive.public_app_url() + "/settings/backup"
    try:
        if not code:
            raise RuntimeError("Google sign-in was cancelled.")
        drive.exchange_code(db, code, state)
        return RedirectResponse(target + "?drive=connected", status_code=302)
    except Exception:
        return RedirectResponse(target + "?drive=error", status_code=302)


@router.post("/drive/upload", summary="Upload a fresh backup to connected Google Drive")
def drive_upload(current_user: Optional[User] = Depends(require_admin),
                 db: Session = Depends(get_db)):
    import json
    from datetime import datetime, timezone
    from backend.app.modules.backup import google_drive_oauth as drive
    bundle = build_backup_bundle(current_user, db)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    try:
        result = drive.upload_backup(
            db, _drive_school_id(current_user),
            f"school-fee-backup-{stamp}.json",
            json.dumps(bundle, ensure_ascii=False, default=str).encode())
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    _audit_backup(db, current_user, "Uploaded full JSON backup to Google Drive.")
    return {"success": True, **result,
            "status": drive.public_status(db, _drive_school_id(current_user))}


@router.post("/drive/auto-upload", summary="Toggle auto-upload after backup download")
def drive_auto_upload(payload: DriveAutoUploadRequest,
                      current_user: Optional[User] = Depends(require_admin),
                      db: Session = Depends(get_db)):
    from backend.app.modules.backup import google_drive_oauth as drive
    try:
        return drive.set_auto_upload(db, _drive_school_id(current_user),
                                     payload.enabled)
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/drive/disconnect", summary="Disconnect Google Drive for this school")
def drive_disconnect(current_user: Optional[User] = Depends(require_admin),
                     db: Session = Depends(get_db)):
    from backend.app.modules.backup import google_drive_oauth as drive
    drive.disconnect(db, _drive_school_id(current_user))
    return drive.public_status(db, _drive_school_id(current_user))


class RestoreJsonRequest(BaseModel):
    bundle: dict
    confirm: str
    dry_run: bool = False
    # Super-admin only: replace every school in the bundle. Default
    # False = restore into the signed-in admin's own school only.
    full_restore: bool = False


@router.post(
    "/restore-json",
    summary="Restore a JSON backup bundle (Administrator only, confirm=RESTORE)",
)
def restore_json_backup(
    payload: RestoreJsonRequest,
    current_user: Optional[User] = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Replace school data from a downloaded json-bundle-v1 backup.

    Staff users and licence state are never restored. Use dry_run=true
    first to preview record counts without changing anything.

    A school admin restores into their own school only (other schools,
    global settings/secrets and school/plan rows are untouched). A
    full multi-school restore is super-admin only: either explicitly
    with full_restore=true, or automatically when a super-admin
    restores a bundle containing more than one school.
    """
    from backend.app.services.backup_restore_service import restore_json_bundle

    is_super = bool(getattr(current_user, "is_super_admin", False))
    if payload.full_restore and not is_super:
        from fastapi import HTTPException
        raise HTTPException(
            status_code=403,
            detail="Full restore needs the super administrator. "
                   "Your restore replaces only your own school.")
    bundle_schools = []
    if isinstance(payload.bundle, dict) and isinstance(
            payload.bundle.get("tables"), dict):
        bundle_schools = payload.bundle["tables"].get("schools") or []
    full = bool(is_super and (payload.full_restore
                              or len(bundle_schools) > 1))
    return restore_json_bundle(
        db=db,
        bundle=payload.bundle,
        confirm=payload.confirm,
        dry_run=payload.dry_run,
        username=current_user.username if current_user else "Administrator",
        user_id=current_user.id if current_user else None,
        target_school_id=(None if full else
                          getattr(current_user, "school_id", None) or 1),
        full_restore=full,
    )
