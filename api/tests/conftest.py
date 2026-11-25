"""Configuración común de las pruebas.

Las pruebas unitarias usan el motor simulado (`fake_engine.py`). Las de
integración (`@pytest.mark.integration`) usan el `ENGINE_BIN` del entorno con
el que se lanzó pytest y se saltan si no apunta a un ejecutable.
"""

import json
import os
import stat
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator

from app import engine
from app.main import create_app

TESTS_DIR = Path(__file__).resolve().parent
CONTRACTS_DIR = TESTS_DIR.parents[1] / "contracts"
FIXTURES_DIR = CONTRACTS_DIR / "fixtures"
FAKE_ENGINE = TESTS_DIR / "fake_engine.py"

# Se captura antes de que las pruebas unitarias lo sustituyan con monkeypatch.
REAL_ENGINE_BIN = os.environ.get("ENGINE_BIN", "").strip()

FIXTURE_CASES = sorted(
    p.name.removesuffix(".request.json") for p in FIXTURES_DIR.glob("*.request.json")
)


def real_engine_available() -> bool:
    return (
        bool(REAL_ENGINE_BIN)
        and Path(REAL_ENGINE_BIN).is_file()
        and os.access(REAL_ENGINE_BIN, os.X_OK)
    )


def load_json(path: Path) -> object:
    return json.loads(path.read_text(encoding="utf-8"))


def fixture_request(case: str) -> dict:
    return load_json(FIXTURES_DIR / f"{case}.request.json")  # type: ignore[return-value]


def fixture_response(case: str) -> dict:
    return load_json(FIXTURES_DIR / f"{case}.response.json")  # type: ignore[return-value]


@pytest.fixture(autouse=True)
def _unit_environment(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> None:
    """Entorno controlado: motor simulado, sin STATIC_DIR y CORS por omisión."""
    monkeypatch.delenv("STATIC_DIR", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    monkeypatch.delenv("FAKE_ENGINE_MODE", raising=False)
    monkeypatch.delenv("FAKE_ENGINE_RECORD", raising=False)
    if request.node.get_closest_marker("integration"):
        if not real_engine_available():
            pytest.skip("ENGINE_BIN no apunta a un ejecutable: se omite la integración")
        monkeypatch.setenv("ENGINE_BIN", REAL_ENGINE_BIN)
        return
    mode = FAKE_ENGINE.stat().st_mode
    if not mode & stat.S_IXUSR:
        FAKE_ENGINE.chmod(mode | stat.S_IXUSR)
    monkeypatch.setenv("ENGINE_BIN", str(FAKE_ENGINE))


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(), raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture
def fake_mode(monkeypatch: pytest.MonkeyPatch):
    """Cambia el modo del motor simulado (timeout, crash, exit3, ...)."""

    def set_mode(mode: str) -> None:
        monkeypatch.setenv("FAKE_ENGINE_MODE", mode)
        if mode == "timeout":
            monkeypatch.setattr(engine, "ENGINE_TIMEOUT_SECONDS", 0.5)

    return set_mode


@pytest.fixture
def engine_record(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Archivo donde el motor simulado guarda lo que recibe por stdin."""
    path = tmp_path / "stdin.json"
    monkeypatch.setenv("FAKE_ENGINE_RECORD", str(path))
    return path


def _validator(name: str) -> Draft202012Validator:
    schema = load_json(CONTRACTS_DIR / name)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)


REQUEST_VALIDATOR = _validator("plan-request.schema.json")
RESPONSE_VALIDATOR = _validator("plan-response.schema.json")


def assert_contract(body: object) -> None:
    """Toda respuesta de /api/plan debe validar contra plan-response.schema.json."""
    errors = sorted(RESPONSE_VALIDATOR.iter_errors(body), key=lambda e: list(e.path))
    assert not errors, [f"{list(e.path)}: {e.message}" for e in errors]
