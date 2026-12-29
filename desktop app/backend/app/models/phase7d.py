"""Phase 7D models: accounts, email, chat, front-office, store/POS, hostel,
report builder, backup scheduling, public API keys, help centre.

All tables tenant-scoped (TenantMixin -> school_id); endpoints also filter
explicitly by active school. Dates are YYYY-MM-DD strings (Phase 4-6 style).
Money is Numeric(12,2) PKR (Decimal), consistent with the rest of the system.
"""
from datetime import datetime, timezone
from backend.app.core.money import Money

from sqlalchemy import (Boolean, Column, DateTime, Float, ForeignKey, Index,
                        Integer, String, Text)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class _Ts:
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


# ---------------- Chart of accounts / journal ----------------
class ChartAccount(TenantMixin, _Ts, Base):
    __tablename__ = "chart_accounts"
    __table_args__ = (Index("ix_chart_acct_school_code", "school_id", "code"),
                      Index("ix_chart_acct_type", "school_id", "account_type"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    code = Column(String(20), nullable=False, index=True)       # e.g. 1000
    name = Column(String(200), nullable=False)
    account_type = Column(String(20), nullable=False, index=True)
    # asset|liability|equity|income|expense
    parent_id = Column(Integer, ForeignKey("chart_accounts.id", ondelete="SET NULL"),
                       nullable=True, index=True)
    # Signed balance on the account's normal side (debit-normal for
    # asset/expense, credit-normal for liability/equity/income).
    opening_balance = Column(Money, nullable=False, default=0)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class JournalEntry(TenantMixin, _Ts, Base):
    __tablename__ = "journal_entries"
    __table_args__ = (Index("ix_journal_school_date", "school_id", "entry_date"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    entry_date = Column(String(20), nullable=False, index=True)
    reference = Column(String(100), nullable=True, index=True)
    description = Column(String(300), nullable=False)
    status = Column(String(20), nullable=False, default="posted", index=True)  # posted|void
    total_amount = Column(Money, nullable=False, default=0)  # = total debits = total credits
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class JournalLine(TenantMixin, Base):
    __tablename__ = "journal_lines"
    __table_args__ = (Index("ix_jline_entry", "entry_id"),
                      Index("ix_jline_account", "account_id"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    entry_id = Column(Integer, ForeignKey("journal_entries.id", ondelete="CASCADE"),
                      nullable=False, index=True)
    account_id = Column(Integer, ForeignKey("chart_accounts.id", ondelete="RESTRICT"),
                        nullable=False, index=True)
    debit = Column(Money, nullable=False, default=0)
    credit = Column(Money, nullable=False, default=0)
    memo = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)


# ---------------- Email templates / queue (no paid sending) ----------------
class EmailTemplate(TenantMixin, _Ts, Base):
    __tablename__ = "email_templates"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    category = Column(String(60), nullable=True, index=True)  # fee|notice|admission|general
    subject = Column(String(300), nullable=False)   # may contain {{variables}}
    body = Column(Text, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class EmailQueueItem(TenantMixin, _Ts, Base):
    """Queued email. Sending is via a mailto: link opened by staff in their
    own mail app (zero cost, no SMTP/paid provider); staff then mark sent."""
    __tablename__ = "email_queue"
    __table_args__ = (Index("ix_emailq_school_status", "school_id", "status"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    template_id = Column(Integer, ForeignKey("email_templates.id", ondelete="SET NULL"),
                         nullable=True, index=True)
    to_email = Column(String(200), nullable=False, index=True)
    to_name = Column(String(200), nullable=True)
    subject = Column(String(300), nullable=False)
    body = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="queued", index=True)  # queued|sent|failed
    sent_at = Column(DateTime, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


# ---------------- Internal chat + file sharing ----------------
class ChatChannel(TenantMixin, _Ts, Base):
    __tablename__ = "chat_channels"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    description = Column(String(300), nullable=True)
    is_private = Column(Boolean, default=False, nullable=False)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class ChatMessage(TenantMixin, Base):
    __tablename__ = "chat_messages"
    __table_args__ = (Index("ix_chat_msg_channel_id", "channel_id", "id"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    channel_id = Column(Integer, ForeignKey("chat_channels.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    sender_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"),
                            nullable=True, index=True)
    sender_name = Column(String(200), nullable=False)
    body = Column(Text, nullable=True)
    file_url = Column(String(1000), nullable=True)   # shared file link (http/https or /path)
    file_name = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)


# ---------------- Front-office logs ----------------
class FrontOfficeLog(TenantMixin, _Ts, Base):
    __tablename__ = "front_office_logs"
    __table_args__ = (Index("ix_fo_school_type_date", "school_id", "log_type", "log_date"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    log_type = Column(String(20), nullable=False, index=True)  # visitor|call|postal|complaint
    log_date = Column(String(20), nullable=False, index=True)
    name = Column(String(200), nullable=False)        # visitor/caller/sender/complainant
    phone = Column(String(30), nullable=True)
    subject = Column(String(300), nullable=True)      # purpose / postal ref / complaint title
    details = Column(Text, nullable=True)
    direction = Column(String(10), nullable=True)     # in|out (call/postal)
    status = Column(String(20), nullable=False, default="open", index=True)
    # open|in_progress|resolved|closed
    assigned_to = Column(String(200), nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


# ---------------- Store / POS ----------------
class StoreProduct(TenantMixin, _Ts, Base):
    __tablename__ = "store_products"
    __table_args__ = (Index("ix_store_prod_school_name", "school_id", "name"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=False, index=True)  # books, uniform, stationery...
    sku = Column(String(64), nullable=True, index=True)
    category = Column(String(100), nullable=True, index=True)
    price = Column(Money, nullable=False, default=0)       # sale price PKR
    cost_price = Column(Money, nullable=False, default=0)
    stock_quantity = Column(Integer, nullable=False, default=0)
    # Optional link to Phase 6 inventory: POS sale then also decrements the
    # inventory item and writes a 'sell' movement.
    inventory_item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="SET NULL"),
                               nullable=True, index=True)
    is_active = Column(Boolean, default=True, nullable=False)


class StoreSale(TenantMixin, Base):
    __tablename__ = "store_sales"
    __table_args__ = (Index("ix_store_sale_school_date", "school_id", "sale_date"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    sale_date = Column(String(20), nullable=False, index=True)
    buyer_name = Column(String(200), nullable=True)
    buyer_student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"),
                              nullable=True, index=True)
    payment_method = Column(String(20), nullable=False, default="cash", index=True)
    # cash|easypaisa|jazzcash|bank  (recorded only; no gateway charge)
    payment_reference = Column(String(100), nullable=True)  # Easypaisa txn id etc.
    total_amount = Column(Money, nullable=False, default=0)
    amount_paid = Column(Money, nullable=False, default=0)
    change_given = Column(Money, nullable=False, default=0)
    notes = Column(Text, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)


class StoreSaleItem(TenantMixin, Base):
    __tablename__ = "store_sale_items"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    sale_id = Column(Integer, ForeignKey("store_sales.id", ondelete="CASCADE"),
                     nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("store_products.id", ondelete="RESTRICT"),
                        nullable=False, index=True)
    product_name = Column(String(200), nullable=False)  # snapshot
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Money, nullable=False, default=0)
    line_total = Column(Money, nullable=False, default=0)
    created_at = Column(DateTime, default=_now, nullable=False)


# ---------------- Hostel ----------------
class HostelDorm(TenantMixin, _Ts, Base):
    __tablename__ = "hostel_dorms"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(150), nullable=False, index=True)
    gender = Column(String(10), nullable=True)  # boys|girls|mixed
    warden_name = Column(String(200), nullable=True)
    warden_phone = Column(String(30), nullable=True)
    address = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class HostelRoom(TenantMixin, _Ts, Base):
    __tablename__ = "hostel_rooms"
    __table_args__ = (Index("ix_hostel_room_dorm", "dorm_id", "room_number"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    dorm_id = Column(Integer, ForeignKey("hostel_dorms.id", ondelete="CASCADE"),
                     nullable=False, index=True)
    room_number = Column(String(30), nullable=False)
    capacity = Column(Integer, nullable=False, default=4)  # beds
    monthly_fee = Column(Money, nullable=False, default=0)
    is_active = Column(Boolean, default=True, nullable=False)


class HostelAllocation(TenantMixin, _Ts, Base):
    __tablename__ = "hostel_allocations"
    __table_args__ = (Index("ix_hostel_alloc_room_status", "room_id", "status"),
                      Index("ix_hostel_alloc_student_status", "student_id", "status"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    room_id = Column(Integer, ForeignKey("hostel_rooms.id", ondelete="CASCADE"),
                     nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"),
                        nullable=True, index=True)
    student_name = Column(String(200), nullable=False)  # snapshot / free text
    bed_number = Column(String(20), nullable=True)
    allocation_date = Column(String(20), nullable=False)
    checkout_date = Column(String(20), nullable=True)
    monthly_fee = Column(Money, nullable=False, default=0)
    status = Column(String(20), nullable=False, default="active", index=True)  # active|checked_out
    notes = Column(Text, nullable=True)


# ---------------- Custom report builder ----------------
class ReportDefinition(TenantMixin, _Ts, Base):
    __tablename__ = "report_definitions"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    dataset = Column(String(30), nullable=False, index=True)  # students|fees|payments|attendance
    fields_json = Column(Text, nullable=False, default="[]")
    filters_json = Column(Text, nullable=False, default="{}")
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


# ---------------- Auto-backup scheduling ----------------
class BackupSchedule(TenantMixin, _Ts, Base):
    """One row per school. The app checks due-ness on login/dashboard load
    (GET /backup-schedule/check) and runs the existing backup module; no
    paid scheduler needed. last/next stored as ISO datetimes (strings)."""
    __tablename__ = "backup_schedules"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    frequency = Column(String(10), nullable=False, default="daily")  # daily|weekly|monthly
    time_of_day = Column(String(5), nullable=False, default="02:00")  # HH:MM local
    weekday = Column(Integer, nullable=True)      # 0=Mon..6=Sun, weekly only
    day_of_month = Column(Integer, nullable=True)  # 1..28, monthly only
    retention_count = Column(Integer, nullable=False, default=7)
    is_enabled = Column(Boolean, default=True, nullable=False)
    last_backup_at = Column(String(40), nullable=True)   # ISO datetime
    next_due_at = Column(String(40), nullable=True)      # ISO datetime


# ---------------- Public API keys ----------------
class ApiKey(TenantMixin, _Ts, Base):
    """Only the SHA-256 hash is stored; plaintext shown once at creation."""
    __tablename__ = "api_keys"
    __table_args__ = (Index("ix_api_key_hash", "key_hash"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(150), nullable=False)
    key_prefix = Column(String(20), nullable=False, index=True)  # e.g. sfm_live_ab12
    key_hash = Column(String(64), nullable=False, unique=True, index=True)
    scopes = Column(String(300), nullable=False, default="students:read")
    # comma list: students:read,fees:read,payments:read,attendance:read
    is_active = Column(Boolean, default=True, nullable=False)
    expires_at = Column(String(20), nullable=True)  # YYYY-MM-DD
    last_used_at = Column(DateTime, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


# ---------------- Help centre ----------------
class HelpArticle(TenantMixin, _Ts, Base):
    __tablename__ = "help_articles"
    __table_args__ = (Index("ix_help_school_cat", "school_id", "category"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    title = Column(String(300), nullable=False, index=True)
    category = Column(String(80), nullable=False, default="General", index=True)
    body = Column(Text, nullable=False)
    is_published = Column(Boolean, default=True, nullable=False, index=True)
    sort_order = Column(Integer, nullable=False, default=0)
