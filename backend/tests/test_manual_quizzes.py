import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.dependencies.db import get_db
from app.main import app
from app.models import User, UserRole
from app.utils.security import hash_password


@pytest.fixture()
def quiz_client():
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
                full_name="Quiz Admin",
                role=UserRole.ADMIN.value,
                is_active=True,
            ),
            User(
                email="student@quizzhub.edu",
                password_hash=hash_password("Student@1234"),
                full_name="Quiz Student",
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


def test_student_cannot_access_admin_quiz_builder(quiz_client):
    client, _, student_headers = quiz_client
    assert client.get("/api/v1/admin/quizzes", headers=student_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/admin/quizzes",
            headers=student_headers,
            json={"title": "Hacked Quiz", "subject": "Security", "duration_minutes": 10},
        ).status_code
        == 403
    )


def test_manual_quiz_and_all_question_types_lifecycle(quiz_client):
    client, admin_headers, _ = quiz_client

    # 1. Create Draft Quiz
    res = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={
            "title": "Database Systems Midterm",
            "subject": "Databases",
            "description": "Covers SQL, ACID, and indexing",
            "duration_minutes": 45,
            "passing_marks": 3,
            "max_attempts": 1,
            "randomize_questions": True,
            "randomize_options": True,
            "negative_marking": True,
            "negative_mark_value": 0.25,
            "result_visible": False,
        },
    )
    assert res.status_code == 201
    quiz = res.json()
    quiz_id = quiz["id"]
    assert quiz["status"] == "draft"
    assert float(quiz["total_marks"]) == 0.0

    # 2. Add MCQ (2 marks)
    q1 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which SQL clause filters grouped rows?",
            "marks": 2,
            "explanation": "HAVING filters after GROUP BY aggregation.",
            "options": [
                {"option_text": "WHERE", "is_correct": False},
                {"option_text": "HAVING", "is_correct": True},
                {"option_text": "ORDER BY", "is_correct": False},
                {"option_text": "DISTINCT", "is_correct": False},
            ],
        },
    )
    assert q1.status_code == 201
    q1_id = q1.json()["id"]

    # 3. Add True/False (1 mark)
    q2 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "true_false",
            "statement": "A primary key column can contain NULL values.",
            "marks": 1,
            "options": [
                {"option_text": "True", "is_correct": False},
                {"option_text": "False", "is_correct": True},
            ],
        },
    )
    assert q2.status_code == 201
    q2_id = q2.json()["id"]

    # 4. Add Multiple Select (3 marks)
    q3 = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "multi_select",
            "statement": "Which of the following are ACID transaction properties?",
            "marks": 3,
            "options": [
                {"option_text": "Atomicity", "is_correct": True},
                {"option_text": "Isolation", "is_correct": True},
                {"option_text": "Fragmentation", "is_correct": False},
                {"option_text": "Durability", "is_correct": True},
            ],
        },
    )
    assert q3.status_code == 201
    q3_id = q3.json()["id"]

    # Verify auto-calculated total_marks == 6.00
    detail = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert detail["questions_count"] == 3
    assert float(detail["total_marks"]) == 6.0
    assert [q["id"] for q in detail["questions"]] == [q1_id, q2_id, q3_id]

    # 5. Reorder questions (q3, q1, q2)
    reordered = client.patch(
        f"/api/v1/admin/quizzes/{quiz_id}/questions/reorder",
        headers=admin_headers,
        json={"question_ids": [q3_id, q1_id, q2_id]},
    )
    assert reordered.status_code == 200
    assert [q["id"] for q in reordered.json()["questions"]] == [q3_id, q1_id, q2_id]

    # Invalid reorder payload rejected
    bad_reorder = client.patch(
        f"/api/v1/admin/quizzes/{quiz_id}/questions/reorder",
        headers=admin_headers,
        json={"question_ids": [q3_id]},
    )
    assert bad_reorder.status_code == 400

    # 6. Edit q1 marks from 2 -> 4 and verify total_marks == 8.00
    edited = client.put(
        f"/api/v1/admin/quizzes/{quiz_id}/questions/{q1_id}",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Which SQL clause filters aggregated groups?",
            "marks": 4,
            "options": [
                {"option_text": "HAVING", "is_correct": True},
                {"option_text": "LIMIT", "is_correct": False},
            ],
        },
    )
    assert edited.status_code == 200
    detail2 = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert float(detail2["total_marks"]) == 8.0

    # 7. Delete q2 (1 mark) -> remaining total_marks == 7.00 & compact order_index [0, 1]
    del_q = client.delete(f"/api/v1/admin/quizzes/{quiz_id}/questions/{q2_id}", headers=admin_headers)
    assert del_q.status_code == 200
    detail3 = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert float(detail3["total_marks"]) == 7.0
    assert [q["order_index"] for q in detail3["questions"]] == [0, 1]

    # 8. Update quiz settings + search list + delete quiz
    upd_quiz = client.put(
        f"/api/v1/admin/quizzes/{quiz_id}",
        headers=admin_headers,
        json={"title": "Advanced Databases Midterm", "passing_marks": 4},
    )
    assert upd_quiz.status_code == 200
    assert upd_quiz.json()["title"] == "Advanced Databases Midterm"

    listed = client.get("/api/v1/admin/quizzes?q=Advanced", headers=admin_headers).json()
    assert listed["total"] == 1
    assert listed["draft_count"] == 1

    assert client.delete(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).status_code == 200
    assert client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).status_code == 404


def test_question_type_validation_rules(quiz_client):
    client, admin_headers, _ = quiz_client
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={"title": "Validation Quiz", "subject": "QA", "duration_minutes": 15},
    ).json()["id"]

    # MCQ with 2 correct answers -> 422
    bad_mcq = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "mcq",
            "statement": "Invalid MCQ with two right answers?",
            "marks": 1,
            "options": [
                {"option_text": "A", "is_correct": True},
                {"option_text": "B", "is_correct": True},
            ],
        },
    )
    assert bad_mcq.status_code == 422

    # True/False with 3 options -> 422
    bad_tf = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "true_false",
            "statement": "Invalid true false?",
            "marks": 1,
            "options": [
                {"option_text": "True", "is_correct": True},
                {"option_text": "False", "is_correct": False},
                {"option_text": "Maybe", "is_correct": False},
            ],
        },
    )
    assert bad_tf.status_code == 422

    # Multi-select with 0 correct answers -> 422
    bad_ms = client.post(
        f"/api/v1/admin/quizzes/{quiz_id}/questions",
        headers=admin_headers,
        json={
            "question_type": "multi_select",
            "statement": "Invalid multi select?",
            "marks": 1,
            "options": [
                {"option_text": "A", "is_correct": False},
                {"option_text": "B", "is_correct": False},
            ],
        },
    )
    assert bad_ms.status_code == 422
