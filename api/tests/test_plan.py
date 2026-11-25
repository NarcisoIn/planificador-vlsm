"""POST /api/plan con el motor simulado: éxito, errores de dominio y fallas."""

import json

import pytest
from conftest import FIXTURE_CASES, assert_contract, fixture_request, fixture_response
from fastapi.testclient import TestClient


@pytest.mark.parametrize("case", FIXTURE_CASES)
def test_fixture_cases_return_engine_body(client: TestClient, case: str) -> None:
    expected = fixture_response(case)
    response = client.post("/api/plan", json=fixture_request(case))

    assert response.status_code == (200 if expected["ok"] else 422)
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == expected
    assert_contract(response.json())


def test_domain_error_is_422_with_code_message_field(client: TestClient) -> None:
    response = client.post("/api/plan", json=fixture_request("no-cabe"))

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "DOES_NOT_FIT"
    assert error["field"] == "requirements[3]"
    assert error["message"].startswith('No cabe "Bodega"')


def test_engine_receives_only_contract_fields(client: TestClient, engine_record) -> None:
    request = fixture_request("crecimiento")
    response = client.post("/api/plan", json=request)

    assert response.status_code == 200
    sent = json.loads(engine_record.read_bytes())
    assert sent == request


def test_engine_exit_2_maps_to_400(client: TestClient, fake_mode) -> None:
    fake_mode("exit2")
    response = client.post("/api/plan", json=fixture_request("empresa"))

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"
    assert_contract(response.json())


@pytest.mark.parametrize(
    "mode", ["timeout", "crash", "exit3", "garbage", "empty", "bad-shape", "internal-exit1"]
)
def test_engine_failures_map_to_502_without_traces(
    client: TestClient, fake_mode, mode: str
) -> None:
    fake_mode(mode)
    response = client.post("/api/plan", json=fixture_request("empresa"))

    assert response.status_code == 502
    body = response.json()
    assert_contract(body)
    assert body["error"]["code"] == "INTERNAL_ERROR"
    assert "field" not in body["error"]
    text = response.text
    for leak in ("Traceback", "fake_engine", "postcondición simulada", "/home/", "<html>"):
        assert leak not in text


def test_unknown_network_in_fake_engine_is_502(client: TestClient) -> None:
    request = fixture_request("empresa") | {"baseNetwork": "10.99.0.0/16"}
    response = client.post("/api/plan", json=request)

    assert response.status_code == 502
    assert_contract(response.json())


@pytest.mark.parametrize(
    "engine_bin",
    ["", "/ruta/que/no/existe/engine", "__NOT_EXECUTABLE__"],
    ids=["sin-variable", "inexistente", "no-ejecutable"],
)
def test_missing_or_unusable_engine_is_502(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path, engine_bin: str
) -> None:
    if engine_bin == "__NOT_EXECUTABLE__":
        target = tmp_path / "engine"
        target.write_text("no ejecutable")
        target.chmod(0o644)
        engine_bin = str(target)
    monkeypatch.setenv("ENGINE_BIN", engine_bin)

    response = client.post("/api/plan", json=fixture_request("empresa"))

    assert response.status_code == 502
    assert_contract(response.json())
    assert str(tmp_path) not in response.text
    assert "/ruta/que/no/existe" not in response.text


def test_unexpected_api_error_is_500_without_trace(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(_payload: bytes) -> None:
        raise RuntimeError("detalle interno secreto")

    monkeypatch.setattr("app.engine.run_engine", boom)
    response = client.post("/api/plan", json=fixture_request("empresa"))

    assert response.status_code == 500
    assert_contract(response.json())
    assert "secreto" not in response.text
