from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    AttemptStatus,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizResult,
    StudentProfile,
    User,
    UserRole,
    Warning,
)
from app.schemas.admin import (
    DeleteResponse,
    StudentCreateRequest,
    StudentDetailResponse,
    StudentFilterStatus,
    StudentItem,
    StudentListResponse,
    StudentQuizHistoryItem,
    StudentUpdateRequest,
)
from app.utils.security import hash_password


def _build_student_item(
    user: User,
    attempts_count: int = 0,
    warnings_count: int = 0,
) -> StudentItem:
    profile = user.student_profile
    return StudentItem(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        registration_number=profile.registration_number if profile else "N/A",
        department=profile.department if profile else None,
        batch=profile.batch if profile else None,
        phone=profile.phone if profile else None,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        attempts_count=attempts_count,
        warnings_count=warnings_count,
    )


def list_students(
    db: Session,
    *,
    search: str | None = None,
    status_filter: StudentFilterStatus = "all",
    department: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> StudentListResponse:
    base_query = (
        select(User)
        .join(StudentProfile, StudentProfile.user_id == User.id)
        .options(joinedload(User.student_profile))
        .where(User.role == UserRole.STUDENT.value)
    )

    # Aggregate active/inactive counts across all students (unfiltered summary)
    active_count = (
        db.scalar(
            select(func.count(User.id)).where(
                User.role == UserRole.STUDENT.value, User.is_active.is_(True)
            )
        )
        or 0
    )
    inactive_count = (
        db.scalar(
            select(func.count(User.id)).where(
                User.role == UserRole.STUDENT.value, User.is_active.is_(False)
            )
        )
        or 0
    )

    if status_filter == "active":
        base_query = base_query.where(User.is_active.is_(True))
    elif status_filter == "inactive":
        base_query = base_query.where(User.is_active.is_(False))

    if department and department.strip():
        base_query = base_query.where(
            func.lower(StudentProfile.department) == department.strip().lower()
        )

    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        base_query = base_query.where(
            or_(
                func.lower(User.full_name).like(pattern),
                func.lower(User.email).like(pattern),
                func.lower(StudentProfile.registration_number).like(pattern),
                func.lower(func.coalesce(StudentProfile.department, "")).like(pattern),
            )
        )

    total = db.scalar(select(func.count()).select_from(base_query.subquery())) or 0

    offset = (page - 1) * page_size
    users = (
        db.scalars(base_query.order_by(User.created_at.desc()).offset(offset).limit(page_size))
        .unique()
        .all()
    )

    user_ids = [u.id for u in users]
    attempts_map: dict[int, int] = {}
    warnings_map: dict[int, int] = {}
    if user_ids:
        for uid, cnt in db.execute(
            select(QuizAttempt.student_id, func.count(QuizAttempt.id))
            .where(QuizAttempt.student_id.in_(user_ids))
            .group_by(QuizAttempt.student_id)
        ):
            attempts_map[uid] = int(cnt)
        for uid, cnt in db.execute(
            select(Warning.student_id, func.count(Warning.id))
            .where(Warning.student_id.in_(user_ids))
            .group_by(Warning.student_id)
        ):
            warnings_map[uid] = int(cnt)

    items = [
        _build_student_item(
            u,
            attempts_count=attempts_map.get(u.id, 0),
            warnings_count=warnings_map.get(u.id, 0),
        )
        for u in users
    ]

    return StudentListResponse(
        items=items,
        total=total,
        active_count=active_count,
        inactive_count=inactive_count,
        page=page,
        page_size=page_size,
    )


def create_student(db: Session, payload: StudentCreateRequest) -> StudentItem:
    normalized_email = payload.email.strip().lower()
    normalized_reg = payload.registration_number.strip().upper()

    if db.scalar(select(User.id).where(func.lower(User.email) == normalized_email)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user account with this email address already exists.",
        )

    if db.scalar(
        select(StudentProfile.id).where(func.upper(StudentProfile.registration_number) == normalized_reg)
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A student with this registration number already exists.",
        )

    try:
        user = User(
            email=normalized_email,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name.strip(),
            role=UserRole.STUDENT.value,
            is_active=payload.is_active,
        )
        db.add(user)
        db.flush()

        profile = StudentProfile(
            user_id=user.id,
            registration_number=normalized_reg,
            department=payload.department.strip() if payload.department else None,
            batch=payload.batch.strip() if payload.batch else None,
            phone=payload.phone.strip() if payload.phone else None,
        )
        db.add(profile)
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise

    loaded = db.scalar(
        select(User).options(joinedload(User.student_profile)).where(User.id == user.id)
    )
    return _build_student_item(loaded)


def _get_student_or_404(db: Session, student_id: int) -> User:
    student = db.scalar(
        select(User)
        .options(joinedload(User.student_profile))
        .where(User.id == student_id, User.role == UserRole.STUDENT.value)
    )
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student account not found.",
        )
    return student


def get_student_detail(db: Session, student_id: int) -> StudentDetailResponse:
    student = _get_student_or_404(db, student_id)

    attempts = (
        db.scalars(
            select(QuizAttempt)
            .options(joinedload(QuizAttempt.quiz), joinedload(QuizAttempt.result))
            .where(QuizAttempt.student_id == student.id)
            .order_by(QuizAttempt.started_at.desc())
        )
        .unique()
        .all()
    )

    warnings_count = (
        db.scalar(select(func.count(Warning.id)).where(Warning.student_id == student.id)) or 0
    )

    explicit_assigned = (
        db.scalar(select(func.count(QuizAssignment.id)).where(QuizAssignment.student_id == student.id))
        or 0
    )
    global_assigned = (
        db.scalar(
            select(func.count(Quiz.id)).where(
                Quiz.assign_to_all.is_(True), Quiz.status != "draft"
            )
        )
        or 0
    )

    completed_attempts = [a for a in attempts if a.status == AttemptStatus.SUBMITTED.value]
    percentages = [float(a.result.percentage) for a in completed_attempts if a.result is not None]
    avg_pct = round(sum(percentages) / len(percentages), 2) if percentages else None

    history_items = [
        StudentQuizHistoryItem(
            attempt_id=a.id,
            quiz_id=a.quiz_id,
            quiz_title=a.quiz.title if a.quiz else f"Quiz #{a.quiz_id}",
            subject=a.quiz.subject if a.quiz else "General",
            attempt_number=a.attempt_number,
            status=a.status,
            started_at=a.started_at,
            submitted_at=a.submitted_at,
            obtained_marks=a.result.obtained_marks if a.result else None,
            total_marks=a.result.total_marks if a.result else None,
            percentage=a.result.percentage if a.result else None,
            is_passed=a.result.is_passed if a.result else None,
            suspicious_event_count=a.suspicious_event_count,
        )
        for a in attempts
    ]

    return StudentDetailResponse(
        student=_build_student_item(
            student,
            attempts_count=len(attempts),
            warnings_count=warnings_count,
        ),
        assigned_quizzes_count=explicit_assigned + global_assigned,
        completed_attempts_count=len(completed_attempts),
        average_percentage=avg_pct,
        quiz_history=history_items,
    )


def update_student(db: Session, student_id: int, payload: StudentUpdateRequest) -> StudentItem:
    student = _get_student_or_404(db, student_id)
    profile = student.student_profile

    if payload.email is not None:
        normalized_email = payload.email.strip().lower()
        conflict = db.scalar(
            select(User.id).where(
                func.lower(User.email) == normalized_email, User.id != student.id
            )
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account is already using this email address.",
            )
        student.email = normalized_email

    if payload.registration_number is not None and profile is not None:
        normalized_reg = payload.registration_number.strip().upper()
        conflict_reg = db.scalar(
            select(StudentProfile.id).where(
                func.upper(StudentProfile.registration_number) == normalized_reg,
                StudentProfile.user_id != student.id,
            )
        )
        if conflict_reg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another student is already using this registration number.",
            )
        profile.registration_number = normalized_reg

    if payload.full_name is not None:
        student.full_name = payload.full_name.strip()
    if payload.password is not None:
        student.password_hash = hash_password(payload.password)
    if payload.is_active is not None:
        student.is_active = payload.is_active

    if profile is not None:
        if payload.department is not None:
            profile.department = payload.department.strip() or None
        if payload.batch is not None:
            profile.batch = payload.batch.strip() or None
        if payload.phone is not None:
            profile.phone = payload.phone.strip() or None

    db.commit()
    db.refresh(student)

    attempts_count = (
        db.scalar(select(func.count(QuizAttempt.id)).where(QuizAttempt.student_id == student.id)) or 0
    )
    warnings_count = (
        db.scalar(select(func.count(Warning.id)).where(Warning.student_id == student.id)) or 0
    )
    return _build_student_item(
        student, attempts_count=attempts_count, warnings_count=warnings_count
    )


def set_student_status(db: Session, student_id: int, is_active: bool) -> StudentItem:
    student = _get_student_or_404(db, student_id)
    student.is_active = is_active
    db.commit()
    db.refresh(student)

    attempts_count = (
        db.scalar(select(func.count(QuizAttempt.id)).where(QuizAttempt.student_id == student.id)) or 0
    )
    warnings_count = (
        db.scalar(select(func.count(Warning.id)).where(Warning.student_id == student.id)) or 0
    )
    return _build_student_item(
        student, attempts_count=attempts_count, warnings_count=warnings_count
    )


def delete_student(db: Session, student_id: int) -> DeleteResponse:
    student = _get_student_or_404(db, student_id)
    name = student.full_name
    db.delete(student)
    db.commit()
    return DeleteResponse(message=f"Student account '{name}' deleted successfully.", deleted_id=student_id)
