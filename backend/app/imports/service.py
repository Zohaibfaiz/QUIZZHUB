"""Transactional bulk question commit service (shared by Excel/CSV Import & AI Studio)."""

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Question, QuestionOption, Quiz
from app.schemas.imports import ImportCommitRequest, ImportCommitResponse
from app.services.quiz_service import recalculate_quiz_total_marks


def commit_bulk_questions(
    db: Session,
    quiz_id: int,
    payload: ImportCommitRequest,
    *,
    source: str = "import",
) -> ImportCommitResponse:
    """Atomically insert validated questions and options into a quiz and update total_marks."""
    quiz = db.scalar(select(Quiz).where(Quiz.id == quiz_id))
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    max_order = db.scalar(
        select(func.coalesce(func.max(Question.order_index), -1)).where(Question.quiz_id == quiz.id)
    )
    next_order = int(max_order) + 1

    try:
        for item in payload.questions:
            question = Question(
                quiz_id=quiz.id,
                question_type=item.question_type,
                statement=item.statement.strip(),
                marks=item.marks,
                explanation=item.explanation.strip() if item.explanation else None,
                order_index=next_order,
                source=source,
            )
            db.add(question)
            db.flush()

            for opt_idx, opt in enumerate(item.options):
                db.add(
                    QuestionOption(
                        question_id=question.id,
                        option_text=opt.option_text.strip(),
                        is_correct=opt.is_correct,
                        order_index=opt_idx,
                    )
                )
            next_order += 1

        db.flush()
        new_total = recalculate_quiz_total_marks(db, quiz)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return ImportCommitResponse(
        quiz_id=quiz.id,
        imported_count=len(payload.questions),
        new_total_marks=new_total,
        message=f"Successfully imported {len(payload.questions)} validated question(s) into '{quiz.title}'.",
    )
