"""Independent Admin warning issuance, audit history, and student acknowledgment service."""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Notification,
    NotificationType,
    Quiz,
    QuizAttempt,
    StudentProfile,
    User,
    UserRole,
    Warning,
    WarningSeverity,
)
from app.schemas.warning import (
    WarningIssueRequest,
    WarningListResponse,
    WarningRecordItem,
    WarningSourceFilter,
)


def _serialize_warning(
    w: Warning,
    *,
    student: User | None,
    quiz: Quiz | None,
    attempt: QuizAttempt | None,
    admin_name: str | None,
) -> WarningRecordItem:
    profile = student.student_profile if student else None
    return WarningRecordItem(
        id=w.id,
        student_id=w.student_id,
        student_name=student.full_name if student else "Unknown",
        student_email=student.email if student else "",
        registration_number=profile.registration_number if profile else "N/A",
        quiz_id=w.quiz_id,
        quiz_title=quiz.title if quiz else None,
        attempt_id=w.attempt_id,
        attempt_number=attempt.attempt_number if attempt else None,
        issued_by_admin_id=w.issued_by_admin_id,
        issued_by_name="Automated Monitor" if w.is_system_generated else (admin_name or "Administrator"),
        severity=w.severity,
        message=w.message,
        is_system_generated=w.is_system_generated,
        is_acknowledged=w.is_acknowledged,
        created_at=w.created_at,
    )


def issue_manual_warning(
    db: Session,
    admin: User,
    payload: WarningIssueRequest,
) -> WarningRecordItem:
    """Issue a manual warning from Admin to a student (optionally tied to a quiz attempt) + notify."""
    student = db.scalar(
        select(User)
        .options(joinedload(User.student_profile))
        .where(User.id == payload.student_id, User.role == UserRole.STUDENT.value)
    )
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student account not found.")

    attempt: QuizAttempt | None = None
    quiz: Quiz | None = None
    resolved_quiz_id = payload.quiz_id

    if payload.attempt_id is not None:
        attempt = db.scalar(
            select(QuizAttempt)
            .options(joinedload(QuizAttempt.quiz))
            .where(QuizAttempt.id == payload.attempt_id)
        )
        if not attempt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
        if attempt.student_id != student.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The selected quiz attempt does not belong to this student.",
            )
        resolved_quiz_id = attempt.quiz_id
        quiz = attempt.quiz
    elif resolved_quiz_id is not None:
        quiz = db.scalar(select(Quiz).where(Quiz.id == resolved_quiz_id))
        if not quiz:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    now = datetime.now(timezone.utc)
    warning = Warning(
        student_id=student.id,
        quiz_id=resolved_quiz_id,
        attempt_id=attempt.id if attempt else None,
        issued_by_admin_id=admin.id,
        severity=payload.severity,
        message=payload.message.strip(),
        is_system_generated=False,
        is_acknowledged=False,
        created_at=now,
    )
    db.add(warning)

    context_title = f" ({quiz.title})" if quiz else ""
    db.add(
        Notification(
            user_id=student.id,
            title=f"Admin Warning [{payload.severity.upper()}]{context_title}",
            message=warning.message,
            notification_type=NotificationType.WARNING.value,
            link="/student/dashboard",
        )
    )

    db.commit()
    db.refresh(warning)
    return _serialize_warning(
        warning,
        student=student,
        quiz=quiz,
        attempt=attempt,
        admin_name=admin.full_name,
    )


def list_warnings(
    db: Session,
    *,
    search: str | None = None,
    severity: str = "all",
    source: WarningSourceFilter = "all",
    student_id: int | None = None,
    quiz_id: int | None = None,
) -> WarningListResponse:
    high_count = (
        db.scalar(
            select(func.count(Warning.id)).where(Warning.severity == WarningSeverity.HIGH.value)
        )
        or 0
    )
    manual_count = (
        db.scalar(select(func.count(Warning.id)).where(Warning.is_system_generated.is_(False)))
        or 0
    )
    system_count = (
        db.scalar(select(func.count(Warning.id)).where(Warning.is_system_generated.is_(True))) or 0
    )

    stmt = (
        select(Warning, User, Quiz, QuizAttempt)
        .join(User, User.id == Warning.student_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .outerjoin(Quiz, Quiz.id == Warning.quiz_id)
        .outerjoin(QuizAttempt, QuizAttempt.id == Warning.attempt_id)
        .options(joinedload(User.student_profile))
        .order_by(Warning.created_at.desc(), Warning.id.desc())
    )

    if severity and severity != "all":
        stmt = stmt.where(Warning.severity == severity)
    if source == "manual":
        stmt = stmt.where(Warning.is_system_generated.is_(False))
    elif source == "system":
        stmt = stmt.where(Warning.is_system_generated.is_(True))
    if student_id is not None:
        stmt = stmt.where(Warning.student_id == student_id)
    if quiz_id is not None:
        stmt = stmt.where(Warning.quiz_id == quiz_id)
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(User.full_name).like(pattern),
                func.lower(User.email).like(pattern),
                func.lower(func.coalesce(StudentProfile.registration_number, "")).like(pattern),
                func.lower(Warning.message).like(pattern),
                func.lower(func.coalesce(Quiz.title, "")).like(pattern),
            )
        )

    rows = db.execute(stmt.limit(150)).unique().all()

    admin_ids = {w.issued_by_admin_id for w, _, _, _ in rows if w.issued_by_admin_id}
    admin_names: dict[int, str] = {}
    if admin_ids:
        for uid, fname in db.execute(select(User.id, User.full_name).where(User.id.in_(admin_ids))):
            admin_names[uid] = fname

    items = [
        _serialize_warning(
            w,
            student=stu,
            quiz=qz,
            attempt=att,
            admin_name=admin_names.get(w.issued_by_admin_id) if w.issued_by_admin_id else None,
        )
        for w, stu, qz, att in rows
    ]

    return WarningListResponse(
        items=items,
        total=len(items),
        high_count=high_count,
        manual_count=manual_count,
        system_count=system_count,
    )


def acknowledge_student_warning(db: Session, student: User, warning_id: int) -> dict[str, int | bool]:
    warning = db.scalar(select(Warning).where(Warning.id == warning_id))
    if not warning:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Warning not found.")
    if warning.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only acknowledge warnings issued to your own account.",
        )
    warning.is_acknowledged = True
    db.commit()
    return {"warning_id": warning.id, "is_acknowledged": True}
