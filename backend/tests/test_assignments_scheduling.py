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
    Notification,
    QuizAttempt,
    StudentProfile,
    User,
    UserRole,
)
from app.services.scheduler_service import sync_quiz_lifecycle_statuses
from app.utils.security import hash_password


@pytest.fixture()
def schedule_env():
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
        full_name="Schedule Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    stu1 = User(
        email="stu1@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Student One",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    stu2 = User(
        email="stu2@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Student Two",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, stu1, stu2])
    db.flush()
    db.add_all(
        [
            StudentProfile(user_id=stu1.id, registration_number="QH-S-001"),
            StudentProfile(user_id=stu2.id, registration_number="QH-S-002"),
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
            yield (
                client,
                {"Authorization": f"Bearer {admin_tok}"},
                TestingSessionLocal,
                (stu1_id, stu2_id),
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _create_quiz_with_one_question(client: TestClient, headers: dict, title: str) -> int:
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=headers,
        json={"title": title, "subject": "Software Engineering", "duration_minutes": 30},
    ).json()["id"]
    client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=headers,
        json={
            "question_type": "true_false",
            "statement": "Unit tests improve code reliability.",
            "marks": 2,
            "options": [
                {"option_text": "True", "is_correct": True},
                {"option_text": "False", "is_correct": False},
            ],
        },
    )
    return quiz_id


def test_publish_readiness_guards(schedule_env):
    client, headers, _, (stu1_id, _) = schedule_env

    # Empty quiz cannot be published
    empty_id = client.post(
        "/api/v1/admin/quizzes",
        headers=headers,
        json={"title": "Empty Quiz", "subject": "CS", "duration_minutes": 15},
    ).json()["id"]
    assert client.post(f"/api/v1/admin/quizzes/{empty_id}/publish", headers=headers).status_code == 400

    # Quiz with question but no assigned students cannot be published
    quiz_id = _create_quiz_with_one_question(client, headers, "Unassigned Quiz")
    assert client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=headers).status_code == 400

    # Past end_time rejected
    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=headers,
        json={"assign_to_all": False, "student_ids": [stu1_id]},
    )
    past_end = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    res = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/publish",
        headers=headers,
        json={"end_time": past_end},
    )
    assert res.status_code == 422


def test_assignment_scheduling_notifications_and_lifecycle_scheduler(schedule_env):
    client, headers, SessionFactory, (stu1_id, stu2_id) = schedule_env
    quiz_id = _create_quiz_with_one_question(client, headers, "Scheduled Midterm")

    # 1. Assign to Student 1 only
    assign_res = client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=headers,
        json={"assign_to_all": False, "student_ids": [stu1_id]},
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["assigned_count"] == 1
    assert assign_res.json()["students"][0]["attempt_status"] == "not_started"

    # Switch to assign_to_all -> both students assigned
    all_res = client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=headers,
        json={"assign_to_all": True, "student_ids": []},
    )
    assert all_res.status_code == 200
    assert all_res.json()["assigned_count"] == 2

    # 2. Schedule for +2 hours to +4 hours
    now = datetime.now(timezone.utc)
    start_dt = now + timedelta(hours=2)
    end_dt = now + timedelta(hours=4)

    pub_res = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/publish",
        headers=headers,
        json={"start_time": start_dt.isoformat(), "end_time": end_dt.isoformat()},
    )
    assert pub_res.status_code == 200
    pub_body = pub_res.json()
    assert pub_body["quiz"]["status"] == "scheduled"
    assert pub_body["notified_students_count"] == 2

    # Verify automated notifications saved in PostgreSQL/DB for both students
    db = SessionFactory()
    notifs = db.scalars(select(Notification)).all()
    assert len(notifs) == 2
    assert {n.user_id for n in notifs} == {stu1_id, stu2_id}

    # 3. Run automated lifecycle worker at +3 hours -> transitions scheduled -> active
    sync1 = sync_quiz_lifecycle_statuses(db, now=now + timedelta(hours=3))
    assert sync1["activated"] == 1
    assert sync1["expired"] == 0

    # 4. Run automated lifecycle worker at +5 hours -> transitions active -> expired
    sync2 = sync_quiz_lifecycle_statuses(db, now=now + timedelta(hours=5))
    assert sync2["expired"] == 1
    db.close()

    detail = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=headers).json()
    assert detail["status"] == "expired"

    # 5. Archive & revert-to-draft protection once an attempt exists
    archived = client.patch(
        f"/api/v1/admin/quizzes/{quiz_id}/status",
        headers=headers,
        json={"status": "archived"},
    )
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"

    # Revert works when 0 attempts exist
    reverted = client.patch(
        f"/api/v1/admin/quizzes/{quiz_id}/status",
        headers=headers,
        json={"status": "draft"},
    )
    assert reverted.status_code == 200
    assert reverted.json()["status"] == "draft"

    # Once an attempt exists, reverting to draft is blocked (400)
    db = SessionFactory()
    db.add(QuizAttempt(quiz_id=quiz_id, student_id=stu1_id, attempt_number=1, remaining_seconds=1800))
    db.commit()
    db.close()

    blocked_revert = client.patch(
        f"/api/v1/admin/quizzes/{quiz_id}/status",
        headers=headers,
        json={"status": "draft"},
    )
    assert blocked_revert.status_code == 400
