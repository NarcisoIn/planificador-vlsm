"""GET /api/health: estado y versión del motor."""

import pytest
from fastapi.testclient import TestClient


def test_health_reports_engine_version(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "engineVersion": "0.1.0"}


@pytest.mark.parametrize("engine_bin", ["", "/ruta/que/no/existe/engine"])
def test_health_without_engine_is_503(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, engine_bin: str
) -> None:
    monkeypatch.setenv("ENGINE_BIN", engine_bin)

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "engineVersion": None}
    assert "/ruta" not in response.text


def test_health_when_version_fails_is_503(client: TestClient, fake_mode) -> None:
    fake_mode("version-fail")

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json()["status"] == "unavailable"
