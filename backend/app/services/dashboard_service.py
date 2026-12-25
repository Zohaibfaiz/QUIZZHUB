from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    AttemptStatus,
    Question,
    Quiz,
    QuizAttempt,
    QuizResult,
    QuizStatus,
    ReapprovalRequest,
    ReapprovalStatus,
    SecurityEvent,
    StudentProfile,
    User,
    UserRole,
    Warning,
)
from app.schemas.admin import (
    ActiveExamItem,
    AdminDashboardResponse,
    DashboardStats,
    PendingReapprovalItem,
    QuizPerformancePoint,
    RecentActivityItem,
    RecentQuizItem,
    StudentPerformanceItem,
    SuspiciousAlertItem,
)


def get_admin_dashboard(db: Session) -> AdminDashboardResponse:
    """Aggregate real-time KPI statistics, live alerts, and charts from PostgreSQL."""
    total_students = (
        db.scalar(select(func.count(User.id)).where(User.role == UserRole.STUDENT.value)) or 0
    )
    active_students = (
        db.scalar(
            select(func.count(User.id)).where(
                User.role == UserRole.STUDENT.value, User.is_active.is_(True)
            )
        )
        or 0
    )
    total_quizzes = db.scalar(select(func.count(Quiz.id))) or 0
    published_quizzes = (
        db.scalar(
            select(func.count(Quiz.id)).where(
                Quiz.status.in_(
                    [QuizStatus.PUBLISHED.value, QuizStatus.ACTIVE.value, QuizStatus.SCHEDULED.value]
                )
            )
        )
        or 0
    )
    draft_quizzes = (
        db.scalar(select(func.count(Quiz.id)).where(Quiz.status == QuizStatus.DRAFT.value)) or 0
    )

    active_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.status == AttemptStatus.IN_PROGRESS.value
            )
        )
        or 0
    )
    completed_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.status == AttemptStatus.SUBMITTED.value
            )
        )
        or 0
    )
    suspended_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.status.in_(
                    [AttemptStatus.SUSPENDED.value, AttemptStatus.APPROVED_TO_RESUME.value]
                )
            )
        )
        or 0
    )
    disqualified_attempts = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.status == AttemptStatus.DISQUALIFIED.value
            )
        )
        or 0
    )
    pending_reapprovals_count = (
        db.scalar(
            select(func.count(ReapprovalRequest.id)).where(
                ReapprovalRequest.status == ReapprovalStatus.PENDING.value
            )
        )
        or 0
    )

    stats = DashboardStats(
        total_students=total_students,
        active_students=active_students,
        total_quizzes=total_quizzes,
        published_quizzes=published_quizzes,
        draft_quizzes=draft_quizzes,
        active_attempts=active_attempts,
        completed_attempts=completed_attempts,
        suspended_attempts=suspended_attempts,
        pending_reapprovals=pending_reapprovals_count,
    )

    # Recent quizzes (up to 6)
    recent_quiz_rows = db.execute(
        select(Quiz, func.count(Question.id).label("q_count"))
        .outerjoin(Question, Question.quiz_id == Quiz.id)
        .group_by(Quiz.id)
        .order_by(Quiz.created_at.desc())
        .limit(6)
    ).all()
    recent_quizzes = [
        RecentQuizItem(
            id=q.id,
            title=q.title,
            subject=q.subject,
            status=q.status,
            duration_minutes=q.duration_minutes,
            total_marks=q.total_marks,
            questions_count=int(q_count),
            created_at=q.created_at,
        )
        for q, q_count in recent_quiz_rows
    ]

    # Recent student activity (attempts prioritized, fallback to recent student logins)
    recent_attempts = (
        db.scalars(
            select(QuizAttempt)
            .options(
                joinedload(QuizAttempt.student).joinedload(User.student_profile),
                joinedload(QuizAttempt.quiz),
            )
            .order_by(QuizAttempt.updated_at.desc())
            .limit(6)
        )
        .unique()
        .all()
    )
    recent_activity: list[RecentActivityItem] = [
        RecentActivityItem(
            id=a.id,
            student_name=a.student.full_name if a.student else "Unknown",
            registration_number=(
                a.student.student_profile.registration_number
                if a.student and a.student.student_profile
                else None
            ),
            action=f"Attempt #{a.attempt_number} ({a.status.replace('_', ' ')})",
            target_title=a.quiz.title if a.quiz else f"Quiz #{a.quiz_id}",
            status=a.status,
            timestamp=a.updated_at,
        )
        for a in recent_attempts
    ]

    if not recent_activity:
        recent_students = (
            db.scalars(
                select(User)
                .options(joinedload(User.student_profile))
                .where(User.role == UserRole.STUDENT.value)
                .order_by(func.coalesce(User.last_login_at, User.created_at).desc())
                .limit(5)
            )
            .unique()
            .all()
        )
        recent_activity = [
            RecentActivityItem(
                id=u.id,
                student_name=u.full_name,
                registration_number=(
                    u.student_profile.registration_number if u.student_profile else None
                ),
                action="Signed into portal" if u.last_login_at else "Account provisioned",
                target_title=u.student_profile.department or "Student Directory"
                if u.student_profile
                else "Student Directory",
                status="active" if u.is_active else "inactive",
                timestamp=u.last_login_at or u.created_at,
            )
            for u in recent_students
        ]

    # Active examinations
    active_exam_rows = db.execute(
        select(
            Quiz.id,
            Quiz.title,
            Quiz.subject,
            Quiz.end_time,
            func.sum(
                case((QuizAttempt.status == AttemptStatus.IN_PROGRESS.value, 1), else_=0)
            ).label("active_cnt"),
            func.sum(
                case(
                    (
                        QuizAttempt.status.in_(
                            [AttemptStatus.SUSPENDED.value, AttemptStatus.APPROVED_TO_RESUME.value]
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("suspended_cnt"),
        )
        .outerjoin(QuizAttempt, QuizAttempt.quiz_id == Quiz.id)
        .where(Quiz.status.in_([QuizStatus.ACTIVE.value, QuizStatus.PUBLISHED.value]))
        .group_by(Quiz.id)
        .order_by(Quiz.created_at.desc())
        .limit(5)
    ).all()
    active_examinations = [
        ActiveExamItem(
            quiz_id=row.id,
            title=row.title,
            subject=row.subject,
            active_students=int(row.active_cnt or 0),
            suspended_students=int(row.suspended_cnt or 0),
            end_time=row.end_time,
        )
        for row in active_exam_rows
    ]

    # Recent suspicious activity alerts
    alert_rows = db.execute(
        select(SecurityEvent, User.full_name, Quiz.title)
        .join(User, User.id == SecurityEvent.student_id)
        .join(Quiz, Quiz.id == SecurityEvent.quiz_id)
        .order_by(SecurityEvent.created_at.desc())
        .limit(6)
    ).all()
    suspicious_alerts = [
        SuspiciousAlertItem(
            id=ev.id,
            attempt_id=ev.attempt_id,
            student_name=student_name,
            quiz_title=quiz_title,
            event_type=ev.event_type,
            details=ev.details,
            created_at=ev.created_at,
        )
        for ev, student_name, quiz_title in alert_rows
    ]

    # Pending reapproval requests
    reapproval_rows = db.execute(
        select(ReapprovalRequest, User.full_name, Quiz.title)
        .join(User, User.id == ReapprovalRequest.student_id)
        .join(QuizAttempt, QuizAttempt.id == ReapprovalRequest.attempt_id)
        .join(Quiz, Quiz.id == QuizAttempt.quiz_id)
        .where(ReapprovalRequest.status == ReapprovalStatus.PENDING.value)
        .order_by(ReapprovalRequest.created_at.asc())
        .limit(6)
    ).all()
    pending_reapprovals = [
        PendingReapprovalItem(
            id=req.id,
            attempt_id=req.attempt_id,
            student_name=student_name,
            quiz_title=quiz_title,
            suspension_reason=req.suspension_reason_snapshot,
            student_explanation=req.student_explanation,
            created_at=req.created_at,
        )
        for req, student_name, quiz_title in reapproval_rows
    ]

    # Quiz performance chart (Recharts BarChart)
    perf_rows = db.execute(
        select(
            Quiz.title,
            func.avg(QuizResult.percentage).label("avg_pct"),
            func.avg(case((QuizResult.is_passed.is_(True), 100.0), else_=0.0)).label("pass_rate"),
            func.count(QuizResult.id).label("attempts"),
        )
        .join(QuizResult, QuizResult.quiz_id == Quiz.id)
        .group_by(Quiz.id)
        .order_by(func.count(QuizResult.id).desc())
        .limit(6)
    ).all()
    quiz_performance_chart = [
        QuizPerformancePoint(
            quiz_title=row.title[:22] + ("..." if len(row.title) > 22 else ""),
            average_percentage=round(float(row.avg_pct or 0), 1),
            pass_rate=round(float(row.pass_rate or 0), 1),
            attempts=int(row.attempts),
        )
        for row in perf_rows
    ]

    # Student performance overview
    stu_perf_rows = db.execute(
        select(
            User.id,
            User.full_name,
            StudentProfile.registration_number,
            func.count(QuizResult.id).label("completed"),
            func.avg(QuizResult.percentage).label("avg_pct"),
        )
        .join(StudentProfile, StudentProfile.user_id == User.id)
        .outerjoin(QuizResult, QuizResult.student_id == User.id)
        .where(User.role == UserRole.STUDENT.value)
        .group_by(User.id, StudentProfile.registration_number)
        .order_by(func.coalesce(func.avg(QuizResult.percentage), -1).desc(), User.created_at.desc())
        .limit(6)
    ).all()

    stu_ids = [r.id for r in stu_perf_rows]
    warn_counts: dict[int, int] = {}
    if stu_ids:
        for sid, cnt in db.execute(
            select(Warning.student_id, func.count(Warning.id))
            .where(Warning.student_id.in_(stu_ids))
            .group_by(Warning.student_id)
        ):
            warn_counts[sid] = int(cnt)

    student_performance_overview = [
        StudentPerformanceItem(
            student_id=row.id,
            full_name=row.full_name,
            registration_number=row.registration_number,
            completed_quizzes=int(row.completed or 0),
            average_percentage=round(float(row.avg_pct or 0), 1),
            warnings_count=warn_counts.get(row.id, 0),
        )
        for row in stu_perf_rows
    ]

    attempt_status_breakdown = [
        {"name": "Active", "value": active_attempts, "color": "#0F766E"},
        {"name": "Completed", "value": completed_attempts, "color": "#10B981"},
        {"name": "Suspended", "value": suspended_attempts, "color": "#D97706"},
        {"name": "Disqualified", "value": disqualified_attempts, "color": "#E11D48"},
    ]

    return AdminDashboardResponse(
        stats=stats,
        recent_quizzes=recent_quizzes,
        recent_activity=recent_activity,
        active_examinations=active_examinations,
        suspicious_alerts=suspicious_alerts,
        pending_reapprovals=pending_reapprovals,
        quiz_performance_chart=quiz_performance_chart,
        student_performance_overview=student_performance_overview,
        attempt_status_breakdown=attempt_status_breakdown,
    )
