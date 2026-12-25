from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

SecurityEventTypeLiteral = Literal[
    "tab_switch",
    "fullscreen_exit",
    "window_blur",
    "copy_attempt",
    "paste_attempt",
    "context_menu",
    "quiz_interruption",
    "manual_flag",
]


class SecurityEventCreateRequest(BaseModel):
    event_type: SecurityEventTypeLiteral
    details: str | None = Field(default=None, max_length=1000)
    meta: dict[str, Any] | None = None


class SecurityEventAckResponse(BaseModel):
    event_id: int
    attempt_id: int
    event_type: str
    attempt_status: str
    suspicious_event_count: int
    tab_switch_count: int
    fullscreen_exit_count: int
    warning_threshold: int
    suspension_threshold: int
    warning_issued: bool = False
    warning_severity: str | None = None
    warning_message: str | None = None
    suspended: bool = False
    suspension_reason: str | None = None
    remaining_seconds: int


class MonitoredAttemptItem(BaseModel):
    attempt_id: int
    quiz_id: int
    quiz_title: str
    subject: str
    student_id: int
    student_name: str
    student_email: str
    registration_number: str
    attempt_number: int
    status: str
    remaining_seconds: int
    current_question_index: int
    total_questions: int
    answered_questions: int
    suspicious_event_count: int
    tab_switch_count: int
    fullscreen_exit_count: int
    suspension_reason: str | None = None
    started_at: datetime
    updated_at: datetime


class SecurityEventLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    attempt_id: int
    quiz_id: int
    quiz_title: str
    student_id: int
    student_name: str
    registration_number: str
    event_type: str
    details: str | None = None
    created_at: datetime


class LiveMonitorSummary(BaseModel):
    active_attempts: int
    flagged_attempts: int
    suspended_attempts: int
    total_security_events: int


class AdminLiveMonitorResponse(BaseModel):
    summary: LiveMonitorSummary
    attempts: list[MonitoredAttemptItem]
    recent_events: list[SecurityEventLogItem]


class InspectedAnswerItem(BaseModel):
    question_id: int
    question_number: int
    statement: str
    question_type: str
    selected_options: list[str]
    answered: bool


class AttemptWarningItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    severity: str
    message: str
    is_system_generated: bool
    created_at: datetime


class AdminAttemptDetailResponse(BaseModel):
    attempt: MonitoredAttemptItem
    saved_answers: list[InspectedAnswerItem]
    security_events: list[SecurityEventLogItem]
    warnings: list[AttemptWarningItem]


class DisqualifyAttemptRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)
