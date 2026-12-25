from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dependencies.auth import require_student
from app.dependencies.db import get_db
from app.models import User
from app.schemas.student import ExamSessionResponse, StudentDashboardResponse
from app.services.student_exam_service import (
    get_student_attempt_session,
    get_student_dashboard,
    start_or_resume_quiz_attempt,
)

router = APIRouter(prefix="/student", tags=["Student Portal & Exam Delivery"])


@router.get("/dashboard", response_model=StudentDashboardResponse, summary="Get student dashboard & assigned quizzes")
def read_student_dashboard(
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
) -> StudentDashboardResponse:
    return get_student_dashboard(db, student)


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
