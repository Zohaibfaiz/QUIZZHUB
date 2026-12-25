from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.monitoring import AdminAttemptDetailResponse


class ReapprovalSubmitRequest(BaseModel):
    student_explanation: str | None = Field(default=None, max_length=2000)


class ReapprovalApproveRequest(BaseModel):
    admin_response: str | None = Field(default=None, max_length=2000)
    issue_warning: bool = True
    warning_severity: Literal["low", "medium", "high"] = "medium"
    warning_message: str | None = Field(
        default=(
            "Your quiz has been reapproved. Please avoid suspicious browser activity. "
            "Any further violation may result in another suspension."
        ),
        max_length=2000,
    )


class ReapprovalRejectRequest(BaseModel):
    admin_response: str = Field(min_length=3, max_length=2000)
    disqualify_attempt: bool = False


class ReapprovalRequestItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    attempt_id: int
    quiz_id: int
    quiz_title: str
    subject: str
    student_id: int
    student_name: str
    student_email: str
    registration_number: str
    attempt_status: str
    remaining_seconds: int
    current_question_index: int
    total_questions: int
    answered_questions: int
    suspicious_event_count: int
    suspension_reason_snapshot: str | None = None
    student_explanation: str | None = None
    status: str
    admin_response: str | None = None
    reviewed_by_admin_name: str | None = None
    disqualify_on_reject: bool = False
    created_at: datetime
    reviewed_at: datetime | None = None


class AdminReapprovalListResponse(BaseModel):
    items: list[ReapprovalRequestItem]
    pending_count: int
    approved_count: int
    rejected_count: int


class AdminReapprovalDetailResponse(BaseModel):
    request: ReapprovalRequestItem
    attempt_detail: AdminAttemptDetailResponse


class StudentReapprovalStatusResponse(BaseModel):
    attempt_id: int
    attempt_status: str
    suspension_reason: str | None = None
    remaining_seconds: int
    current_question_index: int
    latest_request: ReapprovalRequestItem | None = None
    can_request_reapproval: bool
    can_resume: bool
