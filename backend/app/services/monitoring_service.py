"""Exam security event ingestion, rule-based warning/suspension triggers, and Admin live monitor."""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    AttemptStatus,
    Notification,
    NotificationType,
    Question,
    Quiz,
    QuizAttempt,
    SecurityEvent,
    SecurityEventType,
    StudentAnswer,
    User,
    UserRole,
    Warning,
    WarningSeverity,
)
from app.schemas.monitoring import (
    AdminAttemptDetailResponse,
    AdminLiveMonitorResponse,
    AttemptWarningItem,
    DisqualifyAttemptRequest,
    InspectedAnswerItem,
    LiveMonitorSummary,
    MonitoredAttemptItem,
    SecurityEventAckResponse,
    SecurityEventCreateRequest,
    SecurityEventLogItem,
)
from app.services.student_exam_service import compute_effective_remaining_seconds


def record_security_event(
    db: Session,
    student: User,
    attempt_id: int,
    payload: SecurityEventCreateRequest,
) -> SecurityEventAckResponse:
    """Atomically record a suspicious browser indicator, escalate warnings, or auto-suspend on threshold."""
    now = datetime.now(timezone.utc)

    stmt = select(QuizAttempt).where(QuizAttempt.id == attempt_id)
    if db.bind and db.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    attempt = db.scalar(stmt)

    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
    if attempt.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this attempt.",
        )

    quiz = db.scalar(select(Quiz).where(Quiz.id == attempt.quiz_id))
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    # If attempt is no longer active, safely return frozen state without mutating answers/timer
    if attempt.status != AttemptStatus.IN_PROGRESS.value:
        return SecurityEventAckResponse(
            event_id=0,
            attempt_id=attempt.id,
            event_type=payload.event_type,
            attempt_status=attempt.status,
            suspicious_event_count=attempt.suspicious_event_count,
            tab_switch_count=attempt.tab_switch_count,
            fullscreen_exit_count=attempt.fullscreen_exit_count,
            warning_threshold=quiz.warning_threshold,
            suspension_threshold=quiz.suspension_threshold,
            warning_issued=False,
            suspended=(attempt.status == AttemptStatus.SUSPENDED.value),
            suspension_reason=attempt.suspension_reason,
            remaining_seconds=attempt.remaining_seconds,
        )

    event_label = payload.event_type.replace("_", " ")
    sec_event = SecurityEvent(
        attempt_id=attempt.id,
        student_id=student.id,
        quiz_id=quiz.id,
        event_type=payload.event_type,
        details=payload.details or f"Browser reported {event_label}.",
        meta_json=payload.meta,
        created_at=now,
    )
    db.add(sec_event)
    db.flush()

    attempt.suspicious_event_count += 1
    if payload.event_type in (SecurityEventType.TAB_SWITCH.value, SecurityEventType.WINDOW_BLUR.value):
        attempt.tab_switch_count += 1
    elif payload.event_type == SecurityEventType.FULLSCREEN_EXIT.value:
        attempt.fullscreen_exit_count += 1

    effective_remaining = compute_effective_remaining_seconds(attempt, now=now)

    warning_issued = False
    warning_severity: str | None = None
    warning_message: str | None = None
    suspended = False

    # 1. Check automatic suspension threshold
    if quiz.suspension_threshold > 0 and attempt.suspicious_event_count >= quiz.suspension_threshold:
        suspended = True
        reason = (
            f"Automatic suspension: reached configured suspicious activity threshold "
            f"({attempt.suspicious_event_count}/{quiz.suspension_threshold}) after {event_label}."
        )
        # Preserve exact attempt progress, current question position, and frozen remaining time!
        attempt.status = AttemptStatus.SUSPENDED.value
        attempt.remaining_seconds = effective_remaining
        attempt.paused_at = now
        attempt.suspended_at = now
        attempt.last_resumed_at = None
        attempt.suspension_reason = reason

        warning_issued = True
        warning_severity = WarningSeverity.HIGH.value
        warning_message = (
            f"Your attempt on '{quiz.title}' has been paused and suspended after "
            f"{attempt.suspicious_event_count} flagged browser events. "
            "All your answers and remaining time are safely preserved pending administrator review."
        )
        db.add(
            Warning(
                student_id=student.id,
                quiz_id=quiz.id,
                attempt_id=attempt.id,
                severity=warning_severity,
                message=warning_message,
                is_system_generated=True,
                created_at=now,
            )
        )
        # Notify Student
        db.add(
            Notification(
                user_id=student.id,
                title=f"Quiz Attempt Suspended: {quiz.title}",
                message=warning_message,
                notification_type=NotificationType.SUSPENSION.value,
                link=f"/student/exam/{attempt.id}",
            )
        )
        # Notify all active Admins
        admin_ids = db.scalars(
            select(User.id).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
        ).all()
        for aid in admin_ids:
            db.add(
                Notification(
                    user_id=aid,
                    title=f"Attempt Auto-Suspended: {student.full_name}",
                    message=f"{student.full_name} was auto-suspended during '{quiz.title}' ({reason}).",
                    notification_type=NotificationType.SUSPENSION.value,
                    link="/admin/reapprovals",
                )
            )

    # 2. Otherwise check warning escalation threshold
    elif quiz.warning_threshold > 0 and attempt.suspicious_event_count >= quiz.warning_threshold:
        warning_issued = True
        if quiz.suspension_threshold > 0 and attempt.suspicious_event_count == quiz.suspension_threshold - 1:
            warning_severity = WarningSeverity.HIGH.value
            warning_message = (
                f"Final Warning ({attempt.suspicious_event_count}/{quiz.suspension_threshold}): "
                f"{event_label.title()} detected. One more flagged event will automatically suspend your exam."
            )
        elif attempt.suspicious_event_count == quiz.warning_threshold:
            warning_severity = WarningSeverity.LOW.value
            warning_message = (
                f"Exam Monitoring Notice ({attempt.suspicious_event_count}"
                + (f"/{quiz.suspension_threshold}" if quiz.suspension_threshold > 0 else "")
                + f"): {event_label.title()} recorded. Please stay inside the exam window."
            )
        else:
            warning_severity = WarningSeverity.MEDIUM.value
            warning_message = (
                f"Repeated Activity Warning ({attempt.suspicious_event_count}"
                + (f"/{quiz.suspension_threshold}" if quiz.suspension_threshold > 0 else "")
                + f"): {event_label.title()} recorded. Continued activity may trigger automatic suspension."
            )

        db.add(
            Warning(
                student_id=student.id,
                quiz_id=quiz.id,
                attempt_id=attempt.id,
                severity=warning_severity,
                message=warning_message,
                is_system_generated=True,
                created_at=now,
            )
        )
        db.add(
            Notification(
                user_id=student.id,
                title=f"Exam Warning ({warning_severity.upper()}): {quiz.title}",
                message=warning_message,
                notification_type=NotificationType.WARNING.value,
                link=f"/student/exam/{attempt.id}",
            )
        )

    db.commit()

    return SecurityEventAckResponse(
        event_id=sec_event.id,
        attempt_id=attempt.id,
        event_type=sec_event.event_type,
        attempt_status=attempt.status,
        suspicious_event_count=attempt.suspicious_event_count,
        tab_switch_count=attempt.tab_switch_count,
        fullscreen_exit_count=attempt.fullscreen_exit_count,
        warning_threshold=quiz.warning_threshold,
        suspension_threshold=quiz.suspension_threshold,
        warning_issued=warning_issued,
        warning_severity=warning_severity,
        warning_message=warning_message,
        suspended=suspended,
        suspension_reason=attempt.suspension_reason,
        remaining_seconds=effective_remaining,
    )


def _serialize_monitored_attempt(
    db: Session,
    att: QuizAttempt,
    answered_count: int,
    total_questions: int,
    now: datetime,
) -> MonitoredAttemptItem:
    stu = att.student
    profile = stu.student_profile if stu else None
    quiz = att.quiz
    return MonitoredAttemptItem(
        attempt_id=att.id,
        quiz_id=att.quiz_id,
        quiz_title=quiz.title if quiz else f"Quiz #{att.quiz_id}",
        subject=quiz.subject if quiz else "General",
        student_id=att.student_id,
        student_name=stu.full_name if stu else "Unknown",
        student_email=stu.email if stu else "",
        registration_number=profile.registration_number if profile else "N/A",
        attempt_number=att.attempt_number,
        status=att.status,
        remaining_seconds=compute_effective_remaining_seconds(att, now=now),
        current_question_index=att.current_question_index,
        total_questions=total_questions,
        answered_questions=answered_count,
        suspicious_event_count=att.suspicious_event_count,
        tab_switch_count=att.tab_switch_count,
        fullscreen_exit_count=att.fullscreen_exit_count,
        suspension_reason=att.suspension_reason,
        started_at=att.started_at,
        updated_at=att.updated_at,
    )


def get_admin_live_monitor(
    db: Session,
    *,
    quiz_id: int | None = None,
    status_filter: str = "all",
    event_type: str | None = None,
) -> AdminLiveMonitorResponse:
    """Return live monitored exam attempts, summary KPIs, and recent suspicious activity events."""
    now = datetime.now(timezone.utc)

    active_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.status == AttemptStatus.IN_PROGRESS.value
            )
        )
        or 0
    )
    flagged_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(QuizAttempt.suspicious_event_count > 0)
        )
        or 0
    )
    suspended_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.status.in_(
                    [AttemptStatus.SUSPENDED.value, AttemptStatus.APPROVED_TO_RESUME.value]
                )
            )
        )
        or 0
    )
    total_security_events = db.scalar(select(func.count(SecurityEvent.id))) or 0

    attempt_stmt = (
        select(QuizAttempt)
        .options(
            joinedload(QuizAttempt.student).joinedload(User.student_profile),
            joinedload(QuizAttempt.quiz),
        )
        .order_by(QuizAttempt.suspicious_event_count.desc(), QuizAttempt.updated_at.desc())
    )

    if quiz_id is not None:
        attempt_stmt = attempt_stmt.where(QuizAttempt.quiz_id == quiz_id)

    if status_filter == "flagged":
        attempt_stmt = attempt_stmt.where(QuizAttempt.suspicious_event_count > 0)
    elif status_filter == "all":
        attempt_stmt = attempt_stmt.where(
            QuizAttempt.status.in_(
                [
                    AttemptStatus.IN_PROGRESS.value,
                    AttemptStatus.SUSPENDED.value,
                    AttemptStatus.APPROVED_TO_RESUME.value,
                    AttemptStatus.DISQUALIFIED.value,
                ]
            )
        )
    else:
        attempt_stmt = attempt_stmt.where(QuizAttempt.status == status_filter)

    attempts_rows = db.scalars(attempt_stmt.limit(100)).unique().all()

    att_ids = [a.id for a in attempts_rows]
    q_ids = list({a.quiz_id for a in attempts_rows})
    answered_map: dict[int, int] = {}
    q_count_map: dict[int, int] = {}

    if att_ids:
        for aid, cnt in db.execute(
            select(StudentAnswer.attempt_id, func.count(StudentAnswer.id))
            .where(StudentAnswer.attempt_id.in_(att_ids))
            .group_by(StudentAnswer.attempt_id)
        ):
            answered_map[aid] = int(cnt)

    if q_ids:
        for qid, cnt in db.execute(
            select(Question.quiz_id, func.count(Question.id))
            .where(Question.quiz_id.in_(q_ids))
            .group_by(Question.quiz_id)
        ):
            q_count_map[qid] = int(cnt)

    monitored = [
        _serialize_monitored_attempt(
            db,
            att,
            answered_count=answered_map.get(att.id, 0),
            total_questions=len(att.question_order or []) or q_count_map.get(att.quiz_id, 0),
            now=now,
        )
        for att in attempts_rows
    ]

    # Recent suspicious activity feed
    ev_stmt = (
        select(SecurityEvent, User, Quiz.title)
        .join(User, User.id == SecurityEvent.student_id)
        .options(joinedload(User.student_profile))
        .join(Quiz, Quiz.id == SecurityEvent.quiz_id)
        .order_by(SecurityEvent.created_at.desc())
    )
    if quiz_id is not None:
        ev_stmt = ev_stmt.where(SecurityEvent.quiz_id == quiz_id)
    if event_type and event_type != "all":
        ev_stmt = ev_stmt.where(SecurityEvent.event_type == event_type)

    ev_rows = db.execute(ev_stmt.limit(50)).unique().all()
    recent_events = [
        SecurityEventLogItem(
            id=ev.id,
            attempt_id=ev.attempt_id,
            quiz_id=ev.quiz_id,
            quiz_title=quiz_title,
            student_id=ev.student_id,
            student_name=stu.full_name,
            registration_number=stu.student_profile.registration_number if stu.student_profile else "N/A",
            event_type=ev.event_type,
            details=ev.details,
            created_at=ev.created_at,
        )
        for ev, stu, quiz_title in ev_rows
    ]

    return AdminLiveMonitorResponse(
        summary=LiveMonitorSummary(
            active_attempts=active_attempts,
            flagged_attempts=flagged_attempts,
            suspended_attempts=suspended_attempts,
            total_security_events=total_security_events,
        ),
        attempts=monitored,
        recent_events=recent_events,
    )


def get_admin_attempt_inspector(db: Session, attempt_id: int) -> AdminAttemptDetailResponse:
    """Inspect full attempt details: saved answers, remaining time, security event timeline & warnings."""
    now = datetime.now(timezone.utc)
    attempt = db.scalar(
        select(QuizAttempt)
        .options(
            joinedload(QuizAttempt.student).joinedload(User.student_profile),
            joinedload(QuizAttempt.quiz).joinedload(Quiz.questions).joinedload(Question.options),
        )
        .where(QuizAttempt.id == attempt_id)
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")

    answers_rows = db.scalars(
        select(StudentAnswer).where(StudentAnswer.attempt_id == attempt.id)
    ).all()
    ans_map = {a.question_id: set(int(oid) for oid in (a.selected_option_ids or [])) for a in answers_rows}

    quiz = attempt.quiz
    questions_map = {q.id: q for q in (quiz.questions if quiz else [])}
    ordered_q_ids = attempt.question_order or [
        q.id for q in sorted(questions_map.values(), key=lambda x: (x.order_index, x.id))
    ]

    inspected_answers: list[InspectedAnswerItem] = []
    answered_cnt = 0
    for idx, qid in enumerate(ordered_q_ids):
        q = questions_map.get(qid)
        if not q:
            continue
        selected_ids = ans_map.get(q.id, set())
        selected_texts = [o.option_text for o in q.options if o.id in selected_ids]
        is_answered = len(selected_texts) > 0
        if is_answered:
            answered_cnt += 1
        inspected_answers.append(
            InspectedAnswerItem(
                question_id=q.id,
                question_number=idx + 1,
                statement=q.statement,
                question_type=q.question_type,
                selected_options=selected_texts,
                answered=is_answered,
            )
        )

    events_rows = db.scalars(
        select(SecurityEvent)
        .where(SecurityEvent.attempt_id == attempt.id)
        .order_by(SecurityEvent.created_at.desc())
    ).all()

    stu = attempt.student
    reg_no = stu.student_profile.registration_number if stu and stu.student_profile else "N/A"
    q_title = quiz.title if quiz else f"Quiz #{attempt.quiz_id}"

    events = [
        SecurityEventLogItem(
            id=ev.id,
            attempt_id=ev.attempt_id,
            quiz_id=ev.quiz_id,
            quiz_title=q_title,
            student_id=ev.student_id,
            student_name=stu.full_name if stu else "Unknown",
            registration_number=reg_no,
            event_type=ev.event_type,
            details=ev.details,
            created_at=ev.created_at,
        )
        for ev in events_rows
    ]

    warnings_rows = db.scalars(
        select(Warning)
        .where(Warning.attempt_id == attempt.id)
        .order_by(Warning.created_at.desc())
    ).all()

    return AdminAttemptDetailResponse(
        attempt=_serialize_monitored_attempt(
            db,
            attempt,
            answered_count=answered_cnt,
            total_questions=len(inspected_answers),
            now=now,
        ),
        saved_answers=inspected_answers,
        security_events=events,
        warnings=[AttemptWarningItem.model_validate(w) for w in warnings_rows],
    )


def disqualify_attempt(
    db: Session,
    admin: User,
    attempt_id: int,
    payload: DisqualifyAttemptRequest,
) -> MonitoredAttemptItem:
    """Manually disqualify an attempt without deleting saved answers or security event history."""
    now = datetime.now(timezone.utc)
    attempt = db.scalar(
        select(QuizAttempt)
        .options(
            joinedload(QuizAttempt.student).joinedload(User.student_profile),
            joinedload(QuizAttempt.quiz),
        )
        .where(QuizAttempt.id == attempt_id)
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")

    if attempt.status == AttemptStatus.SUBMITTED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot disqualify an already submitted attempt.",
        )

    effective_remaining = compute_effective_remaining_seconds(attempt, now=now)
    attempt.status = AttemptStatus.DISQUALIFIED.value
    attempt.remaining_seconds = effective_remaining
    attempt.paused_at = now
    attempt.last_resumed_at = None
    attempt.suspension_reason = f"Disqualified by administrator: {payload.reason.strip()}"

    db.add(
        Warning(
            student_id=attempt.student_id,
            quiz_id=attempt.quiz_id,
            attempt_id=attempt.id,
            issued_by_admin_id=admin.id,
            severity=WarningSeverity.HIGH.value,
            message=attempt.suspension_reason,
            is_system_generated=False,
            created_at=now,
        )
    )
    db.add(
        Notification(
            user_id=attempt.student_id,
            title=f"Attempt Disqualified: {attempt.quiz.title if attempt.quiz else 'Quiz'}",
            message=attempt.suspension_reason,
            notification_type=NotificationType.SUSPENSION.value,
            link="/student/dashboard",
        )
    )
    db.commit()
    db.refresh(attempt)

    answered_cnt = (
        db.scalar(select(func.count(StudentAnswer.id)).where(StudentAnswer.attempt_id == attempt.id)) or 0
    )
    total_q = len(attempt.question_order or [])
    return _serialize_monitored_attempt(
        db, attempt, answered_count=answered_cnt, total_questions=total_q, now=now
    )
