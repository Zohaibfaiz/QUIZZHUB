from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.warning import (
    WarningIssueRequest,
    WarningListResponse,
    WarningRecordItem,
    WarningSourceFilter,
)
from app.services.warning_service import issue_manual_warning, list_warnings

router = APIRouter(prefix="/admin/warnings", tags=["Admin Warning Management"])


@router.get("", response_model=WarningListResponse, summary="List and filter warning history")
def read_warnings(
    q: str | None = Query(default=None, description="Search by student, reg #, quiz, or message"),
    severity: str = Query(default="all"),
    source: WarningSourceFilter = Query(default="all"),
    student_id: int | None = Query(default=None),
    quiz_id: int | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> WarningListResponse:
    return list_warnings(
        db,
        search=q,
        severity=severity,
        source=source,
        student_id=student_id,
        quiz_id=quiz_id,
    )


@router.post(
    "",
    response_model=WarningRecordItem,
    status_code=status.HTTP_201_CREATED,
    summary="Manually issue a warning to a student (optionally tied to a quiz attempt)",
)
def create_manual_warning(
    payload: WarningIssueRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> WarningRecordItem:
    return issue_manual_warning(db, admin, payload)
