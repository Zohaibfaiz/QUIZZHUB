"""Student dashboard, assigned quiz resolution, and sanitized exam session delivery."""

from datetime import datetime, timezone
import random

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    AttemptStatus,
    Notification,
    Question,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizStatus,
    StudentAnswer,
    User,
    Warning,
)
from app.schemas.student import (
    ExamOptionPublic,
    ExamQuestionPublic,
    ExamSecurityConfig,
    ExamSessionResponse,
    StudentDashboardResponse,
    StudentHistoryItem,
    StudentQuizCard,
    StudentWarningSummary,
)
from app.services.scheduler_service import sync_quiz_lifecycle_statuses


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_effective_remaining_seconds(attempt: QuizAttempt, now: datetime | None = None) -> int:
    """Authoritative backend remaining-time calculation (immune to frontend tampering/refresh)."""
    if attempt.status != AttemptStatus.IN_PROGRESS.value:
        return max(0, int(attempt.remaining_seconds))

    current = _ensure_utc(now) or datetime.now(timezone.utc)
    anchor = _ensure_utc(attempt.last_resumed_at) or _ensure_utc(attempt.started_at) or current
    elapsed = max(0, int((current - anchor).total_seconds()))
    return max(0, int(attempt.remaining_seconds) - elapsed)


def _is_student_assigned(db: Session, quiz: Quiz, student_id: int) -> bool:
    if quiz.assign_to_all:
        return True
    assigned = db.scalar(
        select(QuizAssignment.id).where(
            QuizAssignment.quiz_id == quiz.id, QuizAssignment.student_id == student_id
        )
    )
    return assigned is not None


def get_student_dashboard(db: Session, student: User) -> StudentDashboardResponse:
    """Return ONLY quizzes assigned to this student, categorized into available, upcoming & history."""
    sync_quiz_lifecycle_statuses(db)

    assigned_quiz_ids_subq = select(QuizAssignment.quiz_id).where(
        QuizAssignment.student_id == student.id
    )

    quizzes = (
        db.scalars(
            select(Quiz)
            .where(
                Quiz.status != QuizStatus.DRAFT.value,
                or_(Quiz.assign_to_all.is_(True), Quiz.id.in_(assigned_quiz_ids_subq)),
            )
            .order_by(Quiz.created_at.desc())
        )
        .all()
    )

    quiz_ids = [q.id for q in quizzes]
    q_counts: dict[int, int] = {}
    if quiz_ids:
        for qid, cnt in db.execute(
            select(Question.quiz_id, func.count(Question.id))
            .where(Question.quiz_id.in_(quiz_ids))
            .group_by(Question.quiz_id)
        ):
            q_counts[qid] = int(cnt)

    # Load all attempts for this student
    attempts = (
        db.scalars(
            select(QuizAttempt)
            .options(joinedload(QuizAttempt.quiz), joinedload(QuizAttempt.result))
            .where(QuizAttempt.student_id == student.id)
            .order_by(QuizAttempt.started_at.desc())
        )
        .unique()
        .all()
    )

    attempts_by_quiz: dict[int, list[QuizAttempt]] = {}
    for att in attempts:
        attempts_by_quiz.setdefault(att.quiz_id, []).append(att)

    available_quizzes: list[StudentQuizCard] = []
    upcoming_quizzes: list[StudentQuizCard] = []

    for q in quizzes:
        q_attempts = attempts_by_quiz.get(q.id, [])
        open_attempt = next(
            (
                a
                for a in q_attempts
                if a.status
                in (
                    AttemptStatus.IN_PROGRESS.value,
                    AttemptStatus.SUSPENDED.value,
                    AttemptStatus.APPROVED_TO_RESUME.value,
                )
            ),
            None,
        )
        attempts_used = len(q_attempts)
        question_cnt = q_counts.get(q.id, 0)

        card = StudentQuizCard(
            quiz_id=q.id,
            title=q.title,
            subject=q.subject,
            description=q.description,
            duration_minutes=q.duration_minutes,
            total_marks=q.total_marks,
            passing_marks=q.passing_marks,
            questions_count=question_cnt,
            max_attempts=q.max_attempts,
            attempts_used=attempts_used,
            negative_marking=q.negative_marking,
            negative_mark_value=q.negative_mark_value,
            allow_back_navigation=q.allow_back_navigation,
            require_fullscreen=q.require_fullscreen,
            status=q.status,
            start_time=q.start_time,
            end_time=q.end_time,
            active_attempt_id=open_attempt.id if open_attempt else None,
            active_attempt_status=open_attempt.status if open_attempt else None,
            can_start=bool(
                q.status in (QuizStatus.ACTIVE.value, QuizStatus.PUBLISHED.value)
                and question_cnt > 0
                and (open_attempt is not None or attempts_used < q.max_attempts)
            ),
        )

        if q.status == QuizStatus.SCHEDULED.value:
            upcoming_quizzes.append(card)
        elif q.status in (QuizStatus.ACTIVE.value, QuizStatus.PUBLISHED.value):
            available_quizzes.append(card)
        elif open_attempt is not None:
            # Keep suspended/resumable attempt visible even if quiz window shifted
            available_quizzes.append(card)

    quiz_history: list[StudentHistoryItem] = []
    for att in attempts:
        if att.status not in (AttemptStatus.SUBMITTED.value, AttemptStatus.DISQUALIFIED.value):
            continue
        q = att.quiz
        visible = bool(q and q.result_visible)
        res = att.result if visible else None
        quiz_history.append(
            StudentHistoryItem(
                attempt_id=att.id,
                quiz_id=att.quiz_id,
                quiz_title=q.title if q else f"Quiz #{att.quiz_id}",
                subject=q.subject if q else "General",
                attempt_number=att.attempt_number,
                status=att.status,
                started_at=att.started_at,
                submitted_at=att.submitted_at,
                result_visible=visible,
                obtained_marks=res.obtained_marks if res else None,
                total_marks=res.total_marks if res else None,
                percentage=res.percentage if res else None,
                is_passed=res.is_passed if res else None,
            )
        )

    warnings = db.scalars(
        select(Warning)
        .where(Warning.student_id == student.id)
        .order_by(Warning.created_at.desc())
        .limit(10)
    ).all()

    unread_notifs = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == student.id, Notification.is_read.is_(False)
            )
        )
        or 0
    )

    return StudentDashboardResponse(
        available_quizzes=available_quizzes,
        upcoming_quizzes=upcoming_quizzes,
        quiz_history=quiz_history,
        warnings=[StudentWarningSummary.model_validate(w) for w in warnings],
        unread_notifications_count=unread_notifs,
        stats={
            "available_count": len(available_quizzes),
            "upcoming_count": len(upcoming_quizzes),
            "completed_count": len(quiz_history),
            "warnings_count": len(warnings),
        },
    )


def _build_exam_session_response(db: Session, attempt: QuizAttempt) -> ExamSessionResponse:
    """Serialize sanitized exam questions & options (STRICTLY stripping is_correct) in exact persisted order."""
    quiz = db.scalar(
        select(Quiz)
        .options(joinedload(Quiz.questions).joinedload(Question.options))
        .where(Quiz.id == attempt.quiz_id)
    )
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    questions_map = {q.id: q for q in quiz.questions}
    ordered_q_ids = attempt.question_order or [
        q.id for q in sorted(quiz.questions, key=lambda x: (x.order_index, x.id))
    ]
    option_order_map = attempt.option_order_map or {}

    sanitized_questions: list[ExamQuestionPublic] = []
    for qid in ordered_q_ids:
        q = questions_map.get(qid)
        if not q:
            continue
        opts_map = {o.id: o for o in q.options}
        saved_opt_ids = option_order_map.get(str(q.id))
        if saved_opt_ids:
            ordered_opts = [opts_map[oid] for oid in saved_opt_ids if oid in opts_map]
        else:
            ordered_opts = sorted(q.options, key=lambda o: (o.order_index, o.id))

        sanitized_questions.append(
            ExamQuestionPublic(
                id=q.id,
                question_type=q.question_type,
                statement=q.statement,
                marks=q.marks,
                options=[
                    ExamOptionPublic(
                        id=opt.id,
                        option_text=opt.option_text,
                        order_index=idx,
                    )
                    for idx, opt in enumerate(ordered_opts)
                ],
            )
        )

    saved_answers_rows = db.scalars(
        select(StudentAnswer).where(StudentAnswer.attempt_id == attempt.id)
    ).all()
    saved_answers = {
        str(ans.question_id): [int(oid) for oid in (ans.selected_option_ids or [])]
        for ans in saved_answers_rows
    }

    now = datetime.now(timezone.utc)
    remaining = compute_effective_remaining_seconds(attempt, now=now)

    return ExamSessionResponse(
        attempt_id=attempt.id,
        quiz_id=quiz.id,
        quiz_title=quiz.title,
        subject=quiz.subject,
        description=quiz.description,
        duration_minutes=quiz.duration_minutes,
        total_marks=quiz.total_marks,
        passing_marks=quiz.passing_marks,
        allow_back_navigation=quiz.allow_back_navigation,
        auto_submit=quiz.auto_submit,
        negative_marking=quiz.negative_marking,
        negative_mark_value=quiz.negative_mark_value,
        attempt_number=attempt.attempt_number,
        status=attempt.status,
        started_at=attempt.started_at,
        remaining_seconds=remaining,
        current_question_index=attempt.current_question_index,
        suspicious_event_count=attempt.suspicious_event_count,
        suspension_reason=attempt.suspension_reason,
        server_time_utc=now,
        security=ExamSecurityConfig(
            require_fullscreen=quiz.require_fullscreen,
            detect_tab_switch=quiz.detect_tab_switch,
            restrict_copy_paste=quiz.restrict_copy_paste,
            warning_threshold=quiz.warning_threshold,
            suspension_threshold=quiz.suspension_threshold,
        ),
        questions=sanitized_questions,
        saved_answers=saved_answers,
    )


def start_or_resume_quiz_attempt(db: Session, student: User, quiz_id: int) -> ExamSessionResponse:
    """Start a new attempt (with deterministic randomization) or return existing open attempt."""
    sync_quiz_lifecycle_statuses(db)

    quiz = db.scalar(
        select(Quiz)
        .options(joinedload(Quiz.questions).joinedload(Question.options))
        .where(Quiz.id == quiz_id)
    )
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    if not _is_student_assigned(db, quiz, student.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to this quiz.",
        )

    existing_attempts = db.scalars(
        select(QuizAttempt)
        .where(QuizAttempt.quiz_id == quiz.id, QuizAttempt.student_id == student.id)
        .order_by(QuizAttempt.attempt_number.desc())
    ).all()

    # Check if student already has an open attempt
    for att in existing_attempts:
        if att.status == AttemptStatus.IN_PROGRESS.value:
            return _build_exam_session_response(db, att)
        if att.status in (AttemptStatus.SUSPENDED.value, AttemptStatus.APPROVED_TO_RESUME.value):
            return _build_exam_session_response(db, att)

    # Validate quiz availability before creating a fresh attempt
    now = datetime.now(timezone.utc)
    if quiz.status == QuizStatus.SCHEDULED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This quiz has not opened yet. Please wait until the scheduled start time.",
        )
    if quiz.status not in (QuizStatus.ACTIVE.value, QuizStatus.PUBLISHED.value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This quiz is currently '{quiz.status}' and cannot be started.",
        )
    end_utc = _ensure_utc(quiz.end_time)
    if end_utc is not None and end_utc <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This quiz closing deadline has already passed.",
        )

    if len(quiz.questions) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This quiz has no questions available.",
        )

    if len(existing_attempts) >= quiz.max_attempts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You have already used all {quiz.max_attempts} allowed attempt(s) for this quiz.",
        )

    # Build deterministic question & option ordering snapshot for refresh/resume safety
    ordered_questions = sorted(quiz.questions, key=lambda q: (q.order_index, q.id))
    question_ids = [q.id for q in ordered_questions]
    if quiz.randomize_questions:
        random.shuffle(question_ids)

    option_order_map: dict[str, list[int]] = {}
    for q in ordered_questions:
        opt_ids = [o.id for o in sorted(q.options, key=lambda o: (o.order_index, o.id))]
        if quiz.randomize_options and q.question_type != "true_false":
            random.shuffle(opt_ids)
        option_order_map[str(q.id)] = opt_ids

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        student_id=student.id,
        attempt_number=len(existing_attempts) + 1,
        status=AttemptStatus.IN_PROGRESS.value,
        started_at=now,
        last_resumed_at=now,
        remaining_seconds=quiz.duration_minutes * 60,
        current_question_index=0,
        question_order=question_ids,
        option_order_map=option_order_map,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return _build_exam_session_response(db, attempt)


def get_student_attempt_session(db: Session, student: User, attempt_id: int) -> ExamSessionResponse:
    """Restore an existing student attempt session (survives page refreshes cleanly)."""
    attempt = db.scalar(select(QuizAttempt).where(QuizAttempt.id == attempt_id))
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
    if attempt.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this attempt.",
        )
    return _build_exam_session_response(db, attempt)
