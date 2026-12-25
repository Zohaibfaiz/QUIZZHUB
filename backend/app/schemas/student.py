from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from app.schemas.quiz import QuestionTypeLiteral


# ---------- Student Dashboard Schemas ----------


class StudentQuizCard(BaseModel):
    quiz_id: int
    title: str
    subject: str
    description: str | None = None
    duration_minutes: int
    total_marks: Decimal
    passing_marks: Decimal
    questions_count: int
    max_attempts: int
    attempts_used: int
    negative_marking: bool
    negative_mark_value: Decimal
    allow_back_navigation: bool
    require_fullscreen: bool
    detect_tab_switch: bool = True
    restrict_copy_paste: bool = True
    warning_threshold: int = 1
    suspension_threshold: int = 3
    status: str
    start_time: datetime | None = None
    end_time: datetime | None = None
    # Active/resumable/suspended attempt pointers
    active_attempt_id: int | None = None
    active_attempt_status: str | None = None
    can_start: bool = False


class StudentHistoryItem(BaseModel):
    attempt_id: int
    quiz_id: int
    quiz_title: str
    subject: str
    attempt_number: int
    status: str
    started_at: datetime
    submitted_at: datetime | None = None
    result_visible: bool
    obtained_marks: Decimal | None = None
    total_marks: Decimal | None = None
    percentage: Decimal | None = None
    is_passed: bool | None = None


class StudentWarningSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    quiz_id: int | None = None
    attempt_id: int | None = None
    severity: str
    message: str
    is_system_generated: bool
    is_acknowledged: bool = False
    created_at: datetime


class StudentDashboardResponse(BaseModel):
    available_quizzes: list[StudentQuizCard]
    upcoming_quizzes: list[StudentQuizCard]
    quiz_history: list[StudentHistoryItem]
    warnings: list[StudentWarningSummary]
    unread_notifications_count: int
    stats: dict[str, int]


# ---------- Sanitized Exam Session Schemas (NEVER exposes is_correct!) ----------


class ExamOptionPublic(BaseModel):
    id: int
    option_text: str
    order_index: int


class ExamQuestionPublic(BaseModel):
    id: int
    question_type: QuestionTypeLiteral
    statement: str
    marks: Decimal
    options: list[ExamOptionPublic]


class ExamSecurityConfig(BaseModel):
    require_fullscreen: bool
    detect_tab_switch: bool
    restrict_copy_paste: bool
    warning_threshold: int
    suspension_threshold: int


class ExamSessionResponse(BaseModel):
    attempt_id: int
    quiz_id: int
    quiz_title: str
    subject: str
    description: str | None = None
    duration_minutes: int
    total_marks: Decimal
    passing_marks: Decimal
    allow_back_navigation: bool
    auto_submit: bool
    negative_marking: bool
    negative_mark_value: Decimal
    attempt_number: int
    status: str
    started_at: datetime
    remaining_seconds: int
    current_question_index: int
    suspicious_event_count: int
    suspension_reason: str | None = None
    server_time_utc: datetime
    security: ExamSecurityConfig
    questions: list[ExamQuestionPublic]
    saved_answers: dict[str, list[int]]


# ---------- Auto-Save, Timer Sync & Submission Schemas ----------


class SaveAnswerRequest(BaseModel):
    question_id: int
    selected_option_ids: list[int]
    current_question_index: int | None = None


class SaveAnswerResponse(BaseModel):
    attempt_id: int
    question_id: int
    selected_option_ids: list[int]
    current_question_index: int
    remaining_seconds: int
    status: str
    auto_submitted: bool = False
    saved_at: datetime


class UpdatePositionRequest(BaseModel):
    current_question_index: int


class TimerSyncResponse(BaseModel):
    attempt_id: int
    status: str
    remaining_seconds: int
    auto_submitted: bool = False
    suspicious_event_count: int = 0
    suspension_reason: str | None = None
    server_time_utc: datetime


class ReleasedResultSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    total_questions: int
    attempted_questions: int
    unanswered_questions: int
    correct_answers: int
    incorrect_answers: int
    obtained_marks: Decimal
    total_marks: Decimal
    percentage: Decimal
    is_passed: bool
    evaluated_at: datetime


class SubmitAttemptResponse(BaseModel):
    attempt_id: int
    status: str
    auto_submitted: bool
    submitted_at: datetime
    result_visible: bool
    result: ReleasedResultSummary | None = None
    message: str
