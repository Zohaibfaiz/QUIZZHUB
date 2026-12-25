"""Google Gemini API integration with Structured Outputs and strict Pydantic validation."""

import json
import logging
from typing import Any

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError

from app.ai.prompt_builder import build_quiz_generation_prompt
from app.config import settings
from app.schemas.ai import (
    AIGeneratedQuestionPreview,
    AIGeneratePreviewResponse,
    AIGenerateRequest,
    AIStatusResponse,
)
from app.schemas.quiz import QuestionCreateRequest, QuestionOptionInput

logger = logging.getLogger("quizzhub.ai")


class _GeminiOptionSchema(BaseModel):
    option_text: str = Field(description="Answer option text")
    is_correct: bool = Field(description="True if this option is a correct answer")


class _GeminiQuestionSchema(BaseModel):
    statement: str = Field(description="Clear, complete examination question statement")
    options: list[_GeminiOptionSchema] = Field(description="Answer options")
    explanation: str = Field(description="Concise explanation of why the correct answer is right")


class _GeminiBatchSchema(BaseModel):
    questions: list[_GeminiQuestionSchema]


def get_ai_status() -> AIStatusResponse:
    """Report Gemini configuration status safely without exposing API keys."""
    return AIStatusResponse(
        configured=bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip()),
        provider="Google Gemini",
        model=settings.GEMINI_MODEL,
    )


def call_gemini_raw(system_instruction: str, user_prompt: str) -> str:
    """Invoke Google Gemini with native JSON schema enforcement (isolated for clean mocking)."""
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini AI is not configured yet. Add GEMINI_API_KEY to backend/.env "
                "and restart the FastAPI server."
            ),
        )

    try:
        from google import genai
        from google.genai import types
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="google-genai SDK is not installed on the backend.",
        ) from exc

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=_GeminiBatchSchema,
                temperature=0.4,
            ),
        )
        raw_text = response.text
        if not raw_text or not raw_text.strip():
            raise ValueError("Empty response received from Gemini API.")
        return raw_text
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Gemini API generation call failed.")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI generation request failed: {exc}",
        ) from exc


def generate_quiz_questions_preview(req: AIGenerateRequest) -> AIGeneratePreviewResponse:
    """Generate structured questions via Gemini, strictly validate each item, and return preview ONLY."""
    system_instruction, user_prompt = build_quiz_generation_prompt(req)
    raw_json = call_gemini_raw(system_instruction, user_prompt)

    try:
        parsed: Any = json.loads(raw_json)
    except json.JSONDecodeError as exc:
        logger.warning("Gemini returned non-JSON payload: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI provider returned malformed JSON. Please retry generation.",
        ) from exc

    raw_questions = parsed.get("questions") if isinstance(parsed, dict) else None
    if not isinstance(raw_questions, list) or len(raw_questions) == 0:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI provider returned an empty or unexpected question structure. Please retry.",
        )

    validated_previews: list[AIGeneratedQuestionPreview] = []
    dropped_invalid = 0

    for item in raw_questions[: req.num_questions]:
        if not isinstance(item, dict):
            dropped_invalid += 1
            continue

        raw_options = item.get("options")
        if not isinstance(raw_options, list):
            dropped_invalid += 1
            continue

        try:
            # Reuse strict QuestionCreateRequest validator so AI output obeys exact MCQ / T-F / MSQ rules
            checked = QuestionCreateRequest(
                question_type=req.question_type,
                statement=str(item.get("statement") or "").strip(),
                marks=req.marks_per_question,
                explanation=(str(item.get("explanation") or "").strip() or None),
                source="ai",
                options=[
                    QuestionOptionInput(
                        option_text=str(opt.get("option_text") or "").strip(),
                        is_correct=bool(opt.get("is_correct", False)),
                    )
                    for opt in raw_options
                    if isinstance(opt, dict)
                ],
            )
            validated_previews.append(
                AIGeneratedQuestionPreview(
                    question_type=checked.question_type,
                    statement=checked.statement,
                    marks=checked.marks,
                    explanation=checked.explanation,
                    options=checked.options,
                )
            )
        except ValidationError:
            dropped_invalid += 1
            continue

    if not validated_previews:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "AI-generated questions failed strict answer-key and option validation. "
                "Please adjust the topic or retry."
            ),
        )

    return AIGeneratePreviewResponse(
        model_used=settings.GEMINI_MODEL,
        subject=req.subject.strip(),
        topic=req.topic.strip(),
        difficulty=req.difficulty,
        requested_count=req.num_questions,
        generated_count=len(validated_previews),
        dropped_invalid_count=dropped_invalid,
        questions=validated_previews,
    )
