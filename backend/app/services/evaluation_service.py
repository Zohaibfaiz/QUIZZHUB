"""Objective quiz evaluation & transactional attempt finalization service."""

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    AttemptStatus,
    Question,
    Quiz,
    QuizAttempt,
    QuizResult,
    StudentAnswer,
)


def evaluate_and_finalize_attempt(
    db: Session,
    attempt: QuizAttempt,
    *,
    effective_remaining: int,
    auto_submitted: bool = False,
    now: datetime | None = None,
) -> QuizResult:
    """Atomically finalize an attempt and compute its objective QuizResult inside caller's transaction."""
    submitted_at = now or datetime.now(timezone.utc)

    # Idempotency guard: if a result already exists for this attempt, return it untouched
    existing_result = db.scalar(select(QuizResult).where(QuizResult.attempt_id == attempt.id))
    if existing_result is not None and attempt.status == AttemptStatus.SUBMITTED.value:
        return existing_result

    quiz = db.scalar(
        select(Quiz)
        .options(joinedload(Quiz.questions).joinedload(Question.options))
        .where(Quiz.id == attempt.quiz_id)
    )
    answers_rows = db.scalars(
        select(StudentAnswer).where(StudentAnswer.attempt_id == attempt.id)
    ).all()
    answers_by_qid = {ans.question_id: ans for ans in answers_rows}

    total_questions = len(quiz.questions)
    attempted_questions = 0
    unanswered_questions = 0
    correct_answers = 0
    incorrect_answers = 0
    raw_obtained = Decimal("0.00")
    total_marks = Decimal("0.00")

    neg_enabled = bool(quiz.negative_marking and quiz.negative_mark_value > Decimal("0.00"))
    neg_penalty = Decimal(str(quiz.negative_mark_value or 0))

    for question in quiz.questions:
        q_marks = Decimal(str(question.marks))
        total_marks += q_marks

        correct_option_ids = {opt.id for opt in question.options if opt.is_correct}
        ans_row = answers_by_qid.get(question.id)
        selected_ids = {int(oid) for oid in (ans_row.selected_option_ids or [])} if ans_row else set()

        if not selected_ids:
            unanswered_questions += 1
            if ans_row is not None:
                ans_row.is_correct = False
                ans_row.marks_awarded = Decimal("0.00")
            continue

        attempted_questions += 1
        if selected_ids == correct_option_ids:
            correct_answers += 1
            awarded = q_marks
            raw_obtained += awarded
            if ans_row is not None:
                ans_row.is_correct = True
                ans_row.marks_awarded = awarded
        else:
            incorrect_answers += 1
            awarded = -neg_penalty if neg_enabled else Decimal("0.00")
            raw_obtained += awarded
            if ans_row is not None:
                ans_row.is_correct = False
                ans_row.marks_awarded = awarded

    obtained_marks = max(Decimal("0.00"), raw_obtained).quantize(Decimal("0.01"))
    total_marks = total_marks.quantize(Decimal("0.01"))

    if total_marks > Decimal("0.00"):
        percentage = ((obtained_marks / total_marks) * Decimal("100")).quantize(Decimal("0.01"))
    else:
        percentage = Decimal("0.00")

    passing_marks = Decimal(str(quiz.passing_marks or 0))
    is_passed = obtained_marks >= passing_marks

    attempt.status = AttemptStatus.SUBMITTED.value
    attempt.remaining_seconds = max(0, int(effective_remaining))
    attempt.submitted_at = submitted_at
    attempt.auto_submitted = auto_submitted
    attempt.last_resumed_at = None

    if existing_result is not None:
        result = existing_result
        result.total_questions = total_questions
        result.attempted_questions = attempted_questions
        result.unanswered_questions = unanswered_questions
        result.correct_answers = correct_answers
        result.incorrect_answers = incorrect_answers
        result.obtained_marks = obtained_marks
        result.total_marks = total_marks
        result.percentage = percentage
        result.is_passed = is_passed
        result.evaluated_at = submitted_at
    else:
        result = QuizResult(
            attempt_id=attempt.id,
            quiz_id=quiz.id,
            student_id=attempt.student_id,
            total_questions=total_questions,
            attempted_questions=attempted_questions,
            unanswered_questions=unanswered_questions,
            correct_answers=correct_answers,
            incorrect_answers=incorrect_answers,
            obtained_marks=obtained_marks,
            total_marks=total_marks,
            percentage=percentage,
            is_passed=is_passed,
            evaluated_at=submitted_at,
        )
        db.add(result)

    return result
