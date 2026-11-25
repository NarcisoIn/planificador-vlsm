"""CORS y servicio del frontend compilado (STATIC_DIR)."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

DEV_ORIGIN = "http://localhost:5173"


def preflight(client: TestClient, origin: str):
    return client.options(
        "/api/plan",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )


def test_cors_allows_vite_dev_origin_by_default(client: TestClient) -> None:
    response = preflight(client, DEV_ORIGIN)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == DEV_ORIGIN
    get = client.get("/api/health", headers={"Origin": DEV_ORIGIN})
    assert get.headers["access-control-allow-origin"] == DEV_ORIGIN


def test_cors_rejects_other_origins(client: TestClient) -> None:
    response = preflight(client, "http://evil.example")

    assert "access-control-allow-origin" not in response.headers
    get = client.get("/api/health", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in get.headers


def test_cors_origins_are_configurable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "http://127.0.0.1:4173, *")
    with TestClient(create_app()) as client:
        allowed = preflight(client, "http://127.0.0.1:4173")
        assert allowed.headers["access-control-allow-origin"] == "http://127.0.0.1:4173"
        assert "access-control-allow-origin" not in preflight(client, DEV_ORIGIN).headers
        assert "access-control-allow-origin" not in preflight(client, "http://x.example").headers


def test_cors_can_be_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "")
    with TestClient(create_app()) as client:
        get = client.get("/api/health", headers={"Origin": DEV_ORIGIN})
        assert "access-control-allow-origin" not in get.headers


@pytest.fixture
def static_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text("<!doctype html><title>VLSM</title>", encoding="utf-8")
    (root / "assets" / "app.js").write_text("console.log('ok')", encoding="utf-8")
    (tmp_path / "secreto.txt").write_text("no debe verse", encoding="utf-8")
    monkeypatch.setenv("STATIC_DIR", str(root))
    return root


def test_static_dir_serves_frontend_with_spa_fallback(static_dir: Path) -> None:
    with TestClient(create_app()) as client:
        index = client.get("/")
        assert index.status_code == 200
        assert "<title>VLSM</title>" in index.text

        asset = client.get("/assets/app.js")
        assert asset.status_code == 200
        assert asset.text == "console.log('ok')"

        fallback = client.get("/plan/resultados")
        assert fallback.status_code == 200
        assert "<title>VLSM</title>" in fallback.text

        # La API sigue funcionando y sus rutas desconocidas no caen al index.
        assert client.get("/api/health").json()["status"] == "ok"
        assert client.get("/api/no-existe").status_code == 404


def test_static_dir_blocks_path_traversal(static_dir: Path) -> None:
    with TestClient(create_app()) as client:
        for path in ("/../secreto.txt", "/%2e%2e/secreto.txt", "/assets/..%2f..%2fsecreto.txt"):
            response = client.get(path)
            assert "no debe verse" not in response.text


def test_production_has_no_cors_by_default(static_dir: Path) -> None:
    with TestClient(create_app()) as client:
        get = client.get("/api/health", headers={"Origin": DEV_ORIGIN})
        assert "access-control-allow-origin" not in get.headers


def test_without_static_dir_root_is_404(client: TestClient) -> None:
    assert client.get("/").status_code == 404


def test_missing_static_dir_is_ignored(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("STATIC_DIR", str(tmp_path / "no-existe"))
    with TestClient(create_app()) as client:
        assert client.get("/").status_code == 404
        assert client.get("/api/health").status_code == 200
