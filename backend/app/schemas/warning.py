from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

WarningSeverityLiteral = Literal["low", "medium", "high"]
WarningSourceFilter = Literal["all", "manual", "system"]


class WarningIssueRequest(BaseModel):
    student_id: int
    attempt_id: int | None = None
    quiz_id: int | None = None
    severity: WarningSeverityLiteral = "medium"
    message: str = Field(min_length=3, max_length=2000)


class WarningRecordItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    student_name: str
    student_email: str
    registration_number: str
    quiz_id: int | None = None
    quiz_title: str | None = None
    attempt_id: int | None = None
    attempt_number: int | None = None
    issued_by_admin_id: int | None = None
    issued_by_name: str
    severity: WarningSeverityLiteral
    message: str
    is_system_generated: bool
    is_acknowledged: bool
    created_at: datetime


class WarningListResponse(BaseModel):
    items: list[WarningRecordItem]
    total: int
    high_count: int
    manual_count: int
    system_count: int
