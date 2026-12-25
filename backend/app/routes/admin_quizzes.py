from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.admin import DeleteResponse
from app.schemas.assignment import (
    QuizAssignmentsResponse,
    QuizAssignmentUpdateRequest,
    QuizPublishRequest,
    QuizPublishResponse,
    QuizStatusChangeRequest,
)
from app.schemas.quiz import (
    QuestionCreateRequest,
    QuestionReorderRequest,
    QuestionResponse,
    QuestionUpdateRequest,
    QuizCreateRequest,
    QuizDetailResponse,
    QuizListResponse,
    QuizUpdateRequest,
)
from app.services.assignment_service import (
    change_quiz_status,
    get_quiz_assignments,
    publish_quiz,
    update_quiz_assignments,
)
from app.services.quiz_service import (
    add_question,
    create_quiz,
    delete_question,
    delete_quiz,
    get_quiz_detail,
    list_quizzes,
    reorder_questions,
    update_question,
    update_quiz,
)

router = APIRouter(prefix="/admin/quizzes", tags=["Admin Quiz Management"])


@router.get("", response_model=QuizListResponse, summary="List, search, and filter quizzes")
def get_quizzes(
    q: str | None = Query(default=None, description="Search by title, subject, or description"),
    status_filter: str = Query(default="all", alias="status"),
    subject: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizListResponse:
    return list_quizzes(
        db,
        search=q,
        status_filter=status_filter,
        subject=subject,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=QuizDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new draft quiz",
)
def create_new_quiz(
    payload: QuizCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizDetailResponse:
    return create_quiz(db, admin.id, payload)


@router.get("/{quiz_id}", response_model=QuizDetailResponse, summary="Get quiz details & questions")
def read_quiz_detail(
    quiz_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizDetailResponse:
    return get_quiz_detail(db, quiz_id)


@router.put("/{quiz_id}", response_model=QuizDetailResponse, summary="Update quiz metadata & settings")
def edit_quiz(
    quiz_id: int,
    payload: QuizUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizDetailResponse:
    return update_quiz(db, quiz_id, payload)


@router.delete("/{quiz_id}", response_model=DeleteResponse, summary="Delete a quiz")
def remove_quiz(
    quiz_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeleteResponse:
    return delete_quiz(db, quiz_id)


@router.post(
    "/{quiz_id}/questions",
    response_model=QuestionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a manual question to a quiz",
)
def create_question(
    quiz_id: int,
    payload: QuestionCreateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuestionResponse:
    return add_question(db, quiz_id, payload)


@router.put(
    "/{quiz_id}/questions/{question_id}",
    response_model=QuestionResponse,
    summary="Edit an existing quiz question and its options",
)
def edit_question(
    quiz_id: int,
    question_id: int,
    payload: QuestionUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuestionResponse:
    return update_question(db, quiz_id, question_id, payload)


@router.delete(
    "/{quiz_id}/questions/{question_id}",
    response_model=DeleteResponse,
    summary="Delete a quiz question and recalculate total marks",
)
def remove_question(
    quiz_id: int,
    question_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeleteResponse:
    return delete_question(db, quiz_id, question_id)


@router.patch(
    "/{quiz_id}/questions/reorder",
    response_model=QuizDetailResponse,
    summary="Reorder questions within a quiz",
)
def reorder_quiz_questions(
    quiz_id: int,
    payload: QuestionReorderRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizDetailResponse:
    return reorder_questions(db, quiz_id, payload)


@router.get(
    "/{quiz_id}/assignments",
    response_model=QuizAssignmentsResponse,
    summary="View assigned students and attempt statuses for a quiz",
)
def read_quiz_assignments(
    quiz_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizAssignmentsResponse:
    return get_quiz_assignments(db, quiz_id)


@router.put(
    "/{quiz_id}/assignments",
    response_model=QuizAssignmentsResponse,
    summary="Assign quiz to all students or selected students",
)
def set_quiz_assignments(
    quiz_id: int,
    payload: QuizAssignmentUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizAssignmentsResponse:
    return update_quiz_assignments(db, quiz_id, admin.id, payload)


@router.post(
    "/{quiz_id}/publish",
    response_model=QuizPublishResponse,
    summary="Validate, publish/schedule quiz, and notify assigned students",
)
def publish_draft_quiz(
    quiz_id: int,
    payload: QuizPublishRequest | None = None,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizPublishResponse:
    return publish_quiz(db, quiz_id, payload or QuizPublishRequest())


@router.patch(
    "/{quiz_id}/status",
    response_model=QuizDetailResponse,
    summary="Update quiz lifecycle status (complete, archive, revert to draft, reopen)",
)
def set_quiz_status(
    quiz_id: int,
    payload: QuizStatusChangeRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizDetailResponse:
    return change_quiz_status(db, quiz_id, payload)
