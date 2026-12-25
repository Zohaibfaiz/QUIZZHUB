from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import Question, QuestionOption, Quiz, QuizAttempt, QuizStatus
from app.schemas.admin import DeleteResponse
from app.schemas.quiz import (
    QuestionCreateRequest,
    QuestionReorderRequest,
    QuestionResponse,
    QuestionUpdateRequest,
    QuizCreateRequest,
    QuizDetailResponse,
    QuizListResponse,
    QuizSummaryItem,
    QuizUpdateRequest,
)
from app.services.scheduler_service import sync_quiz_lifecycle_statuses


def recalculate_quiz_total_marks(db: Session, quiz: Quiz) -> Decimal:
    """Recompute quiz.total_marks from the sum of all its question marks."""
    total = db.scalar(
        select(func.coalesce(func.sum(Question.marks), Decimal("0.00"))).where(
            Question.quiz_id == quiz.id
        )
    )
    quiz.total_marks = Decimal(str(total)).quantize(Decimal("0.01"))
    if quiz.passing_marks > quiz.total_marks and quiz.total_marks > Decimal("0.00"):
        quiz.passing_marks = quiz.total_marks
    return quiz.total_marks


def _get_quiz_or_404(db: Session, quiz_id: int, with_questions: bool = False) -> Quiz:
    stmt = select(Quiz).where(Quiz.id == quiz_id)
    if with_questions:
        stmt = stmt.options(joinedload(Quiz.questions).joinedload(Question.options))
    quiz = db.scalar(stmt)
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    return quiz


def _build_quiz_summary(
    quiz: Quiz,
    *,
    questions_count: int = 0,
    attempts_count: int = 0,
) -> QuizSummaryItem:
    return QuizSummaryItem(
        id=quiz.id,
        title=quiz.title,
        description=quiz.description,
        subject=quiz.subject,
        total_marks=quiz.total_marks,
        passing_marks=quiz.passing_marks,
        duration_minutes=quiz.duration_minutes,
        start_time=quiz.start_time,
        end_time=quiz.end_time,
        max_attempts=quiz.max_attempts,
        randomize_questions=quiz.randomize_questions,
        randomize_options=quiz.randomize_options,
        negative_marking=quiz.negative_marking,
        negative_mark_value=quiz.negative_mark_value,
        allow_back_navigation=quiz.allow_back_navigation,
        auto_submit=quiz.auto_submit,
        result_visible=quiz.result_visible,
        assign_to_all=quiz.assign_to_all,
        status=quiz.status,
        questions_count=questions_count,
        attempts_count=attempts_count,
        created_at=quiz.created_at,
        updated_at=quiz.updated_at,
    )


def list_quizzes(
    db: Session,
    *,
    search: str | None = None,
    status_filter: str | None = None,
    subject: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> QuizListResponse:
    sync_quiz_lifecycle_statuses(db)
    base_query = select(Quiz)

    draft_count = (
        db.scalar(select(func.count(Quiz.id)).where(Quiz.status == QuizStatus.DRAFT.value)) or 0
    )
    published_count = (
        db.scalar(
            select(func.count(Quiz.id)).where(
                Quiz.status.in_(
                    [QuizStatus.PUBLISHED.value, QuizStatus.ACTIVE.value, QuizStatus.SCHEDULED.value]
                )
            )
        )
        or 0
    )

    if status_filter and status_filter != "all":
        base_query = base_query.where(Quiz.status == status_filter)

    if subject and subject.strip():
        base_query = base_query.where(func.lower(Quiz.subject) == subject.strip().lower())

    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        base_query = base_query.where(
            or_(
                func.lower(Quiz.title).like(pattern),
                func.lower(Quiz.subject).like(pattern),
                func.lower(func.coalesce(Quiz.description, "")).like(pattern),
            )
        )

    total = db.scalar(select(func.count()).select_from(base_query.subquery())) or 0
    offset = (page - 1) * page_size
    quizzes = (
        db.scalars(base_query.order_by(Quiz.created_at.desc()).offset(offset).limit(page_size))
        .all()
    )

    quiz_ids = [q.id for q in quizzes]
    q_counts: dict[int, int] = {}
    a_counts: dict[int, int] = {}
    if quiz_ids:
        for qid, cnt in db.execute(
            select(Question.quiz_id, func.count(Question.id))
            .where(Question.quiz_id.in_(quiz_ids))
            .group_by(Question.quiz_id)
        ):
            q_counts[qid] = int(cnt)
        for qid, cnt in db.execute(
            select(QuizAttempt.quiz_id, func.count(QuizAttempt.id))
            .where(QuizAttempt.quiz_id.in_(quiz_ids))
            .group_by(QuizAttempt.quiz_id)
        ):
            a_counts[qid] = int(cnt)

    items = [
        _build_quiz_summary(
            q,
            questions_count=q_counts.get(q.id, 0),
            attempts_count=a_counts.get(q.id, 0),
        )
        for q in quizzes
    ]

    return QuizListResponse(
        items=items,
        total=total,
        draft_count=draft_count,
        published_count=published_count,
        page=page,
        page_size=page_size,
    )


def create_quiz(db: Session, admin_id: int, payload: QuizCreateRequest) -> QuizDetailResponse:
    quiz = Quiz(
        created_by_admin_id=admin_id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        subject=payload.subject.strip(),
        total_marks=Decimal("0.00"),
        passing_marks=payload.passing_marks,
        duration_minutes=payload.duration_minutes,
        start_time=payload.start_time,
        end_time=payload.end_time,
        max_attempts=payload.max_attempts,
        randomize_questions=payload.randomize_questions,
        randomize_options=payload.randomize_options,
        negative_marking=payload.negative_marking,
        negative_mark_value=payload.negative_mark_value if payload.negative_marking else Decimal("0.00"),
        allow_back_navigation=payload.allow_back_navigation,
        auto_submit=payload.auto_submit,
        result_visible=payload.result_visible,
        require_fullscreen=payload.require_fullscreen,
        detect_tab_switch=payload.detect_tab_switch,
        restrict_copy_paste=payload.restrict_copy_paste,
        warning_threshold=payload.warning_threshold,
        suspension_threshold=payload.suspension_threshold,
        status=QuizStatus.DRAFT.value,
    )
    db.add(quiz)
    db.commit()
    db.refresh(quiz)
    return get_quiz_detail(db, quiz.id)


def get_quiz_detail(db: Session, quiz_id: int) -> QuizDetailResponse:
    quiz = _get_quiz_or_404(db, quiz_id, with_questions=True)
    attempts_count = (
        db.scalar(select(func.count(QuizAttempt.id)).where(QuizAttempt.quiz_id == quiz.id)) or 0
    )

    ordered_questions = sorted(quiz.questions, key=lambda q: (q.order_index, q.id))
    question_models = [
        QuestionResponse(
            id=q.id,
            quiz_id=q.quiz_id,
            question_type=q.question_type,
            statement=q.statement,
            marks=q.marks,
            explanation=q.explanation,
            order_index=q.order_index,
            source=q.source,
            options=sorted(q.options, key=lambda o: (o.order_index, o.id)),
            created_at=q.created_at,
            updated_at=q.updated_at,
        )
        for q in ordered_questions
    ]

    return QuizDetailResponse(
        id=quiz.id,
        title=quiz.title,
        description=quiz.description,
        subject=quiz.subject,
        total_marks=quiz.total_marks,
        passing_marks=quiz.passing_marks,
        duration_minutes=quiz.duration_minutes,
        start_time=quiz.start_time,
        end_time=quiz.end_time,
        max_attempts=quiz.max_attempts,
        randomize_questions=quiz.randomize_questions,
        randomize_options=quiz.randomize_options,
        negative_marking=quiz.negative_marking,
        negative_mark_value=quiz.negative_mark_value,
        allow_back_navigation=quiz.allow_back_navigation,
        auto_submit=quiz.auto_submit,
        result_visible=quiz.result_visible,
        assign_to_all=quiz.assign_to_all,
        status=quiz.status,
        questions_count=len(question_models),
        attempts_count=attempts_count,
        created_at=quiz.created_at,
        updated_at=quiz.updated_at,
        require_fullscreen=quiz.require_fullscreen,
        detect_tab_switch=quiz.detect_tab_switch,
        restrict_copy_paste=quiz.restrict_copy_paste,
        warning_threshold=quiz.warning_threshold,
        suspension_threshold=quiz.suspension_threshold,
        published_at=quiz.published_at,
        questions=question_models,
    )


def update_quiz(db: Session, quiz_id: int, payload: QuizUpdateRequest) -> QuizDetailResponse:
    quiz = _get_quiz_or_404(db, quiz_id)
    update_data = payload.model_dump(exclude_unset=True)

    # Validate schedule ordering when updating start_time or end_time
    new_start = update_data.get("start_time", quiz.start_time)
    new_end = update_data.get("end_time", quiz.end_time)
    if new_start and new_end and new_end <= new_start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="End time must be later than start time.",
        )

    if "passing_marks" in update_data and quiz.total_marks > Decimal("0.00"):
        if update_data["passing_marks"] > quiz.total_marks:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Passing marks cannot exceed total marks ({quiz.total_marks}).",
            )

    for field, value in update_data.items():
        if isinstance(value, str) and field in {"title", "subject", "description"}:
            value = value.strip() or (None if field == "description" else value)
        setattr(quiz, field, value)

    if not quiz.negative_marking:
        quiz.negative_mark_value = Decimal("0.00")

    db.commit()
    return get_quiz_detail(db, quiz.id)


def delete_quiz(db: Session, quiz_id: int) -> DeleteResponse:
    quiz = _get_quiz_or_404(db, quiz_id)
    title = quiz.title
    db.delete(quiz)
    db.commit()
    return DeleteResponse(message=f"Quiz '{title}' deleted successfully.", deleted_id=quiz_id)


def add_question(db: Session, quiz_id: int, payload: QuestionCreateRequest) -> QuestionResponse:
    quiz = _get_quiz_or_404(db, quiz_id)
    max_order = db.scalar(
        select(func.coalesce(func.max(Question.order_index), -1)).where(Question.quiz_id == quiz.id)
    )

    try:
        question = Question(
            quiz_id=quiz.id,
            question_type=payload.question_type,
            statement=payload.statement.strip(),
            marks=payload.marks,
            explanation=payload.explanation.strip() if payload.explanation else None,
            order_index=int(max_order) + 1,
            source=payload.source,
        )
        db.add(question)
        db.flush()

        for idx, opt in enumerate(payload.options):
            db.add(
                QuestionOption(
                    question_id=question.id,
                    option_text=opt.option_text.strip(),
                    is_correct=opt.is_correct,
                    order_index=idx,
                )
            )

        db.flush()
        recalculate_quiz_total_marks(db, quiz)
        db.commit()
    except Exception:
        db.rollback()
        raise

    loaded = db.scalar(
        select(Question).options(joinedload(Question.options)).where(Question.id == question.id)
    )
    return QuestionResponse.model_validate(loaded)


def update_question(
    db: Session,
    quiz_id: int,
    question_id: int,
    payload: QuestionUpdateRequest,
) -> QuestionResponse:
    quiz = _get_quiz_or_404(db, quiz_id)
    question = db.scalar(
        select(Question)
        .options(joinedload(Question.options))
        .where(Question.id == question_id, Question.quiz_id == quiz.id)
    )
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")

    try:
        question.question_type = payload.question_type
        question.statement = payload.statement.strip()
        question.marks = payload.marks
        question.explanation = payload.explanation.strip() if payload.explanation else None

        # Replace options atomically
        for existing_opt in list(question.options):
            db.delete(existing_opt)
        db.flush()

        for idx, opt in enumerate(payload.options):
            db.add(
                QuestionOption(
                    question_id=question.id,
                    option_text=opt.option_text.strip(),
                    is_correct=opt.is_correct,
                    order_index=idx,
                )
            )

        db.flush()
        recalculate_quiz_total_marks(db, quiz)
        db.commit()
    except Exception:
        db.rollback()
        raise

    loaded = db.scalar(
        select(Question).options(joinedload(Question.options)).where(Question.id == question.id)
    )
    return QuestionResponse.model_validate(loaded)


def delete_question(db: Session, quiz_id: int, question_id: int) -> DeleteResponse:
    quiz = _get_quiz_or_404(db, quiz_id)
    question = db.scalar(
        select(Question).where(Question.id == question_id, Question.quiz_id == quiz.id)
    )
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")

    try:
        db.delete(question)
        db.flush()

        # Compact order_index sequentially (0..n-1)
        remaining = db.scalars(
            select(Question)
            .where(Question.quiz_id == quiz.id)
            .order_by(Question.order_index.asc(), Question.id.asc())
        ).all()
        for idx, q in enumerate(remaining):
            q.order_index = idx

        recalculate_quiz_total_marks(db, quiz)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return DeleteResponse(message="Question deleted successfully.", deleted_id=question_id)


def reorder_questions(
    db: Session,
    quiz_id: int,
    payload: QuestionReorderRequest,
) -> QuizDetailResponse:
    quiz = _get_quiz_or_404(db, quiz_id)
    questions = db.scalars(select(Question).where(Question.quiz_id == quiz.id)).all()
    existing_map = {q.id: q for q in questions}

    if len(payload.question_ids) != len(existing_map) or set(payload.question_ids) != set(
        existing_map.keys()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="question_ids must include every question belonging to this quiz exactly once.",
        )

    for idx, qid in enumerate(payload.question_ids):
        existing_map[qid].order_index = idx

    db.commit()
    return get_quiz_detail(db, quiz.id)
