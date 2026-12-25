from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.ai.gemini_service import generate_quiz_questions_preview, get_ai_status
from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.imports.service import commit_bulk_questions
from app.models import User
from app.schemas.ai import AIGeneratePreviewResponse, AIGenerateRequest, AIStatusResponse
from app.schemas.imports import ImportCommitRequest, ImportCommitResponse

router = APIRouter(prefix="/admin/ai", tags=["Admin AI Quiz Generation"])


@router.get("/status", response_model=AIStatusResponse, summary="Check Gemini AI backend status")
def read_ai_status(_: User = Depends(require_admin)) -> AIStatusResponse:
    return get_ai_status()


@router.post(
    "/generate",
    response_model=AIGeneratePreviewResponse,
    summary="Generate editable AI quiz preview via Gemini (never auto-saved or auto-published)",
)
def generate_ai_questions(
    payload: AIGenerateRequest,
    _: User = Depends(require_admin),
) -> AIGeneratePreviewResponse:
    return generate_quiz_questions_preview(payload)


@router.post(
    "/quizzes/{quiz_id}/commit",
    response_model=ImportCommitResponse,
    summary="Approve and save reviewed AI-generated questions into a quiz",
)
def commit_ai_questions(
    quiz_id: int,
    payload: ImportCommitRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ImportCommitResponse:
    return commit_bulk_questions(db, quiz_id, payload, source="ai")
