import json
import io
import csv
import logging
from typing import Optional, List, Dict, Any, Union
from datetime import datetime, timezone, timedelta, date
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc, or_, and_, func

from backend.app.models.audit import AuditLog
from backend.app.schemas.audit import AuditLogResponse, AuditLogListResponse
from backend.app.services.dashboard_service import format_pkr

logger = logging.getLogger(__name__)


def _serialize_diff(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, str):
        return val
    try:
        return json.dumps(val, default=str)
    except Exception:
        return str(val)


def _format_datetime_friendly(dt: datetime) -> str:
    if not dt:
        return "—"
    try:
        return dt.strftime("%d %b %Y, %I:%M %p")
    except Exception:
        return str(dt)


class AuditService:
    """
    Append-only audit trail service.
    Guarantees that audit operations never fail or block core financial transactions.
    Preserves historical activity data independently from source records.
    """

    @staticmethod
    def log_event(
        db: Session,
        action: str,
        module: str = "SYSTEM",
        username: str = "System",
        details: Optional[str] = None,
        status: str = "SUCCESS",
        user_id: Optional[int] = None,
        ip_address: Optional[str] = None,
        entity_type: Optional[str] = None,
        entity_id: Optional[Union[str, int]] = None,
        student_id: Optional[int] = None,
        student_name: Optional[str] = None,
        class_name: Optional[str] = None,
        amount: Optional[float] = None,
        previous_value: Optional[Any] = None,
        new_value: Optional[Any] = None,
        metadata: Optional[Any] = None,
    ) -> Optional[AuditLog]:
        try:
            prev_str = _serialize_diff(previous_value)
            new_str = _serialize_diff(new_value)
            meta_str = _serialize_diff(metadata)

            # Stamp the owning school: the active tenant when set, else
            # the actor's school (login events have no tenant context and
            # previously landed in school 1 regardless of the account).
            school_id = None
            try:
                from backend.app.db.tenancy import active_tenant
                school_id = active_tenant(db)
                if school_id is None and user_id is not None:
                    from backend.app.models.user import User as _User
                    _actor = (db.query(_User)
                              .filter(_User.id == user_id).first())
                    school_id = getattr(_actor, "school_id", None)
            except Exception:
                school_id = None
            entry = AuditLog(
                school_id=int(school_id) if school_id else 1,
                user_id=user_id,
                username=username or "System",
                action=action.upper(),
                module=module.upper(),
                details=details,
                entity_type=entity_type,
                entity_id=str(entity_id) if entity_id is not None else None,
                student_id=student_id,
                student_name=student_name,
                class_name=class_name,
                amount=float(amount) if amount is not None else None,
                previous_value=prev_str,
                new_value=new_str,
                metadata_json=meta_str,
                status=status.upper(),
                ip_address=ip_address,
                created_at=datetime.now(timezone.utc),
            )
            db.add(entry)
            db.commit()
            db.refresh(entry)
            return entry
        except Exception as e:
            logger.error(f"Audit log writing failed: {e}")
            try:
                db.rollback()
            except Exception:
                pass
            return None

    @staticmethod
    def _build_query(
        db: Session,
        module: Optional[str] = None,
        action: Optional[str] = None,
        username: Optional[str] = None,
        status: Optional[str] = None,
        student_id: Optional[int] = None,
        student_name: Optional[str] = None,
        class_name: Optional[str] = None,
        date_range: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        search: Optional[str] = None,
        sort_order: str = "desc",
    ):
        query = db.query(AuditLog)

        # 1. Module filter
        if module and module.lower() != "all":
            # Normalize module names (e.g. STUDENT -> STUDENTS)
            m_upper = module.upper().rstrip("S")
            query = query.filter(or_(AuditLog.module == module.upper(), AuditLog.module.like(f"{m_upper}%")))

        # 2. Action filter
        if action and action.lower() != "all":
            query = query.filter(AuditLog.action == action.upper())

        # 3. User filter
        if username and username.lower() != "all":
            query = query.filter(AuditLog.username == username)

        # 4. Status filter
        if status and status.lower() != "all":
            query = query.filter(AuditLog.status == status.upper())

        # 5. Student filter
        if student_id:
            query = query.filter(AuditLog.student_id == student_id)
        if student_name and student_name.lower() != "all":
            query = query.filter(AuditLog.student_name.ilike(f"%{student_name}%"))

        # 6. Class filter
        if class_name and class_name.lower() != "all":
            query = query.filter(AuditLog.class_name == class_name)

        # 7. Date filtering
        now = datetime.now(timezone.utc)
        today_start = datetime(now.year, now.month, now.day, 0, 0, 0, tzinfo=timezone.utc)

        if date_range:
            dr = date_range.lower()
            if dr == "today":
                query = query.filter(AuditLog.created_at >= today_start)
            elif dr == "yesterday":
                yesterday_start = today_start - timedelta(days=1)
                query = query.filter(and_(AuditLog.created_at >= yesterday_start, AuditLog.created_at < today_start))
            elif dr == "this_week":
                week_start = today_start - timedelta(days=now.weekday())
                query = query.filter(AuditLog.created_at >= week_start)
            elif dr == "this_month":
                month_start = datetime(now.year, now.month, 1, 0, 0, 0, tzinfo=timezone.utc)
                query = query.filter(AuditLog.created_at >= month_start)
            elif dr == "custom":
                if start_date:
                    try:
                        s_dt = datetime.strptime(start_date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
                        query = query.filter(AuditLog.created_at >= s_dt)
                    except ValueError:
                        pass
                if end_date:
                    try:
                        e_dt = datetime.strptime(end_date, "%Y-%m-%d").replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
                        query = query.filter(AuditLog.created_at <= e_dt)
                    except ValueError:
                        pass

        # 8. Search query across keywords (student name, ID, username, action, details, receipt number)
        if search and search.strip():
            s_term = f"%{search.strip()}%"
            query = query.filter(
                or_(
                    AuditLog.username.ilike(s_term),
                    AuditLog.action.ilike(s_term),
                    AuditLog.details.ilike(s_term),
                    AuditLog.student_name.ilike(s_term),
                    AuditLog.class_name.ilike(s_term),
                    AuditLog.entity_id.ilike(s_term),
                    AuditLog.metadata_json.ilike(s_term),
                    AuditLog.previous_value.ilike(s_term),
                    AuditLog.new_value.ilike(s_term),
                )
            )

        # 9. Sorting
        if sort_order.lower() == "asc":
            query = query.order_by(asc(AuditLog.id))
        else:
            query = query.order_by(desc(AuditLog.id))

        return query

    @staticmethod
    def get_logs(
        db: Session,
        module: Optional[str] = None,
        action: Optional[str] = None,
        username: Optional[str] = None,
        status: Optional[str] = None,
        student_id: Optional[int] = None,
        student_name: Optional[str] = None,
        class_name: Optional[str] = None,
        date_range: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        search: Optional[str] = None,
        sort_order: str = "desc",
        page: int = 1,
        page_size: int = 50,
    ) -> AuditLogListResponse:
        query = AuditService._build_query(
            db=db,
            module=module,
            action=action,
            username=username,
            status=status,
            student_id=student_id,
            student_name=student_name,
            class_name=class_name,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
            search=search,
            sort_order=sort_order,
        )

        total = query.count()
        total_pages = max(1, (total + page_size - 1) // page_size)
        offset = (page - 1) * page_size

        items = query.offset(offset).limit(page_size).all()

        # Calculate today's total activity count
        now = datetime.now(timezone.utc)
        today_start = datetime(now.year, now.month, now.day, 0, 0, 0, tzinfo=timezone.utc)
        today_count = db.query(AuditLog).filter(AuditLog.created_at >= today_start).count()

        return AuditLogListResponse(
            items=[
                AuditLogResponse(
                    id=log.id,
                    user_id=log.user_id,
                    username=log.username,
                    action=log.action,
                    module=log.module,
                    details=log.details,
                    entity_type=log.entity_type,
                    entity_id=log.entity_id,
                    student_id=log.student_id,
                    student_name=log.student_name,
                    class_name=log.class_name,
                    amount=log.amount,
                    formatted_amount=format_pkr(log.amount) if log.amount is not None else None,
                    previous_value=log.previous_value,
                    new_value=log.new_value,
                    metadata_json=log.metadata_json,
                    status=log.status,
                    ip_address=log.ip_address,
                    created_at=log.created_at,
                    formatted_created_at=_format_datetime_friendly(log.created_at),
                )
                for log in items
            ],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            today_count=today_count,
        )

    @staticmethod
    def export_logs_csv(
        db: Session,
        module: Optional[str] = None,
        action: Optional[str] = None,
        username: Optional[str] = None,
        status: Optional[str] = None,
        student_id: Optional[int] = None,
        student_name: Optional[str] = None,
        class_name: Optional[str] = None,
        date_range: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        search: Optional[str] = None,
        sort_order: str = "desc",
    ) -> str:
        query = AuditService._build_query(
            db=db,
            module=module,
            action=action,
            username=username,
            status=status,
            student_id=student_id,
            student_name=student_name,
            class_name=class_name,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
            search=search,
            sort_order=sort_order,
        )

        logs = query.limit(5000).all()

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([
            "ID",
            "Timestamp (UTC)",
            "Staff / User",
            "Module",
            "Action",
            "Student Name",
            "Class",
            "Amount (PKR)",
            "Status",
            "Details & Scope",
            "Previous Value",
            "New Value",
        ])

        def _safe(v):
            if isinstance(v, str) and v.lstrip(" \t\r\n")[:1] in (
                    "=", "+", "-", "@"):
                return "'" + v
            return v

        for log in logs:
            writer.writerow([_safe(v) for v in [
                log.id,
                _format_datetime_friendly(log.created_at),
                log.username,
                log.module,
                log.action,
                log.student_name or "—",
                log.class_name or "—",
                f"{log.amount:,.0f}" if log.amount is not None else "—",
                log.status,
                log.details or "—",
                log.previous_value or "—",
                log.new_value or "—",
            ]])

        return output.getvalue()


audit_service = AuditService()

