from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict

OutcomeFilter = Literal["all", "passed", "failed"]


class ResultLedgerItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    result_id: int
    attempt_id: int
    quiz_id: int
    quiz_title: str
    subject: str
    student_id: int
    student_name: str
    student_email: str
    registration_number: str
    attempt_number: int
    total_questions: int
    attempted_questions: int
    unanswered_questions: int
    correct_answers: int
    incorrect_answers: int
    obtained_marks: Decimal
    total_marks: Decimal
    percentage: Decimal
    is_passed: bool
    result_visible: bool
    auto_submitted: bool
    suspicious_event_count: int
    evaluated_at: datetime


class QuizVisibilitySummary(BaseModel):
    quiz_id: int
    title: str
    subject: str
    result_visible: bool
    evaluated_count: int


class AdminResultsListResponse(BaseModel):
    items: list[ResultLedgerItem]
    total_results: int
    passed_count: int
    failed_count: int
    average_percentage: float
    pass_rate: float
    quizzes: list[QuizVisibilitySummary]


class QuizVisibilityUpdateRequest(BaseModel):
    result_visible: bool


class QuizVisibilityUpdateResponse(BaseModel):
    quiz_id: int
    title: str
    result_visible: bool
    notified_students_count: int
    message: str


class QuestionScorecardItem(BaseModel):
    question_id: int
    question_number: int
    question_type: str
    statement: str
    marks: Decimal
    marks_awarded: Decimal
    is_correct: bool
    answered: bool
    selected_options: list[str]
    correct_options: list[str]
    explanation: str | None = None


class DetailedScorecardResponse(BaseModel):
    summary: ResultLedgerItem
    questions: list[QuestionScorecardItem]
