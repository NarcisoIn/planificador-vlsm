"""Integración con el binario real del motor.

Se ejecutan con `ENGINE_BIN=/ruta/al/engine pytest -m integration` y se saltan
si `ENGINE_BIN` no apunta a un ejecutable.
"""

import pytest
from conftest import FIXTURE_CASES, assert_contract, fixture_request, fixture_response
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


def test_real_engine_health(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["engineVersion"]


@pytest.mark.parametrize("case", FIXTURE_CASES)
def test_real_engine_matches_fixtures(client: TestClient, case: str) -> None:
    expected = fixture_response(case)
    response = client.post("/api/plan", json=fixture_request(case))

    assert response.status_code == (200 if expected["ok"] else 422)
    assert_contract(response.json())
    assert response.json() == expected


@pytest.mark.parametrize(
    ("request_body", "code"),
    [
        (
            {"baseNetwork": "10.20.0.1/16", "requirements": [{"name": "A", "hosts": 2}]},
            "INVALID_BASE",
        ),
        (
            {"baseNetwork": "10.20.0.0/31", "requirements": [{"name": "A", "hosts": 2}]},
            "INVALID_BASE",
        ),
        (
            {
                "baseNetwork": "10.20.0.0/24",
                "requirements": [{"name": "Ventas", "hosts": 2}, {"name": " ventas ", "hosts": 2}],
            },
            "DUPLICATE_NAME",
        ),
        (
            {"baseNetwork": "10.20.0.0/24", "requirements": [{"name": "A", "hosts": 300}]},
            "HOSTS_TOO_LARGE",
        ),
    ],
)
def test_real_engine_domain_errors_are_422(
    client: TestClient, request_body: dict, code: str
) -> None:
    response = client.post("/api/plan", json=request_body)

    assert response.status_code == 422
    assert_contract(response.json())
    assert response.json()["error"]["code"] == code


def test_real_engine_hostile_name_is_plain_data(client: TestClient) -> None:
    request = fixture_request("empresa")
    request["requirements"][0]["name"] = 'x" ; /system reset-configuration'

    response = client.post("/api/plan", json=request)

    assert response.status_code == 200
    assert_contract(response.json())
