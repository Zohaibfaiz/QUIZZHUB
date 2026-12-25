import io

from openpyxl import load_workbook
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
def results_env():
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
        full_name="Results Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    stu1 = User(
        email="stu1@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Passing Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    stu2 = User(
        email="stu2@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Failing Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, stu1, stu2])
    db.flush()
    db.add_all(
        [
            StudentProfile(user_id=stu1.id, registration_number="QH-R-001"),
            StudentProfile(user_id=stu2.id, registration_number="QH-R-002"),
        ]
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
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_results_visibility_gate_scorecard_and_xlsx_csv_exports(results_env):
    client, admin_headers, stu1_headers, stu2_headers, SessionFactory = results_env

    # Create quiz with result_visible=False
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Compiler Design Final",
            "subject": "Compilers",
            "duration_minutes": 30,
            "passing_marks": 5,
            "result_visible": False,
        },
    ).json()["id"]

    q1 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which phase builds the syntax tree?",
            "marks": 10,
            "explanation": "The parser performs syntactic analysis.",
            "options": [
                {"option_text": "Parser", "is_correct": True},
                {"option_text": "Lexer", "is_correct": False},
            ],
        },
    ).json()

    client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": True, "student_ids": []},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json={})

    right_opt = next(o["id"] for o in q1["options"] if o["is_correct"])
    wrong_opt = next(o["id"] for o in q1["options"] if not o["is_correct"])

    # Student 1 passes (10/10); Student 2 fails (0/10)
    att1 = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu1_headers).json()["attempt_id"]
    client.put(
        f"/api/v1/student/attempts/{att1}/answers",
        headers=stu1_headers,
        json={"question_id": q1["id"], "selected_option_ids": [right_opt]},
    )
    client.post(f"/api/v1/student/attempts/{att1}/submit", headers=stu1_headers)

    att2 = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu2_headers).json()["attempt_id"]
    client.put(
        f"/api/v1/student/attempts/{att2}/answers",
        headers=stu2_headers,
        json={"question_id": q1["id"], "selected_option_ids": [wrong_opt]},
    )
    client.post(f"/api/v1/student/attempts/{att2}/submit", headers=stu2_headers)

    # CRITICAL RULE: Student cannot access scorecard before Admin releases results (403)
    assert client.get(f"/api/v1/student/results/{att1}", headers=stu1_headers).status_code == 403

    # Admin inspects ledger + outcome filters
    all_res = client.get("/api/v1/admin/results", headers=admin_headers).json()
    assert all_res["total_results"] == 2
    assert all_res["passed_count"] == 1
    assert all_res["failed_count"] == 1
    assert all_res["pass_rate"] == 50.0
    assert all_res["average_percentage"] == 50.0

    passed_only = client.get("/api/v1/admin/results?outcome=passed", headers=admin_headers).json()
    assert passed_only["total_results"] == 1
    assert passed_only["items"][0]["registration_number"] == "QH-R-001"

    # Admin releases results -> notifies both students & unlocks scorecard for owner only
    rel = client.patch(
        f"/api/v1/admin/results/quizzes/{quiz_id}/visibility",
        headers=admin_headers,
        json={"result_visible": True},
    )
    assert rel.status_code == 200
    assert rel.json()["notified_students_count"] == 2

    db = SessionFactory()
    rel_notifs = db.scalars(
        select(Notification).where(
            Notification.notification_type == NotificationType.RESULT_RELEASED.value
        )
    ).all()
    assert len(rel_notifs) == 2
    db.close()

    # Student 1 can now read their own scorecard; Student 2 blocked from Student 1's scorecard (403)
    sc1 = client.get(f"/api/v1/student/results/{att1}", headers=stu1_headers)
    assert sc1.status_code == 200
    assert sc1.json()["summary"]["is_passed"] is True
    assert sc1.json()["questions"][0]["explanation"] == "The parser performs syntactic analysis."
    assert client.get(f"/api/v1/student/results/{att1}", headers=stu2_headers).status_code == 403

    # Export Excel (.xlsx) & CSV (.csv) and verify exact contents
    xlsx_res = client.get(
        f"/api/v1/admin/results/export?format=xlsx&quiz_id={quiz_id}",
        headers=admin_headers,
    )
    assert xlsx_res.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_res.content))
    ws = wb.active
    assert ws.max_row == 3  # 1 header + 2 result rows
    assert ws.cell(row=1, column=1).value == "Student Name"

    csv_res = client.get(
        f"/api/v1/admin/results/export?format=csv&outcome=failed",
        headers=admin_headers,
    )
    assert csv_res.status_code == 200
    csv_text = csv_res.content.decode("utf-8-sig")
    assert "Failing Student" in csv_text
    assert "Passing Student" not in csv_text
