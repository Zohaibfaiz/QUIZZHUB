import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.ai import gemini_service
from app.ai.prompt_builder import build_quiz_generation_prompt
from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import User, UserRole
from app.schemas.ai import AIGenerateRequest
from app.utils.security import hash_password


@pytest.fixture()
def ai_client():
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
    db.add_all(
        [
            User(
                email="admin@quizzhub.edu",
                password_hash=hash_password("Admin@1234"),
                full_name="AI Admin",
                role=UserRole.ADMIN.value,
                is_active=True,
            ),
            User(
                email="student@quizzhub.edu",
                password_hash=hash_password("Student@1234"),
                full_name="AI Student",
                role=UserRole.STUDENT.value,
                is_active=True,
            ),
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
            stu_tok = client.post(
                "/api/v1/auth/login",
                json={"email": "student@quizzhub.edu", "password": "Student@1234"},
            ).json()["access_token"]
            yield (
                client,
                {"Authorization": f"Bearer {admin_tok}"},
                {"Authorization": f"Bearer {stu_tok}"},
            )
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_student_blocked_from_ai_endpoints(ai_client):
    client, _, student_headers = ai_client
    assert client.get("/api/v1/admin/ai/status", headers=student_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/admin/ai/generate",
            headers=student_headers,
            json={"subject": "CS", "topic": "Trees", "num_questions": 3},
        ).status_code
        == 403
    )


def test_ai_status_never_exposes_key_and_missing_key_returns_503(ai_client, monkeypatch):
    client, admin_headers, _ = ai_client
    monkeypatch.setattr(gemini_service.settings, "GEMINI_API_KEY", "")

    status_res = client.get("/api/v1/admin/ai/status", headers=admin_headers)
    assert status_res.status_code == 200
    body = status_res.json()
    assert body["configured"] is False
    assert "api_key" not in body

    gen_res = client.post(
        "/api/v1/admin/ai/generate",
        headers=admin_headers,
        json={"subject": "CS", "topic": "Operating Systems", "num_questions": 2},
    )
    assert gen_res.status_code == 503
    assert "GEMINI_API_KEY" in gen_res.json()["detail"]


def test_ai_generate_validates_drops_invalid_and_requires_explicit_admin_commit(
    ai_client, monkeypatch
):
    client, admin_headers, _ = ai_client

    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={"title": "AI Reviewed Networking Quiz", "subject": "Networking", "duration_minutes": 25},
    ).json()["id"]

    # Simulate Gemini returning 2 valid MCQs + 1 invalid MCQ (2 correct options)
    mock_gemini_payload = {
        "questions": [
            {
                "statement": "Which protocol provides reliable, ordered delivery over IP?",
                "options": [
                    {"option_text": "UDP", "is_correct": False},
                    {"option_text": "TCP", "is_correct": True},
                    {"option_text": "ICMP", "is_correct": False},
                    {"option_text": "ARP", "is_correct": False},
                ],
                "explanation": "TCP uses sequence numbers, ACKs, and retransmissions.",
            },
            {
                "statement": "Invalid AI MCQ with two correct answers",
                "options": [
                    {"option_text": "A", "is_correct": True},
                    {"option_text": "B", "is_correct": True},
                ],
                "explanation": "Should be dropped by backend validator.",
            },
            {
                "statement": "Which OSI layer handles logical IP routing?",
                "options": [
                    {"option_text": "Physical Layer", "is_correct": False},
                    {"option_text": "Data Link Layer", "is_correct": False},
                    {"option_text": "Network Layer", "is_correct": True},
                    {"option_text": "Session Layer", "is_correct": False},
                ],
                "explanation": "Layer 3 (Network) handles IP addressing and routing.",
            },
        ]
    }
    monkeypatch.setattr(
        gemini_service,
        "call_gemini_raw",
        lambda _sys, _usr: json.dumps(mock_gemini_payload),
    )

    gen_res = client.post(
        "/api/v1/admin/ai/generate",
        headers=admin_headers,
        json={
            "subject": "Networking",
            "topic": "TCP/IP and OSI Model",
            "num_questions": 3,
            "difficulty": "medium",
            "question_type": "mcq",
            "marks_per_question": 2,
            "study_material": "TCP is connection-oriented; IP lives at OSI Layer 3.",
        },
    )
    assert gen_res.status_code == 200
    preview = gen_res.json()
    assert preview["generated_count"] == 2
    assert preview["dropped_invalid_count"] == 1
    assert len(preview["questions"]) == 2
    assert "never saved or published automatically" in preview["review_notice"].lower()

    # CRITICAL RULE: Quiz must still have 0 questions & stay draft until Admin explicitly commits
    quiz_before = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert quiz_before["questions_count"] == 0
    assert quiz_before["status"] == "draft"

    # Admin edits first question and approves/commits
    approved_questions = preview["questions"]
    approved_questions[0]["statement"] = "Edited by Admin: Which transport protocol guarantees ordered delivery?"
    commit_res = client.post(
        f"/api/v1/admin/ai/quizzes/{quiz_id}/commit",
        headers=admin_headers,
        json={
            "questions": [
                {
                    "question_type": q["question_type"],
                    "statement": q["statement"],
                    "marks": q["marks"],
                    "explanation": q["explanation"],
                    "source": "ai",
                    "options": q["options"],
                }
                for q in approved_questions
            ]
        },
    )
    assert commit_res.status_code == 200
    assert commit_res.json()["imported_count"] == 2
    assert float(commit_res.json()["new_total_marks"]) == 4.0

    # Quiz now stores reviewed questions with source='ai' and STILL remains draft (not auto-published!)
    quiz_after = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert quiz_after["questions_count"] == 2
    assert quiz_after["status"] == "draft"
    assert all(q["source"] == "ai" for q in quiz_after["questions"])


def test_malformed_ai_json_handled_gracefully(ai_client, monkeypatch):
    client, admin_headers, _ = ai_client
    monkeypatch.setattr(gemini_service, "call_gemini_raw", lambda _s, _u: "not valid { json")

    res = client.post(
        "/api/v1/admin/ai/generate",
        headers=admin_headers,
        json={"subject": "Math", "topic": "Linear Algebra", "num_questions": 2},
    )
    assert res.status_code == 502
    assert "malformed json" in res.json()["detail"].lower()


def test_prompt_builder_includes_optional_context():
    req = AIGenerateRequest(
        subject="Biology",
        topic="Cell Mitosis",
        num_questions=4,
        difficulty="hard",
        question_type="multi_select",
        topic_description="Focus on metaphase checkpoints",
        study_material="Spindle fibers align chromosomes at the metaphase plate.",
    )
    sys_prompt, user_prompt = build_quiz_generation_prompt(req)
    assert "examiner" in sys_prompt.lower()
    assert "HARD" in user_prompt
    assert "multi_select" in user_prompt
    assert "metaphase checkpoints" in user_prompt
    assert "metaphase plate" in user_prompt
