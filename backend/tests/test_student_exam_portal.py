from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import StudentProfile, User, UserRole
from app.utils.security import hash_password


@pytest.fixture()
def student_exam_env():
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
        full_name="Exam Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    stu1 = User(
        email="stu1@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Ayesha Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    stu2 = User(
        email="stu2@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Bilal Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, stu1, stu2])
    db.flush()
    db.add_all(
        [
            StudentProfile(user_id=stu1.id, registration_number="QH-2026-101"),
            StudentProfile(user_id=stu2.id, registration_number="QH-2026-102"),
        ]
    )
    db.commit()
    stu1_id, stu2_id = stu1.id, stu2.id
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
            stu1_tok = client.post(
                "/api/v1/auth/login",
                json={"email": "stu1@quizzhub.edu", "password": "Student@1234"},
            ).json()["access_token"]
            stu2_tok = client.post(
                "/api/v1/auth/login",
                json={"email": "stu2@quizzhub.edu", "password": "Student@1234"},
            ).json()["access_token"]
            yield (
                client,
                {"Authorization": f"Bearer {admin_tok}"},
                {"Authorization": f"Bearer {stu1_tok}"},
                {"Authorization": f"Bearer {stu2_tok}"},
                (stu1_id, stu2_id),
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _create_and_publish_quiz(client, admin_headers, title, assign_ids, future_start=False):
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": title,
            "subject": "Computer Networks",
            "duration_minutes": 20,
            "randomize_questions": True,
            "randomize_options": True,
            "allow_back_navigation": True,
        },
    ).json()["id"]

    client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which port does HTTPS use by default?",
            "marks": 2,
            "explanation": "HTTPS runs over TLS on TCP port 443.",
            "options": [
                {"option_text": "80", "is_correct": False},
                {"option_text": "443", "is_correct": True},
                {"option_text": "22", "is_correct": False},
                {"option_text": "53", "is_correct": False},
            ],
        },
    )
    client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "multi_select",
            "statement": "Select transport-layer protocols:",
            "marks": 3,
            "options": [
                {"option_text": "TCP", "is_correct": True},
                {"option_text": "UDP", "is_correct": True},
                {"option_text": "HTTP", "is_correct": False},
            ],
        },
    )
    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": False, "student_ids": assign_ids},
    )
    pub_payload = {}
    if future_start:
        pub_payload["start_time"] = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()
    client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json=pub_payload)
    return quiz_id


def test_student_assignment_isolation_and_sanitized_exam_session(student_exam_env):
    client, admin_headers, stu1_headers, stu2_headers, (stu1_id, _) = student_exam_env

    # Admin blocked from student portal endpoints
    assert client.get("/api/v1/student/dashboard", headers=admin_headers).status_code == 403

    active_quiz_id = _create_and_publish_quiz(client, admin_headers, "Active Net Quiz", [stu1_id], future_start=False)
    upcoming_quiz_id = _create_and_publish_quiz(client, admin_headers, "Upcoming Net Quiz", [stu1_id], future_start=True)

    # Student 1 sees 1 available + 1 upcoming quiz
    dash1 = client.get("/api/v1/student/dashboard", headers=stu1_headers)
    assert dash1.status_code == 200
    d1 = dash1.json()
    assert len(d1["available_quizzes"]) == 1
    assert d1["available_quizzes"][0]["quiz_id"] == active_quiz_id
    assert len(d1["upcoming_quizzes"]) == 1
    assert d1["upcoming_quizzes"][0]["quiz_id"] == upcoming_quiz_id

    # Student 2 (not assigned) sees 0 quizzes and gets 403 trying to start directly
    dash2 = client.get("/api/v1/student/dashboard", headers=stu2_headers).json()
    assert len(dash2["available_quizzes"]) == 0
    assert (
        client.post(f"/api/v1/student/quizzes/{active_quiz_id}/start", headers=stu2_headers).status_code
        == 403
    )

    # Student 1 cannot start upcoming scheduled quiz before start_time
    assert (
        client.post(f"/api/v1/student/quizzes/{upcoming_quiz_id}/start", headers=stu1_headers).status_code
        == 400
    )

    # Student 1 starts active quiz
    start_res = client.post(f"/api/v1/student/quizzes/{active_quiz_id}/start", headers=stu1_headers)
    assert start_res.status_code == 200
    session = start_res.json()
    attempt_id = session["attempt_id"]
    assert session["status"] == "in_progress"
    assert len(session["questions"]) == 2
    assert 1190 <= session["remaining_seconds"] <= 1200

    # CRITICAL SECURITY CHECK: is_correct and explanation must NEVER be leaked to active exam clients
    raw_text = start_res.text
    assert "is_correct" not in raw_text
    assert "TCP port 443" not in raw_text

    # Re-calling /start or GET /attempts/{id} preserves exact attempt_id & question/option order
    second_start = client.post(f"/api/v1/student/quizzes/{active_quiz_id}/start", headers=stu1_headers).json()
    assert second_start["attempt_id"] == attempt_id
    assert [q["id"] for q in second_start["questions"]] == [q["id"] for q in session["questions"]]

    restored = client.get(f"/api/v1/student/attempts/{attempt_id}", headers=stu1_headers)
    assert restored.status_code == 200
    assert restored.json()["attempt_id"] == attempt_id

    # Student 2 blocked from reading Student 1's attempt
    assert client.get(f"/api/v1/student/attempts/{attempt_id}", headers=stu2_headers).status_code == 403


def test_direct_shareable_quiz_link_entry_and_isolation(student_exam_env):
    client, admin_headers, stu1_headers, stu2_headers, (stu1_id, _) = student_exam_env

    # Draft quiz must return 404 on direct shareable link lookup
    draft_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={"title": "Unpublished Draft Quiz", "subject": "Math", "duration_minutes": 15},
    ).json()["id"]
    assert client.get(f"/api/v1/student/quizzes/{draft_id}", headers=stu1_headers).status_code == 404

    # Published quiz assigned strictly to Student 1
    active_quiz_id = _create_and_publish_quiz(client, admin_headers, "Shared Link Exam", [stu1_id])

    # Unassigned Student 2 gets 403 Forbidden
    assert client.get(f"/api/v1/student/quizzes/{active_quiz_id}", headers=stu2_headers).status_code == 403

    # Assigned Student 1 gets full Exam Lobby metadata including proctoring rules
    entry = client.get(f"/api/v1/student/quizzes/{active_quiz_id}", headers=stu1_headers)
    assert entry.status_code == 200
    body = entry.json()
    assert body["quiz_id"] == active_quiz_id
    assert body["title"] == "Shared Link Exam"
    assert body["can_start"] is True
    assert body["detect_tab_switch"] is True
    assert body["suspension_threshold"] == 3
