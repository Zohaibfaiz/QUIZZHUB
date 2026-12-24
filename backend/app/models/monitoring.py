from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.enums import ReapprovalStatus, WarningSeverity


class SecurityEvent(Base):
    """Table 9: Suspicious browser/exam activity indicator log (not automatic proof of cheating)."""

    __tablename__ = "security_events"
    __table_args__ = (
        Index("ix_security_events_attempt_created", "attempt_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    attempt_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quiz_attempts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    quiz_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    event_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    meta_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    attempt: Mapped["QuizAttempt"] = relationship(back_populates="security_events")


class ReapprovalRequest(Base):
    """Table 10: Student reapproval request for a suspended quiz attempt."""

    __tablename__ = "reapproval_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','approved','rejected')",
            name="ck_reapproval_requests_status_valid",
        ),
        Index("ix_reapproval_requests_status_created", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    attempt_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("quiz_attempts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    suspension_reason_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    student_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=ReapprovalStatus.PENDING.value, index=True
    )
    reviewed_by_admin_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    admin_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    disqualify_on_reject: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    attempt: Mapped["QuizAttempt"] = relationship(back_populates="reapproval_requests")


class Warning(Base):
    """Table 11: Manual or rule-generated warnings issued to students."""

    __tablename__ = "warnings"
    __table_args__ = (
        CheckConstraint("severity IN ('low','medium','high')", name="ck_warnings_severity_valid"),
        Index("ix_warnings_student_created", "student_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    quiz_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("quizzes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    attempt_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("quiz_attempts.id", ondelete="SET NULL"), nullable=True, index=True
    )
    issued_by_admin_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    severity: Mapped[str] = mapped_column(
        String(20), nullable=False, default=WarningSeverity.MEDIUM.value
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_system_generated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )
