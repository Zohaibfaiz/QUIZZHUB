from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.quiz import QuestionOptionInput, QuestionTypeLiteral

DifficultyLiteral = Literal["easy", "medium", "hard"]


class AIStatusResponse(BaseModel):
    configured: bool
    provider: str = "Google Gemini"
    model: str


class AIGenerateRequest(BaseModel):
    subject: str = Field(min_length=2, max_length=150)
    topic: str = Field(min_length=2, max_length=250)
    num_questions: int = Field(default=5, ge=1, le=25)
    difficulty: DifficultyLiteral = "medium"
    question_type: QuestionTypeLiteral = "mcq"
    marks_per_question: Decimal = Field(default=Decimal("1.00"), gt=Decimal("0"), le=Decimal("100"))
    topic_description: str | None = Field(default=None, max_length=2000)
    study_material: str | None = Field(default=None, max_length=15000)


class AIGeneratedQuestionPreview(BaseModel):
    question_type: QuestionTypeLiteral
    statement: str
    marks: Decimal
    explanation: str | None = None
    options: list[QuestionOptionInput]


class AIGeneratePreviewResponse(BaseModel):
    model_used: str
    subject: str
    topic: str
    difficulty: DifficultyLiteral
    requested_count: int
    generated_count: int
    dropped_invalid_count: int = 0
    review_notice: str = (
        "AI-generated questions are never saved or published automatically. "
        "Review and edit each question carefully before approving."
    )
    questions: list[AIGeneratedQuestionPreview]
