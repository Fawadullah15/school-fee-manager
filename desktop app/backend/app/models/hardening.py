"""Hardening tables (migration 016): payment idempotency keys, the
DB-backed background job queue, and automatic-backup snapshots.

All three are tenant rows (school_id via TenantMixin) so the session
tenancy filter isolates them per school like every other school table.
"""
from datetime import datetime, timezone

from sqlalchemy import (
    Column, DateTime, ForeignKey, Index, Integer, String, Text,
    UniqueConstraint,
)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class PaymentIdempotencyKey(TenantMixin, Base):
    """One row per (school, Idempotency-Key) for POST /payments.

    ``request_hash`` is a SHA-256 of the canonical payment payload: a
    replay with the same payload returns ``payment_id``'s payment, a
    replay with a different payload is a 409. The unique constraint is
    the race backstop when two identical requests land concurrently.
    """
    __tablename__ = "payment_idempotency_keys"
    __table_args__ = (
        UniqueConstraint("school_id", "idempotency_key",
                         name="uq_payment_idempotency_school_key"),
        Index("ix_payment_idempotency_payment", "payment_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    idempotency_key = Column(String(200), nullable=False, index=True)
    request_hash = Column(String(64), nullable=False)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    created_at = Column(DateTime, default=_now, nullable=False)


class BackgroundJob(TenantMixin, Base):
    """Lightweight DB-backed job queue (no Redis/Celery: zero budget).

    Jobs are claimed and run by ``run_due_jobs`` (see
    app/services/job_service.py), invoked from the backup-schedule
    run-due endpoint / Vercel cron. Status: pending|running|done|failed.
    ``run_after``/``locked_at`` are naive-UTC ISO strings, matching the
    existing BackupSchedule convention.
    """
    __tablename__ = "background_jobs"
    __table_args__ = (
        Index("ix_background_jobs_due", "school_id", "status", "run_after"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    job_type = Column(String(80), nullable=False, index=True)
    payload_json = Column(Text, nullable=False, default="{}")
    status = Column(String(20), nullable=False, default="pending", index=True)
    attempts = Column(Integer, nullable=False, default=0)
    max_attempts = Column(Integer, nullable=False, default=3)
    run_after = Column(String(40), nullable=True)   # ISO datetime (UTC)
    locked_at = Column(String(40), nullable=True)   # ISO datetime (UTC)
    last_error = Column(Text, nullable=True)
    result_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class BackupSnapshot(TenantMixin, Base):
    """Automatic backup snapshot stored in the DB (JSON bundle text).

    Serverless filesystems are ephemeral, so a scheduled backup cannot
    be a file on disk in production: the snapshot JSON (same
    ``json-bundle-v1`` shape as the manual export, secrets redacted,
    scoped to one school) is stored here, pruned to the schedule's
    retention count. ``size_bytes``/``checksum_sha256`` let the UI show
    integrity without loading the payload.
    """
    __tablename__ = "backup_snapshots"
    __table_args__ = (
        Index("ix_backup_snapshots_school_created", "school_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    filename = Column(String(255), nullable=False)
    payload_json = Column(Text, nullable=False)
    size_bytes = Column(Integer, nullable=False, default=0)
    checksum_sha256 = Column(String(64), nullable=True)
    table_counts_json = Column(Text, nullable=False, default="{}")
    total_rows = Column(Integer, nullable=False, default=0)
    trigger = Column(String(30), nullable=False, default="scheduled")
    created_at = Column(DateTime, default=_now, nullable=False, index=True)
