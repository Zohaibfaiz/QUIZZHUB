from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.results import (
    AdminResultsListResponse,
    DetailedScorecardResponse,
    OutcomeFilter,
    QuizVisibilityUpdateRequest,
    QuizVisibilityUpdateResponse,
)
from app.services.results_service import (
    build_detailed_scorecard,
    export_results_bytes,
    list_admin_results,
    toggle_quiz_result_visibility,
)

router = APIRouter(prefix="/admin/results", tags=["Admin Results & Exports"])


@router.get("", response_model=AdminResultsListResponse, summary="List & filter evaluated quiz results")
def read_results(
    quiz_id: int | None = Query(default=None),
    outcome: OutcomeFilter = Query(default="all"),
    q: str | None = Query(default=None, description="Search by student name, email, reg #, or quiz"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminResultsListResponse:
    return list_admin_results(db, quiz_id=quiz_id, outcome=outcome, search=q)


@router.get("/export", summary="Export filtered quiz results to Excel (.xlsx) or CSV (.csv)")
def export_results(
    file_format: Literal["xlsx", "csv"] = Query(default="xlsx", alias="format"),
    quiz_id: int | None = Query(default=None),
    outcome: OutcomeFilter = Query(default="all"),
    q: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    content, media_type, filename = export_results_bytes(
        db,
        file_format=file_format,
        quiz_id=quiz_id,
        outcome=outcome,
        search=q,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/{attempt_id}",
    response_model=DetailedScorecardResponse,
    summary="View question-by-question evaluated scorecard for an attempt",
)
def read_attempt_scorecard(
    attempt_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DetailedScorecardResponse:
    return build_detailed_scorecard(db, attempt_id, enforce_student_id=None)


@router.patch(
    "/quizzes/{quiz_id}/visibility",
    response_model=QuizVisibilityUpdateResponse,
    summary="Release or hide results for a quiz",
)
def update_result_visibility(
    quiz_id: int,
    payload: QuizVisibilityUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> QuizVisibilityUpdateResponse:
    return toggle_quiz_result_visibility(db, quiz_id, payload.result_visible)
