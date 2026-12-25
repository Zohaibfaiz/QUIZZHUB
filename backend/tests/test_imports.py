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
def import_client():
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
                full_name="Import Admin",
                role=UserRole.ADMIN.value,
                is_active=True,
            ),
            User(
                email="student@quizzhub.edu",
                password_hash=hash_password("Student@1234"),
                full_name="Import Student",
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


def test_student_blocked_from_imports(import_client):
    client, _, student_headers = import_client
    assert client.get("/api/v1/admin/imports/template", headers=student_headers).status_code == 403


def test_download_and_preview_xlsx_and_csv_templates_and_commit(import_client):
    client, admin_headers, _ = import_client

    # Create target draft quiz
    quiz_id = client.post(
        "/api/v1/admin/quizzes",
        headers=admin_headers,
        json={"title": "Imported Systems Quiz", "subject": "Systems", "duration_minutes": 30},
    ).json()["id"]

    # 1. Download .xlsx template & feed directly into preview
    xlsx_res = client.get("/api/v1/admin/imports/template?format=xlsx", headers=admin_headers)
    assert xlsx_res.status_code == 200
    assert "spreadsheetml" in xlsx_res.headers["content-type"]

    xlsx_preview = client.post(
        "/api/v1/admin/imports/preview",
        headers=admin_headers,
        files={
            "file": (
                "sample.xlsx",
                xlsx_res.content,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert xlsx_preview.status_code == 200
    preview_data = xlsx_preview.json()
    assert preview_data["file_format"] == "xlsx"
    assert preview_data["total_rows"] == 3
    assert preview_data["valid_count"] == 3
    assert preview_data["invalid_count"] == 0
    assert preview_data["errors"] == []

    # 2. Download .csv template & feed directly into preview
    csv_res = client.get("/api/v1/admin/imports/template?format=csv", headers=admin_headers)
    assert csv_res.status_code == 200
    csv_preview = client.post(
        "/api/v1/admin/imports/preview",
        headers=admin_headers,
        files={"file": ("sample.csv", csv_res.content, "text/csv")},
    )
    assert csv_preview.status_code == 200
    assert csv_preview.json()["valid_count"] == 3

    # 3. Edit first question marks & commit all 3 valid questions atomically
    questions_to_save = preview_data["valid_questions"]
    questions_to_save[0]["marks"] = 5.0
    commit_payload = {
        "questions": [
            {
                "question_type": q["question_type"],
                "statement": q["statement"],
                "marks": q["marks"],
                "explanation": q["explanation"],
                "source": "import",
                "options": q["options"],
            }
            for q in questions_to_save
        ]
    }
    commit_res = client.post(
        f"/api/v1/admin/imports/quizzes/{quiz_id}/commit",
        headers=admin_headers,
        json=commit_payload,
    )
    assert commit_res.status_code == 200
    commit_body = commit_res.json()
    assert commit_body["imported_count"] == 3
    # 5 + 1 + 3 = 9.00
    assert float(commit_body["new_total_marks"]) == 9.0

    # Verify stored source == 'import' in quiz detail
    quiz_detail = client.get(f"/api/v1/admin/quizzes/{quiz_id}", headers=admin_headers).json()
    assert quiz_detail["questions_count"] == 3
    assert all(q["source"] == "import" for q in quiz_detail["questions"])


def test_invalid_rows_and_bad_files_never_imported_silently(import_client):
    client, admin_headers, _ = import_client

    # Unsupported extension
    bad_ext = client.post(
        "/api/v1/admin/imports/preview",
        headers=admin_headers,
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # Missing required columns
    bad_cols = client.post(
        "/api/v1/admin/imports/preview",
        headers=admin_headers,
        files={"file": ("missing.csv", b"statement,marks\nQuestion?,2\n", "text/csv")},
    )
    assert bad_cols.status_code == 400
    assert "missing required column" in bad_cols.json()["detail"].lower()

    # Mixed valid + 3 distinct invalid rows
    mixed_csv = (
        "question_type,statement,option_a,option_b,option_c,option_d,correct_answer,marks,explanation\n"
        "mcq,Valid question here?,Red,Blue,Green,,B,2,Valid row\n"
        "unknown_type,Bad type question?,A,B,,,A,1,\n"
        "mcq,MCQ with two right answers?,A,B,C,,\"A,B\",1,\n"
        "mcq,Bad answer key reference?,Yes,No,,,D,-5,\n"
    ).encode("utf-8")

    preview = client.post(
        "/api/v1/admin/imports/preview",
        headers=admin_headers,
        files={"file": ("mixed.csv", mixed_csv, "text/csv")},
    )
    assert preview.status_code == 200
    body = preview.json()
    assert body["total_rows"] == 4
    assert body["valid_count"] == 1
    assert body["invalid_count"] == 3
    assert len(body["errors"]) >= 4  # Row 5 has both bad marks and bad answer key
    error_rows = {e["row_number"] for e in body["errors"]}
    assert error_rows == {3, 4, 5}
