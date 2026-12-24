from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.enums import AttemptStatus


class QuizAttempt(Base):
    """Table 7: Stateful exam attempt preserving timer, question index, order, and suspension state."""

    __tablename__ = "quiz_attempts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('in_progress','suspended','approved_to_resume','submitted','disqualified')",
            name="ck_quiz_attempts_status_valid",
        ),
        CheckConstraint("remaining_seconds >= 0", name="ck_quiz_attempts_remaining_nonnegative"),
        UniqueConstraint("quiz_id", "student_id", "attempt_number", name="uq_attempt_quiz_student_num"),
        Index("ix_quiz_attempts_quiz_status", "quiz_id", "status"),
        Index("ix_quiz_attempts_student_status", "student_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    quiz_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=AttemptStatus.IN_PROGRESS.value, index=True
    )

    # Backend-controlled timer state
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    last_resumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    remaining_seconds: Mapped[int] = mapped_column(Integer, nullable=False)

    # Exact position & deterministic randomization snapshot across refreshes and resumes
    current_question_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    question_order: Mapped[list[int] | None] = mapped_column(JSON, nullable=True)
    option_order_map: Mapped[dict[str, list[int]] | None] = mapped_column(JSON, nullable=True)

    # Proctoring summary counters
    suspicious_event_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tab_switch_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    fullscreen_exit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Suspension & submission metadata
    suspension_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    auto_submitted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    # Relationships
    quiz: Mapped["Quiz"] = relationship(back_populates="attempts")
    student: Mapped["User"] = relationship(back_populates="quiz_attempts")
    answers: Mapped[list["StudentAnswer"]] = relationship(
        back_populates="attempt", cascade="all, delete-orphan"
    )
    security_events: Mapped[list["SecurityEvent"]] = relationship(
        back_populates="attempt", cascade="all, delete-orphan"
    )
    reapproval_requests: Mapped[list["ReapprovalRequest"]] = relationship(
        back_populates="attempt", cascade="all, delete-orphan"
    )
    result: Mapped["QuizResult | None"] = relationship(
        back_populates="attempt", uselist=False, cascade="all, delete-orphan"
    )


class StudentAnswer(Base):
    """Table 8: Auto-saved student answer per question within a specific attempt."""

    __tablename__ = "student_answers"
    __table_args__ = (
        UniqueConstraint("attempt_id", "question_id", name="uq_student_answer_attempt_question"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    attempt_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quiz_attempts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    selected_option_ids: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    is_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    marks_awarded: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)
    saved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    attempt: Mapped["QuizAttempt"] = relationship(back_populates="answers")
    question: Mapped["Question"] = relationship()
