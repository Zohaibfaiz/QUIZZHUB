from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies.auth import require_admin
from app.dependencies.db import get_db
from app.models import User
from app.schemas.monitoring import (
    AdminAttemptDetailResponse,
    AdminLiveMonitorResponse,
    DisqualifyAttemptRequest,
    MonitoredAttemptItem,
)
from app.services.monitoring_service import (
    disqualify_attempt,
    get_admin_attempt_inspector,
    get_admin_live_monitor,
)

router = APIRouter(prefix="/admin/monitoring", tags=["Admin Live Exam Monitoring"])


@router.get("/live", response_model=AdminLiveMonitorResponse, summary="Live exam monitor & suspicious events feed")
def read_live_monitor(
    quiz_id: int | None = Query(default=None),
    status_filter: str = Query(default="all", alias="status"),
    event_type: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminLiveMonitorResponse:
    return get_admin_live_monitor(
        db,
        quiz_id=quiz_id,
        status_filter=status_filter,
        event_type=event_type,
    )


@router.get(
    "/attempts/{attempt_id}",
    response_model=AdminAttemptDetailResponse,
    summary="Inspect attempt saved answers, remaining time, warnings & event log",
)
def inspect_attempt(
    attempt_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminAttemptDetailResponse:
    return get_admin_attempt_inspector(db, attempt_id)


@router.post(
    "/attempts/{attempt_id}/disqualify",
    response_model=MonitoredAttemptItem,
    summary="Disqualify a student attempt while preserving all logs and answers",
)
def disqualify_student_attempt(
    attempt_id: int,
    payload: DisqualifyAttemptRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> MonitoredAttemptItem:
    return disqualify_attempt(db, admin, attempt_id, payload)
