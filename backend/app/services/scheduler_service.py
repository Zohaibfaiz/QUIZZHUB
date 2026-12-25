"""Automated quiz lifecycle transition engine and APScheduler background worker."""

from datetime import datetime, timezone
import logging

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import AttemptStatus, Quiz, QuizAttempt, QuizStatus
from app.services.evaluation_service import evaluate_and_finalize_attempt

logger = logging.getLogger("quizzhub.scheduler")

_scheduler: BackgroundScheduler | None = None


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def sync_quiz_lifecycle_statuses(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Automatically transition scheduled -> active and active/published/scheduled -> expired."""
    current = _ensure_utc(now) or datetime.now(timezone.utc)
    activated = 0
    expired = 0

    candidates = db.scalars(
        select(Quiz).where(
            Quiz.status.in_(
                [QuizStatus.SCHEDULED.value, QuizStatus.PUBLISHED.value, QuizStatus.ACTIVE.value]
            )
        )
    ).all()

    for quiz in candidates:
        start_utc = _ensure_utc(quiz.start_time)
        end_utc = _ensure_utc(quiz.end_time)

        if end_utc is not None and end_utc <= current:
            if quiz.status != QuizStatus.EXPIRED.value:
                quiz.status = QuizStatus.EXPIRED.value
                expired += 1
            continue

        if quiz.status == QuizStatus.SCHEDULED.value:
            if start_utc is None or start_utc <= current:
                quiz.status = QuizStatus.ACTIVE.value
                activated += 1
        elif quiz.status == QuizStatus.PUBLISHED.value:
            if start_utc is None or start_utc <= current:
                quiz.status = QuizStatus.ACTIVE.value
                activated += 1

    if activated or expired:
        db.commit()
        logger.info("Lifecycle sync updated quizzes: activated=%d, expired=%d", activated, expired)

    return {"activated": activated, "expired": expired}


def auto_submit_expired_attempts(db: Session, now: datetime | None = None) -> int:
    """Automatically finalize and evaluate any in-progress attempts whose backend timer has expired."""
    current = _ensure_utc(now) or datetime.now(timezone.utc)
    open_attempts = db.scalars(
        select(QuizAttempt).where(QuizAttempt.status == AttemptStatus.IN_PROGRESS.value)
    ).all()

    auto_submitted_count = 0
    for att in open_attempts:
        anchor = _ensure_utc(att.last_resumed_at) or _ensure_utc(att.started_at) or current
        elapsed = max(0, int((current - anchor).total_seconds()))
        if int(att.remaining_seconds) - elapsed <= 0:
            evaluate_and_finalize_attempt(
                db, att, effective_remaining=0, auto_submitted=True, now=current
            )
            auto_submitted_count += 1

    if auto_submitted_count:
        db.commit()
        logger.info("Auto-submitted %d timed-out exam attempt(s).", auto_submitted_count)

    return auto_submitted_count


def _scheduled_lifecycle_job() -> None:
    db = SessionLocal()
    try:
        sync_quiz_lifecycle_statuses(db)
        auto_submit_expired_attempts(db)
    except Exception:
        db.rollback()
        logger.exception("Scheduled quiz lifecycle job failed.")
    finally:
        db.close()


def start_scheduler() -> None:
    """Start the background APScheduler worker during FastAPI lifespan startup."""
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        return
    _scheduler = BackgroundScheduler(timezone="UTC")
    _scheduler.add_job(
        _scheduled_lifecycle_job,
        trigger="interval",
        seconds=30,
        id="quizzhub_lifecycle_sync",
        replace_existing=True,
        max_instances=1,
    )
    _scheduler.start()
    logger.info("QUIZZHUB APScheduler background worker started (30s interval).")


def stop_scheduler() -> None:
    """Shut down APScheduler cleanly on FastAPI shutdown."""
    global _scheduler
    if _scheduler is not None:
        if _scheduler.running:
            _scheduler.shutdown(wait=False)
        _scheduler = None
        logger.info("QUIZZHUB APScheduler background worker stopped.")
