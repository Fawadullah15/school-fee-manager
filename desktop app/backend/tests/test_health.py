import sys
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure root is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    if response.headers.get("content-type", "").startswith("application/json"):
        data = response.json()
        assert "message" in data
    else:
        # Static frontend bundle is mounted
        assert "<html" in response.text.lower()


def test_health_endpoint():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["database_connected"] is True
    assert data["app_name"] == "School Fee Management System"
    assert "timestamp" in data
