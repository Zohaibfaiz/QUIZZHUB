from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------- Student Management Schemas ----------


class StudentCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    registration_number: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    department: str | None = Field(default=None, max_length=120)
    batch: str | None = Field(default=None, max_length=64)
    phone: str | None = Field(default=None, max_length=32)
    is_active: bool = True


class StudentUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    email: EmailStr | None = None
    registration_number: str | None = Field(default=None, min_length=2, max_length=64)
    password: str | None = Field(default=None, min_length=6, max_length=128)
    department: str | None = Field(default=None, max_length=120)
    batch: str | None = Field(default=None, max_length=64)
    phone: str | None = Field(default=None, max_length=32)
    is_active: bool | None = None


class StudentStatusUpdateRequest(BaseModel):
    is_active: bool


class StudentItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    registration_number: str
    department: str | None = None
    batch: str | None = None
    phone: str | None = None
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime
    attempts_count: int = 0
    warnings_count: int = 0


class StudentListResponse(BaseModel):
    items: list[StudentItem]
    total: int
    active_count: int
    inactive_count: int
    page: int
    page_size: int


class StudentQuizHistoryItem(BaseModel):
    attempt_id: int
    quiz_id: int
    quiz_title: str
    subject: str
    attempt_number: int
    status: str
    started_at: datetime
    submitted_at: datetime | None = None
    obtained_marks: Decimal | None = None
    total_marks: Decimal | None = None
    percentage: Decimal | None = None
    is_passed: bool | None = None
    suspicious_event_count: int = 0


class StudentDetailResponse(BaseModel):
    student: StudentItem
    assigned_quizzes_count: int
    completed_attempts_count: int
    average_percentage: float | None = None
    quiz_history: list[StudentQuizHistoryItem]


# ---------- Admin Dashboard Schemas ----------


class DashboardStats(BaseModel):
    total_students: int
    active_students: int
    total_quizzes: int
    published_quizzes: int
    draft_quizzes: int
    active_attempts: int
    completed_attempts: int
    suspended_attempts: int
    pending_reapprovals: int


class RecentQuizItem(BaseModel):
    id: int
    title: str
    subject: str
    status: str
    duration_minutes: int
    total_marks: Decimal
    questions_count: int
    created_at: datetime


class RecentActivityItem(BaseModel):
    id: int
    student_name: str
    registration_number: str | None = None
    action: str
    target_title: str
    status: str
    timestamp: datetime


class ActiveExamItem(BaseModel):
    quiz_id: int
    title: str
    subject: str
    active_students: int
    suspended_students: int
    end_time: datetime | None = None


class SuspiciousAlertItem(BaseModel):
    id: int
    attempt_id: int
    student_name: str
    quiz_title: str
    event_type: str
    details: str | None = None
    created_at: datetime


class PendingReapprovalItem(BaseModel):
    id: int
    attempt_id: int
    student_name: str
    quiz_title: str
    suspension_reason: str | None = None
    student_explanation: str | None = None
    created_at: datetime


class QuizPerformancePoint(BaseModel):
    quiz_title: str
    average_percentage: float
    pass_rate: float
    attempts: int


class StudentPerformanceItem(BaseModel):
    student_id: int
    full_name: str
    registration_number: str
    completed_quizzes: int
    average_percentage: float
    warnings_count: int


class AdminDashboardResponse(BaseModel):
    stats: DashboardStats
    recent_quizzes: list[RecentQuizItem]
    recent_activity: list[RecentActivityItem]
    active_examinations: list[ActiveExamItem]
    suspicious_alerts: list[SuspiciousAlertItem]
    pending_reapprovals: list[PendingReapprovalItem]
    quiz_performance_chart: list[QuizPerformancePoint]
    student_performance_overview: list[StudentPerformanceItem]
    attempt_status_breakdown: list[dict[str, str | int]]


class DeleteResponse(BaseModel):
    message: str
    deleted_id: int


StudentFilterStatus = Literal["all", "active", "inactive"]
