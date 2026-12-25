"""Full End-to-End Integration Test covering the complete QUIZZHUB examination lifecycle.

Exercises:
1. Admin Auth & Student Account Provisioning (no public signup, strict RBAC)
2. All 3 Quiz Creation Methods (Manual, CSV Import, AI Generation with Admin Review Gate)
3. Quiz Assignment, Configuration & Publish (+ Student Assignment Notification)
4. Distraction-Free Exam Start (sanitized answers), Auto-Save, Position Persistence & Page Refresh Recovery
5. Security Monitoring, Automatic Warning Escalation & Automatic Suspension Freezing
6. Student Reapproval Request, Admin Inspection & Approval with Warning, and Exact-Point Resume
7. Safe Duplicate-Protected Submission, Auto-Evaluation, Result Release Gate & XLSX/CSV Export
8. Admin Analytics Dashboard & Live Notifications Feed (Read / Read-All)
"""

import io
import json

from openpyxl import load_workbook
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.ai import gemini_service
from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import User, UserRole
from app.utils.security import hash_password


@pytest.fixture()
def e2e_client():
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
    db.add(
        User(
            email="admin@quizzhub.edu",
            password_hash=hash_password("Admin@1234"),
            full_name="System Administrator",
            role=UserRole.ADMIN.value,
            is_active=True,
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
            yield client
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_complete_end_to_end_quizzhub_lifecycle(e2e_client, monkeypatch):
    client = e2e_client

    # 1. Authentication & Admin-Provisioned Student Creation
    assert client.get("/api/v1/admin/dashboard").status_code == 401
    assert client.post("/api/v1/auth/register", json={}).status_code == 404

    admin_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@quizzhub.edu", "password": "Admin@1234"},
    ).json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    stu_create = client.post(
        "/api/v1/admin/students",
        headers=admin_headers,
        json={
            "full_name": "Zainab Tariq",
            "email": "zainab.tariq@quizzhub.edu",
            "registration_number": "QH-E2E-101",
            "password": "Student@1234",
            "department": "Computer Science",
            "batch": "2026",
        },
    )
    assert stu_create.status_code == 201
    student_id = stu_create.json()["id"]

    stu_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "zainab.tariq@quizzhub.edu", "password": "Student@1234"},
    ).json()["access_token"]
    stu_headers = {"Authorization": f"Bearer {stu_tok}"}

    # Student strictly blocked from admin endpoints
    assert client.get("/api/v1/admin/students", headers=stu_headers).status_code == 403
    assert client.get("/api/v1/admin/analytics", headers=stu_headers).status_code == 403

    # 2. Quiz Creation using ALL THREE METHODS (Manual + CSV Import + AI Review Gate)
    quiz = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Comprehensive Software Engineering Exam",
            "description": "Covers architecture, testing, and databases.",
            "subject": "Software Engineering",
            "duration_minutes": 45,
            "passing_marks": 6,
            "randomize_questions": False,
            "randomize_options": False,
            "result_visible": False,
            "warning_threshold": 1,
            "suspension_threshold": 2,
        },
    ).json()
    quiz_id = quiz["id"]
    assert quiz["status"] == "draft"

    # Method A: Manual MCQ
    q_manual = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which HTTP status code indicates unauthorized access?",
            "marks": 4,
            "explanation": "401 Unauthorized indicates missing or invalid credentials.",
            "options": [
                {"option_text": "401", "is_correct": True},
                {"option_text": "200", "is_correct": False},
                {"option_text": "302", "is_correct": False},
            ],
        },
    ).json()

    # Method B: CSV Template Import (Preview + Commit first question)
    csv_tpl = client.get("/api/v1/admin/imports/template?format=csv", headers=admin_headers)
    assert csv_tpl.status_code == 200
    csv_preview = client.post(
        "/api/v1/admin/imports/preview",
        headers=admin_headers,
        files={"file": ("e2e.csv", csv_tpl.content, "text/csv")},
    ).json()
    assert csv_preview["valid_count"] == 3
    first_csv_q = csv_preview["valid_questions"][0]
    first_csv_q["marks"] = 3.0
    csv_commit = client.post(
        f"/api/v1/admin/imports/quizzes/{quiz_id}/commit",
        headers=admin_headers,
        json={
            "questions": [
                {
                    "question_type": first_csv_q["question_type"],
                    "statement": first_csv_q["statement"],
                    "marks": first_csv_q["marks"],
                    "explanation": first_csv_q["explanation"],
                    "source": "import",
                    "options": first_csv_q["options"],
                }
            ]
        },
    )
    assert csv_commit.status_code == 200

    # Method C: AI Generation (Mocked Gemini JSON -> Editable Review -> Commit)
    mock_ai = {
        "questions": [
            {
                "statement": "ACID transactions guarantee atomicity and durability.",
                "options": [
                    {"option_text": "True", "is_correct": True},
                    {"option_text": "False", "is_correct": False},
                ],
                "explanation": "A = Atomicity, C = Consistency, I = Isolation, D = Durability.",
            }
        ]
    }
    monkeypatch.setattr(gemini_service, "call_gemini_raw", lambda _s, _u: json.dumps(mock_ai))
    ai_preview = client.post(
        "/api/v1/admin/ai/generate",
        headers=admin_headers,
        json={
            "subject": "Databases",
            "topic": "ACID Properties",
            "num_questions": 1,
            "difficulty": "easy",
            "question_type": "true_false",
            "marks_per_question": 3,
        },
    ).json()
    assert ai_preview["generated_count"] == 1
    ai_q = ai_preview["questions"][0]
    ai_commit = client.post(
        f"/api/v1/admin/ai/quizzes/{quiz_id}/commit",
        headers=admin_headers,
        json={
            "questions": [
                {
                    "question_type": ai_q["question_type"],
                    "statement": ai_q["statement"],
                    "marks": ai_q["marks"],
                    "explanation": ai_q["explanation"],
                    "source": "ai",
                    "options": ai_q["options"],
                }
            ]
        },
    )
    assert ai_commit.status_code == 200
    assert float(ai_commit.json()["new_total_marks"]) == 10.0

    # Verify all 3 sources exist and quiz is still DRAFT until explicitly published
    quiz_detail = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert quiz_detail["status"] == "draft"
    assert {q["source"] for q in quiz_detail["questions"]} == {"manual", "import", "ai"}

    # 3. Assign Strictly to Created Student & Publish -> Triggers Automated Notification
    assert (
        client.put(
            f"/api/v1/admin/quizzes/{quiz_id}/assignments",
            headers=admin_headers,
            json={"assign_to_all": False, "student_ids": [student_id]},
        ).status_code
        == 200
    )
    pub_res = client.post(f"/api/v1/admin/quizzes/{quiz_id}/publish", headers=admin_headers, json={})
    assert pub_res.status_code == 200
    assert pub_res.json()["quiz"]["status"] == "active"
    assert pub_res.json()["notified_students_count"] == 1

    stu_notifs = client.get("/api/v1/notifications", headers=stu_headers).json()
    assert stu_notifs["unread_count"] >= 1
    assert any(n["notification_type"] == "quiz_assigned" for n in stu_notifs["items"])

    # 4. Student Starts Exam, Auto-Saves Q1, Moves to Q2 & Recovers Cleanly After Refresh
    start = client.post(f"/api/v1/student/quizzes/{quiz_id}/start", headers=stu_headers).json()
    attempt_id = start["attempt_id"]
    assert len(start["questions"]) == 3
    # Verify answer keys are NEVER leaked to students
    for q in start["questions"]:
        assert "explanation" not in q
        for opt in q["options"]:
            assert "is_correct" not in opt

    # Map correct option IDs from admin quiz detail
    correct_by_qid = {
        q["id"]: [o["id"] for o in q["options"] if o["is_correct"]]
        for q in quiz_detail["questions"]
    }
    q0_id = start["questions"][0]["id"]
    q1_id = start["questions"][1]["id"]
    q2_id = start["questions"][2]["id"]

    # Auto-save Q0 answer + advance position to index 1
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={
                "question_id": q0_id,
                "selected_option_ids": correct_by_qid[q0_id],
                "current_question_index": 1,
            },
        ).status_code
        == 200
    )

    # Simulate browser page refresh -> exact saved answer & position restored
    refreshed = client.get(f"/api/v1/student/attempts/{attempt_id}", headers=stu_headers).json()
    assert refreshed["current_question_index"] == 1
    assert refreshed["saved_answers"][str(q0_id)] == correct_by_qid[q0_id]

    # 5. Security Monitoring -> Warning #1 -> Auto-Suspension #2
    ev1 = client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "tab_switch", "details": "Switched away briefly"},
    ).json()
    assert ev1["attempt_status"] == "in_progress"
    assert ev1["warning_issued"] is True

    ev2 = client.post(
        f"/api/v1/student/attempts/{attempt_id}/security-events",
        headers=stu_headers,
        json={"event_type": "fullscreen_exit", "details": "Exited fullscreen"},
    ).json()
    assert ev2["attempt_status"] == "suspended"
    frozen_remaining = ev2["remaining_seconds"]

    # Suspended attempt strictly blocks answer writes
    assert (
        client.put(
            f"/api/v1/student/attempts/{attempt_id}/answers",
            headers=stu_headers,
            json={"question_id": q1_id, "selected_option_ids": correct_by_qid[q1_id]},
        ).status_code
        == 409
    )

    # 6. Reapproval Request -> Admin Approval with Warning -> Exact-Point Resume
    req = client.post(
        f"/api/v1/student/attempts/{attempt_id}/reapproval-request",
        headers=stu_headers,
        json={"student_explanation": "Browser notification popped up unexpectedly."},
    ).json()
    assert req["status"] == "pending"

    # Admin verifies pending notification & approves with a warning
    admin_notifs = client.get("/api/v1/notifications", headers=admin_headers).json()
    assert any(n["notification_type"] == "reapproval_request" for n in admin_notifs["items"])

    approve = client.post(
        f"/api/v1/admin/reapprovals/{req['id']}/approve",
        headers=admin_headers,
        json={
            "admin_response": "Reapproved. Keep fullscreen active.",
            "issue_warning": True,
            "warning_severity": "medium",
            "warning_message": "Further tab switches will cause another suspension.",
        },
    ).json()
    assert approve["status"] == "approved"
    assert approve["admin_response"] == "Reapproved. Keep fullscreen active."

    # Student resumes -> EXACT Attempt ID, Q0 saved answer, index=1, preserved remaining seconds!
    resumed = client.post(f"/api/v1/student/attempts/{attempt_id}/resume", headers=stu_headers).json()
    assert resumed["attempt_id"] == attempt_id
    assert resumed["status"] == "in_progress"
    assert resumed["current_question_index"] == 1
    assert resumed["saved_answers"][str(q0_id)] == correct_by_qid[q0_id]
    assert abs(resumed["remaining_seconds"] - frozen_remaining) <= 2

    # 7. Answer Remaining Questions & Safe Duplicate-Protected Submission
    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q1_id, "selected_option_ids": correct_by_qid[q1_id]},
    )
    client.put(
        f"/api/v1/student/attempts/{attempt_id}/answers",
        headers=stu_headers,
        json={"question_id": q2_id, "selected_option_ids": correct_by_qid[q2_id]},
    )

    submit1 = client.post(f"/api/v1/student/attempts/{attempt_id}/submit", headers=stu_headers)
    assert submit1.status_code == 200
    assert submit1.json()["status"] == "submitted"
    assert submit1.json()["result_visible"] is False
    assert submit1.json()["result"] is None

    # Duplicate submission must be explicitly blocked with 409 Conflict
    submit2 = client.post(f"/api/v1/student/attempts/{attempt_id}/submit", headers=stu_headers)
    assert submit2.status_code == 409

    # 8. Result Release Gate, Exports, Analytics & Notifications Verification
    assert client.get(f"/api/v1/student/results/{attempt_id}", headers=stu_headers).status_code == 403

    rel = client.patch(
        f"/api/v1/admin/results/quizzes/{quiz_id}/visibility",
        headers=admin_headers,
        json={"result_visible": True},
    )
    assert rel.status_code == 200

    scorecard = client.get(f"/api/v1/student/results/{attempt_id}", headers=stu_headers).json()
    assert float(scorecard["summary"]["percentage"]) == 100.0
    assert scorecard["summary"]["is_passed"] is True
    assert len(scorecard["questions"]) == 3

    xlsx = client.get(f"/api/v1/admin/results/export?format=xlsx&quiz_id={quiz_id}", headers=admin_headers)
    assert xlsx.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx.content))
    assert wb.active.max_row == 2

    analytics = client.get(f"/api/v1/admin/analytics?quiz_id={quiz_id}", headers=admin_headers).json()
    assert analytics["kpis"]["total_evaluated"] == 1
    assert analytics["kpis"]["average_score_pct"] == 100.0
    assert analytics["kpis"]["pass_percentage"] == 100.0
    assert analytics["kpis"]["total_security_events"] == 2
    assert analytics["kpis"]["total_suspensions"] == 1
    assert len(analytics["question_wise"]) == 3

    # Clear notifications via read-all for both users
    assert client.patch("/api/v1/notifications/read-all", headers=stu_headers).json()["unread_count"] == 0
    assert client.patch("/api/v1/notifications/read-all", headers=admin_headers).json()["unread_count"] == 0
