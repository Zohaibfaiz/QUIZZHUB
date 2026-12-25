from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import AttemptStatus, QuizAttempt, QuizResult, StudentProfile, User, UserRole
from app.services.scheduler_service import auto_submit_expired_attempts
from app.utils.security import hash_password


@pytest.fixture()
def exam_flow_env():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    db: Session = TestingSessionLocal()
    admin = User(
        email="admin@quizzhub.edu",
        password_hash=hash_password("Admin@1234"),
        full_name="Eval Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    student = User(
        email="student@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Eval Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, student])
    db.flush()
    db.add(StudentProfile(user_id=student.id, registration_number="QH-EVAL-001"))
    db.commit()
    student_id = student.id
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            admin_tok = client.post(
                "/api/v1/auth/login",
                json={"email": "admin@quizzhub.edu", "password": "Admin@1234"},
            ).json()["access_token"]
            stu_tok = client.post(
                "/api/v1/auth/login",
                json={"email": "student@quizzhub.edu", "password": "Student@1234"},
            ).json()["access_token"]
            yield (
                client,
                {"Authorization": f"Bearer {admin_tok}"},
                {"Authorization": f"Bearer {stu_tok}"},
                TestingSessionLocal,
                student_id,
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _setup_3q_quiz(client, admin_headers, student_id, *, result_visible=False, max_attempts=2):
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Evaluation Integrity Quiz",
            "subject": "Computer Science",
            "duration_minutes": 10,
            "passing_marks": 5,
            "max_attempts": max_attempts,
            "negative_marking": True,
            "negative_mark_value": 0.5,
            "result_visible": result_visible,
            "allow_back_navigation": True,
        },
    ).json()["id"]

    q1 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Q1: 2 + 2 = ?",
            "marks": 4,
            "options": [
                {"option_text": "4", "is_correct": True},
                {"option_text": "5", "is_correct": False},
            ],
        },
    ).json()

    q2 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "multi_select",
            "statement": "Q2: Select primes",
            "marks": 4,
            "options": [
                {"option_text": "2", "is_correct": True},
                {"option_text": "3", "is_correct": True},
                {"option_text": "4", "is_correct": False},
            ],
        },
    ).json()

    q3 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "true_false",
            "statement": "Q3: Python is compiled only.",
            "marks": 2,
            "options": [
                {"option_text": "True", "is_correct": False},
                {"option_text": "False", "is_correct": True},
            ],
        },
    ).json()

    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": False, "student_ids": [student_id]},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json={})
    return quiz_id, q1, q2, q3


def test_autosave_refresh_recovery_negative_marking_and_duplicate_submit(exam_flow_env):
    client, admin_headers, stu_headers, SessionFactory, student_id = exam_flow_env
    quiz_id, q1, q2, _ = _setup_3q_quiz(client, admin_headers, student_id, result_visible=False)

    start = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()
    attempt_id = start["attempt_id"]

    q1_right = next(o["id"] for o in q1["options"] if o["is_correct"])
    q1_wrong = next(o["id"] for o in q1["options"] if not o["is_correct"])
    q2_wrong = next(o["id"] for o in q2["options"] if not o["is_correct"])

    # Invalid option ID rejected (400)
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [999999]},
        ).status_code
        == 400
    )

    # Selecting 2 options for an MCQ rejected (400)
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [q1_right, q1_wrong]},
        ).status_code
        == 400
    )

    # Auto-save Q1 wrong first, then change to Q1 right (upsert), move to Q2 and save wrong
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [q1_wrong], "current_question_index": 0},
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [q1_right], "current_question_index": 0},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/student/attempts/{attempt_id}/position",
            headers=stu_headers,
            json={"current_question_index": 1},
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q2["id"], "selected_option_ids": [q2_wrong], "current_question_index": 1},
        ).status_code
        == 200
    )

    # Simulate 90 seconds passing + browser page refresh -> timer must NOT reset, progress intact!
    db = SessionFactory()
    att = db.get(QuizAttempt, attempt_id)
    att.last_resumed_at = datetime.now(timezone.utc) - timedelta(seconds=90)
    db.commit()
    db.close()

    refreshed = client.get(f"/api/v1/student/attempts/{attempt_id}", headers=stu_headers).json()
    assert refreshed["current_question_index"] == 1
    assert refreshed["saved_answers"][str(q1["id"])] == [q1_right]
    assert refreshed["saved_answers"][str(q2["id"])] == [q2_wrong]
    assert refreshed["remaining_seconds"] <= 511  # 600 - 90

    # Submit manually: Q1 right (+4), Q2 wrong (-0.5), Q3 unanswered (0) => 3.50 / 10.00 (35.00%, Fail)
    submit_res = client.post(f"/api/v1/student/attempts/{attempt_id}/submit", headers=stu_headers)
    assert submit_res.status_code == 200
    receipt = submit_res.json()
    assert receipt["status"] == "submitted"
    assert receipt["result_visible"] is False
    assert receipt["result"] is None  # Hidden because result_visible=False

    # Duplicate submission blocked (409) & answer save after submit blocked (409)
    assert (
        client.post(f"/api/v1/student/attempts/{attempt_id}/submit", headers=stu_headers).status_code
        == 409
    )
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [q1_right]},
        ).status_code
        == 409
    )

    # Admin enables result_visible -> Student dashboard now reveals accurate evaluated score
    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}",
        headers=admin_headers,
        json={"result_visible": True},
    )
    dash = client.get("/api/v1/student/dashboard", headers=stu_headers).json()
    hist = dash["quiz_history"][0]
    assert hist["result_visible"] is True
    assert float(hist["obtained_marks"]) == 3.5
    assert float(hist["total_marks"]) == 10.0
    assert float(hist["percentage"]) == 35.0
    assert hist["is_passed"] is False


def test_backend_timer_expiry_and_scheduler_auto_submit(exam_flow_env):
    client, admin_headers, stu_headers, SessionFactory, student_id = exam_flow_env
    quiz_id, q1, _, _ = _setup_3q_quiz(client, admin_headers, student_id, result_visible=True, max_attempts=2)

    # Attempt 1: expires via /timer heartbeat
    att1_id = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()["attempt_id"]
    q1_right = next(o["id"] for o in q1["options"] if o["is_correct"])
    client.put(
        f"/api/v1/student/attempts/{att1_id}/answers",
        headers=stu_headers,
        json={"question_id": q1["id"], "selected_option_ids": [q1_right]},
    )

    db = SessionFactory()
    att1 = db.get(QuizAttempt, att1_id)
    att1.last_resumed_at = datetime.now(timezone.utc) - timedelta(minutes=15)
    db.commit()
    db.close()

    timer_res = client.get(f"/api/v1/student/attempts/{att1_id}/timer", headers=stu_headers).json()
    assert timer_res["status"] == AttemptStatus.SUBMITTED.value
    assert timer_res["auto_submitted"] is True
    assert timer_res["remaining_seconds"] == 0

    # Attempt 2: expires via APScheduler background sweep (student closed browser)
    att2_id = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()["attempt_id"]
    db = SessionFactory()
    att2 = db.get(QuizAttempt, att2_id)
    att2.last_resumed_at = datetime.now(timezone.utc) - timedelta(minutes=20)
    db.commit()

    swept = auto_submit_expired_attempts(db)
    assert swept == 1
    refreshed_att2 = db.get(QuizAttempt, att2_id)
    assert refreshed_att2.status == AttemptStatus.SUBMITTED.value
    assert refreshed_att2.auto_submitted is True
    res2 = db.scalar(select(QuizResult).where(QuizResult.attempt_id == att2_id))
    assert res2 is not None
    db.close()
