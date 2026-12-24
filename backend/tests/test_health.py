from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    payload = response.json()
    assert "QUIZZHUB" in payload["application"]
    assert payload["health"] == "/api/v1/health"


def test_health_endpoint_structure():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] in ("healthy", "degraded")
    assert "database_connected" in payload
    assert "server_time_utc" in payload
