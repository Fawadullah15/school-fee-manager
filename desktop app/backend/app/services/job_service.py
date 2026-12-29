"""DB-backed background jobs + automatic backup snapshots (hardening).

No Redis/Celery: zero budget, Vercel serverless + Neon free tier, and a
single-process desktop build. Jobs live in ``background_jobs`` and are
claimed by ``run_due_jobs`` -- invoked from POST /backup-schedule/run-due
(staff), GET /backup-schedule/cron-run-due (Vercel cron, CRON_SECRET),
or directly in-process. A job that fails is retried with backoff up to
``max_attempts``; a ``running`` job abandoned >15 min (container killed)
is requeued.

Automatic backups: when a school's BackupSchedule is due,
``run_backup_if_due`` stores a school-scoped JSON snapshot in
``backup_snapshots`` (serverless disk is ephemeral, so the DB is the
storage), pruned to the schedule's retention count. Snapshot shape is
the existing ``json-bundle-v1`` export format with the same secret
redaction, so it can be fed to the existing JSON restore.
"""
import hashlib
import json
import logging
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Any, Callable, Dict, Optional

from sqlalchemy.orm import Session

from backend.app.models.hardening import BackgroundJob, BackupSnapshot

logger = logging.getLogger(__name__)

MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024
STALE_RUNNING_MINUTES = 15

# Tables never copied into a snapshot: credential/licence material,
# backup bookkeeping (a snapshot must not contain earlier snapshots),
# and replay/queue state.
_SNAPSHOT_SKIP = {
    "license_info", "backup_records", "backup_snapshots",
    "background_jobs", "payment_idempotency_keys", "alembic_version",
}
_REDACTED_COLUMNS = {
    "pin_hash", "license_key", "activation_key", "secret", "token",
    "totp_secret", "key_hash", "endpoint_hash",
}
_SENSITIVE_SETTING_MARKERS = ("secret", "token", "password", "pin",
                              "private_key")


def compute_next_due(frequency, time_of_day, weekday=None,
                     day_of_month=None, after=None):
    """Next scheduled datetime strictly after ``after`` (naive local).
    Moved here from phase7d so the worker and endpoint share one copy."""
    after = after or datetime.now()
    hh, mm = (int(x) for x in time_of_day.split(":"))
    candidate = datetime.combine(after.date(), time(hh, mm))
    if frequency == "daily":
        if candidate <= after:
            candidate += timedelta(days=1)
        return candidate
    if frequency == "weekly":
        target = 0 if weekday is None else weekday
        delta = (target - after.weekday()) % 7
        candidate += timedelta(days=delta)
        if candidate <= after:
            candidate += timedelta(days=7)
        return candidate
    dom = day_of_month or 1
    candidate = candidate.replace(day=dom)
    if candidate <= after:
        year, month = (after.year + 1, 1) if after.month == 12 \
            else (after.year, after.month + 1)
        candidate = datetime(year, month, dom, hh, mm)
    return candidate


# ---------------------------------------------------------------- jobs
_HANDLERS: Dict[str, Callable] = {}


def register_handler(job_type: str):
    def deco(fn):
        _HANDLERS[job_type] = fn
        return fn
    return deco


@register_handler("ping")
def _ping(db, job):
    return {"pong": json.loads(job.payload_json or "{}")}


@register_handler("backup_snapshot")
def _backup_snapshot_job(db, job):
    payload = json.loads(job.payload_json or "{}")
    return create_backup_snapshot(
        db, job.school_id,
        retention=int(payload.get("retention", 7)),
        trigger="job")


def enqueue_job(db: Session, school_id: int, job_type: str,
                payload: Optional[Dict[str, Any]] = None,
                run_after: Optional[datetime] = None,
                max_attempts: int = 3) -> BackgroundJob:
    if job_type not in _HANDLERS:
        raise ValueError(f"Unknown job type: {job_type}")
    job = BackgroundJob(
        school_id=school_id, job_type=job_type,
        payload_json=json.dumps(payload or {}),
        status="pending", attempts=0,
        max_attempts=max(1, int(max_attempts)),
        run_after=run_after.isoformat() if run_after else None)
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def run_due_jobs(db: Session, school_id: Optional[int] = None,
                 limit: int = 20, now: Optional[datetime] = None) -> Dict:
    """Claim and run due pending jobs. ``school_id=None`` runs every
    school's jobs (cron/platform session only -- the staff endpoint
    always passes its own school)."""
    now = now or _utcnow()
    now_iso = now.isoformat()

    # Requeue abandoned running jobs (container killed mid-job).
    stale_before = (now - timedelta(minutes=STALE_RUNNING_MINUTES)).isoformat()
    stale_q = db.query(BackgroundJob).filter(
        BackgroundJob.status == "running",
        BackgroundJob.locked_at.isnot(None),
        BackgroundJob.locked_at < stale_before)
    if school_id is not None:
        stale_q = stale_q.filter(BackgroundJob.school_id == school_id)
    for job in stale_q.all():
        job.status = "pending"
        job.locked_at = None
    db.commit()

    q = db.query(BackgroundJob).filter(
        BackgroundJob.status == "pending",
        (BackgroundJob.run_after.is_(None))
        | (BackgroundJob.run_after <= now_iso))
    if school_id is not None:
        q = q.filter(BackgroundJob.school_id == school_id)
    jobs = q.order_by(BackgroundJob.id).limit(max(1, min(limit, 100))).all()

    ran = done = failed = retried = 0
    for job in jobs:
        job.status = "running"
        job.locked_at = now_iso
        job.attempts = (job.attempts or 0) + 1
        db.commit()
        ran += 1
        try:
            handler = _HANDLERS.get(job.job_type)
            if handler is None:
                raise ValueError(f"Unknown job type: {job.job_type}")
            result = handler(db, job)
            job.status = "done"
            job.locked_at = None
            job.last_error = None
            job.result_json = json.dumps(result, default=str)[:4000]
            db.commit()
            done += 1
        except Exception as exc:  # noqa: BLE001 - recorded on the job row
            db.rollback()
            job = db.query(BackgroundJob).filter(
                BackgroundJob.id == job.id).first()
            if job is None:
                continue
            job.last_error = f"{type(exc).__name__}: {exc}"[:2000]
            job.locked_at = None
            if job.attempts >= job.max_attempts:
                job.status = "failed"
                failed += 1
            else:
                job.status = "pending"
                backoff = timedelta(seconds=60 * job.attempts)
                job.run_after = (now + backoff).isoformat()
                retried += 1
            db.commit()
            logger.warning("Background job %s (%s) attempt %s failed: %s",
                           job.id, job.job_type, job.attempts, exc)
    return {"ran": ran, "done": done, "failed": failed, "retried": retried}


def job_out(job: BackgroundJob) -> Dict[str, Any]:
    return {
        "id": job.id, "school_id": job.school_id,
        "job_type": job.job_type, "status": job.status,
        "attempts": job.attempts, "max_attempts": job.max_attempts,
        "run_after": job.run_after, "last_error": job.last_error,
        "result": json.loads(job.result_json) if job.result_json else None,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "updated_at": job.updated_at.isoformat() if job.updated_at else None,
    }


# ------------------------------------------------------------- backups
def _clean(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (bytes, bytearray)):
        return None
    return value


def build_school_snapshot_bundle(db: Session, school_id: int) -> Dict:
    """School-scoped json-bundle-v1 payload (secrets redacted).

    Tenant tables are filtered to ``school_id``; the school's own row
    is included; installation-global tables other than system_settings
    (receipt_sequences etc.) are skipped. Values are bound parameters /
    Core selects -- no interpolated SQL.
    """
    import backend.app.db.base  # noqa: F401  (registers all models)
    from backend.app.db.base import Base as AppBase

    tables: Dict[str, list] = {}
    counts: Dict[str, int] = {}
    for table_name in sorted(AppBase.metadata.tables.keys()):
        if table_name in _SNAPSHOT_SKIP:
            continue
        table = AppBase.metadata.tables[table_name]
        if "school_id" in table.c:
            stmt = table.select().where(table.c.school_id == school_id)
        elif table_name == "schools":
            stmt = table.select().where(table.c.id == school_id)
        elif table_name == "system_settings":
            stmt = table.select()
        else:
            continue
        rows = db.execute(stmt).mappings().all()
        if table_name == "system_settings":
            from backend.app.db.tenancy import setting_belongs_to_school
            rows = [r for r in rows if setting_belongs_to_school(
                r.get("key"), school_id)]
        cleaned = []
        for row in rows:
            item = {key: (None if key in _REDACTED_COLUMNS
                          else _clean(value))
                    for key, value in dict(row).items()}
            if table_name == "system_settings" and isinstance(
                    item.get("key"), str) and any(
                    m in item["key"].lower()
                    for m in _SENSITIVE_SETTING_MARKERS):
                item["value"] = None
            cleaned.append(item)
        tables[table_name] = cleaned
        counts[table_name] = len(cleaned)
    return {
        "app": "School Fee Management System",
        "backup_format": "json-bundle-v1",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "exported_by": "automatic-backup",
        "school_id": school_id,
        "table_counts": counts,
        "tables": tables,
    }


def create_backup_snapshot(db: Session, school_id: int,
                           retention: int = 7,
                           trigger: str = "scheduled") -> Dict:
    bundle = build_school_snapshot_bundle(db, school_id)
    payload = json.dumps(bundle, ensure_ascii=False, default=str)
    size = len(payload.encode("utf-8"))
    if size > MAX_SNAPSHOT_BYTES:
        raise RuntimeError(
            f"Backup snapshot is {size // (1024 * 1024)} MB, over the "
            f"{MAX_SNAPSHOT_BYTES // (1024 * 1024)} MB in-DB limit; "
            "use the manual JSON export instead.")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    snap = BackupSnapshot(
        school_id=school_id,
        filename=f"school-{school_id}-backup-{stamp}.json",
        payload_json=payload, size_bytes=size,
        checksum_sha256=hashlib.sha256(payload.encode("utf-8")).hexdigest(),
        table_counts_json=json.dumps(bundle["table_counts"]),
        total_rows=sum(bundle["table_counts"].values()),
        trigger=trigger)
    db.add(snap)
    db.commit()
    db.refresh(snap)
    # Retention prune: keep the newest N snapshots for this school.
    keep = max(1, int(retention or 7))
    old = (db.query(BackupSnapshot.id)
           .filter(BackupSnapshot.school_id == school_id)
           .order_by(BackupSnapshot.id.desc()).offset(keep).all())
    if old:
        db.query(BackupSnapshot).filter(
            BackupSnapshot.id.in_([r[0] for r in old])).delete(
            synchronize_session=False)
        db.commit()
    return snapshot_out(snap)


def snapshot_out(snap: BackupSnapshot) -> Dict[str, Any]:
    return {
        "id": snap.id, "school_id": snap.school_id,
        "filename": snap.filename, "size_bytes": snap.size_bytes,
        "checksum_sha256": snap.checksum_sha256,
        "total_rows": snap.total_rows, "trigger": snap.trigger,
        "table_counts": json.loads(snap.table_counts_json or "{}"),
        "created_at": snap.created_at.isoformat() if snap.created_at else None,
    }


def run_backup_if_due(db: Session, school_id: int,
                      now: Optional[datetime] = None) -> Dict:
    """If the school's schedule is due, snapshot now and advance it."""
    from backend.app.models.phase7d import BackupSchedule

    now = now or datetime.now()
    row = (db.query(BackupSchedule)
           .filter(BackupSchedule.school_id == school_id)
           .order_by(BackupSchedule.id).first())
    if row is None:
        row = BackupSchedule(school_id=school_id, frequency="daily",
                             time_of_day="02:00", retention_count=7,
                             is_enabled=True)
        row.next_due_at = compute_next_due(
            row.frequency, row.time_of_day, after=now).isoformat()
        db.add(row)
        db.commit()
        db.refresh(row)
    due = False
    if row.is_enabled:
        if not row.next_due_at:
            due = True
        else:
            try:
                due = datetime.fromisoformat(row.next_due_at) <= now
            except ValueError:
                due = True
    if not due:
        return {"due": False, "ran": False, "school_id": school_id,
                "next_due_at": row.next_due_at,
                "last_backup_at": row.last_backup_at}
    snap = create_backup_snapshot(db, school_id,
                                  retention=row.retention_count or 7,
                                  trigger="scheduled")
    row.last_backup_at = now.isoformat()
    row.next_due_at = compute_next_due(
        row.frequency, row.time_of_day, row.weekday, row.day_of_month,
        after=now).isoformat()
    db.commit()
    return {"due": True, "ran": True, "school_id": school_id,
            "snapshot": snap, "next_due_at": row.next_due_at,
            "last_backup_at": row.last_backup_at}
