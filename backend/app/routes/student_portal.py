from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dependencies.auth import require_student
from app.dependencies.db import get_db
from app.models import User
from app.schemas.monitoring import SecurityEventAckResponse, SecurityEventCreateRequest
from app.schemas.reapproval import (
    ReapprovalRequestItem,
    ReapprovalSubmitRequest,
    StudentReapprovalStatusResponse,
)
from app.schemas.results import DetailedScorecardResponse
from app.schemas.student import (
    ExamSessionResponse,
    SaveAnswerRequest,
    SaveAnswerResponse,
    StudentDashboardResponse,
    StudentQuizCard,
    SubmitAttemptResponse,
    TimerSyncResponse,
    UpdatePositionRequest,
)
from app.services.monitoring_service import record_security_event
from app.services.reapproval_service import (
    get_student_attempt_reapproval_status,
    list_student_reapproval_requests,
    resume_approved_attempt,
    submit_reapproval_request,
)
from app.services.results_service import build_detailed_scorecard
from app.services.student_exam_service import (
    auto_save_student_answer,
    get_student_attempt_session,
    get_student_dashboard,
    get_student_quiz_entry,
    start_or_resume_quiz_attempt,
    submit_student_attempt,
    sync_attempt_timer,
    update_attempt_position,
)
from app.services.warning_service import acknowledge_student_warning

router = APIRouter(prefix="/student", tags=["Student Portal & Exam Delivery"])


@router.get("/dashboard", response_model=StudentDashboardResponse, summary="Get student dashboard & assigned quizzes")
def read_student_dashboard(
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> StudentDashboardResponse:
    return get_student_dashboard(db, student)


@router.get(
    "/quizzes/{quiz_id}",
    response_model=StudentQuizCard,
    summary="Inspect an assigned quiz via direct shareable link before starting",
)
def read_student_quiz_entry(
    quiz_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> StudentQuizCard:
    return get_student_quiz_entry(db, student, quiz_id)


@router.post(
    "/quizzes/{quiz_id}/start",
    response_model=ExamSessionResponse,
    summary="Start a new quiz attempt or return existing open attempt",
)
def start_quiz(
    quiz_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> ExamSessionResponse:
    return start_or_resume_quiz_attempt(db, student, quiz_id)


@router.get(
    "/attempts/{attempt_id}",
    response_model=ExamSessionResponse,
    summary="Restore active exam session state (questions, saved answers, backend remaining time)",
)
def read_attempt_session(
    attempt_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> ExamSessionResponse:
    return get_student_attempt_session(db, student, attempt_id)


@router.put(
    "/attempts/{attempt_id}/answers",
    response_model=SaveAnswerResponse,
    summary="Auto-save a student's answer and question position",
)
def save_answer(
    attempt_id: int,
    payload: SaveAnswerRequest,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> SaveAnswerResponse:
    return auto_save_student_answer(db, student, attempt_id, payload)


@router.patch(
    "/attempts/{attempt_id}/position",
    response_model=TimerSyncResponse,
    summary="Persist current question index during navigation",
)
def save_position(
    attempt_id: int,
    payload: UpdatePositionRequest,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> TimerSyncResponse:
    return update_attempt_position(db, student, attempt_id, payload.current_question_index)


@router.get(
    "/attempts/{attempt_id}/timer",
    response_model=TimerSyncResponse,
    summary="Sync authoritative server remaining time (auto-submits on timeout)",
)
def read_attempt_timer(
    attempt_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> TimerSyncResponse:
    return sync_attempt_timer(db, student, attempt_id)


@router.post(
    "/attempts/{attempt_id}/submit",
    response_model=SubmitAttemptResponse,
    summary="Submit quiz attempt safely (duplicate-protected + auto-evaluated)",
)
def submit_attempt(
    attempt_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> SubmitAttemptResponse:
    return submit_student_attempt(db, student, attempt_id)


@router.post(
    "/attempts/{attempt_id}/security-events",
    response_model=SecurityEventAckResponse,
    summary="Record a suspicious browser activity event and evaluate warning/suspension rules",
)
def log_security_event(
    attempt_id: int,
    payload: SecurityEventCreateRequest,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> SecurityEventAckResponse:
    return record_security_event(db, student, attempt_id, payload)


@router.get(
    "/reapprovals",
    response_model=list[ReapprovalRequestItem],
    summary="List all reapproval requests submitted by this student",
)
def read_my_reapprovals(
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> list[ReapprovalRequestItem]:
    return list_student_reapproval_requests(db, student)


@router.get(
    "/attempts/{attempt_id}/reapproval",
    response_model=StudentReapprovalStatusResponse,
    summary="Get suspension & reapproval status for a specific attempt",
)
def read_attempt_reapproval(
    attempt_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> StudentReapprovalStatusResponse:
    return get_student_attempt_reapproval_status(db, student, attempt_id)


@router.post(
    "/attempts/{attempt_id}/reapproval-request",
    response_model=ReapprovalRequestItem,
    summary="Submit a reapproval request with optional explanation for a suspended attempt",
)
def create_reapproval_request(
    attempt_id: int,
    payload: ReapprovalSubmitRequest | None = None,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> ReapprovalRequestItem:
    return submit_reapproval_request(db, student, attempt_id, payload or ReapprovalSubmitRequest())


@router.post(
    "/attempts/{attempt_id}/resume",
    response_model=ExamSessionResponse,
    summary="Resume an admin-approved attempt from exact saved question, answers & remaining seconds",
)
def resume_attempt(
    attempt_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> ExamSessionResponse:
    return resume_approved_attempt(db, student, attempt_id)


@router.patch(
    "/warnings/{warning_id}/acknowledge",
    summary="Acknowledge a warning issued to the current student",
)
def ack_warning(
    warning_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> dict[str, int | bool]:
    return acknowledge_student_warning(db, student, warning_id)


@router.get(
    "/results/{attempt_id}",
    response_model=DetailedScorecardResponse,
    summary="View detailed released scorecard (403 Forbidden if admin has not released results)",
)
def read_student_released_result(
    attempt_id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> DetailedScorecardResponse:
    return build_detailed_scorecard(db, attempt_id, enforce_student_id=student.id)
