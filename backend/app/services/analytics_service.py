"""Comprehensive Quiz, Student, Question-level Item Analysis, and Security Analytics service."""

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.models import (
    AttemptStatus,
    Question,
    Quiz,
    QuizAttempt,
    QuizResult,
    SecurityEvent,
    StudentAnswer,
    StudentProfile,
    User,
    UserRole,
    Warning,
)
from app.schemas.analytics import (
    AdminAnalyticsResponse,
    AnalyticsOverviewKPIs,
    EventTypeStatItem,
    QuestionWiseAnalyticsItem,
    QuizFilterOption,
    QuizWiseAnalyticsItem,
    StudentWiseAnalyticsItem,
)


def get_admin_analytics(db: Session, *, quiz_id: int | None = None) -> AdminAnalyticsResponse:
    """Compute global, quiz-wise, student-wise, question-wise, and security analytics."""
    quiz_options = [
        QuizFilterOption(quiz_id=qid, title=title)
        for qid, title in db.execute(
            select(Quiz.id, Quiz.title).order_by(Quiz.created_at.desc())
        ).all()
    ]

    # 1. Global KPIs (scoped to quiz_id when selected)
    res_stmt = select(QuizResult)
    ev_stmt = select(SecurityEvent)
    susp_stmt = select(func.count(QuizAttempt.id)).where(
        or_(
            QuizAttempt.suspended_at.is_not(None),
            QuizAttempt.status.in_(
                [
                    AttemptStatus.SUSPENDED.value,
                    AttemptStatus.APPROVED_TO_RESUME.value,
                    AttemptStatus.DISQUALIFIED.value,
                ]
            ),
        )
    )
    if quiz_id is not None:
        res_stmt = res_stmt.where(QuizResult.quiz_id == quiz_id)
        ev_stmt = ev_stmt.where(SecurityEvent.quiz_id == quiz_id)
        susp_stmt = susp_stmt.where(QuizAttempt.quiz_id == quiz_id)

    results = db.scalars(res_stmt).all()
    total_evaluated = len(results)
    pcts = [float(r.percentage) for r in results]
    passed_total = sum(1 for r in results if r.is_passed)
    failed_total = total_evaluated - passed_total

    avg_score = round(sum(pcts) / total_evaluated, 2) if total_evaluated else 0.0
    high_score = round(max(pcts), 2) if pcts else 0.0
    low_score = round(min(pcts), 2) if pcts else 0.0
    pass_pct = round((passed_total / total_evaluated) * 100.0, 2) if total_evaluated else 0.0
    fail_pct = round((failed_total / total_evaluated) * 100.0, 2) if total_evaluated else 0.0

    total_events = db.scalar(select(func.count()).select_from(ev_stmt.subquery())) or 0
    total_suspensions = db.scalar(susp_stmt) or 0

    kpis = AnalyticsOverviewKPIs(
        total_evaluated=total_evaluated,
        average_score_pct=avg_score,
        highest_score_pct=high_score,
        lowest_score_pct=low_score,
        pass_percentage=pass_pct,
        failure_percentage=fail_pct,
        total_security_events=int(total_events),
        total_suspensions=int(total_suspensions),
    )

    # 2. Quiz-Wise Performance
    ev_by_quiz: dict[int, int] = {
        qid: int(cnt)
        for qid, cnt in db.execute(
            select(SecurityEvent.quiz_id, func.count(SecurityEvent.id)).group_by(
                SecurityEvent.quiz_id
            )
        ).all()
    }

    qw_stmt = (
        select(
            Quiz.id,
            Quiz.title,
            Quiz.subject,
            func.count(QuizResult.id).label("cnt"),
            func.avg(QuizResult.percentage).label("avg_pct"),
            func.max(QuizResult.percentage).label("max_pct"),
            func.min(QuizResult.percentage).label("min_pct"),
            func.sum(case((QuizResult.is_passed.is_(True), 1), else_=0)).label("passed_cnt"),
        )
        .join(QuizResult, QuizResult.quiz_id == Quiz.id)
        .group_by(Quiz.id, Quiz.title, Quiz.subject)
        .order_by(func.count(QuizResult.id).desc())
    )
    if quiz_id is not None:
        qw_stmt = qw_stmt.where(Quiz.id == quiz_id)

    quiz_wise: list[QuizWiseAnalyticsItem] = []
    for row in db.execute(qw_stmt).all():
        cnt = int(row.cnt)
        p_cnt = int(row.passed_cnt or 0)
        p_rate = round((p_cnt / cnt) * 100.0, 1) if cnt else 0.0
        quiz_wise.append(
            QuizWiseAnalyticsItem(
                quiz_id=row.id,
                title=row.title,
                subject=row.subject,
                attempts_evaluated=cnt,
                average_score_pct=round(float(row.avg_pct or 0), 1),
                highest_score_pct=round(float(row.max_pct or 0), 1),
                lowest_score_pct=round(float(row.min_pct or 0), 1),
                pass_percentage=p_rate,
                failure_percentage=round(100.0 - p_rate, 1) if cnt else 0.0,
                suspicious_events=ev_by_quiz.get(row.id, 0),
            )
        )

    # 3. Student-Wise Performance
    ev_by_stu_stmt = select(SecurityEvent.student_id, func.count(SecurityEvent.id)).group_by(
        SecurityEvent.student_id
    )
    warn_by_stu_stmt = select(Warning.student_id, func.count(Warning.id)).group_by(
        Warning.student_id
    )
    if quiz_id is not None:
        ev_by_stu_stmt = ev_by_stu_stmt.where(SecurityEvent.quiz_id == quiz_id)
        warn_by_stu_stmt = warn_by_stu_stmt.where(Warning.quiz_id == quiz_id)

    ev_by_student = {sid: int(cnt) for sid, cnt in db.execute(ev_by_stu_stmt).all()}
    warn_by_student = {sid: int(cnt) for sid, cnt in db.execute(warn_by_stu_stmt).all()}

    sw_stmt = (
        select(
            User.id,
            User.full_name,
            StudentProfile.registration_number,
            StudentProfile.department,
            func.count(QuizResult.id).label("cnt"),
            func.avg(QuizResult.percentage).label("avg_pct"),
            func.max(QuizResult.percentage).label("max_pct"),
            func.min(QuizResult.percentage).label("min_pct"),
            func.sum(case((QuizResult.is_passed.is_(True), 1), else_=0)).label("passed_cnt"),
        )
        .join(StudentProfile, StudentProfile.user_id == User.id)
        .join(QuizResult, QuizResult.student_id == User.id)
        .where(User.role == UserRole.STUDENT.value)
        .group_by(User.id, User.full_name, StudentProfile.registration_number, StudentProfile.department)
        .order_by(func.avg(QuizResult.percentage).desc())
    )
    if quiz_id is not None:
        sw_stmt = sw_stmt.where(QuizResult.quiz_id == quiz_id)

    student_wise = [
        StudentWiseAnalyticsItem(
            student_id=row.id,
            full_name=row.full_name,
            registration_number=row.registration_number,
            department=row.department,
            evaluated_quizzes=int(row.cnt),
            average_score_pct=round(float(row.avg_pct or 0), 1),
            highest_score_pct=round(float(row.max_pct or 0), 1),
            lowest_score_pct=round(float(row.min_pct or 0), 1),
            passed_count=int(row.passed_cnt or 0),
            suspicious_events=ev_by_student.get(row.id, 0),
            warnings_count=warn_by_student.get(row.id, 0),
        )
        for row in db.execute(sw_stmt.limit(50)).all()
    ]

    # 4. Question-Wise Performance (Item Accuracy Analysis)
    q_perf_stmt = (
        select(
            Question.id,
            Question.quiz_id,
            Quiz.title.label("quiz_title"),
            Question.statement,
            Question.question_type,
            Question.source,
            Question.marks,
            func.count(StudentAnswer.id).label("resp_cnt"),
            func.sum(case((StudentAnswer.is_correct.is_(True), 1), else_=0)).label("correct_cnt"),
            func.avg(func.coalesce(StudentAnswer.marks_awarded, 0)).label("avg_marks"),
        )
        .join(Quiz, Quiz.id == Question.quiz_id)
        .join(StudentAnswer, StudentAnswer.question_id == Question.id)
        .join(QuizAttempt, QuizAttempt.id == StudentAnswer.attempt_id)
        .where(QuizAttempt.status == AttemptStatus.SUBMITTED.value)
        .group_by(
            Question.id,
            Question.quiz_id,
            Quiz.title,
            Question.statement,
            Question.question_type,
            Question.source,
            Question.marks,
        )
        .order_by(
            (func.sum(case((StudentAnswer.is_correct.is_(True), 1.0), else_=0.0)) / func.count(StudentAnswer.id)).asc()
        )
    )
    if quiz_id is not None:
        q_perf_stmt = q_perf_stmt.where(Question.quiz_id == quiz_id)

    question_wise: list[QuestionWiseAnalyticsItem] = []
    for row in db.execute(q_perf_stmt.limit(60)).all():
        resp = int(row.resp_cnt)
        corr = int(row.correct_cnt or 0)
        acc = round((corr / resp) * 100.0, 1) if resp else 0.0
        question_wise.append(
            QuestionWiseAnalyticsItem(
                question_id=row.id,
                quiz_id=row.quiz_id,
                quiz_title=row.quiz_title,
                statement=row.statement,
                question_type=row.question_type,
                source=row.source,
                max_marks=float(row.marks),
                total_responses=resp,
                correct_responses=corr,
                accuracy_pct=acc,
                average_marks_awarded=round(float(row.avg_marks or 0), 2),
            )
        )

    # 5. Suspicious Activity Breakdown by Event Type
    ev_type_stmt = (
        select(SecurityEvent.event_type, func.count(SecurityEvent.id).label("cnt"))
        .group_by(SecurityEvent.event_type)
        .order_by(func.count(SecurityEvent.id).desc())
    )
    if quiz_id is not None:
        ev_type_stmt = ev_type_stmt.where(SecurityEvent.quiz_id == quiz_id)

    suspicious_by_type = [
        EventTypeStatItem(
            event_type=ev_type,
            label=ev_type.replace("_", " ").title(),
            count=int(cnt),
        )
        for ev_type, cnt in db.execute(ev_type_stmt).all()
    ]

    pass_fail_chart = [
        {"name": "Passed", "value": passed_total, "color": "#059669"},
        {"name": "Failed", "value": failed_total, "color": "#E11D48"},
    ]

    return AdminAnalyticsResponse(
        selected_quiz_id=quiz_id,
        kpis=kpis,
        quiz_options=quiz_options,
        quiz_wise=quiz_wise,
        student_wise=student_wise,
        question_wise=question_wise,
        suspicious_by_type=suspicious_by_type,
        pass_fail_chart=pass_fail_chart,
    )
