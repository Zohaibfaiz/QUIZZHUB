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
def analytics_env():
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
        full_name="Analytics Admin",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    stu1 = User(
        email="stu1@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Top Performer",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    stu2 = User(
        email="stu2@quizzhub.edu",
        password_hash=hash_password("Student@1234"),
        full_name="Struggling Student",
        role=UserRole.STUDENT.value,
        is_active=True,
    )
    db.add_all([admin, stu1, stu2])
    db.flush()
    db.add_all(
        [
            StudentProfile(user_id=stu1.id, registration_number="QH-A-001", department="Computer Science"),
            StudentProfile(user_id=stu2.id, registration_number="QH-A-002", department="Software Engineering"),
        ]
    )
    db.commit()
    stu2_id = stu2.id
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
                stu2_id,
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_admin_analytics_kpis_breakdowns_and_quiz_filter(analytics_env):
    client, admin_headers, stu1_headers, stu2_headers, stu2_id = analytics_env

    # RBAC check: student must be blocked from analytics
    assert client.get("/api/v1/admin/analytics", headers=stu1_headers).status_code == 403

    # Quiz 1: 2 questions (10 marks total, passing_marks=6, suspension_threshold=3)
    quiz1_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Operating Systems Midterm",
            "subject": "Operating Systems",
            "duration_minutes": 30,
            "passing_marks": 6,
            "suspension_threshold": 3,
            "warning_threshold": 2,
        },
    ).json()["id"]

    q1 = client.post(
        f"/api/v1/admin/quizzes/{quiz1_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which scheduling algorithm is non-preemptive?",
            "marks": 5,
            "options": [
                {"option_text": "FCFS", "is_correct": True},
                {"option_text": "Round Robin", "is_correct": False},
            ],
        },
    ).json()

    q2 = client.post(
        f"/api/v1/admin/quizzes/{quiz1_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "true_false",
            "statement": "Thrashing occurs when paging activity dominates CPU execution.",
            "marks": 5,
            "options": [
                {"option_text": "True", "is_correct": True},
                {"option_text": "False", "is_correct": False},
            ],
        },
    ).json()

    client.put(
        f"/api/v1/admin/quizzes/{quiz1_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": True, "student_ids": []},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz1_id}/publish", headers=admin_headers, json={})

    # Quiz 2: 1 question (10 marks, passing 5) to verify multi-quiz & quiz_id filter
    quiz2_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Database Indexing Quiz",
            "subject": "Databases",
            "duration_minutes": 20,
            "passing_marks": 5,
        },
    ).json()["id"]

    q3 = client.post(
        f"/api/v1/admin/quizzes/{quiz2_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which structure powers default PostgreSQL indexes?",
            "marks": 10,
            "options": [
                {"option_text": "B-Tree", "is_correct": True},
                {"option_text": "Linked List", "is_correct": False},
            ],
        },
    ).json()

    client.put(
        f"/api/v1/admin/quizzes/{quiz2_id}/assignments",
        headers=admin_headers,
        json={"assign_to_all": True, "student_ids": []},
    )
    client.post(f"/api/v1/admin/quizzes/{quiz2_id}/publish", headers=admin_headers, json={})

    q1_right = next(o["id"] for o in q1["options"] if o["is_correct"])
    q2_right = next(o["id"] for o in q2["options"] if o["is_correct"])
    q2_wrong = next(o["id"] for o in q2["options"] if not o["is_correct"])
    q3_right = next(o["id"] for o in q3["options"] if o["is_correct"])

    # Student 1 scores 100% on Quiz 1 (both Q1 & Q2 right)
    att1 = client.post(f"/api/v1/student/quizzes/{quiz1_id}/start", headers=stu1_headers).json()["attempt_id"]
    client.put(
        f"/api/v1/student/attempts/{att1}/answers",
        headers=stu1_headers,
        json={"question_id": q1["id"], "selected_option_ids": [q1_right]},
    )
    client.put(
        f"/api/v1/student/attempts/{att1}/answers",
        headers=stu1_headers,
        json={"question_id": q2["id"], "selected_option_ids": [q2_right]},
    )
    client.post(f"/api/v1/student/attempts/{att1}/submit", headers=stu1_headers)

    # Student 2 scores 50% on Quiz 1 (Q1 right, Q2 wrong -> fails since passing=6)
    # Also records 2 tab_switch + 1 fullscreen_exit events and receives 1 manual warning
    att2 = client.post(f"/api/v1/student/quizzes/{quiz1_id}/start", headers=stu2_headers).json()["attempt_id"]
    client.put(
        f"/api/v1/student/attempts/{att2}/answers",
        headers=stu2_headers,
        json={"question_id": q1["id"], "selected_option_ids": [q1_right]},
    )
    client.put(
        f"/api/v1/student/attempts/{att2}/answers",
        headers=stu2_headers,
        json={"question_id": q2["id"], "selected_option_ids": [q2_wrong]},
    )
    client.post(
        f"/api/v1/student/attempts/{att2}/security-events",
        headers=stu2_headers,
        json={"event_type": "tab_switch", "details": "Left exam tab #1"},
    )
    client.post(
        f"/api/v1/student/attempts/{att2}/security-events",
        headers=stu2_headers,
        json={"event_type": "tab_switch", "details": "Left exam tab #2"},
    )
    ev3 = client.post(
        f"/api/v1/student/attempts/{att2}/security-events",
        headers=stu2_headers,
        json={"event_type": "fullscreen_exit", "details": "Pressed ESC"},
    )
    assert ev3.status_code == 200
    assert ev3.json()["attempt_status"] == "suspended"

    # Student 2 requests reapproval -> Admin approves -> Student resumes & submits
    req_id = client.post(
        f"/api/v1/student/attempts/{att2}/reapproval-request",
        headers=stu2_headers,
        json={"student_explanation": "Accidental Escape keypress"},
    ).json()["id"]
    client.post(
        f"/api/v1/admin/reapprovals/{req_id}/approve",
        headers=admin_headers,
        json={"admin_message": "Approved to continue.", "issue_warning": False},
    )
    assert client.post(f"/api/v1/student/attempts/{att2}/resume", headers=stu2_headers).status_code == 200

    client.post(
        "/api/v1/admin/warnings",
        headers=admin_headers,
        json={
            "student_id": stu2_id,
            "attempt_id": att2,
            "severity": "medium",
            "message": "Please remain inside fullscreen mode.",
        },
    )
    sub2 = client.post(f"/api/v1/student/attempts/{att2}/submit", headers=stu2_headers)
    assert sub2.status_code == 200

    # Student 1 also scores 100% on Quiz 2
    att3 = client.post(f"/api/v1/student/quizzes/{quiz2_id}/start", headers=stu1_headers).json()["attempt_id"]
    client.put(
        f"/api/v1/student/attempts/{att3}/answers",
        headers=stu1_headers,
        json={"question_id": q3["id"], "selected_option_ids": [q3_right]},
    )
    client.post(f"/api/v1/student/attempts/{att3}/submit", headers=stu1_headers)

    # 1. Global (unfiltered) analytics across all 3 evaluated attempts (100%, 50%, 100%)
    global_res = client.get("/api/v1/admin/analytics", headers=admin_headers)
    assert global_res.status_code == 200
    body = global_res.json()

    assert body["selected_quiz_id"] is None
    assert body["kpis"]["total_evaluated"] == 3
    assert body["kpis"]["average_score_pct"] == 83.33
    assert body["kpis"]["highest_score_pct"] == 100.0
    assert body["kpis"]["lowest_score_pct"] == 50.0
    assert body["kpis"]["pass_percentage"] == 66.67
    assert body["kpis"]["failure_percentage"] == 33.33
    assert body["kpis"]["total_security_events"] == 3
    assert body["kpis"]["total_suspensions"] == 1

    assert len(body["quiz_options"]) == 2
    assert len(body["quiz_wise"]) == 2
    assert len(body["student_wise"]) == 2

    # Question-wise sorted hardest first -> Q2 has 50% accuracy (1/2) and appears first
    assert body["question_wise"][0]["question_id"] == q2["id"]
    assert body["question_wise"][0]["accuracy_pct"] == 50.0
    assert body["question_wise"][0]["total_responses"] == 2
    assert body["question_wise"][0]["correct_responses"] == 1

    # Suspicious activity breakdown by type
    ev_map = {item["event_type"]: item["count"] for item in body["suspicious_by_type"]}
    assert ev_map == {"tab_switch": 2, "fullscreen_exit": 1}

    # Student-wise includes warnings + suspicious events
    stu2_row = next(s for s in body["student_wise"] if s["student_id"] == stu2_id)
    assert stu2_row["average_score_pct"] == 50.0
    assert stu2_row["suspicious_events"] == 3
    assert stu2_row["warnings_count"] >= 1  # manual warning (+ any threshold warning)

    # 2. Scoped analytics filtered strictly to Quiz 1 (100% and 50%)
    q1_res = client.get(f"/api/v1/admin/analytics?quiz_id={quiz1_id}", headers=admin_headers)
    assert q1_res.status_code == 200
    q1_body = q1_res.json()

    assert q1_body["selected_quiz_id"] == quiz1_id
    assert q1_body["kpis"]["total_evaluated"] == 2
    assert q1_body["kpis"]["average_score_pct"] == 75.0
    assert q1_body["kpis"]["pass_percentage"] == 50.0
    assert q1_body["kpis"]["failure_percentage"] == 50.0
    assert len(q1_body["quiz_wise"]) == 1
    assert q1_body["quiz_wise"][0]["quiz_id"] == quiz1_id
    assert len(q1_body["question_wise"]) == 2

    # 3. Scoped analytics filtered strictly to Quiz 2 (100%, zero security events)
    q2_res = client.get(f"/api/v1/admin/analytics?quiz_id={quiz2_id}", headers=admin_headers)
    assert q2_res.status_code == 200
    q2_body = q2_res.json()
    assert q2_body["kpis"]["total_evaluated"] == 1
    assert q2_body["kpis"]["average_score_pct"] == 100.0
    assert q2_body["kpis"]["total_security_events"] == 0
    assert q2_body["suspicious_by_type"] == []
