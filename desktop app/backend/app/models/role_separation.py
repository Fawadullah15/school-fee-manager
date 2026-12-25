"""Role separation (R2/R4): notice read receipts + parent-office chat.

Additive tables only (migration 017). Chat is parent <-> school office
first (Fawad's decision): one thread per parent account (optionally
about one linked child), staff reply from the office inbox. Read
receipts are per-reader rows so a broadcast notice can be read by each
parent/student/teacher independently.
"""
from datetime import datetime, timezone

from sqlalchemy import (Boolean, Column, DateTime, ForeignKey, Index,
                        Integer, String, Text, UniqueConstraint)

from backend.app.db.session import Base, TenantMixin


def _now():
    return datetime.now(timezone.utc)


class NoticeRead(TenantMixin, Base):
    __tablename__ = "notice_reads"
    __table_args__ = (
        UniqueConstraint("notice_id", "reader_type", "reader_id",
                         name="uq_notice_read_once"),
        Index("ix_notice_read_reader", "reader_type", "reader_id"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    notice_id = Column(Integer, ForeignKey("notices.id", ondelete="CASCADE"),
                       nullable=False, index=True)
    # parent | student | teacher | staff ; reader_id is that account's id
    # (students.id for student readers, matching AppNotification).
    reader_type = Column(String(20), nullable=False, index=True)
    reader_id = Column(Integer, nullable=False, index=True)
    read_at = Column(DateTime, default=_now, nullable=False)


class OfficeChatThread(TenantMixin, Base):
    __tablename__ = "office_chat_threads"
    __table_args__ = (
        Index("ix_office_chat_parent", "parent_account_id", "status"),
        Index("ix_office_chat_school_status", "school_id", "status"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    parent_account_id = Column(
        Integer, ForeignKey("parent_accounts.id", ondelete="CASCADE"),
        nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"),
                        nullable=True, index=True)
    subject = Column(String(200), nullable=True)
    status = Column(String(20), default="open", nullable=False, index=True)
    last_message_at = Column(DateTime, default=_now, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class OfficeChatMessage(TenantMixin, Base):
    __tablename__ = "office_chat_messages"
    __table_args__ = (
        Index("ix_office_chat_msg_thread", "thread_id", "id"),
    )
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    thread_id = Column(
        Integer, ForeignKey("office_chat_threads.id", ondelete="CASCADE"),
        nullable=False, index=True)
    sender_type = Column(String(20), nullable=False, index=True)  # parent|staff
    sender_id = Column(Integer, nullable=False, index=True)
    sender_name = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    # Read receipt: set when the other side reads the thread.
    read_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
