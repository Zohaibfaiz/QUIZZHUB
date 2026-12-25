import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import Notification, NotificationType, StudentProfile, User, UserRole
from app.utils.security import hash_password


@pytest.fixture()
def warn_env():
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
        full_name="Chief Proctor",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    stu1 = User(
        email="stu1@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Warned Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    stu2 = User(
        email="stu2@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Other Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, stu1, stu2])
    db.flush()
    db.add_all(
        [
            StudentProfile(user_id=stu1.id, registration_number="QH-W-001"),
            StudentProfile(user_id=stu2.id, registration_number="QH-W-002"),
        ]
    )
    db.commit()
    ids = (stu1.id, stu2.id)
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
                TestingSessionLocal,
                ids,
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_manual_warning_issuance_filtering_and_student_acknowledgment(warn_env):
    client, admin_headers, stu1_headers, stu2_headers, SessionFactory, (stu1_id, _) = warn_env

    # Student blocked from admin warning endpoints
    assert client.get("/api/v1/admin/warnings", headers=stu1_headers).status_code == 403

    # Create quiz + start attempt so we can bind a warning to an attempt
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={"title": "Ethics Quiz", "subject": "Law", "duration_minutes": 20},
    ).json()["id"]
    client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "true_false",
            "statement": "Academic honesty matters.",
            "marks": 2,
            "options": [
                {"option_text": "True", "is_correct": True},
                {"option_text": "False", "is_correct": False},
            ],
        },
    )
    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": True, "student_ids": []},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json={})
    attempt_id = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu1_headers).json()[
        "attempt_id"
    ]

    # Issue HIGH manual warning tied to attempt
    created = client.post(
        "/api/v1/admin/warnings",
        headers=admin_headers,
        json={
            "student_id": stu1_id,
            "attempt_id": attempt_id,
            "severity": "high",
            "message": "Observed unauthorized external communication attempt.",
        },
    )
    assert created.status_code == 201
    warn = created.json()
    assert warn["issued_by_name"] == "Chief Proctor"
    assert warn["severity"] == "high"
    assert warn["is_system_generated"] is False
    assert warn["quiz_title"] == "Ethics Quiz"
    warn_id = warn["id"]

    # Verify student received warning notification
    db = SessionFactory()
    notifs = db.scalars(
        select(Notification).where(
            Notification.user_id == stu1_id,
            Notification.notification_type == NotificationType.WARNING.value,
        )
    ).all()
    assert len(notifs) == 1
    db.close()

    # Filter warnings by severity & source
    filtered = client.get(
        "/api/v1/admin/warnings?severity=high&source=manual&q=unauthorized",
        headers=admin_headers,
    ).json()
    assert filtered["total"] == 1
    assert filtered["high_count"] == 1
    assert filtered["manual_count"] == 1

    # Other student cannot acknowledge stu1's warning (403)
    assert (
        client.patch(
            f"/api/v1/student/warnings/{warn_id}/acknowledge", headers=stu2_headers
        ).status_code
        == 403
    )

    # stu1 acknowledges warning -> reflected in Admin ledger
    ack = client.patch(f"/api/v1/student/warnings/{warn_id}/acknowledge", headers=stu1_headers)
    assert ack.status_code == 200
    assert ack.json()["is_acknowledged"] is True

    after_ack = client.get("/api/v1/admin/warnings", headers=admin_headers).json()
    assert after_ack["items"][0]["is_acknowledged"] is True
