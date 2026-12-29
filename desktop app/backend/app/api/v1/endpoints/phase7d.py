"""Phase 7D endpoints (schemas inline, new-file only).

Routers / suggested mounts (coordinator, api.py):
  accounts_router       /accounts        chart, journal, trial balance,
                                         income statement, balance sheet
  email_router          /email           templates + queue (mailto, no paid send)
  chat_router           /chat            staff channels/messages/file links
  front_office_router   /front-office    visitor/call/postal/complaint logs
  store_router          /store           products + POS sales
  hostel_router         /hostel          dorms/rooms/allocations
  report_builder_router /report-builder  datasets/run/CSV/saved definitions
  backup_schedule_router/backup-schedule settings + due check + mark-done
  api_keys_router       /api-keys        hashed keys (admin) + docs
  public_router         /public          scoped read API via X-API-Key header
  help_router           /help            articles CRUD + seeded FAQs
Also register models in db/base.py and add migration 013_phase7d.
Auth: reads = active user, writes = cashier-or-admin (chat post = any active
staff), deletes + api-keys/backup/help writes = admin. Every query is
explicitly scoped to the active school, in addition to the session filter.
"""
from decimal import Decimal
from backend.app.core.money import D, ZERO, q2
import csv
import hashlib
import io
import json
import re
import secrets
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import String, cast, func
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (get_current_active_user, require_admin,
                                        require_cashier_or_admin)
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.attendance_exams import AttendanceRecord
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.payment import Payment
from backend.app.models.phase6c import InventoryItem, InventoryMovement
from backend.app.models.phase7d import (
    ApiKey, BackupSchedule, ChartAccount, ChatChannel, ChatMessage,
    EmailQueueItem, EmailTemplate, FrontOfficeLog, HelpArticle,
    HostelAllocation, HostelDorm, HostelRoom, JournalEntry, JournalLine,
    ReportDefinition, StoreProduct, StoreSale, StoreSaleItem)
from backend.app.models.student import Student
from backend.app.models.user import User

accounts_router = APIRouter()
email_router = APIRouter()
chat_router = APIRouter()
front_office_router = APIRouter()
store_router = APIRouter()
hostel_router = APIRouter()
report_builder_router = APIRouter()
backup_schedule_router = APIRouter()
api_keys_router = APIRouter()
public_router = APIRouter()
help_router = APIRouter()

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
DEBIT_NORMAL = {"asset", "expense"}


def _school(db, user):
    return active_tenant(db) or getattr(user, "school_id", None) or 1


def _today():
    return date.today().isoformat()


def _parse_date(d, field="date"):
    try:
        return date.fromisoformat(d)
    except Exception:
        raise HTTPException(422, f"Invalid {field}: {d!r} (expected YYYY-MM-DD)")


def _get(db, model, row_id, school, label):
    row = db.query(model).filter(model.id == row_id,
                                 model.school_id == school).first()
    if not row:
        raise HTTPException(404, f"{label} not found")
    return row


def _dump(row, fields):
    out = {}
    for f in fields:
        v = getattr(row, f, None)
        out[f] = v.isoformat() if isinstance(v, datetime) else v
    return out


def _apply(row, data, fields):
    for f in fields:
        if f in data and data[f] is not None:
            setattr(row, f, data[f])


# ================= ACCOUNTS =================
ACCOUNT_FIELDS = ["id", "code", "name", "account_type", "parent_id",
                  "opening_balance", "description", "is_active"]
DEFAULT_CHART = [
    ("1000", "Cash in Hand", "asset"), ("1010", "Bank Account", "asset"),
    ("1020", "Easypaisa / Mobile Wallet", "asset"),
    ("1100", "Fee Receivable", "asset"), ("1200", "Store Inventory", "asset"),
    ("1500", "Furniture & Equipment", "asset"),
    ("2000", "Accounts Payable", "liability"),
    ("2100", "Salaries Payable", "liability"),
    ("2200", "Advance Fees Received", "liability"),
    ("3000", "Owner Capital / School Fund", "equity"),
    ("3100", "Retained Earnings", "equity"),
    ("4000", "Tuition Fee Income", "income"),
    ("4010", "Admission Fee Income", "income"),
    ("4020", "Store Sales Income", "income"),
    ("4030", "Hostel Fee Income", "income"),
    ("4090", "Other Income", "income"),
    ("5000", "Staff Salaries", "expense"), ("5010", "Rent", "expense"),
    ("5020", "Utilities", "expense"), ("5030", "Store Cost of Goods", "expense"),
    ("5090", "Other Expenses", "expense"),
]


class AccountIn(BaseModel):
    code: str = Field(..., min_length=1, max_length=20)
    name: str = Field(..., min_length=1, max_length=200)
    account_type: str = Field(..., pattern="^(asset|liability|equity|income|expense)$")
    parent_id: Optional[int] = None
    opening_balance: float = 0.0
    description: Optional[str] = None
    is_active: bool = True


class AccountUpdate(BaseModel):
    code: Optional[str] = None
    name: Optional[str] = None
    account_type: Optional[str] = Field(None, pattern="^(asset|liability|equity|income|expense)$")
    parent_id: Optional[int] = None
    opening_balance: Optional[float] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None


class JournalLineIn(BaseModel):
    account_id: int
    debit: float = Field(0, ge=0)
    credit: float = Field(0, ge=0)
    memo: Optional[str] = Field(None, max_length=300)


class JournalIn(BaseModel):
    entry_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    reference: Optional[str] = Field(None, max_length=100)
    description: str = Field(..., min_length=1, max_length=300)
    lines: List[JournalLineIn] = Field(..., min_length=2)


def _account_balances(db, school, from_date=None, to_date=None):
    """Per-account debit/credit totals from posted journal lines (+opening
    on the normal side when no from_date, i.e. cumulative statements)."""
    q = (db.query(JournalLine.account_id,
                  func.coalesce(func.sum(JournalLine.debit), 0),
                  func.coalesce(func.sum(JournalLine.credit), 0))
         .join(JournalEntry, JournalEntry.id == JournalLine.entry_id)
         .filter(JournalLine.school_id == school,
                 JournalEntry.school_id == school,
                 JournalEntry.status == "posted"))
    if from_date:
        q = q.filter(JournalEntry.entry_date >= from_date)
    if to_date:
        q = q.filter(JournalEntry.entry_date <= to_date)
    totals = {aid: (float(d), float(c)) for aid, d, c in q.group_by(JournalLine.account_id)}
    rows = []
    for a in (db.query(ChartAccount).filter(ChartAccount.school_id == school)
              .order_by(ChartAccount.code).all()):
        debit, credit = totals.get(a.id, (0.0, 0.0))
        if not from_date:  # opening counts toward cumulative balance
            if a.account_type in DEBIT_NORMAL:
                debit += float(a.opening_balance or 0)
            else:
                credit += float(a.opening_balance or 0)
        balance = (debit - credit) if a.account_type in DEBIT_NORMAL else (credit - debit)
        rows.append({**_dump(a, ACCOUNT_FIELDS), "debit_total": round(debit, 2),
                     "credit_total": round(credit, 2), "balance": round(balance, 2)})
    return rows


@accounts_router.post("/chart/seed", status_code=201)
def seed_chart(db: Session = Depends(get_db),
               user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    existing = {a.code for a in db.query(ChartAccount)
                .filter(ChartAccount.school_id == school).all()}
    created = 0
    for code, name, typ in DEFAULT_CHART:
        if code not in existing:
            db.add(ChartAccount(school_id=school, code=code, name=name, account_type=typ))
            created += 1
    db.commit()
    return {"created": created, "total": len(existing) + created}


@accounts_router.get("/chart")
def list_chart(account_type: Optional[str] = None, search: Optional[str] = None,
               db: Session = Depends(get_db),
               user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = _account_balances(db, school)
    if account_type:
        rows = [r for r in rows if r["account_type"] == account_type]
    if search:
        s = search.lower()
        rows = [r for r in rows if s in r["name"].lower() or s in r["code"].lower()]
    return rows


@accounts_router.post("/chart", status_code=201)
def create_account(body: AccountIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    if db.query(ChartAccount).filter(ChartAccount.school_id == school,
                                     ChartAccount.code == body.code).first():
        raise HTTPException(409, f"Account code {body.code} already exists")
    if body.parent_id:
        _get(db, ChartAccount, body.parent_id, school, "Parent account")
    row = ChartAccount(school_id=school, **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, ACCOUNT_FIELDS)


@accounts_router.put("/chart/{account_id}")
def update_account(account_id: int, body: AccountUpdate, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, ChartAccount, account_id, school, "Account")
    data = body.model_dump(exclude_unset=True)
    if data.get("code") and data["code"] != row.code and db.query(ChartAccount).filter(
            ChartAccount.school_id == school, ChartAccount.code == data["code"]).first():
        raise HTTPException(409, f"Account code {data['code']} already exists")
    if data.get("parent_id"):
        if data["parent_id"] == account_id:
            raise HTTPException(422, "An account cannot be its own parent")
        _get(db, ChartAccount, data["parent_id"], school, "Parent account")
    _apply(row, data, ACCOUNT_FIELDS)
    db.commit(); db.refresh(row)
    return _dump(row, ACCOUNT_FIELDS)


@accounts_router.delete("/chart/{account_id}")
def delete_account(account_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    school = _school(db, user)
    row = _get(db, ChartAccount, account_id, school, "Account")
    if db.query(JournalLine).filter(JournalLine.account_id == row.id,
                                    JournalLine.school_id == school).first():
        raise HTTPException(409, "Account has journal lines; deactivate it instead")
    db.delete(row); db.commit()
    return {"deleted": account_id}


def _entry_out(db, entry, lines=None, names=None):
    if lines is None:
        lines = (db.query(JournalLine).filter(JournalLine.entry_id == entry.id)
                 .order_by(JournalLine.id).all())
    if names is None:
        names = {a.id: a for a in db.query(ChartAccount)
                 .filter(ChartAccount.school_id == entry.school_id).all()}
    return {**_dump(entry, ["id", "entry_date", "reference", "description",
                            "status", "total_amount", "created_by_user_id"]),
            "lines": [{**_dump(l, ["id", "account_id", "debit", "credit", "memo"]),
                       "account_code": names[l.account_id].code if l.account_id in names else None,
                       "account_name": names[l.account_id].name if l.account_id in names else None}
                      for l in lines]}


def _entries_out(db, entries, school):
    """Bulk journal serializer: 2 queries total (was 2 per entry)."""
    lines_by_entry, names = {}, {}
    if entries:
        for line in (db.query(JournalLine)
                     .filter(JournalLine.school_id == school,
                             JournalLine.entry_id.in_(
                                 [e.id for e in entries]))
                     .order_by(JournalLine.id).all()):
            lines_by_entry.setdefault(line.entry_id, []).append(line)
        names = {a.id: a for a in db.query(ChartAccount)
                 .filter(ChartAccount.school_id == school).all()}
    return [_entry_out(db, e, lines=lines_by_entry.get(e.id, []),
                       names=names) for e in entries]


@accounts_router.post("/journal", status_code=201)
def create_journal(body: JournalIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    """Double-entry: >=2 lines, each line debit XOR credit, totals equal."""
    school = _school(db, user)
    total_d = round(sum(l.debit for l in body.lines), 2)
    total_c = round(sum(l.credit for l in body.lines), 2)
    for l in body.lines:
        if (l.debit > 0) == (l.credit > 0):
            raise HTTPException(422, "Each line must have exactly one of debit or credit > 0")
        acct = _get(db, ChartAccount, l.account_id, school, "Account")
        if not acct.is_active:
            raise HTTPException(422, f"Account {acct.code} {acct.name} is inactive")
    if total_d <= 0 or abs(total_d - total_c) > 0.005:
        raise HTTPException(422, f"Journal not balanced: debits {total_d} != credits {total_c}")
    entry = JournalEntry(school_id=school, entry_date=body.entry_date or _today(),
                         reference=body.reference, description=body.description,
                         status="posted", total_amount=total_d,
                         created_by_user_id=user.id)
    db.add(entry); db.flush()
    for l in body.lines:
        db.add(JournalLine(school_id=school, entry_id=entry.id, account_id=l.account_id,
                           debit=l.debit, credit=l.credit, memo=l.memo))
    db.commit(); db.refresh(entry)
    return _entry_out(db, entry)


@accounts_router.get("/journal")
def list_journal(from_date: Optional[str] = None, to_date: Optional[str] = None,
                 status_filter: Optional[str] = Query(None, alias="status"),
                 limit: int = Query(500, ge=1, le=500),
                 offset: int = Query(0, ge=0),
                 db: Session = Depends(get_db),
                 user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(JournalEntry).filter(JournalEntry.school_id == school)
    if from_date:
        q = q.filter(JournalEntry.entry_date >= from_date)
    if to_date:
        q = q.filter(JournalEntry.entry_date <= to_date)
    if status_filter:
        q = q.filter(JournalEntry.status == status_filter)
    rows = (q.order_by(JournalEntry.entry_date.desc(), JournalEntry.id.desc())
            .offset(offset).limit(limit).all())
    return _entries_out(db, rows, school)


@accounts_router.post("/journal/{entry_id}/void")
def void_journal(entry_id: int, db: Session = Depends(get_db),
                 user: User = Depends(require_admin)):
    school = _school(db, user)
    entry = _get(db, JournalEntry, entry_id, school, "Journal entry")
    if entry.status == "void":
        raise HTTPException(409, "Entry already void")
    entry.status = "void"; db.commit()
    return _entry_out(db, entry)


@accounts_router.get("/trial-balance")
def trial_balance(as_of: Optional[str] = None, db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = [r for r in _account_balances(db, school, to_date=as_of)
            if r["debit_total"] or r["credit_total"]]
    total_d = round(sum(r["debit_total"] for r in rows), 2)
    total_c = round(sum(r["credit_total"] for r in rows), 2)
    return {"as_of": as_of or _today(), "rows": rows, "total_debits": total_d,
            "total_credits": total_c, "balanced": abs(total_d - total_c) <= 0.005}


@accounts_router.get("/income-statement")
def income_statement(from_date: Optional[str] = None, to_date: Optional[str] = None,
                     db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = _account_balances(db, school, from_date=from_date, to_date=to_date)
    income = [r for r in rows if r["account_type"] == "income"]
    expense = [r for r in rows if r["account_type"] == "expense"]
    ti = round(sum(r["balance"] for r in income), 2)
    te = round(sum(r["balance"] for r in expense), 2)
    return {"from_date": from_date, "to_date": to_date or _today(),
            "income": income, "expenses": expense, "total_income": ti,
            "total_expenses": te, "net_profit": round(ti - te, 2)}


@accounts_router.get("/balance-sheet")
def balance_sheet(as_of: Optional[str] = None, db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = _account_balances(db, school, to_date=as_of)
    by = lambda t: [r for r in rows if r["account_type"] == t]
    tot = lambda rs: round(sum(r["balance"] for r in rs), 2)
    assets, liab, equity = by("asset"), by("liability"), by("equity")
    retained = round(tot(by("income")) - tot(by("expense")), 2)  # current earnings
    total_assets = tot(assets)
    total_le = round(tot(liab) + tot(equity) + retained, 2)
    return {"as_of": as_of or _today(), "assets": assets, "liabilities": liab,
            "equity": equity, "retained_earnings": retained,
            "total_assets": total_assets, "total_liabilities": tot(liab),
            "total_equity": tot(equity),
            "total_liabilities_and_equity": total_le,
            "balanced": abs(total_assets - total_le) <= 0.005}


# ================= EMAIL TEMPLATES / QUEUE =================
TEMPLATE_FIELDS = ["id", "name", "category", "subject", "body", "is_active"]
QUEUE_FIELDS = ["id", "template_id", "to_email", "to_name", "subject", "body",
                "status", "sent_at", "created_by_user_id", "created_at"]


def _render(text, variables):
    def sub(m):
        return str((variables or {}).get(m.group(1).strip(), m.group(0)))
    return re.sub(r"\{\{\s*([\w ]+?)\s*\}\}", sub, text or "")


def _mailto(item):
    return (f"mailto:{quote(item.to_email)}?subject={quote(item.subject)}"
            f"&body={quote(item.body)}")


def _queue_out(item):
    return {**_dump(item, QUEUE_FIELDS), "mailto_url": _mailto(item)}


class TemplateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    category: Optional[str] = Field(None, max_length=60)
    subject: str = Field(..., min_length=1, max_length=300)
    body: str = Field(..., min_length=1, max_length=20000)
    is_active: bool = True


class QueueIn(BaseModel):
    template_id: Optional[int] = None
    to_email: str = Field(..., pattern=EMAIL_PATTERN, max_length=200)
    to_name: Optional[str] = Field(None, max_length=200)
    subject: Optional[str] = Field(None, max_length=300)
    body: Optional[str] = Field(None, max_length=20000)
    variables: Dict[str, Any] = {}


@email_router.get("/templates")
def list_templates(limit: int = Query(500, ge=1, le=500),
                   offset: int = Query(0, ge=0),
                   db: Session = Depends(get_db),
                   user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    return [_dump(t, TEMPLATE_FIELDS) for t in db.query(EmailTemplate)
            .filter(EmailTemplate.school_id == school)
            .order_by(EmailTemplate.name).offset(offset).limit(limit).all()]


@email_router.post("/templates", status_code=201)
def create_template(body: TemplateIn, db: Session = Depends(get_db),
                    user: User = Depends(require_cashier_or_admin)):
    row = EmailTemplate(school_id=_school(db, user), **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, TEMPLATE_FIELDS)


@email_router.put("/templates/{template_id}")
def update_template(template_id: int, body: TemplateIn, db: Session = Depends(get_db),
                    user: User = Depends(require_cashier_or_admin)):
    row = _get(db, EmailTemplate, template_id, _school(db, user), "Template")
    _apply(row, body.model_dump(), TEMPLATE_FIELDS)
    db.commit(); db.refresh(row)
    return _dump(row, TEMPLATE_FIELDS)


@email_router.delete("/templates/{template_id}")
def delete_template(template_id: int, db: Session = Depends(get_db),
                    user: User = Depends(require_admin)):
    row = _get(db, EmailTemplate, template_id, _school(db, user), "Template")
    db.delete(row); db.commit()
    return {"deleted": template_id}


@email_router.post("/queue", status_code=201)
def queue_email(body: QueueIn, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    """Queue an email. No paid sending: staff open mailto_url in their own
    mail app, then mark it sent."""
    school = _school(db, user)
    variables = dict(body.variables or {})
    if body.to_name:
        variables.setdefault("name", body.to_name)
    subject, text = body.subject, body.body
    if body.template_id:
        tpl = _get(db, EmailTemplate, body.template_id, school, "Template")
        subject = subject or _render(tpl.subject, variables)
        text = text or _render(tpl.body, variables)
    if not subject or not text:
        raise HTTPException(422, "subject and body required (directly or via template_id)")
    item = EmailQueueItem(school_id=school, template_id=body.template_id,
                          to_email=body.to_email, to_name=body.to_name,
                          subject=_render(subject, variables),
                          body=_render(text, variables), status="queued",
                          created_by_user_id=user.id)
    db.add(item); db.commit(); db.refresh(item)
    return _queue_out(item)


@email_router.get("/queue")
def list_queue(status_filter: Optional[str] = Query(None, alias="status"),
               limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               db: Session = Depends(get_db),
               user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(EmailQueueItem).filter(EmailQueueItem.school_id == school)
    if status_filter:
        q = q.filter(EmailQueueItem.status == status_filter)
    return [_queue_out(i) for i in q.order_by(EmailQueueItem.id.desc())
            .offset(offset).limit(limit).all()]


class QueueStatusIn(BaseModel):
    status: str = Field(..., pattern="^(queued|sent|failed)$")


@email_router.post("/queue/{item_id}/mark-sent")
def mark_sent(item_id: int, db: Session = Depends(get_db),
              user: User = Depends(require_cashier_or_admin)):
    item = _get(db, EmailQueueItem, item_id, _school(db, user), "Email")
    item.status = "sent"
    item.sent_at = datetime.now(timezone.utc)
    db.commit(); db.refresh(item)
    return _queue_out(item)


@email_router.put("/queue/{item_id}/status")
def set_queue_status(item_id: int, body: QueueStatusIn, db: Session = Depends(get_db),
                     user: User = Depends(require_cashier_or_admin)):
    item = _get(db, EmailQueueItem, item_id, _school(db, user), "Email")
    item.status = body.status
    item.sent_at = datetime.now(timezone.utc) if body.status == "sent" else None
    db.commit(); db.refresh(item)
    return _queue_out(item)


@email_router.delete("/queue/{item_id}")
def delete_queue(item_id: int, db: Session = Depends(get_db),
                 user: User = Depends(require_admin)):
    item = _get(db, EmailQueueItem, item_id, _school(db, user), "Email")
    db.delete(item); db.commit()
    return {"deleted": item_id}


# ================= INTERNAL CHAT + FILES =================
CHANNEL_FIELDS = ["id", "name", "description", "is_private", "created_by_user_id", "is_active"]
MESSAGE_FIELDS = ["id", "channel_id", "sender_user_id", "sender_name", "body",
                  "file_url", "file_name", "created_at"]


class ChannelIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = Field(None, max_length=300)
    is_private: bool = False


class MessageIn(BaseModel):
    body: Optional[str] = Field(None, max_length=5000)
    file_url: Optional[str] = Field(None, max_length=1000)
    file_name: Optional[str] = Field(None, max_length=300)


def _require_channel_access(channel, user):
    if (channel.is_private and channel.created_by_user_id != user.id
            and user.role not in ("Administrator", "Admin")):
        raise HTTPException(404, "Channel not found")


@chat_router.get("/channels")
def list_channels(limit: int = Query(500, ge=1, le=500),
                  offset: int = Query(0, ge=0),
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    channels = (db.query(ChatChannel).filter(ChatChannel.school_id == school,
                                             ChatChannel.is_active == True)  # noqa: E712
                .order_by(ChatChannel.name).offset(offset).limit(limit).all())
    # Private channels are visible only to their creator and admins
    # (there is no membership table; never expose them school-wide).
    if user.role not in ("Administrator", "Admin"):
        channels = [c for c in channels
                    if not c.is_private or c.created_by_user_id == user.id]
    # Bulk message counts + last message (was 2 queries per channel).
    counts, last_by_channel = {}, {}
    if channels:
        cids = [c.id for c in channels]
        counts = dict(db.query(ChatMessage.channel_id,
                               func.count(ChatMessage.id))
                      .filter(ChatMessage.school_id == school,
                              ChatMessage.channel_id.in_(cids))
                      .group_by(ChatMessage.channel_id).all())
        rn = func.row_number().over(
            partition_by=ChatMessage.channel_id,
            order_by=ChatMessage.id.desc()).label("rn")
        ranked = (db.query(ChatMessage.id.label("mid"), rn)
                  .filter(ChatMessage.school_id == school,
                          ChatMessage.channel_id.in_(cids)).subquery())
        for msg in (db.query(ChatMessage)
                    .join(ranked, ranked.c.mid == ChatMessage.id)
                    .filter(ranked.c.rn == 1).all()):
            last_by_channel[msg.channel_id] = msg
    return [{**_dump(c, CHANNEL_FIELDS),
             "message_count": counts.get(c.id, 0),
             "last_message": (_dump(last_by_channel[c.id], MESSAGE_FIELDS)
                              if c.id in last_by_channel else None)}
            for c in channels]


@chat_router.post("/channels", status_code=201)
def create_channel(body: ChannelIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    if not body.name.strip():
        raise HTTPException(422, "Channel name cannot be blank.")
    body.name = body.name.strip()
    if db.query(ChatChannel).filter(ChatChannel.school_id == school,
                                    func.lower(ChatChannel.name) == body.name.lower()).first():
        raise HTTPException(409, "Channel name already exists")
    row = ChatChannel(school_id=school, created_by_user_id=user.id, **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, CHANNEL_FIELDS)


@chat_router.delete("/channels/{channel_id}")
def delete_channel(channel_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, ChatChannel, channel_id, _school(db, user), "Channel")
    db.delete(row); db.commit()
    return {"deleted": channel_id}


@chat_router.get("/channels/{channel_id}/messages")
def list_messages(channel_id: int, since_id: Optional[int] = None,
                  limit: int = Query(200, ge=1, le=500),
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    channel = _get(db, ChatChannel, channel_id, school, "Channel")
    _require_channel_access(channel, user)
    q = db.query(ChatMessage).filter(ChatMessage.channel_id == channel_id,
                                     ChatMessage.school_id == school)
    if since_id:
        q = q.filter(ChatMessage.id > since_id)
    rows = q.order_by(ChatMessage.id.desc()).limit(limit).all()
    return [_dump(m, MESSAGE_FIELDS) for m in reversed(rows)]


@chat_router.post("/channels/{channel_id}/messages", status_code=201)
def post_message(channel_id: int, body: MessageIn, db: Session = Depends(get_db),
                 user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    channel = _get(db, ChatChannel, channel_id, school, "Channel")
    _require_channel_access(channel, user)
    if not (body.body and body.body.strip()) and not body.file_url:
        raise HTTPException(422, "Message needs text or a file_url")
    if body.file_url and not (body.file_url.startswith(("http://", "https://"))
                              or (body.file_url.startswith("/")
                                  and not body.file_url.startswith(("//", "/\\")))):
        raise HTTPException(422, "file_url must start with http://, https:// or /")
    msg = ChatMessage(school_id=school, channel_id=channel_id,
                      sender_user_id=user.id, sender_name=user.name,
                      body=(body.body or "").strip() or None,
                      file_url=body.file_url, file_name=body.file_name)
    db.add(msg); db.commit(); db.refresh(msg)
    return _dump(msg, MESSAGE_FIELDS)


@chat_router.delete("/messages/{message_id}")
def delete_message(message_id: int, db: Session = Depends(get_db),
                   user: User = Depends(get_current_active_user)):
    msg = _get(db, ChatMessage, message_id, _school(db, user), "Message")
    if msg.sender_user_id != user.id and user.role not in ("Administrator", "Admin"):
        raise HTTPException(403, "Only the sender or an admin can delete this message")
    db.delete(msg); db.commit()
    return {"deleted": message_id}


# ================= FRONT-OFFICE LOGS =================
FO_FIELDS = ["id", "log_type", "log_date", "name", "phone", "subject", "details",
             "direction", "status", "assigned_to", "resolved_at", "created_by_user_id"]


class FrontOfficeIn(BaseModel):
    log_type: str = Field(..., pattern="^(visitor|call|postal|complaint)$")
    log_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    name: str = Field(..., min_length=1, max_length=200)
    phone: Optional[str] = Field(None, max_length=30)
    subject: Optional[str] = Field(None, max_length=300)
    details: Optional[str] = None
    direction: Optional[str] = Field(None, pattern="^(in|out)$")
    status: str = Field("open", pattern="^(open|in_progress|resolved|closed)$")
    assigned_to: Optional[str] = Field(None, max_length=200)


class FrontOfficeUpdate(BaseModel):
    log_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    name: Optional[str] = None
    phone: Optional[str] = None
    subject: Optional[str] = None
    details: Optional[str] = None
    direction: Optional[str] = Field(None, pattern="^(in|out)$")
    status: Optional[str] = Field(None, pattern="^(open|in_progress|resolved|closed)$")
    assigned_to: Optional[str] = None


@front_office_router.get("/logs")
def list_logs(log_type: Optional[str] = None,
              status_filter: Optional[str] = Query(None, alias="status"),
              from_date: Optional[str] = None, to_date: Optional[str] = None,
              search: Optional[str] = None,
              limit: int = Query(500, ge=1, le=500),
              offset: int = Query(0, ge=0),
              db: Session = Depends(get_db),
              user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(FrontOfficeLog).filter(FrontOfficeLog.school_id == school)
    if log_type:
        q = q.filter(FrontOfficeLog.log_type == log_type)
    if status_filter:
        q = q.filter(FrontOfficeLog.status == status_filter)
    if from_date:
        q = q.filter(FrontOfficeLog.log_date >= from_date)
    if to_date:
        q = q.filter(FrontOfficeLog.log_date <= to_date)
    if search:
        like = f"%{search}%"
        q = q.filter(FrontOfficeLog.name.ilike(like) | FrontOfficeLog.subject.ilike(like)
                     | FrontOfficeLog.phone.ilike(like))
    return [_dump(r, FO_FIELDS) for r in q.order_by(FrontOfficeLog.log_date.desc(),
                                                    FrontOfficeLog.id.desc())
            .offset(offset).limit(limit).all()]


@front_office_router.post("/logs", status_code=201)
def create_log(body: FrontOfficeIn, db: Session = Depends(get_db),
               user: User = Depends(require_cashier_or_admin)):
    data = body.model_dump()
    data["log_date"] = data["log_date"] or _today()
    row = FrontOfficeLog(school_id=_school(db, user), created_by_user_id=user.id, **data)
    if row.status in ("resolved", "closed"):
        row.resolved_at = datetime.now(timezone.utc)
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, FO_FIELDS)


@front_office_router.put("/logs/{log_id}")
def update_log(log_id: int, body: FrontOfficeUpdate, db: Session = Depends(get_db),
               user: User = Depends(require_cashier_or_admin)):
    row = _get(db, FrontOfficeLog, log_id, _school(db, user), "Log")
    _apply(row, body.model_dump(exclude_unset=True), FO_FIELDS)
    if row.status in ("resolved", "closed") and not row.resolved_at:
        row.resolved_at = datetime.now(timezone.utc)
    if row.status in ("open", "in_progress"):
        row.resolved_at = None
    db.commit(); db.refresh(row)
    return _dump(row, FO_FIELDS)


@front_office_router.delete("/logs/{log_id}")
def delete_log(log_id: int, db: Session = Depends(get_db),
               user: User = Depends(require_admin)):
    row = _get(db, FrontOfficeLog, log_id, _school(db, user), "Log")
    db.delete(row); db.commit()
    return {"deleted": log_id}


@front_office_router.get("/summary")
def front_office_summary(db: Session = Depends(get_db),
                         user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rows = (db.query(FrontOfficeLog.log_type, FrontOfficeLog.status, func.count())
            .filter(FrontOfficeLog.school_id == school)
            .group_by(FrontOfficeLog.log_type, FrontOfficeLog.status).all())
    by_type, open_complaints, today_count = {}, 0, 0
    for typ, st, n in rows:
        by_type.setdefault(typ, {})[st] = n
        if typ == "complaint" and st in ("open", "in_progress"):
            open_complaints += n
    today_count = db.query(FrontOfficeLog).filter(
        FrontOfficeLog.school_id == school, FrontOfficeLog.log_date == _today()).count()
    return {"by_type": by_type, "open_complaints": open_complaints, "today": today_count}


# ================= STORE / POS =================
PRODUCT_FIELDS = ["id", "name", "sku", "category", "price", "cost_price",
                  "stock_quantity", "inventory_item_id", "is_active"]


class ProductIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    sku: Optional[str] = Field(None, max_length=64)
    category: Optional[str] = Field(None, max_length=100)
    price: float = Field(0, ge=0)
    cost_price: float = Field(0, ge=0)
    stock_quantity: int = Field(0, ge=0)
    inventory_item_id: Optional[int] = None
    is_active: bool = True


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    sku: Optional[str] = None
    category: Optional[str] = None
    price: Optional[float] = Field(None, ge=0)
    cost_price: Optional[float] = Field(None, ge=0)
    stock_quantity: Optional[int] = Field(None, ge=0)
    inventory_item_id: Optional[int] = None
    is_active: Optional[bool] = None


class SaleItemIn(BaseModel):
    product_id: int
    quantity: int = Field(..., gt=0)
    unit_price: Optional[float] = Field(None, ge=0)  # default: product price


class SaleIn(BaseModel):
    sale_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    buyer_name: Optional[str] = Field(None, max_length=200)
    buyer_student_id: Optional[int] = None
    payment_method: str = Field("cash", pattern="^(cash|easypaisa|jazzcash|bank)$")
    payment_reference: Optional[str] = Field(None, max_length=100)
    amount_paid: Optional[float] = Field(None, ge=0)
    notes: Optional[str] = None
    items: List[SaleItemIn] = Field(..., min_length=1)


def _sale_out(db, sale, items=None):
    if items is None:
        items = (db.query(StoreSaleItem).filter(StoreSaleItem.sale_id == sale.id)
                 .order_by(StoreSaleItem.id).all())
    return {**_dump(sale, ["id", "sale_date", "buyer_name", "buyer_student_id",
                           "payment_method", "payment_reference", "total_amount",
                           "amount_paid", "change_given", "notes", "created_by_user_id"]),
            "items": [_dump(i, ["id", "product_id", "product_name", "quantity",
                                "unit_price", "line_total"]) for i in items]}


def _sales_out(db, sales, school):
    items_by_sale = {}
    if sales:
        for item in (db.query(StoreSaleItem)
                     .filter(StoreSaleItem.school_id == school,
                             StoreSaleItem.sale_id.in_(
                                 [x.id for x in sales]))
                     .order_by(StoreSaleItem.id).all()):
            items_by_sale.setdefault(item.sale_id, []).append(item)
    return [_sale_out(db, x, items=items_by_sale.get(x.id, []))
            for x in sales]


@store_router.get("/products")
def list_products(search: Optional[str] = None,
                  limit: int = Query(500, ge=1, le=500),
                  offset: int = Query(0, ge=0),
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(StoreProduct).filter(StoreProduct.school_id == school)
    if search:
        q = q.filter(StoreProduct.name.ilike(f"%{search}%")
                     | StoreProduct.sku.ilike(f"%{search}%"))
    return [_dump(p, PRODUCT_FIELDS) for p in q.order_by(StoreProduct.name)
            .offset(offset).limit(limit).all()]


@store_router.post("/products", status_code=201)
def create_product(body: ProductIn, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    if body.inventory_item_id:
        _get(db, InventoryItem, body.inventory_item_id, school, "Inventory item")
    row = StoreProduct(school_id=school, **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, PRODUCT_FIELDS)


@store_router.put("/products/{product_id}")
def update_product(product_id: int, body: ProductUpdate, db: Session = Depends(get_db),
                   user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, StoreProduct, product_id, school, "Product")
    data = body.model_dump(exclude_unset=True)
    if data.get("inventory_item_id"):
        _get(db, InventoryItem, data["inventory_item_id"], school, "Inventory item")
    _apply(row, data, PRODUCT_FIELDS)
    db.commit(); db.refresh(row)
    return _dump(row, PRODUCT_FIELDS)


@store_router.delete("/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    school = _school(db, user)
    row = _get(db, StoreProduct, product_id, school, "Product")
    if db.query(StoreSaleItem).filter(StoreSaleItem.product_id == row.id,
                                      StoreSaleItem.school_id == school).first():
        raise HTTPException(409, "Product has sales; deactivate it instead")
    db.delete(row); db.commit()
    return {"deleted": product_id}


@store_router.post("/sales", status_code=201)
def create_sale(body: SaleIn, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    """POS sale: validates stock (product + linked inventory item), records
    cash/Easypaisa/etc. payment, decrements stock, writes inventory 'sell'
    movement for linked items. All-or-nothing."""
    school = _school(db, user)
    if body.buyer_student_id:
        _get(db, Student, body.buyer_student_id, school, "Student")
    wanted = {}
    for i in body.items:
        wanted[i.product_id] = wanted.get(i.product_id, 0) + i.quantity
    products, inv_items = {}, {}
    for pid, qty in wanted.items():
        p = _get(db, StoreProduct, pid, school, "Product")
        if not p.is_active:
            raise HTTPException(422, f"Product {p.name} is inactive")
        if p.stock_quantity < qty:
            raise HTTPException(409, f"Insufficient stock for {p.name}: "
                                     f"{p.stock_quantity} available, {qty} requested")
        products[pid] = p
        if p.inventory_item_id:
            inv_items[pid] = _get(db, InventoryItem, p.inventory_item_id,
                                  school, "Inventory item")
    # Two products may share one inventory item: check combined demand.
    _inv_demand = {}
    for pid, qty in wanted.items():
        if pid in inv_items:
            _inv_demand[inv_items[pid].id] = _inv_demand.get(inv_items[pid].id, 0) + qty
    for pid, inv in inv_items.items():
        if inv.stock_quantity < _inv_demand[inv.id]:
            raise HTTPException(409, f"Insufficient inventory stock for {inv.name}: "
                                     f"{inv.stock_quantity} available")
    total = ZERO
    lines = []
    for i in body.items:
        p = products[i.product_id]
        price = D(p.price) if i.unit_price is None else q2(i.unit_price)
        total += price * i.quantity
        lines.append((p, i.quantity, price))
    total = q2(total)
    paid = total if body.amount_paid is None else q2(body.amount_paid)
    if paid < total:
        raise HTTPException(422, f"Amount paid {paid} is less than total {total}")
    sale = StoreSale(school_id=school, sale_date=body.sale_date or _today(),
                     buyer_name=body.buyer_name, buyer_student_id=body.buyer_student_id,
                     payment_method=body.payment_method,
                     payment_reference=body.payment_reference,
                     total_amount=total, amount_paid=paid,
                     change_given=q2(paid - total), notes=body.notes,
                     created_by_user_id=user.id)
    db.add(sale); db.flush()
    for p, qty, price in lines:
        db.add(StoreSaleItem(school_id=school, sale_id=sale.id, product_id=p.id,
                             product_name=p.name, quantity=qty, unit_price=price,
                             line_total=q2(price * qty)))
    for pid, qty in wanted.items():
        p = products[pid]
        p.stock_quantity -= qty
        if pid in inv_items:
            inv = inv_items[pid]
            inv.stock_quantity -= qty
            db.add(InventoryMovement(
                school_id=school, item_id=inv.id, movement_type="sell", quantity=qty,
                unit_price=p.price, total_amount=q2(D(p.price) * qty),
                resulting_stock=inv.stock_quantity, movement_date=sale.sale_date,
                reference=f"POS sale #{sale.id}", notes="Store POS sale",
                created_by_user_id=user.id))
    db.commit(); db.refresh(sale)
    return _sale_out(db, sale)


@store_router.get("/sales")
def list_sales(from_date: Optional[str] = None, to_date: Optional[str] = None,
               payment_method: Optional[str] = None,
               limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               db: Session = Depends(get_db),
               user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(StoreSale).filter(StoreSale.school_id == school)
    if from_date:
        q = q.filter(StoreSale.sale_date >= from_date)
    if to_date:
        q = q.filter(StoreSale.sale_date <= to_date)
    if payment_method:
        q = q.filter(StoreSale.payment_method == payment_method)
    rows = (q.order_by(StoreSale.sale_date.desc(), StoreSale.id.desc())
            .offset(offset).limit(limit).all())
    return _sales_out(db, rows, school)


@store_router.get("/summary")
def store_summary(from_date: Optional[str] = None, to_date: Optional[str] = None,
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = (db.query(StoreSale.payment_method, func.count(),
                  func.coalesce(func.sum(StoreSale.total_amount), 0))
         .filter(StoreSale.school_id == school))
    if from_date:
        q = q.filter(StoreSale.sale_date >= from_date)
    if to_date:
        q = q.filter(StoreSale.sale_date <= to_date)
    by_method = {m: {"sales": n, "total": round(float(t), 2)}
                 for m, n, t in q.group_by(StoreSale.payment_method)}
    products = db.query(StoreProduct).filter(StoreProduct.school_id == school).all()
    return {"by_payment_method": by_method,
            "total_sales_amount": round(sum(v["total"] for v in by_method.values()), 2),
            "products": len(products),
            "stock_value": round(sum(p.price * p.stock_quantity for p in products), 2),
            "out_of_stock": sum(1 for p in products if p.is_active and p.stock_quantity == 0)}


# ================= HOSTEL =================
DORM_FIELDS = ["id", "name", "gender", "warden_name", "warden_phone", "address", "is_active"]
ROOM_FIELDS = ["id", "dorm_id", "room_number", "capacity", "monthly_fee", "is_active"]
ALLOC_FIELDS = ["id", "room_id", "student_id", "student_name", "bed_number",
                "allocation_date", "checkout_date", "monthly_fee", "status", "notes"]


class DormIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    gender: Optional[str] = Field(None, pattern="^(boys|girls|mixed)$")
    warden_name: Optional[str] = Field(None, max_length=200)
    warden_phone: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = None
    is_active: bool = True


class RoomIn(BaseModel):
    dorm_id: int
    room_number: str = Field(..., min_length=1, max_length=30)
    capacity: int = Field(4, ge=1, le=100)
    monthly_fee: float = Field(0, ge=0)
    is_active: bool = True


class AllocationIn(BaseModel):
    room_id: int
    student_id: Optional[int] = None
    student_name: Optional[str] = Field(None, max_length=200)
    bed_number: Optional[str] = Field(None, max_length=20)
    allocation_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    monthly_fee: Optional[float] = Field(None, ge=0)  # default: room fee
    notes: Optional[str] = None


def _room_out(db, room, school, occupied=None):
    if occupied is None:
        occupied = db.query(HostelAllocation).filter(
            HostelAllocation.room_id == room.id,
            HostelAllocation.school_id == school,
            HostelAllocation.status == "active").count()
    return {**_dump(room, ROOM_FIELDS), "occupied": occupied,
            "free_beds": max(room.capacity - occupied, 0)}


@hostel_router.get("/dorms")
def list_dorms(limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               db: Session = Depends(get_db),
               user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    return [_dump(d, DORM_FIELDS) for d in db.query(HostelDorm)
            .filter(HostelDorm.school_id == school).order_by(HostelDorm.name)
            .offset(offset).limit(limit).all()]


@hostel_router.post("/dorms", status_code=201)
def create_dorm(body: DormIn, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    row = HostelDorm(school_id=_school(db, user), **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, DORM_FIELDS)


@hostel_router.put("/dorms/{dorm_id}")
def update_dorm(dorm_id: int, body: DormIn, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    row = _get(db, HostelDorm, dorm_id, _school(db, user), "Dorm")
    _apply(row, body.model_dump(), DORM_FIELDS)
    db.commit(); db.refresh(row)
    return _dump(row, DORM_FIELDS)


@hostel_router.delete("/dorms/{dorm_id}")
def delete_dorm(dorm_id: int, db: Session = Depends(get_db),
                user: User = Depends(require_admin)):
    school = _school(db, user)
    row = _get(db, HostelDorm, dorm_id, school, "Dorm")
    if db.query(HostelRoom).filter(HostelRoom.dorm_id == dorm_id,
                                   HostelRoom.school_id == school).first():
        raise HTTPException(409, "This dorm still has rooms. Delete its rooms first.")
    db.delete(row); db.commit()
    return {"deleted": dorm_id}


@hostel_router.get("/rooms")
def list_rooms(dorm_id: Optional[int] = None,
               limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               db: Session = Depends(get_db),
               user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(HostelRoom).filter(HostelRoom.school_id == school)
    if dorm_id:
        q = q.filter(HostelRoom.dorm_id == dorm_id)
    rooms = q.order_by(HostelRoom.room_number).offset(offset).limit(limit).all()
    occupied = {}
    if rooms:
        occupied = dict(db.query(HostelAllocation.room_id,
                                 func.count(HostelAllocation.id))
                        .filter(HostelAllocation.school_id == school,
                                HostelAllocation.status == "active",
                                HostelAllocation.room_id.in_(
                                    [r.id for r in rooms]))
                        .group_by(HostelAllocation.room_id).all())
    return [_room_out(db, r, school, occupied=occupied.get(r.id, 0))
            for r in rooms]


@hostel_router.post("/rooms", status_code=201)
def create_room(body: RoomIn, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    _get(db, HostelDorm, body.dorm_id, school, "Dorm")
    if db.query(HostelRoom).filter(HostelRoom.school_id == school,
                                   HostelRoom.dorm_id == body.dorm_id,
                                   HostelRoom.room_number == body.room_number).first():
        raise HTTPException(409, f"Room {body.room_number} already exists in this dorm")
    row = HostelRoom(school_id=school, **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _room_out(db, row, school)


@hostel_router.put("/rooms/{room_id}")
def update_room(room_id: int, body: RoomIn, db: Session = Depends(get_db),
                user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    row = _get(db, HostelRoom, room_id, school, "Room")
    _apply(row, body.model_dump(), ROOM_FIELDS)
    db.commit(); db.refresh(row)
    return _room_out(db, row, school)


@hostel_router.delete("/rooms/{room_id}")
def delete_room(room_id: int, db: Session = Depends(get_db),
                user: User = Depends(require_admin)):
    school = _school(db, user)
    row = _get(db, HostelRoom, room_id, school, "Room")
    if db.query(HostelAllocation).filter(
            HostelAllocation.room_id == room_id,
            HostelAllocation.school_id == school,
            HostelAllocation.status == "active").first():
        raise HTTPException(409, "Students are allocated to this room. Check them out first.")
    db.delete(row); db.commit()
    return {"deleted": room_id}


@hostel_router.get("/allocations")
def list_allocations(status_filter: Optional[str] = Query(None, alias="status"),
                     room_id: Optional[int] = None,
                     limit: int = Query(500, ge=1, le=500),
                     offset: int = Query(0, ge=0),
                     db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(HostelAllocation).filter(HostelAllocation.school_id == school)
    if status_filter:
        q = q.filter(HostelAllocation.status == status_filter)
    if room_id:
        q = q.filter(HostelAllocation.room_id == room_id)
    return [_dump(a, ALLOC_FIELDS) for a in q.order_by(
        HostelAllocation.allocation_date.desc(), HostelAllocation.id.desc())
        .offset(offset).limit(limit).all()]


@hostel_router.post("/allocations", status_code=201)
def create_allocation(body: AllocationIn, db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    room = _get(db, HostelRoom, body.room_id, school, "Room")
    name = body.student_name
    if body.student_id:
        student = _get(db, Student, body.student_id, school, "Student")
        name = name or f"{student.first_name} {student.last_name or ''}".strip()
        if db.query(HostelAllocation).filter(
                HostelAllocation.school_id == school,
                HostelAllocation.student_id == body.student_id,
                HostelAllocation.status == "active").first():
            raise HTTPException(409, "Student already has an active hostel allocation")
    if not name:
        raise HTTPException(422, "student_id or student_name required")
    occupied = db.query(HostelAllocation).filter(
        HostelAllocation.room_id == room.id, HostelAllocation.school_id == school,
        HostelAllocation.status == "active").count()
    if body.bed_number and db.query(HostelAllocation).filter(
            HostelAllocation.room_id == room.id,
            HostelAllocation.school_id == school,
            HostelAllocation.status == "active",
            HostelAllocation.bed_number == body.bed_number).first():
        raise HTTPException(409, f"Bed {body.bed_number} in room {room.room_number} is already occupied.")
    if occupied >= room.capacity:
        raise HTTPException(409, f"Room {room.room_number} is full "
                                 f"({occupied}/{room.capacity} beds)")
    row = HostelAllocation(
        school_id=school, room_id=room.id, student_id=body.student_id,
        student_name=name, bed_number=body.bed_number,
        allocation_date=body.allocation_date or _today(),
        monthly_fee=room.monthly_fee if body.monthly_fee is None else body.monthly_fee,
        status="active", notes=body.notes)
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, ALLOC_FIELDS)


class CheckoutIn(BaseModel):
    checkout_date: Optional[str] = Field(None, pattern=DATE_PATTERN)


@hostel_router.post("/allocations/{allocation_id}/checkout")
def checkout(allocation_id: int, body: CheckoutIn = CheckoutIn(),
             db: Session = Depends(get_db),
             user: User = Depends(require_cashier_or_admin)):
    row = _get(db, HostelAllocation, allocation_id, _school(db, user), "Allocation")
    if row.status != "active":
        raise HTTPException(409, "Allocation already checked out")
    row.status = "checked_out"
    row.checkout_date = body.checkout_date or _today()
    db.commit(); db.refresh(row)
    return _dump(row, ALLOC_FIELDS)


@hostel_router.get("/summary")
def hostel_summary(db: Session = Depends(get_db),
                   user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    rooms = db.query(HostelRoom).filter(HostelRoom.school_id == school).all()
    active = db.query(HostelAllocation).filter(
        HostelAllocation.school_id == school, HostelAllocation.status == "active").all()
    capacity = sum(r.capacity for r in rooms)
    return {"dorms": db.query(HostelDorm).filter(HostelDorm.school_id == school).count(),
            "rooms": len(rooms), "total_beds": capacity,
            "occupied_beds": len(active), "free_beds": max(capacity - len(active), 0),
            "monthly_fee_income": round(sum(a.monthly_fee for a in active), 2)}


# ================= CUSTOM REPORT BUILDER =================
# Whitelisted datasets/fields only; filters are {field: value} or
# {field: {"op": "eq|contains|gte|lte|gt|lt|ne", "value": ...}}.
DATASETS = {
    "students": {"model": Student, "label": "Students", "fields": [
        "id", "student_id", "first_name", "last_name", "father_name",
        "guardian_phone", "class_name", "section", "admission_date",
        "monthly_fee", "discount", "status", "gender"]},
    "fees": {"model": MonthlyFee, "label": "Monthly Fees", "fields": [
        "id", "student_id", "student_name", "billing_year", "billing_month",
        "billing_period", "class_name", "due_date", "current_amount",
        "previous_arrears", "late_fee", "total_due", "paid_amount", "status"]},
    "payments": {"model": Payment, "label": "Payments", "fields": [
        "id", "receipt_number", "student_id", "student_name", "payment_date",
        "amount", "payment_method", "reference_number", "is_reversed"]},
    "attendance": {"model": AttendanceRecord, "label": "Attendance", "fields": [
        "id", "student_id", "student_name", "class_name", "section",
        "attendance_date", "status", "remarks", "marked_by"]},
}


class ReportRunIn(BaseModel):
    dataset: str = Field(..., pattern="^(students|fees|payments|attendance)$")
    fields: List[str] = Field(default_factory=list)  # empty = all fields
    filters: Dict[str, Any] = {}
    limit: int = Field(500, ge=1, le=1000)


class ReportDefinitionIn(ReportRunIn):
    name: str = Field(..., min_length=1, max_length=200)


def _run_report(db, school, dataset, fields, filters, limit):
    spec = DATASETS[dataset]
    model = spec["model"]
    chosen = fields or list(spec["fields"])
    bad = [f for f in chosen if f not in spec["fields"]]
    if bad:
        raise HTTPException(422, f"Unknown field(s) for {dataset}: {', '.join(bad)}")
    q = db.query(model).filter(model.school_id == school)
    post_filters = []  # student_name is computed, filter after fetch
    for field, cond in (filters or {}).items():
        if field not in spec["fields"]:
            raise HTTPException(422, f"Unknown filter field for {dataset}: {field}")
        if isinstance(cond, dict):
            op, value = cond.get("op", "eq"), cond.get("value")
        else:
            op, value = "eq", cond
        if op not in ("eq", "ne", "contains", "gte", "lte", "gt", "lt"):
            raise HTTPException(422, f"Unknown filter op: {op}")
        if field == "student_name":
            post_filters.append((op, value))
            continue
        col = getattr(model, field)
        # Postgres rejects e.g. integer >= 'abc' with a 500; SQLite
        # silently compares across types. Validate against the
        # column type so both behave the same (422).
        _t = col.type.python_type if hasattr(col, "type") else str
        if value is not None and op != "contains":
            if _t is bool and not isinstance(value, bool):
                raise HTTPException(422, f"Filter {field} needs a boolean value")
            if _t in (int, float, Decimal) and (isinstance(value, bool)
                                       or not isinstance(value, (int, float))):
                raise HTTPException(422, f"Filter {field} needs a numeric value")
        _esc = str(value).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        q = q.filter({"eq": col == value, "ne": col != value,
                      "contains": cast(col, String).ilike(f"%{_esc}%", escape="\\"),
                      "gte": col >= value, "lte": col <= value,
                      "gt": col > value, "lt": col < value}[op])
    rows = q.order_by(model.id).limit(limit).all()
    names = {}
    if ("student_name" in chosen or post_filters) and rows:
        names = {s.id: f"{s.first_name} {s.last_name or ''}".strip()
                 for s in db.query(Student).filter(
                     Student.school_id == school,
                     Student.id.in_({r.student_id for r in rows})).all()}
    out = []
    for r in rows:
        rec = {}
        for f in chosen:
            rec[f] = names.get(r.student_id) if f == "student_name" else getattr(r, f, None)
        keep = True
        for op, value in post_filters:
            actual = names.get(r.student_id) or ""
            _v = "" if value is None else str(value)
            if op == "contains" and _v.lower() not in actual.lower():
                keep = False
            elif op == "eq" and actual != _v:
                keep = False
            elif op == "ne" and actual == _v:
                keep = False
            elif op == "gte" and actual < _v:
                keep = False
            elif op == "lte" and actual > _v:
                keep = False
            elif op == "gt" and actual <= _v:
                keep = False
            elif op == "lt" and actual >= _v:
                keep = False
        if keep:
            out.append(rec)
    return {"dataset": dataset, "columns": chosen, "rows": out, "row_count": len(out)}


def _csv_safe(value):
    """Neutralise spreadsheet formula injection (=, +, -, @, tab, CR)."""
    if isinstance(value, str) and value.lstrip(" \t\r\n")[:1] in (
            "=", "+", "-", "@"):
        return "'" + value
    return value


@report_builder_router.get("/datasets")
def report_datasets(user: User = Depends(get_current_active_user)):
    return [{"dataset": k, "label": v["label"], "fields": v["fields"],
             "filter_ops": ["eq", "ne", "contains", "gte", "lte", "gt", "lt"]}
            for k, v in DATASETS.items()]


@report_builder_router.post("/run")
def run_report(body: ReportRunIn, db: Session = Depends(get_db),
               user: User = Depends(get_current_active_user)):
    return _run_report(db, _school(db, user), body.dataset, body.fields,
                       body.filters, body.limit)


@report_builder_router.post("/export")
def export_report(body: ReportRunIn, db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    """CSV export as JSON {filename, csv} so the shared API client can
    download it as a blob (no separate auth path for a raw file URL)."""
    result = _run_report(db, _school(db, user), body.dataset, body.fields,
                         body.filters, body.limit)
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=result["columns"], extrasaction="ignore")
    writer.writeheader()
    writer.writerows({k: _csv_safe(v) for k, v in row.items()}
                     for row in result["rows"])
    return {"filename": f"{body.dataset}-report-{_today()}.csv",
            "csv": buf.getvalue(), "row_count": result["row_count"]}


def _definition_out(row):
    return {"id": row.id, "name": row.name, "dataset": row.dataset,
            "fields": json.loads(row.fields_json or "[]"),
            "filters": json.loads(row.filters_json or "{}")}


@report_builder_router.get("/definitions")
def list_definitions(limit: int = Query(500, ge=1, le=500),
                     offset: int = Query(0, ge=0),
                     db: Session = Depends(get_db),
                     user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    return [_definition_out(r) for r in db.query(ReportDefinition)
            .filter(ReportDefinition.school_id == school)
            .order_by(ReportDefinition.name).offset(offset).limit(limit).all()]


@report_builder_router.post("/definitions", status_code=201)
def create_definition(body: ReportDefinitionIn, db: Session = Depends(get_db),
                      user: User = Depends(require_cashier_or_admin)):
    _run_report(db, _school(db, user), body.dataset, body.fields, body.filters, 1)  # validate
    row = ReportDefinition(school_id=_school(db, user), name=body.name,
                           dataset=body.dataset, fields_json=json.dumps(body.fields),
                           filters_json=json.dumps(body.filters),
                           created_by_user_id=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return _definition_out(row)


@report_builder_router.post("/definitions/{definition_id}/run")
def run_definition(definition_id: int, limit: int = Query(500, ge=1, le=1000),
                   db: Session = Depends(get_db),
                   user: User = Depends(get_current_active_user)):
    row = _get(db, ReportDefinition, definition_id, _school(db, user), "Report")
    d = _definition_out(row)
    return _run_report(db, _school(db, user), d["dataset"], d["fields"], d["filters"], limit)


@report_builder_router.delete("/definitions/{definition_id}")
def delete_definition(definition_id: int, db: Session = Depends(get_db),
                      user: User = Depends(require_admin)):
    row = _get(db, ReportDefinition, definition_id, _school(db, user), "Report")
    db.delete(row); db.commit()
    return {"deleted": definition_id}


# ================= AUTO-BACKUP SCHEDULING =================
SCHEDULE_FIELDS = ["id", "frequency", "time_of_day", "weekday", "day_of_month",
                   "retention_count", "is_enabled", "last_backup_at", "next_due_at"]


class BackupScheduleIn(BaseModel):
    frequency: str = Field("daily", pattern="^(daily|weekly|monthly)$")
    time_of_day: str = Field("02:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    weekday: Optional[int] = Field(None, ge=0, le=6)
    day_of_month: Optional[int] = Field(None, ge=1, le=28)
    retention_count: int = Field(7, ge=1, le=365)
    is_enabled: bool = True


# Shared with the background worker (app/services/job_service.py).
from backend.app.services.job_service import compute_next_due  # noqa: E402,F401


def _get_or_create_schedule(db, school):
    row = (db.query(BackupSchedule).filter(BackupSchedule.school_id == school)
           .order_by(BackupSchedule.id).first())
    if not row:
        row = BackupSchedule(school_id=school, frequency="daily", time_of_day="02:00",
                             retention_count=7, is_enabled=True)
        row.next_due_at = compute_next_due(row.frequency, row.time_of_day).isoformat()
        db.add(row); db.commit(); db.refresh(row)
    return row


@backup_schedule_router.get("")
def get_schedule(db: Session = Depends(get_db),
                 user: User = Depends(get_current_active_user)):
    return _dump(_get_or_create_schedule(db, _school(db, user)), SCHEDULE_FIELDS)


@backup_schedule_router.put("")
def update_schedule(body: BackupScheduleIn, db: Session = Depends(get_db),
                    user: User = Depends(require_admin)):
    row = _get_or_create_schedule(db, _school(db, user))
    _apply(row, body.model_dump(), SCHEDULE_FIELDS)
    row.next_due_at = compute_next_due(row.frequency, row.time_of_day,
                                       row.weekday, row.day_of_month).isoformat()
    db.commit(); db.refresh(row)
    return _dump(row, SCHEDULE_FIELDS)


@backup_schedule_router.get("/check")
def check_due(db: Session = Depends(get_db),
              user: User = Depends(get_current_active_user)):
    """Due check for app startup/login: if due, run the existing backup
    module, then POST /mark-done. No external scheduler needed."""
    row = _get_or_create_schedule(db, _school(db, user))
    now = datetime.now()
    due = False
    if row.is_enabled:
        if not row.next_due_at:
            due = True
        else:
            try:
                due = datetime.fromisoformat(row.next_due_at) <= now
            except ValueError:
                due = True
    return {"due": due, "is_enabled": row.is_enabled, "frequency": row.frequency,
            "last_backup_at": row.last_backup_at, "next_due_at": row.next_due_at,
            "retention_count": row.retention_count, "checked_at": now.isoformat()}


@backup_schedule_router.post("/mark-done")
def mark_backup_done(db: Session = Depends(get_db),
                     user: User = Depends(require_cashier_or_admin)):
    row = _get_or_create_schedule(db, _school(db, user))
    now = datetime.now()
    row.last_backup_at = now.isoformat()
    row.next_due_at = compute_next_due(row.frequency, row.time_of_day, row.weekday,
                                       row.day_of_month, after=now).isoformat()
    db.commit(); db.refresh(row)
    return _dump(row, SCHEDULE_FIELDS)



@backup_schedule_router.post("/run-due")
def run_due_backup_and_jobs(db: Session = Depends(get_db),
                            user: User = Depends(require_cashier_or_admin)):
    """Run this school's due automatic backup + due background jobs.

    Called on app startup/login (same pattern as GET /check) and safe
    to call repeatedly: nothing runs unless it is actually due."""
    from backend.app.services.job_service import (
        run_backup_if_due, run_due_jobs)
    school = _school(db, user)
    backup = run_backup_if_due(db, school)
    jobs = run_due_jobs(db, school_id=school)
    return {"backup": backup, "jobs": jobs}


@backup_schedule_router.get("/snapshots")
def list_backup_snapshots(limit: int = Query(50, ge=1, le=200),
                          offset: int = Query(0, ge=0),
                          db: Session = Depends(get_db),
                          user: User = Depends(require_admin)):
    from backend.app.models.hardening import BackupSnapshot
    from backend.app.services.job_service import snapshot_out
    school = _school(db, user)
    rows = (db.query(BackupSnapshot)
            .filter(BackupSnapshot.school_id == school)
            .order_by(BackupSnapshot.id.desc())
            .offset(offset).limit(limit).all())
    return [snapshot_out(r) for r in rows]


@backup_schedule_router.get("/jobs")
def list_background_jobs(limit: int = Query(50, ge=1, le=200),
                         offset: int = Query(0, ge=0),
                         db: Session = Depends(get_db),
                         user: User = Depends(require_admin)):
    from backend.app.models.hardening import BackgroundJob
    from backend.app.services.job_service import job_out
    school = _school(db, user)
    rows = (db.query(BackgroundJob)
            .filter(BackgroundJob.school_id == school)
            .order_by(BackgroundJob.id.desc())
            .offset(offset).limit(limit).all())
    return [job_out(r) for r in rows]


@backup_schedule_router.get("/cron-run-due")
def cron_run_due(request: Request, db: Session = Depends(get_db)):
    """Vercel-cron entry point (all schools). Disabled unless the
    CRON_SECRET env var is set; Vercel sends it as a Bearer token.
    Hobby cron runs at most once per day -- see docs."""
    import hmac as _hmac
    import os as _os

    from fastapi import HTTPException as _HTTPException

    secret = _os.environ.get("CRON_SECRET") or ""
    auth = request.headers.get("authorization") or ""
    if not secret or not _hmac.compare_digest(auth, f"Bearer {secret}"):
        raise _HTTPException(status_code=403, detail="Cron not authorised.")
    # Platform session: no tenant filter; every query below is still
    # explicitly school-scoped inside the service functions.
    db.info.pop("tenant_school_id", None)
    from backend.app.models.phase7d import BackupSchedule
    from backend.app.services.job_service import (
        run_backup_if_due, run_due_jobs)
    school_ids = [r[0] for r in db.query(BackupSchedule.school_id)
                  .filter(BackupSchedule.is_enabled == True)  # noqa: E712
                  .distinct().all()]
    results = []
    for sid in school_ids:
        try:
            results.append(run_backup_if_due(db, sid))
        except Exception as exc:  # one school must not block the rest
            db.rollback()
            results.append({"school_id": sid, "ran": False,
                            "error": f"{type(exc).__name__}: {exc}"})
    jobs = run_due_jobs(db, school_id=None)
    return {"backups": results, "jobs": jobs}


# ================= PUBLIC API KEYS + SCOPED READ API =================
API_SCOPES = ["students:read", "fees:read", "payments:read", "attendance:read"]
KEY_FIELDS = ["id", "name", "key_prefix", "scopes", "is_active", "expires_at",
              "last_used_at", "created_at"]
API_DOCS = {
    "title": "School Fee Manager Public API (read-only)",
    "auth": "Send header  X-API-Key: sfm_live_...  (key shown once at creation; "
            "only its SHA-256 hash is stored). Keys are school-scoped.",
    "scopes": API_SCOPES,
    "endpoints": [
        {"method": "GET", "path": "/api/v1/public-api/docs", "scope": None,
         "description": "This documentation (no key needed)."},
        {"method": "GET", "path": "/api/v1/public-api/students?limit=100&class_name=5",
         "scope": "students:read", "description": "Students of the key's school."},
        {"method": "GET", "path": "/api/v1/public-api/fees?limit=100&billing_year=2026&billing_month=1",
         "scope": "fees:read", "description": "Monthly fee records."},
        {"method": "GET", "path": "/api/v1/public-api/payments?limit=100",
         "scope": "payments:read", "description": "Payments (non-reversed)."},
        {"method": "GET", "path": "/api/v1/public-api/attendance?limit=100&attendance_date=2026-01-05",
         "scope": "attendance:read", "description": "Attendance records."},
    ],
    "errors": {"401": "missing/invalid/revoked/expired key",
               "403": "key lacks the required scope"},
}


class ApiKeyIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    scopes: List[str] = Field(default_factory=lambda: ["students:read"])
    expires_at: Optional[str] = Field(None, pattern=DATE_PATTERN)


@api_keys_router.get("/docs")
def api_docs(user: User = Depends(get_current_active_user)):
    return API_DOCS


@api_keys_router.get("")
def list_api_keys(limit: int = Query(500, ge=1, le=500),
                  offset: int = Query(0, ge=0),
                  db: Session = Depends(get_db),
                  user: User = Depends(require_admin)):
    school = _school(db, user)
    return [_dump(k, KEY_FIELDS) for k in db.query(ApiKey)
            .filter(ApiKey.school_id == school).order_by(ApiKey.id.desc())
            .offset(offset).limit(limit).all()]


@api_keys_router.post("", status_code=201)
def create_api_key(body: ApiKeyIn, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    bad = [s for s in body.scopes if s not in API_SCOPES]
    if bad or not body.scopes:
        raise HTTPException(422, f"Scopes must be a non-empty subset of {API_SCOPES}")
    plaintext = "sfm_live_" + secrets.token_urlsafe(32)
    row = ApiKey(school_id=_school(db, user), name=body.name,
                 key_prefix=plaintext[:16],
                 key_hash=hashlib.sha256(plaintext.encode()).hexdigest(),
                 scopes=",".join(body.scopes), is_active=True,
                 expires_at=body.expires_at, created_by_user_id=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return {**_dump(row, KEY_FIELDS), "api_key": plaintext,
            "warning": "Copy this key now; it is shown only once."}


@api_keys_router.post("/{key_id}/revoke")
def revoke_api_key(key_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, ApiKey, key_id, _school(db, user), "API key")
    row.is_active = False
    db.commit(); db.refresh(row)
    return _dump(row, KEY_FIELDS)


@api_keys_router.delete("/{key_id}")
def delete_api_key(key_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, ApiKey, key_id, _school(db, user), "API key")
    db.delete(row); db.commit()
    return {"deleted": key_id}


def _require_api_key(scope):
    def dep(db: Session = Depends(get_db),
            x_api_key: Optional[str] = Header(None, alias="X-API-Key")):
        if not x_api_key:
            raise HTTPException(401, "X-API-Key header required")
        digest = hashlib.sha256(x_api_key.encode()).hexdigest()
        key = db.query(ApiKey).filter(ApiKey.key_hash == digest).first()
        if not key or not key.is_active:
            raise HTTPException(401, "Invalid or revoked API key")
        if key.expires_at and key.expires_at < _today():
            raise HTTPException(401, "API key expired")
        if scope not in (key.scopes or "").split(","):
            raise HTTPException(403, f"API key lacks scope {scope}")
        now = datetime.now(timezone.utc)
        last = key.last_used_at
        if last is not None and last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        if last is None or (now - last).total_seconds() > 300:
            key.last_used_at = now
            db.commit()
        return key
    return dep


@public_router.get("/docs")
def public_docs():
    return API_DOCS


@public_router.get("/students")
def public_students(limit: int = Query(100, ge=1, le=500),
                    class_name: Optional[str] = None, status_filter: Optional[str] = Query(None, alias="status"),
                    db: Session = Depends(get_db),
                    key: ApiKey = Depends(_require_api_key("students:read"))):
    q = db.query(Student).filter(Student.school_id == key.school_id)
    if class_name:
        q = q.filter(Student.class_name == class_name)
    if status_filter:
        q = q.filter(Student.status == status_filter)
    return [_dump(s, ["id", "student_id", "first_name", "last_name", "class_name",
                      "section", "status", "monthly_fee"])
            for s in q.order_by(Student.id).limit(limit).all()]


@public_router.get("/fees")
def public_fees(limit: int = Query(100, ge=1, le=500),
                billing_year: Optional[int] = None, billing_month: Optional[int] = None,
                db: Session = Depends(get_db),
                key: ApiKey = Depends(_require_api_key("fees:read"))):
    q = db.query(MonthlyFee).filter(MonthlyFee.school_id == key.school_id)
    if billing_year:
        q = q.filter(MonthlyFee.billing_year == billing_year)
    if billing_month:
        q = q.filter(MonthlyFee.billing_month == billing_month)
    return [_dump(f, ["id", "student_id", "billing_year", "billing_month",
                      "billing_period", "class_name", "total_due", "paid_amount", "status"])
            for f in q.order_by(MonthlyFee.id).limit(limit).all()]


@public_router.get("/payments")
def public_payments(limit: int = Query(100, ge=1, le=500),
                    db: Session = Depends(get_db),
                    key: ApiKey = Depends(_require_api_key("payments:read"))):
    q = (db.query(Payment).filter(Payment.school_id == key.school_id,
                                  Payment.is_reversed == False)  # noqa: E712
         .order_by(Payment.id.desc()).limit(limit))
    return [_dump(p, ["id", "receipt_number", "student_id", "payment_date",
                      "amount", "payment_method"]) for p in q.all()]


@public_router.get("/attendance")
def public_attendance(limit: int = Query(100, ge=1, le=500),
                      attendance_date: Optional[str] = None,
                      db: Session = Depends(get_db),
                      key: ApiKey = Depends(_require_api_key("attendance:read"))):
    q = db.query(AttendanceRecord).filter(AttendanceRecord.school_id == key.school_id)
    if attendance_date:
        q = q.filter(AttendanceRecord.attendance_date == attendance_date)
    return [_dump(a, ["id", "student_id", "class_name", "section",
                      "attendance_date", "status"])
            for a in q.order_by(AttendanceRecord.id).limit(limit).all()]


# ================= HELP CENTRE =================
HELP_FIELDS = ["id", "title", "category", "body", "is_published", "sort_order"]
SEEDED_FAQS = [
    ("Getting started", "How do I add a student?",
     "Open Students, tap Add Student, fill name, father name, guardian phone "
     "and class, then Save. The admission number is created automatically."),
    ("Fees", "How do I generate monthly fees?",
     "Open Fee Generation, choose the month and classes, then Generate. "
     "Check the preview first; generating again for the same month does not "
     "duplicate vouchers."),
    ("Fees", "How do I record a payment?",
     "Open Fee Submission, search the student, enter the amount and method "
     "(cash, bank, Easypaisa), and save. A receipt number is issued."),
    ("Fees", "A parent paid by Easypaisa. How do I record it?",
     "Record it like a cash payment but choose the Easypaisa method and "
     "write the transaction ID in the reference field."),
    ("Accounts", "What is a journal entry?",
     "A double-entry record: every entry has debit lines and credit lines "
     "with equal totals. Use Accounts > Journal to record income, expenses "
     "and transfers between cash and bank."),
    ("Accounts", "What is the balance sheet?",
     "Assets (cash, bank, receivables) on one side; liabilities, school fund "
     "and retained earnings on the other. Both sides must be equal."),
    ("Backup", "How often should I back up?",
     "Daily is recommended. Set the schedule in Help > Backup schedule; the "
     "app reminds you when a backup is due. Keep a copy outside the school PC."),
    ("Communication", "How do I email a parent without paying for a service?",
     "Use Help > Email: pick a template, queue the email, then tap the "
     "mailto link to send it from your own mail app and mark it sent."),
    ("Store", "How do I sell a book or uniform?",
     "Open Store, add the product with stock, then use POS Sale: pick items, "
     "choose cash or Easypaisa, and save. Stock reduces automatically."),
    ("Hostel", "How do I allocate a hostel bed?",
     "Open Hostel, create the dorm and rooms with bed capacity, then "
     "allocate a student. Full rooms and duplicate allocations are blocked."),
]


class HelpIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    category: str = Field("General", max_length=80)
    body: str = Field(..., min_length=1, max_length=50000)
    is_published: bool = True
    sort_order: int = 0


@help_router.post("/seed", status_code=201)
def seed_help(db: Session = Depends(get_db),
              user: User = Depends(require_cashier_or_admin)):
    school = _school(db, user)
    existing = {a.title for a in db.query(HelpArticle)
                .filter(HelpArticle.school_id == school).all()}
    created = 0
    for i, (cat, title, body) in enumerate(SEEDED_FAQS):
        if title not in existing:
            db.add(HelpArticle(school_id=school, category=cat, title=title,
                               body=body, is_published=True, sort_order=i))
            created += 1
    db.commit()
    return {"created": created, "total": len(existing) + created}


@help_router.get("/articles")
def list_articles(category: Optional[str] = None, search: Optional[str] = None,
                  include_unpublished: bool = False,
                  limit: int = Query(500, ge=1, le=500),
                  offset: int = Query(0, ge=0),
                  db: Session = Depends(get_db),
                  user: User = Depends(get_current_active_user)):
    school = _school(db, user)
    q = db.query(HelpArticle).filter(HelpArticle.school_id == school)
    if not (include_unpublished and user.role in ("Administrator", "Admin")):
        q = q.filter(HelpArticle.is_published == True)  # noqa: E712
    if category:
        q = q.filter(HelpArticle.category == category)
    if search:
        like = f"%{search}%"
        q = q.filter(HelpArticle.title.ilike(like) | HelpArticle.body.ilike(like))
    return [_dump(a, HELP_FIELDS) for a in q.order_by(
        HelpArticle.category, HelpArticle.sort_order, HelpArticle.id)
        .offset(offset).limit(limit).all()]


@help_router.post("/articles", status_code=201)
def create_article(body: HelpIn, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = HelpArticle(school_id=_school(db, user), **body.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return _dump(row, HELP_FIELDS)


@help_router.put("/articles/{article_id}")
def update_article(article_id: int, body: HelpIn, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, HelpArticle, article_id, _school(db, user), "Article")
    _apply(row, body.model_dump(), HELP_FIELDS)
    db.commit(); db.refresh(row)
    return _dump(row, HELP_FIELDS)


@help_router.delete("/articles/{article_id}")
def delete_article(article_id: int, db: Session = Depends(get_db),
                   user: User = Depends(require_admin)):
    row = _get(db, HelpArticle, article_id, _school(db, user), "Article")
    db.delete(row); db.commit()
    return {"deleted": article_id}
