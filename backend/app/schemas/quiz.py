from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

QuestionTypeLiteral = Literal["mcq", "true_false", "multi_select"]
QuestionSourceLiteral = Literal["manual", "import", "ai"]
QuizStatusLiteral = Literal[
    "draft", "scheduled", "published", "active", "completed", "expired", "archived"
]


# ---------- Question & Option Schemas ----------


class QuestionOptionInput(BaseModel):
    option_text: str = Field(min_length=1, max_length=1000)
    is_correct: bool = False


class QuestionOptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    option_text: str
    is_correct: bool
    order_index: int


class QuestionCreateRequest(BaseModel):
    question_type: QuestionTypeLiteral = "mcq"
    statement: str = Field(min_length=3, max_length=4000)
    marks: Decimal = Field(default=Decimal("1.00"), gt=Decimal("0"), le=Decimal("1000"))
    explanation: str | None = Field(default=None, max_length=3000)
    source: QuestionSourceLiteral = "manual"
    options: list[QuestionOptionInput] = Field(min_length=2, max_length=8)

    @model_validator(mode="after")
    def validate_options_for_type(self) -> "QuestionCreateRequest":
        cleaned = [opt.option_text.strip() for opt in self.options]
        if any(not text for text in cleaned):
            raise ValueError("All answer options must contain non-empty text.")

        correct_count = sum(1 for opt in self.options if opt.is_correct)

        if self.question_type == "true_false":
            if len(self.options) != 2:
                raise ValueError("True/False questions must have exactly 2 options.")
            if correct_count != 1:
                raise ValueError("True/False questions must have exactly 1 correct answer.")
        elif self.question_type == "mcq":
            if len(self.options) < 2:
                raise ValueError("MCQ questions must have at least 2 options.")
            if correct_count != 1:
                raise ValueError("MCQ questions must have exactly 1 correct answer.")
        elif self.question_type == "multi_select":
            if len(self.options) < 2:
                raise ValueError("Multiple Select questions must have at least 2 options.")
            if correct_count < 1:
                raise ValueError("Multiple Select questions must have at least 1 correct answer.")

        return self


class QuestionUpdateRequest(QuestionCreateRequest):
    """Full validated replacement payload when editing a question."""


class QuestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    quiz_id: int
    question_type: QuestionTypeLiteral
    statement: str
    marks: Decimal
    explanation: str | None = None
    order_index: int
    source: QuestionSourceLiteral
    options: list[QuestionOptionResponse]
    created_at: datetime
    updated_at: datetime


class QuestionReorderRequest(BaseModel):
    question_ids: list[int] = Field(min_length=1)


# ---------- Quiz Schemas ----------


class QuizBaseFields(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    subject: str = Field(min_length=2, max_length=150)
    passing_marks: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0"))
    duration_minutes: int = Field(default=30, ge=1, le=600)
    start_time: datetime | None = None
    end_time: datetime | None = None
    max_attempts: int = Field(default=1, ge=1, le=20)
    randomize_questions: bool = False
    randomize_options: bool = False
    negative_marking: bool = False
    negative_mark_value: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0"), le=Decimal("100"))
    allow_back_navigation: bool = True
    auto_submit: bool = True
    result_visible: bool = False
    require_fullscreen: bool = True
    detect_tab_switch: bool = True
    restrict_copy_paste: bool = True
    warning_threshold: int = Field(default=1, ge=0, le=20)
    suspension_threshold: int = Field(default=3, ge=0, le=50)

    @model_validator(mode="after")
    def validate_schedule_and_marks(self) -> "QuizBaseFields":
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("End time must be later than start time.")
        if not self.negative_marking:
            self.negative_mark_value = Decimal("0.00")
        return self


class QuizCreateRequest(QuizBaseFields):
    """Creates a new quiz in 'draft' status."""


class QuizUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    subject: str | None = Field(default=None, min_length=2, max_length=150)
    passing_marks: Decimal | None = Field(default=None, ge=Decimal("0"))
    duration_minutes: int | None = Field(default=None, ge=1, le=600)
    start_time: datetime | None = None
    end_time: datetime | None = None
    max_attempts: int | None = Field(default=None, ge=1, le=20)
    randomize_questions: bool | None = None
    randomize_options: bool | None = None
    negative_marking: bool | None = None
    negative_mark_value: Decimal | None = Field(default=None, ge=Decimal("0"), le=Decimal("100"))
    allow_back_navigation: bool | None = None
    auto_submit: bool | None = None
    result_visible: bool | None = None
    require_fullscreen: bool | None = None
    detect_tab_switch: bool | None = None
    restrict_copy_paste: bool | None = None
    warning_threshold: int | None = Field(default=None, ge=0, le=20)
    suspension_threshold: int | None = Field(default=None, ge=0, le=50)


class QuizSummaryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None = None
    subject: str
    total_marks: Decimal
    passing_marks: Decimal
    duration_minutes: int
    start_time: datetime | None = None
    end_time: datetime | None = None
    max_attempts: int
    randomize_questions: bool
    randomize_options: bool
    negative_marking: bool
    negative_mark_value: Decimal
    allow_back_navigation: bool
    auto_submit: bool
    result_visible: bool
    assign_to_all: bool
    status: QuizStatusLiteral
    questions_count: int = 0
    attempts_count: int = 0
    created_at: datetime
    updated_at: datetime


class QuizListResponse(BaseModel):
    items: list[QuizSummaryItem]
    total: int
    draft_count: int
    published_count: int
    page: int
    page_size: int


class QuizDetailResponse(QuizSummaryItem):
    require_fullscreen: bool
    detect_tab_switch: bool
    restrict_copy_paste: bool
    warning_threshold: int
    suspension_threshold: int
    published_at: datetime | None = None
    questions: list[QuestionResponse] = []
