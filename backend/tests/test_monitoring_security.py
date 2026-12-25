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
    Notification,
    NotificationType,
    StudentProfile,
    User,
    UserRole,
)
from app.utils.security import hash_password


@pytest.fixture()
def monitor_env():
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
        full_name="Proctor Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    student = User(
        email="student@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Monitored Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, student])
    db.flush()
    db.add(StudentProfile(user_id=student.id, registration_number="QH-MON-001"))
    db.commit()
    admin_id, student_id = admin.id, student.id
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
                (admin_id, student_id),
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _create_monitored_quiz(client, admin_headers, student_id, *, warning_threshold=1, suspension_threshold=3):
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Proctored Security Exam",
            "subject": "Cybersecurity",
            "duration_minutes": 30,
            "max_attempts": 2,
            "require_fullscreen": True,
            "detect_tab_switch": True,
            "restrict_copy_paste": True,
            "warning_threshold": warning_threshold,
            "suspension_threshold": suspension_threshold,
        },
    ).json()["id"]

    q1 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which header carries JWT bearer tokens?",
            "marks": 5,
            "options": [
                {"option_text": "Authorization", "is_correct": True},
                {"option_text": "Content-Length", "is_correct": False},
            ],
        },
    ).json()

    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": False, "student_ids": [student_id]},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json={})
    return quiz_id, q1


def test_security_event_escalation_auto_suspension_and_admin_inspector(monitor_env):
    client, admin_headers, stu_headers, SessionFactory, (admin_id, student_id) = monitor_env

    # Student blocked from admin live monitor
    assert client.get("/api/v1/admin/monitoring/live", headers=stu_headers).status_code == 403

    quiz_id, q1 = _create_monitored_quiz(
        client, admin_headers, student_id, warning_threshold=1, suspension_threshold=3
    )

    attempt = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()
    attempt_id = attempt["attempt_id"]
    opt_id = q1["options"][0]["id"]

    # Save answer before any violation
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [opt_id], "current_question_index": 0},
        ).status_code
        == 200
    )

    # Event 1: tab_switch -> low warning
    e1 = client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "tab_switch", "details": "Switched away from exam tab"},
    ).json()
    assert e1["suspicious_event_count"] == 1
    assert e1["tab_switch_count"] == 1
    assert e1["warning_issued"] is True
    assert e1["warning_severity"] == "low"
    assert e1["suspended"] is False

    # Event 2: fullscreen_exit -> high final warning (2/3)
    e2 = client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "fullscreen_exit", "details": "Exited fullscreen"},
    ).json()
    assert e2["suspicious_event_count"] == 2
    assert e2["fullscreen_exit_count"] == 1
    assert e2["warning_severity"] == "high"
    assert e2["suspended"] is False

    # Event 3: copy_attempt -> reaches threshold (3/3) -> AUTO-SUSPENDED!
    e3 = client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "copy_attempt", "details": "Pressed Ctrl+C"},
    ).json()
    assert e3["suspicious_event_count"] == 3
    assert e3["suspended"] is True
    assert e3["attempt_status"] == AttemptStatus.SUSPENDED.value
    assert e3["remaining_seconds"] > 0

    # Suspended attempt MUST stop accepting new answers (409)
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1["id"], "selected_option_ids": [opt_id]},
        ).status_code
        == 409
    )

    # Both Student and Admin received suspension notifications
    db = SessionFactory()
    susp_notifs = db.scalars(
        select(Notification).where(Notification.notification_type == NotificationType.SUSPENSION.value)
    ).all()
    assert {n.user_id for n in susp_notifs} == {student_id, admin_id}
    db.close()

    # Admin Live Monitor & Attempt Inspector see preserved answers + all 3 events
    live = client.get("/api/v1/admin/monitoring/live", headers=admin_headers).json()
    assert live["summary"]["suspended_attempts"] == 1
    assert live["summary"]["flagged_attempts"] == 1
    assert len(live["recent_events"]) == 3

    inspected = client.get(
        f"/api/v1/admin/monitoring/attempts/{attempt_id}", headers=admin_headers
    ).json()
    assert inspected["attempt"]["status"] == AttemptStatus.SUSPENDED.value
    assert inspected["attempt"]["answered_questions"] == 1
    assert inspected["saved_answers"][0]["answered"] is True
    assert len(inspected["security_events"]) == 3
    assert len(inspected["warnings"]) == 3


def test_admin_manual_disqualification_preserves_logs_and_answers(monitor_env):
    client, admin_headers, stu_headers, _, (_, student_id) = monitor_env
    quiz_id, q1 = _create_monitored_quiz(
        client, admin_headers, student_id, warning_threshold=1, suspension_threshold=0
    )

    attempt_id = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()["attempt_id"]
    opt_id = q1["options"][0]["id"]
    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q1["id"], "selected_option_ids": [opt_id]},
    )
    client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "context_menu", "details": "Right click attempted"},
    )

    disq = client.post(
        f"/api/v1/admin/monitoring/attempts/{attempt_id}/disqualify",
        headers=admin_headers,
        json={"reason": "Verified repeated external assistance"},
    )
    assert disq.status_code == 200
    assert disq.json()["status"] == AttemptStatus.DISQUALIFIED.value

    # Saved answers and event logs MUST still exist intact
    inspected = client.get(
        f"/api/v1/admin/monitoring/attempts/{attempt_id}", headers=admin_headers
    ).json()
    assert inspected["attempt"]["status"] == AttemptStatus.DISQUALIFIED.value
    assert inspected["saved_answers"][0]["answered"] is True
    assert len(inspected["security_events"]) == 1
