"""Transactional Reapproval Request, Decision & Exact-Point Resume service."""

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
    ReapprovalRequest,
    ReapprovalStatus,
    StudentAnswer,
    User,
    UserRole,
    Warning,
)
from app.schemas.reapproval import (
    AdminReapprovalDetailResponse,
    AdminReapprovalListResponse,
    ReapprovalApproveRequest,
    ReapprovalRejectRequest,
    ReapprovalRequestItem,
    ReapprovalSubmitRequest,
    StudentReapprovalStatusResponse,
)
from app.schemas.student import ExamSessionResponse
from app.services.monitoring_service import get_admin_attempt_inspector
from app.services.student_exam_service import _build_exam_session_response


def _serialize_reapproval(
    db: Session,
    req: ReapprovalRequest,
    attempt: QuizAttempt,
    student: User | None,
    quiz: Quiz | None,
    reviewer_name: str | None = None,
) -> ReapprovalRequestItem:
    answered_cnt = (
        db.scalar(select(func.count(StudentAnswer.id)).where(StudentAnswer.attempt_id == attempt.id))
        or 0
    )
    total_q = len(attempt.question_order or []) or (
        db.scalar(select(func.count(Question.id)).where(Question.quiz_id == attempt.quiz_id)) or 0
    )
    profile = student.student_profile if student else None

    return ReapprovalRequestItem(
        id=req.id,
        attempt_id=req.attempt_id,
        quiz_id=attempt.quiz_id,
        quiz_title=quiz.title if quiz else f"Quiz #{attempt.quiz_id}",
        subject=quiz.subject if quiz else "General",
        student_id=req.student_id,
        student_name=student.full_name if student else "Unknown",
        student_email=student.email if student else "",
        registration_number=profile.registration_number if profile else "N/A",
        attempt_status=attempt.status,
        remaining_seconds=attempt.remaining_seconds,
        current_question_index=attempt.current_question_index,
        total_questions=total_q,
        answered_questions=answered_cnt,
        suspicious_event_count=attempt.suspicious_event_count,
        suspension_reason_snapshot=req.suspension_reason_snapshot or attempt.suspension_reason,
        student_explanation=req.student_explanation,
        status=req.status,
        admin_response=req.admin_response,
        reviewed_by_admin_name=reviewer_name,
        disqualify_on_reject=req.disqualify_on_reject,
        created_at=req.created_at,
        reviewed_at=req.reviewed_at,
    )


def submit_reapproval_request(
    db: Session,
    student: User,
    attempt_id: int,
    payload: ReapprovalSubmitRequest,
) -> ReapprovalRequestItem:
    """Allow a student with a suspended attempt to request admin reapproval."""
    attempt = db.scalar(
        select(QuizAttempt)
        .options(
            joinedload(QuizAttempt.quiz),
            joinedload(QuizAttempt.student).joinedload(User.student_profile),
        )
        .where(QuizAttempt.id == attempt_id)
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
    if attempt.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only request reapproval for your own quiz attempt.",
        )

    if attempt.status != AttemptStatus.SUSPENDED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Reapproval can only be requested for suspended attempts (current status: '{attempt.status}').",
        )

    existing_pending = db.scalar(
        select(ReapprovalRequest.id).where(
            ReapprovalRequest.attempt_id == attempt.id,
            ReapprovalRequest.status == ReapprovalStatus.PENDING.value,
        )
    )
    if existing_pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending reapproval request for this attempt.",
        )

    now = datetime.now(timezone.utc)
    req = ReapprovalRequest(
        attempt_id=attempt.id,
        student_id=student.id,
        suspension_reason_snapshot=attempt.suspension_reason,
        student_explanation=payload.student_explanation.strip() if payload.student_explanation else None,
        status=ReapprovalStatus.PENDING.value,
        created_at=now,
    )
    db.add(req)
    db.flush()

    # Notify all active Admins
    admin_ids = db.scalars(
        select(User.id).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))
    ).all()
    quiz_title = attempt.quiz.title if attempt.quiz else f"Quiz #{attempt.quiz_id}"
    for aid in admin_ids:
        db.add(
            Notification(
                user_id=aid,
                title=f"Reapproval Requested: {student.full_name}",
                message=f"{student.full_name} requested reapproval to resume '{quiz_title}'.",
                notification_type=NotificationType.REAPPROVAL_REQUEST.value,
                link="/admin/reapprovals",
            )
        )

    db.commit()
    db.refresh(req)
    return _serialize_reapproval(db, req, attempt, attempt.student, attempt.quiz)


def get_student_attempt_reapproval_status(
    db: Session,
    student: User,
    attempt_id: int,
) -> StudentReapprovalStatusResponse:
    attempt = db.scalar(
        select(QuizAttempt)
        .options(
            joinedload(QuizAttempt.quiz),
            joinedload(QuizAttempt.student).joinedload(User.student_profile),
        )
        .where(QuizAttempt.id == attempt_id)
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
    if attempt.student_id != student.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    latest_req = db.scalar(
        select(ReapprovalRequest)
        .where(ReapprovalRequest.attempt_id == attempt.id)
        .order_by(ReapprovalRequest.created_at.desc(), ReapprovalRequest.id.desc())
    )
    reviewer_name = None
    if latest_req and latest_req.reviewed_by_admin_id:
        reviewer = db.get(User, latest_req.reviewed_by_admin_id)
        reviewer_name = reviewer.full_name if reviewer else None

    serialized = (
        _serialize_reapproval(db, latest_req, attempt, attempt.student, attempt.quiz, reviewer_name)
        if latest_req
        else None
    )

    has_pending = latest_req is not None and latest_req.status == ReapprovalStatus.PENDING.value
    return StudentReapprovalStatusResponse(
        attempt_id=attempt.id,
        attempt_status=attempt.status,
        suspension_reason=attempt.suspension_reason,
        remaining_seconds=attempt.remaining_seconds,
        current_question_index=attempt.current_question_index,
        latest_request=serialized,
        can_request_reapproval=(attempt.status == AttemptStatus.SUSPENDED.value and not has_pending),
        can_resume=(attempt.status == AttemptStatus.APPROVED_TO_RESUME.value),
    )


def list_student_reapproval_requests(db: Session, student: User) -> list[ReapprovalRequestItem]:
    rows = (
        db.scalars(
            select(ReapprovalRequest)
            .options(
                joinedload(ReapprovalRequest.attempt).joinedload(QuizAttempt.quiz),
                joinedload(ReapprovalRequest.attempt)
                .joinedload(QuizAttempt.student)
                .joinedload(User.student_profile),
            )
            .where(ReapprovalRequest.student_id == student.id)
            .order_by(ReapprovalRequest.created_at.desc())
        )
        .unique()
        .all()
    )
    items: list[ReapprovalRequestItem] = []
    for req in rows:
        reviewer_name = None
        if req.reviewed_by_admin_id:
            rev = db.get(User, req.reviewed_by_admin_id)
            reviewer_name = rev.full_name if rev else None
        items.append(
            _serialize_reapproval(
                db, req, req.attempt, req.attempt.student, req.attempt.quiz, reviewer_name
            )
        )
    return items


def resume_approved_attempt(db: Session, student: User, attempt_id: int) -> ExamSessionResponse:
    """EXACT-POINT RESUME: Unpause timer from exact preserved remaining_seconds, question index & answers."""
    now = datetime.now(timezone.utc)
    stmt = select(QuizAttempt).where(QuizAttempt.id == attempt_id)
    if db.bind and db.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    attempt = db.scalar(stmt)

    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
    if attempt.student_id != student.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    if attempt.status == AttemptStatus.IN_PROGRESS.value:
        return _build_exam_session_response(db, attempt)

    if attempt.status != AttemptStatus.APPROVED_TO_RESUME.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Attempt cannot be resumed until administrator approves it (status: '{attempt.status}').",
        )

    # CRITICAL RULE: Preserve exact Attempt ID, saved answers, current_question_index,
    # remaining_seconds, question_order, option_order_map, and security event history!
    attempt.status = AttemptStatus.IN_PROGRESS.value
    attempt.last_resumed_at = now
    attempt.paused_at = None

    db.commit()
    db.refresh(attempt)
    return _build_exam_session_response(db, attempt)


# ---------- Admin Reapproval Management ----------


def list_admin_reapproval_requests(
    db: Session,
    *,
    status_filter: str = "all",
) -> AdminReapprovalListResponse:
    pending_count = (
        db.scalar(
            select(func.count(ReapprovalRequest.id)).where(
                ReapprovalRequest.status == ReapprovalStatus.PENDING.value
            )
        )
        or 0
    )
    approved_count = (
        db.scalar(
            select(func.count(ReapprovalRequest.id)).where(
                ReapprovalRequest.status == ReapprovalStatus.APPROVED.value
            )
        )
        or 0
    )
    rejected_count = (
        db.scalar(
            select(func.count(ReapprovalRequest.id)).where(
                ReapprovalRequest.status == ReapprovalStatus.REJECTED.value
            )
        )
        or 0
    )

    stmt = (
        select(ReapprovalRequest)
        .options(
            joinedload(ReapprovalRequest.attempt).joinedload(QuizAttempt.quiz),
            joinedload(ReapprovalRequest.attempt)
            .joinedload(QuizAttempt.student)
            .joinedload(User.student_profile),
        )
        .order_by(ReapprovalRequest.created_at.desc())
    )
    if status_filter and status_filter != "all":
        stmt = stmt.where(ReapprovalRequest.status == status_filter)

    rows = db.scalars(stmt.limit(100)).unique().all()

    admin_ids = {r.reviewed_by_admin_id for r in rows if r.reviewed_by_admin_id}
    admin_names: dict[int, str] = {}
    if admin_ids:
        for uid, fname in db.execute(select(User.id, User.full_name).where(User.id.in_(admin_ids))):
            admin_names[uid] = fname

    items = [
        _serialize_reapproval(
            db,
            req,
            req.attempt,
            req.attempt.student,
            req.attempt.quiz,
            admin_names.get(req.reviewed_by_admin_id) if req.reviewed_by_admin_id else None,
        )
        for req in rows
    ]

    return AdminReapprovalListResponse(
        items=items,
        pending_count=pending_count,
        approved_count=approved_count,
        rejected_count=rejected_count,
    )


def get_admin_reapproval_detail(db: Session, request_id: int) -> AdminReapprovalDetailResponse:
    req = db.scalar(
        select(ReapprovalRequest)
        .options(
            joinedload(ReapprovalRequest.attempt).joinedload(QuizAttempt.quiz),
            joinedload(ReapprovalRequest.attempt)
            .joinedload(QuizAttempt.student)
            .joinedload(User.student_profile),
        )
        .where(ReapprovalRequest.id == request_id)
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reapproval request not found.")

    reviewer_name = None
    if req.reviewed_by_admin_id:
        rev = db.get(User, req.reviewed_by_admin_id)
        reviewer_name = rev.full_name if rev else None

    return AdminReapprovalDetailResponse(
        request=_serialize_reapproval(
            db, req, req.attempt, req.attempt.student, req.attempt.quiz, reviewer_name
        ),
        attempt_detail=get_admin_attempt_inspector(db, req.attempt_id),
    )


def approve_reapproval_request(
    db: Session,
    admin: User,
    request_id: int,
    payload: ReapprovalApproveRequest,
) -> ReapprovalRequestItem:
    """Atomically approve reapproval, keep timer PAUSED until student clicks Resume, and optionally warn."""
    now = datetime.now(timezone.utc)
    req = db.scalar(
        select(ReapprovalRequest)
        .options(
            joinedload(ReapprovalRequest.attempt).joinedload(QuizAttempt.quiz),
            joinedload(ReapprovalRequest.attempt)
            .joinedload(QuizAttempt.student)
            .joinedload(User.student_profile),
        )
        .where(ReapprovalRequest.id == request_id)
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reapproval request not found.")
    if req.status != ReapprovalStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This request has already been '{req.status}'.",
        )

    attempt = req.attempt
    if attempt.status != AttemptStatus.SUSPENDED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot approve request because attempt status is '{attempt.status}'.",
        )

    try:
        req.status = ReapprovalStatus.APPROVED.value
        req.reviewed_by_admin_id = admin.id
        req.admin_response = (
            payload.admin_response.strip()
            if payload.admin_response
            else "Your reapproval request was approved. Click Resume Exam when ready."
        )
        req.reviewed_at = now

        # CRITICAL: Transition to approved_to_resume while keeping timer PAUSED!
        # DO NOT reset remaining_seconds, current_question_index, saved answers, or event history!
        attempt.status = AttemptStatus.APPROVED_TO_RESUME.value
        attempt.last_resumed_at = None

        if payload.issue_warning and payload.warning_message and payload.warning_message.strip():
            db.add(
                Warning(
                    student_id=attempt.student_id,
                    quiz_id=attempt.quiz_id,
                    attempt_id=attempt.id,
                    issued_by_admin_id=admin.id,
                    severity=payload.warning_severity,
                    message=payload.warning_message.strip(),
                    is_system_generated=False,
                    created_at=now,
                )
            )

        quiz_title = attempt.quiz.title if attempt.quiz else f"Quiz #{attempt.quiz_id}"
        db.add(
            Notification(
                user_id=attempt.student_id,
                title=f"Reapproval Approved: {quiz_title}",
                message=(
                    f"{req.admin_response} Your saved answers, question position, and remaining time "
                    "are preserved and paused until you click Resume."
                ),
                notification_type=NotificationType.REAPPROVAL_DECISION.value,
                link=f"/student/exam/{attempt.id}",
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(req)
    return _serialize_reapproval(db, req, attempt, attempt.student, attempt.quiz, admin.full_name)


def reject_reapproval_request(
    db: Session,
    admin: User,
    request_id: int,
    payload: ReapprovalRejectRequest,
) -> ReapprovalRequestItem:
    """Atomically reject reapproval (keeping suspended or disqualifying) without deleting answers/logs."""
    now = datetime.now(timezone.utc)
    req = db.scalar(
        select(ReapprovalRequest)
        .options(
            joinedload(ReapprovalRequest.attempt).joinedload(QuizAttempt.quiz),
            joinedload(ReapprovalRequest.attempt)
            .joinedload(QuizAttempt.student)
            .joinedload(User.student_profile),
        )
        .where(ReapprovalRequest.id == request_id)
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reapproval request not found.")
    if req.status != ReapprovalStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This request has already been '{req.status}'.",
        )

    attempt = req.attempt
    try:
        req.status = ReapprovalStatus.REJECTED.value
        req.reviewed_by_admin_id = admin.id
        req.admin_response = payload.admin_response.strip()
        req.disqualify_on_reject = payload.disqualify_attempt
        req.reviewed_at = now

        if payload.disqualify_attempt:
            attempt.status = AttemptStatus.DISQUALIFIED.value
            attempt.suspension_reason = f"Reapproval rejected & disqualified: {req.admin_response}"
        else:
            attempt.status = AttemptStatus.SUSPENDED.value

        quiz_title = attempt.quiz.title if attempt.quiz else f"Quiz #{attempt.quiz_id}"
        decision_word = "rejected and disqualified" if payload.disqualify_attempt else "rejected"
        db.add(
            Notification(
                user_id=attempt.student_id,
                title=f"Reapproval Rejected: {quiz_title}",
                message=f"Your reapproval request was {decision_word}. Reason: {req.admin_response}",
                notification_type=NotificationType.REAPPROVAL_DECISION.value,
                link=f"/student/exam/{attempt.id}",
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(req)
    return _serialize_reapproval(db, req, attempt, attempt.student, attempt.quiz, admin.full_name)


def direct_admin_resume_attempt(
    db: Session,
    admin: User,
    attempt_id: int,
    payload: ReapprovalApproveRequest,
) -> dict[str, str | int]:
    """Allow Admin to directly approve a suspended attempt to resume (resolving any pending request too)."""
    now = datetime.now(timezone.utc)
    attempt = db.scalar(
        select(QuizAttempt)
        .options(joinedload(QuizAttempt.quiz))
        .where(QuizAttempt.id == attempt_id)
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz attempt not found.")
    if attempt.status != AttemptStatus.SUSPENDED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only suspended attempts can be resumed (status: '{attempt.status}').",
        )

    # Approve any pending request for this attempt so the queue stays consistent
    pending_req = db.scalar(
        select(ReapprovalRequest).where(
            ReapprovalRequest.attempt_id == attempt.id,
            ReapprovalRequest.status == ReapprovalStatus.PENDING.value,
        )
    )
    if pending_req:
        approve_reapproval_request(db, admin, pending_req.id, payload)
        return {"attempt_id": attempt.id, "status": AttemptStatus.APPROVED_TO_RESUME.value}

    attempt.status = AttemptStatus.APPROVED_TO_RESUME.value
    attempt.last_resumed_at = None

    if payload.issue_warning and payload.warning_message and payload.warning_message.strip():
        db.add(
            Warning(
                student_id=attempt.student_id,
                quiz_id=attempt.quiz_id,
                attempt_id=attempt.id,
                issued_by_admin_id=admin.id,
                severity=payload.warning_severity,
                message=payload.warning_message.strip(),
                is_system_generated=False,
                created_at=now,
            )
        )

    quiz_title = attempt.quiz.title if attempt.quiz else f"Quiz #{attempt.quiz_id}"
    db.add(
        Notification(
            user_id=attempt.student_id,
            title=f"Quiz Ready to Resume: {quiz_title}",
            message=(
                payload.admin_response
                or "Your administrator has approved your attempt to resume from your saved position."
            ),
            notification_type=NotificationType.REAPPROVAL_DECISION.value,
            link=f"/student/exam/{attempt.id}",
        )
    )
    db.commit()
    return {"attempt_id": attempt.id, "status": AttemptStatus.APPROVED_TO_RESUME.value}
