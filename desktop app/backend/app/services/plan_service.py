"""Phase 3 licensing/pricing control: plan tiers and limit checks.

IMPORTANT: enforcement only applies when LICENSE_AUTH_ENABLED=true.
By default the gate is OFF (Fawad's decision) and every check passes,
so the live app stays fully open. No prices are defined or shown;
pricing is Fawad's later commercial decision.
"""
from datetime import datetime, timezone

from fastapi import HTTPException, status

from backend.app.core.config import settings

# Limits: None = unlimited. Features list is informational for the
# licensing screen; core fee features are in every tier.
PLANS = {
    "Trial": {
        "max_students": 100,
        "max_users": 3,
        "features": ["fees", "receipts", "dues", "reports"],
    },
    "Basic": {
        "max_students": 1000,
        "max_users": 10,
        "features": ["fees", "receipts", "dues", "reports", "whatsapp",
                     "bulk_import", "urdu"],
    },
    "Pro": {
        "max_students": None,
        "max_users": None,
        "features": ["fees", "receipts", "dues", "reports", "whatsapp",
                     "bulk_import", "urdu", "audit", "backup_restore",
                     "two_factor"],
    },
}


def plan_limits(plan_name):
    return PLANS.get(plan_name or "Trial", PLANS["Trial"])


def school_expired(school):
    if school is None or not getattr(school, "plan_expires_at", None):
        return False
    expiry = school.plan_expires_at
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    return expiry < datetime.now(timezone.utc)


def enforce_plan(db, school, resource=None):
    """Raise 403 when licensing is enabled and the school is expired or
    over its plan limit for ``resource`` ('students' | 'users').
    No-op while LICENSE_AUTH_ENABLED is false (the default)."""
    if not settings.LICENSE_AUTH_ENABLED:
        return {"enforced": False}
    if school is None:
        return {"enforced": True}
    if not school.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This school account is disabled. Please contact support.",
        )
    if school_expired(school):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your plan has expired. Please contact support to renew.",
        )
    limits = plan_limits(school.plan)
    if resource == "students" and limits["max_students"] is not None:
        from backend.app.models.student import Student

        count = db.query(Student).filter(
            Student.school_id == school.id
        ).count()
        if count >= limits["max_students"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Student limit reached for the {school.plan} plan "
                    f"({limits['max_students']}). Please upgrade the plan."
                ),
            )
    if resource == "users" and limits["max_users"] is not None:
        from backend.app.models.user import User

        count = db.query(User).filter(User.school_id == school.id).count()
        if count >= limits["max_users"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Staff user limit reached for the {school.plan} plan "
                    f"({limits['max_users']}). Please upgrade the plan."
                ),
            )
    return {"enforced": True}
