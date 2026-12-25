"""Admin results management, controlled release notifications, student scorecard, and Excel/CSV export."""

import csv
from decimal import Decimal
import io

from fastapi import HTTPException, status
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Notification,
    NotificationType,
    Question,
    Quiz,
    QuizAttempt,
    QuizResult,
    StudentAnswer,
    StudentProfile,
    User,
)
from app.schemas.results import (
    AdminResultsListResponse,
    DetailedScorecardResponse,
    OutcomeFilter,
    QuestionScorecardItem,
    QuizVisibilitySummary,
    QuizVisibilityUpdateResponse,
    ResultLedgerItem,
)


def _to_ledger_item(
    res: QuizResult,
    attempt: QuizAttempt,
    quiz: Quiz,
    student: User,
) -> ResultLedgerItem:
    profile = student.student_profile
    return ResultLedgerItem(
        result_id=res.id,
        attempt_id=res.attempt_id,
        quiz_id=res.quiz_id,
        quiz_title=quiz.title,
        subject=quiz.subject,
        student_id=res.student_id,
        student_name=student.full_name,
        student_email=student.email,
        registration_number=profile.registration_number if profile else "N/A",
        attempt_number=attempt.attempt_number,
        total_questions=res.total_questions,
        attempted_questions=res.attempted_questions,
        unanswered_questions=res.unanswered_questions,
        correct_answers=res.correct_answers,
        incorrect_answers=res.incorrect_answers,
        obtained_marks=res.obtained_marks,
        total_marks=res.total_marks,
        percentage=res.percentage,
        is_passed=res.is_passed,
        result_visible=quiz.result_visible,
        auto_submitted=attempt.auto_submitted,
        suspicious_event_count=attempt.suspicious_event_count,
        evaluated_at=res.evaluated_at,
    )


def _query_filtered_results(
    db: Session,
    *,
    quiz_id: int | None = None,
    outcome: OutcomeFilter = "all",
    search: str | None = None,
) -> list[ResultLedgerItem]:
    stmt = (
        select(QuizResult, QuizAttempt, Quiz, User)
        .join(QuizAttempt, QuizAttempt.id == QuizResult.attempt_id)
        .join(Quiz, Quiz.id == QuizResult.quiz_id)
        .join(User, User.id == QuizResult.student_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .options(joinedload(User.student_profile))
        .order_by(QuizResult.evaluated_at.desc(), QuizResult.id.desc())
    )

    if quiz_id is not None:
        stmt = stmt.where(QuizResult.quiz_id == quiz_id)
    if outcome == "passed":
        stmt = stmt.where(QuizResult.is_passed.is_(True))
    elif outcome == "failed":
        stmt = stmt.where(QuizResult.is_passed.is_(False))
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(User.full_name).like(pattern),
                func.lower(User.email).like(pattern),
                func.lower(func.coalesce(StudentProfile.registration_number, "")).like(pattern),
                func.lower(Quiz.title).like(pattern),
            )
        )

    rows = db.execute(stmt.limit(500)).unique().all()
    return [_to_ledger_item(res, att, qz, stu) for res, att, qz, stu in rows]


def list_admin_results(
    db: Session,
    *,
    quiz_id: int | None = None,
    outcome: OutcomeFilter = "all",
    search: str | None = None,
) -> AdminResultsListResponse:
    items = _query_filtered_results(db, quiz_id=quiz_id, outcome=outcome, search=search)

    total = len(items)
    passed = sum(1 for i in items if i.is_passed)
    failed = total - passed
    avg_pct = round(sum(float(i.percentage) for i in items) / total, 2) if total else 0.0
    pass_rate = round((passed / total) * 100.0, 2) if total else 0.0

    # Per-quiz result visibility overview
    quiz_rows = db.execute(
        select(Quiz, func.count(QuizResult.id).label("eval_cnt"))
        .outerjoin(QuizResult, QuizResult.quiz_id == Quiz.id)
        .group_by(Quiz.id)
        .order_by(Quiz.created_at.desc())
    ).all()
    quizzes = [
        QuizVisibilitySummary(
            quiz_id=q.id,
            title=q.title,
            subject=q.subject,
            result_visible=q.result_visible,
            evaluated_count=int(eval_cnt),
        )
        for q, eval_cnt in quiz_rows
    ]

    return AdminResultsListResponse(
        items=items,
        total_results=total,
        passed_count=passed,
        failed_count=failed,
        average_percentage=avg_pct,
        pass_rate=pass_rate,
        quizzes=quizzes,
    )


def toggle_quiz_result_visibility(
    db: Session,
    quiz_id: int,
    result_visible: bool,
) -> QuizVisibilityUpdateResponse:
    """Release or hide quiz results; notifies evaluated students when releasing."""
    quiz = db.scalar(select(Quiz).where(Quiz.id == quiz_id))
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    was_visible = quiz.result_visible
    quiz.result_visible = result_visible

    notified = 0
    if result_visible and not was_visible:
        student_ids = list(
            db.scalars(
                select(QuizResult.student_id)
                .where(QuizResult.quiz_id == quiz.id)
                .distinct()
            ).all()
        )
        for sid in student_ids:
            db.add(
                Notification(
                    user_id=sid,
                    title=f"Results Released: {quiz.title}",
                    message=f"Your evaluated results for '{quiz.title}' are now available on your dashboard.",
                    notification_type=NotificationType.RESULT_RELEASED.value,
                    link="/student/dashboard",
                )
            )
        notified = len(student_ids)

    db.commit()
    return QuizVisibilityUpdateResponse(
        quiz_id=quiz.id,
        title=quiz.title,
        result_visible=quiz.result_visible,
        notified_students_count=notified,
        message=(
            f"Results for '{quiz.title}' released to students ({notified} notified)."
            if result_visible
            else f"Results for '{quiz.title}' hidden from students."
        ),
    )


def build_detailed_scorecard(
    db: Session,
    attempt_id: int,
    *,
    enforce_student_id: int | None = None,
) -> DetailedScorecardResponse:
    """Build question-by-question scorecard (strictly enforces ownership & result_visible for students)."""
    row = db.execute(
        select(QuizResult, QuizAttempt, Quiz, User)
        .join(QuizAttempt, QuizAttempt.id == QuizResult.attempt_id)
        .join(Quiz, Quiz.id == QuizResult.quiz_id)
        .join(User, User.id == QuizResult.student_id)
        .options(
            joinedload(User.student_profile),
            joinedload(Quiz.questions).joinedload(Question.options),
        )
        .where(QuizResult.attempt_id == attempt_id)
    ).unique().first()

    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluated result not found.")

    res, attempt, quiz, student = row

    if enforce_student_id is not None:
        if attempt.student_id != enforce_student_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to view this result.",
            )
        if not quiz.result_visible:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Results for this quiz have not been released by the administrator yet.",
            )

    answers_rows = db.scalars(
        select(StudentAnswer).where(StudentAnswer.attempt_id == attempt.id)
    ).all()
    ans_map = {a.question_id: a for a in answers_rows}

    questions_map = {q.id: q for q in quiz.questions}
    ordered_q_ids = attempt.question_order or [
        q.id for q in sorted(quiz.questions, key=lambda x: (x.order_index, x.id))
    ]

    breakdown: list[QuestionScorecardItem] = []
    for idx, qid in enumerate(ordered_q_ids):
        q = questions_map.get(qid)
        if not q:
            continue
        ans = ans_map.get(q.id)
        selected_ids = {int(oid) for oid in (ans.selected_option_ids or [])} if ans else set()
        selected_texts = [o.option_text for o in q.options if o.id in selected_ids]
        correct_texts = [o.option_text for o in q.options if o.is_correct]
        breakdown.append(
            QuestionScorecardItem(
                question_id=q.id,
                question_number=idx + 1,
                question_type=q.question_type,
                statement=q.statement,
                marks=q.marks,
                marks_awarded=(
                    Decimal(str(ans.marks_awarded))
                    if ans and ans.marks_awarded is not None
                    else Decimal("0.00")
                ),
                is_correct=bool(ans and ans.is_correct),
                answered=len(selected_ids) > 0,
                selected_options=selected_texts,
                correct_options=correct_texts,
                explanation=q.explanation,
            )
        )

    return DetailedScorecardResponse(
        summary=_to_ledger_item(res, attempt, quiz, student),
        questions=breakdown,
    )


EXPORT_HEADERS = [
    "Student Name",
    "Registration Number",
    "Email",
    "Quiz Title",
    "Subject",
    "Attempt #",
    "Total Questions",
    "Attempted",
    "Unanswered",
    "Correct",
    "Incorrect",
    "Obtained Marks",
    "Total Marks",
    "Percentage (%)",
    "Status",
    "Suspicious Flags",
    "Auto Submitted",
    "Evaluated At (UTC)",
]


def _result_to_export_row(item: ResultLedgerItem) -> list:
    return [
        item.student_name,
        item.registration_number,
        item.student_email,
        item.quiz_title,
        item.subject,
        item.attempt_number,
        item.total_questions,
        item.attempted_questions,
        item.unanswered_questions,
        item.correct_answers,
        item.incorrect_answers,
        float(item.obtained_marks),
        float(item.total_marks),
        float(item.percentage),
        "PASS" if item.is_passed else "FAIL",
        item.suspicious_event_count,
        "Yes" if item.auto_submitted else "No",
        item.evaluated_at.strftime("%Y-%m-%d %H:%M:%S"),
    ]


def export_results_bytes(
    db: Session,
    *,
    file_format: str = "xlsx",
    quiz_id: int | None = None,
    outcome: OutcomeFilter = "all",
    search: str | None = None,
) -> tuple[bytes, str, str]:
    """Export filtered results to formatted Excel (.xlsx) or UTF-8 CSV (.csv)."""
    items = _query_filtered_results(db, quiz_id=quiz_id, outcome=outcome, search=search)

    if file_format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(EXPORT_HEADERS)
        for item in items:
            writer.writerow(_result_to_export_row(item))
        return (
            buf.getvalue().encode("utf-8-sig"),
            "text/csv; charset=utf-8",
            "quizzhub_results_report.csv",
        )

    wb = Workbook()
    ws = wb.active
    ws.title = "Quiz Results"

    header_fill = PatternFill(start_color="0D1B1E", end_color="0D1B1E", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)

    ws.append(EXPORT_HEADERS)
    for col_idx in range(1, len(EXPORT_HEADERS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for item in items:
        ws.append(_result_to_export_row(item))

    for col in ws.columns:
        col_letter = col[0].column_letter
        max_len = max((len(str(c.value or "")) for c in col), default=12)
        ws.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 40)

    out = io.BytesIO()
    wb.save(out)
    return (
        out.getvalue(),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "quizzhub_results_report.xlsx",
    )
