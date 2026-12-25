from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.quiz import QuestionCreateRequest, QuestionOptionInput, QuestionTypeLiteral


class ImportRowError(BaseModel):
    row_number: int
    field: str
    message: str
    raw_statement: str | None = None


class ImportPreviewQuestion(BaseModel):
    row_number: int
    question_type: QuestionTypeLiteral
    statement: str
    marks: Decimal
    explanation: str | None = None
    options: list[QuestionOptionInput]


class ImportPreviewResponse(BaseModel):
    filename: str
    file_format: Literal["xlsx", "csv"]
    total_rows: int
    valid_count: int
    invalid_count: int
    valid_questions: list[ImportPreviewQuestion]
    errors: list[ImportRowError]


class ImportCommitRequest(BaseModel):
    questions: list[QuestionCreateRequest] = Field(min_length=1, max_length=500)


class ImportCommitResponse(BaseModel):
    quiz_id: int
    imported_count: int
    new_total_marks: Decimal
    message: str
