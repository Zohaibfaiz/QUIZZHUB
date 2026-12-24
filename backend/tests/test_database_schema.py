from decimal import Decimal

import pytest
from sqlalchemy import create_engine, event, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.database import Base
from app.models import (
    AttemptStatus,
    Notification,
    NotificationType,
    Question,
    QuestionOption,
    QuestionSource,
    QuestionType,
    Quiz,
    QuizAssignment,
    QuizAttempt,
    QuizResult,
    QuizStatus,
    ReapprovalRequest,
    ReapprovalStatus,
    SecurityEvent,
    SecurityEventType,
    StudentAnswer,
    StudentProfile,
    User,
    UserRole,
    Warning,
    WarningSeverity,
)
from app.utils.security import hash_password, verify_password
from app.utils.seed import seed_database

EXPECTED_TABLES = {
    "users",
    "student_profiles",
    "quizzes",
    "questions",
    "question_options",
    "quiz_assignments",
    "quiz_attempts",
    "student_answers",
    "security_events",
    "reapproval_requests",
    "warnings",
    "quiz_results",
    "notifications",
}


@pytest.fixture()
def db_session() -> Session:
    engine = create_engine("sqlite:///:memory:", future=True)

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def test_all_13_tables_registered(db_session: Session):
    inspector = inspect(db_session.bind)
    actual_tables = set(inspector.get_table_names())
    assert EXPECTED_TABLES == actual_tables
    assert len(actual_tables) == 13


def test_password_hashing_and_verification():
    hashed = hash_password("SecureExam#2026")
    assert hashed != "SecureExam#2026"
    assert verify_password("SecureExam#2026", hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_seed_database_is_idempotent(db_session: Session):
    first_run = seed_database(db_session)
    assert first_run["admins_created"] == 1
    assert first_run["students_created"] == 2

    second_run = seed_database(db_session)
    assert second_run["admins_created"] == 0
    assert second_run["students_created"] == 0

    users = db_session.scalars(select(User)).all()
    profiles = db_session.scalars(select(StudentProfile)).all()
    assert len(users) == 3
    assert len(profiles) == 2


def test_full_relational_exam_lifecycle_and_constraints(db_session: Session):
    admin = User(
        email="admin.test@quizzhub.edu",
        password_hash=hash_password("Admin@1234"),
        full_name="Test Admin",
        role=UserRole.ADMIN.value,
    )
    student = User(
        email="student.test@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Test Student",
        role=UserRole.STUDENT.value,
    )
    db_session.add_all([admin, student])
    db_session.flush()

    profile = StudentProfile(
        user_id=student.id,
        registration_number="TEST-2026-100",
        department="Computer Science",
    )
    quiz = Quiz(
        created_by_admin_id=admin.id,
        title="Data Structures Midterm",
        subject="Computer Science",
        total_marks=Decimal("10.00"),
        passing_marks=Decimal("5.00"),
        duration_minutes=45,
        status=QuizStatus.ACTIVE.value,
    )
    db_session.add_all([profile, quiz])
    db_session.flush()

    question = Question(
        quiz_id=quiz.id,
        question_type=QuestionType.MCQ.value,
        statement="What is the average lookup time of a hash table?",
        marks=Decimal("10.00"),
        order_index=0,
        source=QuestionSource.MANUAL.value,
    )
    db_session.add(question)
    db_session.flush()

    opt_a = QuestionOption(question_id=question.id, option_text="O(1)", is_correct=True, order_index=0)
    opt_b = QuestionOption(question_id=question.id, option_text="O(n^2)", is_correct=False, order_index=1)
    assignment = QuizAssignment(quiz_id=quiz.id, student_id=student.id, assigned_by_admin_id=admin.id)
    db_session.add_all([opt_a, opt_b, assignment])
    db_session.flush()

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        student_id=student.id,
        attempt_number=1,
        status=AttemptStatus.SUSPENDED.value,
        remaining_seconds=1840,
        current_question_index=0,
        question_order=[question.id],
        option_order_map={str(question.id): [opt_b.id, opt_a.id]},
        suspension_reason="Reached configured tab-switch threshold",
    )
    db_session.add(attempt)
    db_session.flush()

    answer = StudentAnswer(
        attempt_id=attempt.id,
        question_id=question.id,
        selected_option_ids=[opt_a.id],
        is_correct=True,
        marks_awarded=Decimal("10.00"),
    )
    sec_event = SecurityEvent(
        attempt_id=attempt.id,
        student_id=student.id,
        quiz_id=quiz.id,
        event_type=SecurityEventType.TAB_SWITCH.value,
        details="Browser visibility changed to hidden",
    )
    reapproval = ReapprovalRequest(
        attempt_id=attempt.id,
        student_id=student.id,
        suspension_reason_snapshot=attempt.suspension_reason,
        student_explanation="Accidental Alt+Tab notification popup",
        status=ReapprovalStatus.PENDING.value,
    )
    warning = Warning(
        student_id=student.id,
        quiz_id=quiz.id,
        attempt_id=attempt.id,
        issued_by_admin_id=admin.id,
        severity=WarningSeverity.MEDIUM.value,
        message="Please remain on the quiz window.",
    )
    result = QuizResult(
        attempt_id=attempt.id,
        quiz_id=quiz.id,
        student_id=student.id,
        total_questions=1,
        attempted_questions=1,
        unanswered_questions=0,
        correct_answers=1,
        incorrect_answers=0,
        obtained_marks=Decimal("10.00"),
        total_marks=Decimal("10.00"),
        percentage=Decimal("100.00"),
        is_passed=True,
    )
    notification = Notification(
        user_id=student.id,
        title="Warning Issued",
        message="Please avoid switching tabs during an exam.",
        notification_type=NotificationType.WARNING.value,
    )
    db_session.add_all([answer, sec_event, reapproval, warning, result, notification])
    db_session.commit()

    # Verify duplicate answer for same (attempt_id, question_id) violates unique constraint
    duplicate_answer = StudentAnswer(
        attempt_id=attempt.id,
        question_id=question.id,
        selected_option_ids=[opt_b.id],
    )
    db_session.add(duplicate_answer)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
