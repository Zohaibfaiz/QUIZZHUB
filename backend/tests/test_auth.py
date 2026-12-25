from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import StudentProfile, User, UserRole
from app.utils.security import create_access_token, hash_password


@pytest.fixture()
def auth_client():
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

    # Seed isolated test admin, active student, and inactive student
    db: Session = TestingSessionLocal()
    admin = User(
        email="admin@quizzhub.edu",
        password_hash=hash_password("Admin@1234"),
        full_name="Test Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    student = User(
        email="student@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Test Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    inactive_student = User(
        email="inactive@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Suspended Student",
        role=UserRole.STUDENT.value,
        is_active=False,
    )
    db.add_all([admin, student, inactive_student])
    db.flush()
    db.add(
        StudentProfile(
            user_id=student.id,
            registration_number="QH-TEST-001",
            department="Computer Science",
            batch="2026",
        )
    )
    db.commit()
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
            yield client, TestingSessionLocal
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_admin_login_me_and_rbac(auth_client):
    client, _ = auth_client
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "ADMIN@QUIZZHUB.EDU", "password": "Admin@1234", "expected_role": "admin"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["role"] == "admin"
    assert data["user"]["last_login_at"] is not None

    headers = {"Authorization": f"Bearer {data['access_token']}"}
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "admin@quizzhub.edu"

    # Admin passes admin guard, blocked from student-only guard
    assert client.get("/api/v1/auth/verify-admin", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/verify-student", headers=headers).status_code == 403

    # Logout succeeds
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 200


def test_student_login_profile_and_admin_isolation(auth_client):
    client, _ = auth_client
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "student@quizzhub.edu", "password": "Student@1234", "expected_role": "student"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["user"]["role"] == "student"
    assert data["user"]["student_profile"]["registration_number"] == "QH-TEST-001"

    headers = {"Authorization": f"Bearer {data['access_token']}"}
    # Student passes student guard, strictly denied on admin guard
    assert client.get("/api/v1/auth/verify-student", headers=headers).status_code == 200
    denied = client.get("/api/v1/auth/verify-admin", headers=headers)
    assert denied.status_code == 403


def test_wrong_password_and_portal_mismatch(auth_client):
    client, _ = auth_client
    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@quizzhub.edu", "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401

    wrong_portal = client.post(
        "/api/v1/auth/login",
        json={"email": "student@quizzhub.edu", "password": "Student@1234", "expected_role": "admin"},
    )
    assert wrong_portal.status_code == 403


def test_inactive_user_blocked_at_login_and_mid_session(auth_client):
    client, SessionFactory = auth_client

    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "inactive@quizzhub.edu", "password": "Student@1234"},
    )
    assert blocked_login.status_code == 403

    # Log in as active student, then deactivate account -> existing JWT must immediately fail
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "student@quizzhub.edu", "password": "Student@1234"},
    )
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

    db = SessionFactory()
    stu = db.query(User).filter(User.email == "student@quizzhub.edu").first()
    stu.is_active = False
    db.commit()
    db.close()

    assert client.get("/api/v1/auth/me", headers=headers).status_code == 403


def test_missing_invalid_and_expired_jwt_rejected(auth_client):
    client, _ = auth_client
    assert client.get("/api/v1/auth/me").status_code == 401
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": "Bearer tampered.jwt.token"}).status_code
        == 401
    )

    expired_token, _ = create_access_token(
        user_id=1,
        email="admin@quizzhub.edu",
        role="admin",
        expires_delta=timedelta(seconds=-10),
    )
    expired_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert expired_res.status_code == 401
    assert "expired" in expired_res.json()["detail"].lower()


def test_no_public_student_registration_endpoint(auth_client):
    client, _ = auth_client
    res = client.post(
        "/api/v1/auth/register",
        json={"email": "hacker@example.com", "password": "Password123"},
    )
    assert res.status_code == 404


def test_student_self_signup_creates_student_only_and_prevents_duplicates(auth_client):
    client, _ = auth_client

    res = client.post(
        "/api/v1/auth/student/signup",
        json={
            "full_name": "Hassan Raza",
            "email": "hassan.raza@example.com",
            "registration_number": "bsse-2026-099",
            "department": "Software Engineering",
            "password": "MyPassword123",
            "role": "admin",  # Attempted privilege escalation must be ignored
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "student"
    assert body["user"]["student_profile"]["registration_number"] == "BSSE-2026-099"

    headers = {"Authorization": f"Bearer {body['access_token']}"}
    assert client.get("/api/v1/auth/verify-student", headers=headers).status_code == 200
    assert client.get("/api/v1/auth/verify-admin", headers=headers).status_code == 403

    # Duplicate email rejected with 409
    dup_email = client.post(
        "/api/v1/auth/student/signup",
        json={
            "full_name": "Duplicate",
            "email": "HASSAN.RAZA@EXAMPLE.COM",
            "registration_number": "BSSE-2026-100",
            "password": "MyPassword123",
        },
    )
    assert dup_email.status_code == 409

    # Duplicate registration number rejected with 409
    dup_reg = client.post(
        "/api/v1/auth/student/signup",
        json={
            "full_name": "Duplicate Reg",
            "email": "other@example.com",
            "registration_number": "BSSE-2026-099",
            "password": "MyPassword123",
        },
    )
    assert dup_reg.status_code == 409
