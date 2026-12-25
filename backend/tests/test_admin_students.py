from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import (
    AttemptStatus,
    Quiz,
    QuizAttempt,
    QuizResult,
    QuizStatus,
    StudentProfile,
    User,
    UserRole,
)
from app.utils.security import hash_password


@pytest.fixture()
def admin_env():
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
        full_name="Root Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    student = User(
        email="existing@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Existing Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, student])
    db.flush()
    db.add(
        StudentProfile(
            user_id=student.id,
            registration_number="QH-EX-001",
            department="Data Science",
            batch="2026",
        )
    )
    quiz = Quiz(
        created_by_admin_id=admin.id,
        title="Algorithms Quiz 1",
        subject="Computer Science",
        total_marks=Decimal("20.00"),
        passing_marks=Decimal("10.00"),
        duration_minutes=30,
        status=QuizStatus.ACTIVE.value,
    )
    db.add(quiz)
    db.flush()
    attempt = QuizAttempt(
        quiz_id=quiz.id,
        student_id=student.id,
        attempt_number=1,
        status=AttemptStatus.SUBMITTED.value,
        remaining_seconds=600,
    )
    db.add(attempt)
    db.flush()
    db.add(
        QuizResult(
            attempt_id=attempt.id,
            quiz_id=quiz.id,
            student_id=student.id,
            total_questions=10,
            attempted_questions=10,
            unanswered_questions=0,
            correct_answers=8,
            incorrect_answers=2,
            obtained_marks=Decimal("16.00"),
            total_marks=Decimal("20.00"),
            percentage=Decimal("80.00"),
            is_passed=True,
        )
    )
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
            admin_login = client.post(
                "/api/v1/auth/login",
                json={"email": "admin@quizzhub.edu", "password": "Admin@1234"},
            ).json()
            student_login = client.post(
                "/api/v1/auth/login",
                json={"email": "existing@quizzhub.edu", "password": "Student@1234"},
            ).json()
            yield (
                client,
                {"Authorization": f"Bearer {admin_login['access_token']}"},
                {"Authorization": f"Bearer {student_login['access_token']}"},
                student_id,
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_admin_dashboard_metrics_and_student_isolation(admin_env):
    client, admin_headers, student_headers, _ = admin_env

    # Student must be rejected with 403
    assert client.get("/api/v1/admin/dashboard", headers=student_headers).status_code == 403
    assert client.get("/api/v1/admin/students", headers=student_headers).status_code == 403

    res = client.get("/api/v1/admin/dashboard", headers=admin_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["stats"]["total_students"] == 1
    assert body["stats"]["total_quizzes"] == 1
    assert body["stats"]["published_quizzes"] == 1
    assert body["stats"]["completed_attempts"] == 1
    assert len(body["quiz_performance_chart"]) == 1
    assert body["quiz_performance_chart"][0]["average_percentage"] == 80.0


def test_student_crud_search_filter_status_and_history(admin_env):
    client, admin_headers, _, existing_student_id = admin_env

    # 1. Create a new student
    created = client.post(
        "/api/v1/admin/students",
        headers=admin_headers,
        json={
            "full_name": "Zara Malik",
            "email": "zara.malik@quizzhub.edu",
            "registration_number": "QH-2026-099",
            "password": "ZaraPassword#1",
            "department": "Artificial Intelligence",
            "batch": "BSAI-2026",
            "phone": "+92-300-1112233",
            "is_active": True,
        },
    )
    assert created.status_code == 201
    zara = created.json()
    zara_id = zara["id"]
    assert zara["registration_number"] == "QH-2026-099"

    # Newly created student can immediately authenticate
    zara_login = client.post(
        "/api/v1/auth/login",
        json={"email": "zara.malik@quizzhub.edu", "password": "ZaraPassword#1"},
    )
    assert zara_login.status_code == 200

    # 2. Duplicate email & duplicate registration number rejected (409)
    dup_email = client.post(
        "/api/v1/admin/students",
        headers=admin_headers,
        json={
            "full_name": "Another",
            "email": "ZARA.MALIK@quizzhub.edu",
            "registration_number": "QH-NEW-999",
            "password": "Password123",
        },
    )
    assert dup_email.status_code == 409

    dup_reg = client.post(
        "/api/v1/admin/students",
        headers=admin_headers,
        json={
            "full_name": "Another",
            "email": "unique@quizzhub.edu",
            "registration_number": "qh-2026-099",
            "password": "Password123",
        },
    )
    assert dup_reg.status_code == 409

    # 3. Search & filter
    search_res = client.get("/api/v1/admin/students?q=Zara", headers=admin_headers).json()
    assert search_res["total"] == 1
    assert search_res["items"][0]["id"] == zara_id

    # 4. Deactivate -> blocks student login; filter inactive returns Zara
    deact = client.patch(
        f"/api/v1/admin/students/{zara_id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "zara.malik@quizzhub.edu", "password": "ZaraPassword#1"},
    )
    assert blocked.status_code == 403

    inactive_list = client.get("/api/v1/admin/students?status=inactive", headers=admin_headers).json()
    assert inactive_list["total"] == 1
    assert inactive_list["inactive_count"] == 1

    # 5. Update student info + reactivate + reset password
    upd = client.put(
        f"/api/v1/admin/students/{zara_id}",
        headers=admin_headers,
        json={
            "full_name": "Zara M. Khan",
            "department": "Machine Learning",
            "password": "NewPassword#2",
            "is_active": True,
        },
    )
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Zara M. Khan"
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "zara.malik@quizzhub.edu", "password": "NewPassword#2"},
        ).status_code
        == 200
    )

    # 6. View individual quiz history for existing student
    detail = client.get(f"/api/v1/admin/students/{existing_student_id}", headers=admin_headers)
    assert detail.status_code == 200
    detail_body = detail.json()
    assert detail_body["completed_attempts_count"] == 1
    assert detail_body["average_percentage"] == 80.0
    assert detail_body["quiz_history"][0]["quiz_title"] == "Algorithms Quiz 1"

    # 7. Delete created student
    deleted = client.delete(f"/api/v1/admin/students/{zara_id}", headers=admin_headers)
    assert deleted.status_code == 200
    assert client.get(f"/api/v1/admin/students/{zara_id}", headers=admin_headers).status_code == 404
