"""Phase 7C: timetable generator, behaviour/skills, question bank/papers,
online MCQ exams. All tenant-scoped; JSON stored as Text (SQLite/Postgres
portable, matching earlier phases)."""
from datetime import datetime, timezone
from sqlalchemy import (Boolean, Column, DateTime, Float, ForeignKey, Index,
                        Integer, String, Text, UniqueConstraint)
from backend.app.db.session import Base, TenantMixin

def _now():
    return datetime.now(timezone.utc)

class TimetableGenerationRun(TenantMixin, Base):
    __tablename__ = "timetable_generation_runs"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    name = Column(String(200), nullable=True)
    inputs_json = Column(Text, nullable=False, default="{}")
    proposal_json = Column(Text, nullable=False, default="[]")
    unplaced_json = Column(Text, nullable=False, default="[]")
    status = Column(String(20), nullable=False, default="Proposed")  # Proposed|Applied
    applied_count = Column(Integer, nullable=False, default=0)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

class BehaviourRecord(TenantMixin, Base):
    __tablename__ = "behaviour_records"
    __table_args__ = (Index("ix_behav_student_term", "student_id", "term"),
                      Index("ix_behav_school_class", "school_id", "class_name"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=True, index=True)
    student_code = Column(String(50), nullable=True, index=True)
    student_name = Column(String(200), nullable=False)
    class_name = Column(String(50), nullable=True, index=True)
    section = Column(String(20), nullable=True)
    term = Column(String(50), nullable=False, default="Term 1", index=True)
    # domain: behaviour|punctuality|teamwork|communication|creativity|
    #         leadership|discipline|participation|custom text
    domain = Column(String(60), nullable=False, index=True)
    rating = Column(Integer, nullable=False)  # 1..5
    comment = Column(Text, nullable=True)
    assessed_by = Column(String(150), nullable=True)
    assessment_date = Column(String(20), nullable=False)  # YYYY-MM-DD
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

class QuestionBankItem(TenantMixin, Base):
    __tablename__ = "question_bank_items"
    __table_args__ = (Index("ix_qb_subject_chapter", "school_id", "subject", "chapter"),
                      Index("ix_qb_diff_type", "difficulty", "question_type"))
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    subject = Column(String(100), nullable=False, index=True)
    class_name = Column(String(50), nullable=True, index=True)
    chapter = Column(String(150), nullable=True, index=True)
    difficulty = Column(String(20), nullable=False, default="medium")  # easy|medium|hard
    question_type = Column(String(30), nullable=False, default="mcq")  # mcq|short|long|true_false|fill_blank
    question_text = Column(Text, nullable=False)
    options_json = Column(Text, nullable=False, default="[]")  # ["A text", ...] for mcq
    correct_answer = Column(Text, nullable=True)  # option letter/index/text or model answer
    marks = Column(Float, nullable=False, default=1.0)
    explanation = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

class GeneratedPaper(TenantMixin, Base):
    __tablename__ = "generated_papers"
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    title = Column(String(250), nullable=False)
    subject = Column(String(100), nullable=False, index=True)
    class_name = Column(String(50), nullable=True)
    exam_date = Column(String(20), nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    total_marks = Column(Float, nullable=False, default=0.0)
    blueprint_json = Column(Text, nullable=False, default="[]")
    question_ids_json = Column(Text, nullable=False, default="[]")
    instructions = Column(Text, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

class OnlineExam(TenantMixin, Base):
    __tablename__ = "online_exams"
    __table_args__ = (UniqueConstraint("school_id", "exam_code", name="uq_online_exam_code"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    title = Column(String(250), nullable=False)
    subject = Column(String(100), nullable=True, index=True)
    class_name = Column(String(50), nullable=True, index=True)
    exam_code = Column(String(30), nullable=False, index=True)
    starts_at = Column(String(40), nullable=True)  # ISO datetime
    ends_at = Column(String(40), nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    total_marks = Column(Float, nullable=False, default=0.0)
    pass_percentage = Column(Float, nullable=False, default=40.0)
    negative_marking = Column(Float, nullable=False, default=0.0)  # marks deducted per wrong answer
    max_attempts = Column(Integer, nullable=False, default=1)
    is_published = Column(Boolean, default=True, nullable=False)
    show_result_immediately = Column(Boolean, default=True, nullable=False)
    # Frozen snapshot: [{question_id,text,options,correct_answer,marks,...}]
    questions_snapshot_json = Column(Text, nullable=False, default="[]")
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)

class OnlineExamAttempt(TenantMixin, Base):
    __tablename__ = "online_exam_attempts"
    __table_args__ = (Index("ix_attempt_exam_student", "exam_id", "student_code"),)
    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    exam_id = Column(Integer, ForeignKey("online_exams.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("students.id", ondelete="SET NULL"), nullable=True, index=True)
    student_code = Column(String(50), nullable=False, index=True)
    student_name = Column(String(200), nullable=True)
    class_name = Column(String(50), nullable=True)
    answers_json = Column(Text, nullable=False, default="{}")  # {question_id: answer}
    detail_json = Column(Text, nullable=False, default="[]")
    score = Column(Float, nullable=False, default=0.0)
    total_marks = Column(Float, nullable=False, default=0.0)
    correct_count = Column(Integer, nullable=False, default=0)
    wrong_count = Column(Integer, nullable=False, default=0)
    unanswered_count = Column(Integer, nullable=False, default=0)
    percentage = Column(Float, nullable=False, default=0.0)
    passed = Column(Boolean, default=False, nullable=False)
    status = Column(String(20), nullable=False, default="Submitted")
    started_at = Column(String(40), nullable=True)
    submitted_at = Column(DateTime, default=_now, nullable=False)
    created_at = Column(DateTime, default=_now, nullable=False)
