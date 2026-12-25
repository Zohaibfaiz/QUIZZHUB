import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import Notification, NotificationType, StudentProfile, User, UserRole
from app.utils.security import hash_password


@pytest.fixture()
def notif_env():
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
        full_name="Notif Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    student = User(
        email="student@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Notif Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, student])
    db.flush()
    db.add(StudentProfile(user_id=student.id, registration_number="QH-N-001"))

    n_admin = Notification(
        user_id=admin.id,
        title="Pending Reapproval",
        message="A student requested reapproval.",
        notification_type=NotificationType.REAPPROVAL_REQUEST.value,
        link="/admin/reapprovals",
        is_read=False,
    )
    n_stu_1 = Notification(
        user_id=student.id,
        title="Quiz Assigned",
        message="Database Systems quiz is now open.",
        notification_type=NotificationType.QUIZ_ASSIGNED.value,
        link="/student/dashboard",
        is_read=False,
    )
    n_stu_2 = Notification(
        user_id=student.id,
        title="Results Released",
        message="Your scorecard is ready to view.",
        notification_type=NotificationType.RESULT_RELEASED.value,
        link="/student/dashboard",
        is_read=False,
    )
    db.add_all([n_admin, n_stu_1, n_stu_2])
    db.commit()
    ids = {"admin_notif": n_admin.id, "stu_notif_1": n_stu_1.id, "stu_notif_2": n_stu_2.id}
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
                ids,
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_notifications_user_isolation_read_and_delete(notif_env):
    client, admin_headers, stu_headers, ids = notif_env

    # Unauthenticated blocked
    assert client.get("/api/v1/notifications").status_code == 401

    # Admin sees only their own 1 unread notification
    a_list = client.get("/api/v1/notifications", headers=admin_headers).json()
    assert a_list["unread_count"] == 1
    assert a_list["total_count"] == 1
    assert a_list["items"][0]["id"] == ids["admin_notif"]

    # Student sees only their own 2 unread notifications
    s_list = client.get("/api/v1/notifications", headers=stu_headers).json()
    assert s_list["unread_count"] == 2
    assert s_list["total_count"] == 2

    # Strict cross-user isolation: Student cannot mark read or delete Admin's notification
    assert client.patch(f"/api/v1/notifications/{ids['admin_notif']}/read", headers=stu_headers).status_code == 404
    assert client.delete(f"/api/v1/notifications/{ids['admin_notif']}", headers=stu_headers).status_code == 404

    # Student marks one notification read -> unread_count drops to 1
    r1 = client.patch(f"/api/v1/notifications/{ids['stu_notif_1']}/read", headers=stu_headers)
    assert r1.status_code == 200
    assert r1.json() == {"updated_count": 1, "unread_count": 1}

    # Unread-only filter returns only the remaining unread notification
    s_unread = client.get("/api/v1/notifications?unread_only=true", headers=stu_headers).json()
    assert s_unread["unread_count"] == 1
    assert len(s_unread["items"]) == 1
    assert s_unread["items"][0]["id"] == ids["stu_notif_2"]

    # Mark all read -> unread_count becomes 0
    r_all = client.patch("/api/v1/notifications/read-all", headers=stu_headers)
    assert r_all.status_code == 200
    assert r_all.json() == {"updated_count": 1, "unread_count": 0}

    # Dismiss one notification -> total drops to 1
    d1 = client.delete(f"/api/v1/notifications/{ids['stu_notif_1']}", headers=stu_headers)
    assert d1.status_code == 200
    assert client.get("/api/v1/notifications", headers=stu_headers).json()["total_count"] == 1
