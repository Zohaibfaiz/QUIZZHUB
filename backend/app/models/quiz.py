from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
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
from app.models.enums import QuestionSource, QuestionType, QuizStatus


class Quiz(Base):
    """Table 3: Quiz configuration, scheduling, security rules, and lifecycle metadata."""

    __tablename__ = "quizzes"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft','scheduled','published','active','completed','expired','archived')",
            name="ck_quizzes_status_valid",
        ),
        CheckConstraint("duration_minutes > 0", name="ck_quizzes_duration_positive"),
        CheckConstraint("max_attempts >= 1", name="ck_quizzes_max_attempts_positive"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    created_by_admin_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    subject: Mapped[str] = mapped_column(String(150), nullable=False, index=True)

    total_marks: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False, default=Decimal("0.00"))
    passing_marks: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False, default=Decimal("0.00"))
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)

    start_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    end_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    randomize_questions: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    randomize_options: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    negative_marking: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    negative_mark_value: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("0.00"))
    allow_back_navigation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    auto_submit: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    result_visible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    assign_to_all: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    # Monitoring & suspension rules
    require_fullscreen: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    detect_tab_switch: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    restrict_copy_paste: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    warning_threshold: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    suspension_threshold: Mapped[int] = mapped_column(Integer, nullable=False, default=3)

    status: Mapped[str] = mapped_column(String(24), nullable=False, default=QuizStatus.DRAFT.value, index=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    # Relationships
    created_by_admin: Mapped["User | None"] = relationship(
        back_populates="created_quizzes", foreign_keys=[created_by_admin_id]
    )
    questions: Mapped[list["Question"]] = relationship(
        back_populates="quiz", cascade="all, delete-orphan", order_by="Question.order_index"
    )
    assignments: Mapped[list["QuizAssignment"]] = relationship(
        back_populates="quiz", cascade="all, delete-orphan"
    )
    attempts: Mapped[list["QuizAttempt"]] = relationship(
        back_populates="quiz", cascade="all, delete-orphan"
    )


class Question(Base):
    """Table 4: Individual question belonging to a quiz (MCQ, True/False, Multi-Select)."""

    __tablename__ = "questions"
    __table_args__ = (
        CheckConstraint("question_type IN ('mcq','true_false','multi_select')", name="ck_questions_type_valid"),
        CheckConstraint("source IN ('manual','import','ai')", name="ck_questions_source_valid"),
        CheckConstraint("marks > 0", name="ck_questions_marks_positive"),
        Index("ix_questions_quiz_order", "quiz_id", "order_index"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    quiz_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default=QuestionType.MCQ.value
    )
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    marks: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False, default=Decimal("1.00"))
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default=QuestionSource.MANUAL.value)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    quiz: Mapped["Quiz"] = relationship(back_populates="questions")
    options: Mapped[list["QuestionOption"]] = relationship(
        back_populates="question", cascade="all, delete-orphan", order_by="QuestionOption.order_index"
    )


class QuestionOption(Base):
    """Table 5: Answer option for a question (is_correct never leaked to active exam clients)."""

    __tablename__ = "question_options"
    __table_args__ = (
        Index("ix_question_options_question_order", "question_id", "order_index"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    question_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    option_text: Mapped[str] = mapped_column(Text, nullable=False)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    order_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    question: Mapped["Question"] = relationship(back_populates="options")


class QuizAssignment(Base):
    """Table 6: Explicit student-to-quiz assignment mapping."""

    __tablename__ = "quiz_assignments"
    __table_args__ = (
        UniqueConstraint("quiz_id", "student_id", name="uq_quiz_assignment_quiz_student"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    quiz_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assigned_by_admin_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    quiz: Mapped["Quiz"] = relationship(back_populates="assignments")
    student: Mapped["User"] = relationship(
        back_populates="quiz_assignments", foreign_keys=[student_id]
    )
