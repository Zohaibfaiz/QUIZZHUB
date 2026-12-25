"""Quiz assignment, publishing, scheduling, and lifecycle transition service."""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Notification,
    NotificationType,
    Question,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizStatus,
    StudentProfile,
    User,
    UserRole,
)
from app.schemas.assignment import (
    AssignedStudentStatusItem,
    QuizAssignmentsResponse,
    QuizAssignmentUpdateRequest,
    QuizPublishRequest,
    QuizPublishResponse,
    QuizStatusChangeRequest,
)
from app.schemas.quiz import QuizDetailResponse
from app.services.quiz_service import get_quiz_detail
from app.services.scheduler_service import sync_quiz_lifecycle_statuses


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _get_quiz_or_404(db: Session, quiz_id: int) -> Quiz:
    quiz = db.scalar(select(Quiz).where(Quiz.id == quiz_id))
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    return quiz


def get_quiz_assignments(db: Session, quiz_id: int) -> QuizAssignmentsResponse:
    """Return assigned audience and live attempt status for every assigned student."""
    quiz = _get_quiz_or_404(db, quiz_id)

    explicit_ids = list(
        db.scalars(
            select(QuizAssignment.student_id).where(QuizAssignment.quiz_id == quiz.id)
        ).all()
    )

    if quiz.assign_to_all:
        students = (
            db.scalars(
                select(User)
                .join(StudentProfile, StudentProfile.user_id == User.id)
                .options(joinedload(User.student_profile))
                .where(User.role == UserRole.STUDENT.value, User.is_active.is_(True))
                .order_by(User.full_name.asc())
            )
            .unique()
            .all()
        )
    elif explicit_ids:
        students = (
            db.scalars(
                select(User)
                .join(StudentProfile, StudentProfile.user_id == User.id)
                .options(joinedload(User.student_profile))
                .where(User.id.in_(explicit_ids), User.role == UserRole.STUDENT.value)
                .order_by(User.full_name.asc())
            )
            .unique()
            .all()
        )
    else:
        students = []

    student_ids = [s.id for s in students]
    attempts_by_student: dict[int, list[QuizAttempt]] = {}
    if student_ids:
        attempts = (
            db.scalars(
                select(QuizAttempt)
                .options(joinedload(QuizAttempt.result))
                .where(QuizAttempt.quiz_id == quiz.id, QuizAttempt.student_id.in_(student_ids))
                .order_by(QuizAttempt.attempt_number.desc(), QuizAttempt.id.desc())
            )
            .unique()
            .all()
        )
        for att in attempts:
            attempts_by_student.setdefault(att.student_id, []).append(att)

    items: list[AssignedStudentStatusItem] = []
    for stu in students:
        stu_attempts = attempts_by_student.get(stu.id, [])
        latest = stu_attempts[0] if stu_attempts else None
        items.append(
            AssignedStudentStatusItem(
                student_id=stu.id,
                full_name=stu.full_name,
                email=stu.email,
                registration_number=(
                    stu.student_profile.registration_number if stu.student_profile else "N/A"
                ),
                is_active=stu.is_active,
                attempts_used=len(stu_attempts),
                attempt_status=latest.status if latest else "not_started",
                latest_percentage=(
                    float(latest.result.percentage) if latest and latest.result is not None else None
                ),
            )
        )

    return QuizAssignmentsResponse(
        quiz_id=quiz.id,
        assign_to_all=quiz.assign_to_all,
        assigned_count=len(items),
        assigned_student_ids=explicit_ids,
        students=items,
    )


def update_quiz_assignments(
    db: Session,
    quiz_id: int,
    admin_id: int,
    payload: QuizAssignmentUpdateRequest,
) -> QuizAssignmentsResponse:
    """Atomically assign a quiz to all students or a curated list of student IDs."""
    quiz = _get_quiz_or_404(db, quiz_id)

    unique_ids = sorted(set(payload.student_ids))
    if not payload.assign_to_all and unique_ids:
        valid_ids = set(
            db.scalars(
                select(User.id).where(
                    User.id.in_(unique_ids), User.role == UserRole.STUDENT.value
                )
            ).all()
        )
        missing = sorted(set(unique_ids) - valid_ids)
        if missing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid student ID(s) provided: {missing}",
            )

    try:
        quiz.assign_to_all = payload.assign_to_all
        existing_rows = db.scalars(
            select(QuizAssignment).where(QuizAssignment.quiz_id == quiz.id)
        ).all()
        for row in existing_rows:
            db.delete(row)
        db.flush()

        if not payload.assign_to_all:
            for sid in unique_ids:
                db.add(
                    QuizAssignment(
                        quiz_id=quiz.id,
                        student_id=sid,
                        assigned_by_admin_id=admin_id,
                    )
                )

        db.commit()
    except Exception:
        db.rollback()
        raise

    return get_quiz_assignments(db, quiz.id)


def publish_quiz(
    db: Session,
    quiz_id: int,
    payload: QuizPublishRequest,
) -> QuizPublishResponse:
    """Validate readiness, set scheduled/active status, and notify assigned students atomically."""
    quiz = _get_quiz_or_404(db, quiz_id)
    now = datetime.now(timezone.utc)

    questions_count = (
        db.scalar(select(func.count(Question.id)).where(Question.quiz_id == quiz.id)) or 0
    )
    if questions_count < 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot publish a quiz with zero questions. Add at least one question first.",
        )

    if quiz.passing_marks > quiz.total_marks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Passing marks ({quiz.passing_marks}) cannot exceed total quiz marks "
                f"({quiz.total_marks}). Adjust passing marks or add more questions before publishing."
            ),
        )

    # Apply optional schedule overrides from publish request
    start_time = _ensure_utc(payload.start_time if payload.start_time is not None else quiz.start_time)
    end_time = _ensure_utc(payload.end_time if payload.end_time is not None else quiz.end_time)

    if start_time and end_time and end_time <= start_time:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="End time must be later than start time.",
        )
    if end_time and end_time <= now:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="End time must be in the future before publishing.",
        )

    # Resolve target student audience
    if quiz.assign_to_all:
        target_student_ids = list(
            db.scalars(
                select(User.id).where(User.role == UserRole.STUDENT.value, User.is_active.is_(True))
            ).all()
        )
    else:
        target_student_ids = list(
            db.scalars(
                select(QuizAssignment.student_id)
                .join(User, User.id == QuizAssignment.student_id)
                .where(QuizAssignment.quiz_id == quiz.id, User.is_active.is_(True))
            ).all()
        )

    if not quiz.assign_to_all and len(target_student_ids) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assign this quiz to all students or select at least one active student before publishing.",
        )

    next_status = (
        QuizStatus.SCHEDULED.value if (start_time and start_time > now) else QuizStatus.ACTIVE.value
    )

    try:
        quiz.start_time = start_time
        quiz.end_time = end_time
        quiz.status = next_status
        quiz.published_at = now

        # Create automated quiz assignment notifications for students
        action_verb = "scheduled" if next_status == QuizStatus.SCHEDULED.value else "published and now active"
        schedule_note = (
            f" Opens at {start_time.strftime('%Y-%m-%d %H:%M UTC')}."
            if start_time and next_status == QuizStatus.SCHEDULED.value
            else ""
        )
        for sid in target_student_ids:
            db.add(
                Notification(
                    user_id=sid,
                    title=f"New Quiz Assigned: {quiz.title}",
                    message=f"'{quiz.title}' ({quiz.subject}) has been {action_verb}.{schedule_note}",
                    notification_type=NotificationType.QUIZ_ASSIGNED.value,
                    link="/student/dashboard",
                )
            )

        db.commit()
    except Exception:
        db.rollback()
        raise

    return QuizPublishResponse(
        quiz=get_quiz_detail(db, quiz.id),
        notified_students_count=len(target_student_ids),
        message=(
            f"Quiz '{quiz.title}' scheduled for {start_time.strftime('%Y-%m-%d %H:%M UTC')}."
            if next_status == QuizStatus.SCHEDULED.value
            else f"Quiz '{quiz.title}' is now LIVE and assigned to {len(target_student_ids)} active student(s)."
        ),
    )


def change_quiz_status(
    db: Session,
    quiz_id: int,
    payload: QuizStatusChangeRequest,
) -> QuizDetailResponse:
    """Explicit Admin lifecycle state transitions (complete, archive, revert to draft, reopen)."""
    quiz = _get_quiz_or_404(db, quiz_id)
    target = payload.status

    if target == QuizStatus.DRAFT.value:
        attempts_count = (
            db.scalar(select(func.count(QuizAttempt.id)).where(QuizAttempt.quiz_id == quiz.id)) or 0
        )
        if attempts_count > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot revert a quiz to draft after students have already attempted it.",
            )

    if target in (QuizStatus.ACTIVE.value, QuizStatus.PUBLISHED.value, QuizStatus.SCHEDULED.value):
        questions_count = (
            db.scalar(select(func.count(Question.id)).where(Question.quiz_id == quiz.id)) or 0
        )
        if questions_count < 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Quiz must contain at least one question.",
            )

    quiz.status = target
    db.commit()
    sync_quiz_lifecycle_statuses(db)
    return get_quiz_detail(db, quiz.id)
