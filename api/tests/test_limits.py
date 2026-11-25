"""Límites y seguridad: tamaño del cuerpo, número de requerimientos y subprocess."""

import ast
import json
import subprocess
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from conftest import assert_contract, fixture_request, fixture_response
from fastapi.testclient import TestClient

from app import config, engine

APP_DIR = Path(__file__).resolve().parents[1] / "app"


def padded_body(size: int) -> bytes:
    """Solicitud válida (empresa) rellenada con espacios hasta `size` bytes."""
    raw = json.dumps(fixture_request("empresa")).encode()
    return raw + b" " * (size - len(raw))


def requirements(count: int) -> dict:
    return {
        "baseNetwork": "10.0.0.0/8",
        "requirements": [{"name": f"Red {i}", "hosts": 2} for i in range(count)],
    }


def test_body_of_exactly_64_kb_is_accepted(client: TestClient) -> None:
    body = padded_body(config.MAX_BODY_BYTES)
    assert len(body) == 64 * 1024

    response = client.post("/api/plan", content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 200
    assert response.json() == fixture_response("empresa")


def test_body_over_64_kb_is_400(client: TestClient, engine_record: Path) -> None:
    body = padded_body(config.MAX_BODY_BYTES + 1)

    response = client.post("/api/plan", content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 400
    assert_contract(response.json())
    assert response.json()["error"]["code"] == "INVALID_INPUT"
    assert "64 KB" in response.json()["error"]["message"]
    assert not engine_record.exists(), "el motor no debe invocarse"


def test_body_over_64_kb_without_content_length_is_400(client: TestClient) -> None:
    body = padded_body(config.MAX_BODY_BYTES + 1)

    def chunks():
        for start in range(0, len(body), 4096):
            yield body[start : start + 4096]

    response = client.post(
        "/api/plan", content=chunks(), headers={"Content-Type": "application/json"}
    )

    assert "content-length" not in {k.lower() for k in response.request.headers}
    assert response.status_code == 400
    assert "64 KB" in response.json()["error"]["message"]


def test_256_requirements_reach_the_engine(client: TestClient, engine_record: Path) -> None:
    client.post("/api/plan", json=requirements(256))

    sent = json.loads(engine_record.read_bytes())
    assert len(sent["requirements"]) == 256


def test_257_requirements_are_400(client: TestClient, engine_record: Path) -> None:
    response = client.post("/api/plan", json=requirements(257))

    assert response.status_code == 400
    error = response.json()["error"]
    assert error == {
        "code": "INVALID_INPUT",
        "message": "Se permiten como máximo 256 requerimientos",
        "field": "requirements",
    }
    assert not engine_record.exists()


def test_engine_is_called_without_shell(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    stdout = json.dumps(fixture_response("empresa")).encode()
    run = MagicMock(return_value=subprocess.CompletedProcess(args=[], returncode=0, stdout=stdout))
    monkeypatch.setattr(engine.subprocess, "run", run)
    monkeypatch.setenv("ENGINE_BIN", "/opt/vlsm/engine")

    response = client.post("/api/plan", json=fixture_request("empresa"))

    assert response.status_code == 200
    run.assert_called_once()
    args, kwargs = run.call_args
    assert args == (["/opt/vlsm/engine", "plan"],)
    assert kwargs.get("shell", False) is False
    assert kwargs["capture_output"] is True
    assert kwargs["timeout"] == 5
    assert json.loads(kwargs["input"]) == fixture_request("empresa")


def test_health_calls_engine_without_shell(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = MagicMock(
        return_value=subprocess.CompletedProcess(args=[], returncode=0, stdout=b"0.1.0\n")
    )
    monkeypatch.setattr(engine.subprocess, "run", run)
    monkeypatch.setenv("ENGINE_BIN", "/opt/vlsm/engine")

    assert client.get("/api/health").status_code == 200
    args, kwargs = run.call_args
    assert args == (["/opt/vlsm/engine", "--version"],)
    assert kwargs.get("shell", False) is False
    assert kwargs["timeout"] == 5


def test_hostile_name_travels_only_as_stdin_data(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    hostile = 'x" ; /system reset-configuration; $(rm -rf /) `id`'
    request = fixture_request("empresa")
    request["requirements"][0]["name"] = hostile
    run = MagicMock(
        return_value=subprocess.CompletedProcess(
            args=[], returncode=0, stdout=json.dumps(fixture_response("empresa")).encode()
        )
    )
    monkeypatch.setattr(engine.subprocess, "run", run)

    client.post("/api/plan", json=request)

    args, kwargs = run.call_args
    assert hostile not in " ".join(args[0])
    assert json.loads(kwargs["input"])["requirements"][0]["name"] == hostile


def test_source_never_uses_a_shell() -> None:
    """Revisión estática: ninguna llamada usa `shell=` ni os.system/os.popen."""
    for source in APP_DIR.glob("*.py"):
        tree = ast.parse(source.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                assert all(kw.arg != "shell" for kw in node.keywords), source
                func = node.func
                if isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
                    assert (func.value.id, func.attr) not in {
                        ("os", "system"),
                        ("os", "popen"),
                    }, source
