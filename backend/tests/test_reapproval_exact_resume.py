from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import (
    AttemptStatus,
    QuizAttempt,
    ReapprovalStatus,
    SecurityEvent,
    StudentProfile,
    User,
    UserRole,
    Warning,
)
from app.utils.security import hash_password


@pytest.fixture()
def resume_env():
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
        full_name="Reapproval Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    student = User(
        email="student@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Resume Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, student])
    db.flush()
    db.add(StudentProfile(user_id=student.id, registration_number="QH-RES-001"))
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


def _create_3q_suspendable_quiz(client, admin_headers, student_id):
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Exact Resume Integrity Exam",
            "subject": "Distributed Systems",
            "duration_minutes": 30,
            "passing_marks": 6,
            "max_attempts": 2,
            "result_visible": True,
            "warning_threshold": 1,
            "suspension_threshold": 2,
        },
    ).json()["id"]

    questions = []
    for idx in range(1, 4):
        q = client.post(
            f"/api/v1/admin/quizzes/{quiz_id}/questions",
            headers=admin_headers,
            json={
                "question_type": "mcq",
                "statement": f"Distributed Systems Question #{idx}",
                "marks": 3,
                "options": [
                    {"option_text": f"Correct {idx}", "is_correct": True},
                    {"option_text": f"Wrong {idx}", "is_correct": False},
                ],
            },
        ).json()
        questions.append(q)

    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": False, "student_ids": [student_id]},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json={})
    return quiz_id, questions


def test_exact_point_resume_preserves_attempt_answers_position_time_and_history(resume_env):
    client, admin_headers, stu_headers, SessionFactory, student_id = resume_env
    quiz_id, [q1, q2, q3] = _create_3q_suspendable_quiz(client, admin_headers, student_id)

    # 1. Start attempt & answer Q1 and Q2, then navigate to Q3 (index 2)
    start_session = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()
    attempt_id = start_session["attempt_id"]
    initial_q_order = [q["id"] for q in start_session["questions"]]

    q1_opt = next(o["id"] for o in q1["options"] if o["is_correct"])
    q2_opt = next(o["id"] for o in q2["options"] if o["is_correct"])
    q3_opt = next(o["id"] for o in q3["options"] if o["is_correct"])

    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q1["id"], "selected_option_ids": [q1_opt], "current_question_index": 0},
    )
    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q2["id"], "selected_option_ids": [q2_opt], "current_question_index": 1},
    )
    client.patch(
        f"/api/v1/student/attempts/{attempt_id}/position",
        headers=stu_headers,
        json={"current_question_index": 2},
    )

    # 2. Simulate 240 seconds elapsed (remaining should freeze near 1560s), trigger 2 events -> SUSPENDED
    db = SessionFactory()
    att = db.get(QuizAttempt, attempt_id)
    att.last_resumed_at = datetime.now(timezone.utc) - timedelta(seconds=240)
    db.commit()
    db.close()

    client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "tab_switch", "details": "First switch"},
    )
    e2 = client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "fullscreen_exit", "details": "Exited fullscreen"},
    ).json()
    assert e2["suspended"] is True
    frozen_seconds = e2["remaining_seconds"]
    assert 1555 <= frozen_seconds <= 1561

    # 3. Student submits reapproval request (duplicate pending blocked with 409)
    req_res = client.post(
        f"/api/v1/student/attempts/{attempt_id}/reapproval-request",
        headers=stu_headers,
        json={"student_explanation": "Accidental Windows notification stole focus."},
    )
    assert req_res.status_code == 200
    request_id = req_res.json()["id"]
    assert req_res.json()["status"] == ReapprovalStatus.PENDING.value

    assert (
        client.post(
            f"/api/v1/student/attempts/{attempt_id}/reapproval-request",
            headers=stu_headers,
            json={"student_explanation": "Duplicate"},
        ).status_code
        == 409
    )

    # Student cannot resume before admin approves (409)
    assert (
        client.post(f"/api/v1/student/attempts/{attempt_id}/resume", headers=stu_headers).status_code
        == 409
    )

    # 4. Admin inspects dossier and approves with warning
    dossier = client.get(f"/api/v1/admin/reapprovals/{request_id}", headers=admin_headers).json()
    assert dossier["request"]["current_question_index"] == 2
    assert dossier["request"]["answered_questions"] == 2
    assert len(dossier["attempt_detail"]["security_events"]) == 2

    approve_res = client.post(
        f"/api/v1/admin/reapprovals/{request_id}/approve",
        headers=admin_headers,
        json={
            "admin_response": "Approved once — continue carefully.",
            "issue_warning": True,
            "warning_severity": "medium",
            "warning_message": "Your quiz has been reapproved. Avoid further browser violations.",
        },
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == ReapprovalStatus.APPROVED.value
    assert approve_res.json()["attempt_status"] == AttemptStatus.APPROVED_TO_RESUME.value

    # 5. CRITICAL: Timer MUST stay paused while status == approved_to_resume (even if checked later)
    timer_before_resume = client.get(
        f"/api/v1/student/attempts/{attempt_id}/timer", headers=stu_headers
    ).json()
    assert timer_before_resume["status"] == AttemptStatus.APPROVED_TO_RESUME.value
    assert timer_before_resume["remaining_seconds"] == frozen_seconds

    # 6. Student clicks RESUME -> MUST restore exact Attempt ID, Q#3 (index 2), Q1+Q2 answers, time & order!
    resumed = client.post(f"/api/v1/student/attempts/{attempt_id}/resume", headers=stu_headers)
    assert resumed.status_code == 200
    resumed_body = resumed.json()
    assert resumed_body["attempt_id"] == attempt_id
    assert resumed_body["status"] == AttemptStatus.IN_PROGRESS.value
    assert resumed_body["current_question_index"] == 2
    assert resumed_body["saved_answers"][str(q1["id"])] == [q1_opt]
    assert resumed_body["saved_answers"][str(q2["id"])] == [q2_opt]
    assert abs(resumed_body["remaining_seconds"] - frozen_seconds) <= 2
    assert [q["id"] for q in resumed_body["questions"]] == initial_q_order

    # Previous security events & new admin warning both preserved in DB!
    db = SessionFactory()
    events_count = len(db.scalars(select(SecurityEvent).where(SecurityEvent.attempt_id == attempt_id)).all())
    admin_warns = db.scalars(
        select(Warning).where(Warning.attempt_id == attempt_id, Warning.is_system_generated.is_(False))
    ).all()
    assert events_count == 2
    assert len(admin_warns) == 1
    assert "reapproved" in admin_warns[0].message.lower()
    db.close()

    # 7. Student answers Q3 and submits -> 100% score proves pre-suspension & post-resume answers combined!
    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q3["id"], "selected_option_ids": [q3_opt], "current_question_index": 2},
    )
    submit = client.post(f"/api/v1/student/attempts/{attempt_id}/submit", headers=stu_headers).json()
    assert submit["status"] == AttemptStatus.SUBMITTED.value
    assert submit["result"]["correct_answers"] == 3
    assert float(submit["result"]["percentage"]) == 100.0
    assert submit["result"]["is_passed"] is True


def test_reapproval_rejection_keeps_logs_and_supports_disqualification(resume_env):
    client, admin_headers, stu_headers, _, student_id = resume_env
    quiz_id, [q1, _, _] = _create_3q_suspendable_quiz(client, admin_headers, student_id)

    attempt_id = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()["attempt_id"]
    q1_opt = q1["options"][0]["id"]
    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q1["id"], "selected_option_ids": [q1_opt]},
    )

    # Trigger 2 events -> suspended
    client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "tab_switch"},
    )
    client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "tab_switch"},
    )

    req_id = client.post(
        f"/api/v1/student/attempts/{attempt_id}/reapproval-request",
        headers=stu_headers,
        json={"student_explanation": "Please let me back in."},
    ).json()["id"]

    # Admin rejects and marks disqualified
    rej = client.post(
        f"/api/v1/admin/reapprovals/{req_id}/reject",
        headers=admin_headers,
        json={
            "admin_response": "Multiple confirmed tab switches during exam.",
            "disqualify_attempt": True,
        },
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == ReapprovalStatus.REJECTED.value
    assert rej.json()["attempt_status"] == AttemptStatus.DISQUALIFIED.value

    # Saved answers and security event logs must NOT be deleted
    inspected = client.get(
        f"/api/v1/admin/monitoring/attempts/{attempt_id}", headers=admin_headers
    ).json()
    assert inspected["saved_answers"][0]["answered"] is True
    assert len(inspected["security_events"]) == 2
