"""Entrada malformada: 400 INVALID_INPUT con mensaje en español y `field`.

Además se comprueba que el modelo Pydantic y el JSON Schema del contrato
aceptan y rechazan exactamente los mismos casos.
"""

import copy

import pytest
from conftest import REQUEST_VALIDATOR, assert_contract, fixture_request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.models import PlanRequest

BASE = fixture_request("empresa")


def with_changes(**changes: object) -> dict:
    request = copy.deepcopy(BASE)
    request.update(changes)
    return request


def with_requirement(index: int, **changes: object) -> dict:
    request = copy.deepcopy(BASE)
    for key, value in changes.items():
        if value is ...:
            request["requirements"][index].pop(key)
        else:
            request["requirements"][index][key] = value
    return request


# (id, solicitud, field esperado, fragmento del mensaje)
INVALID_CASES = [
    ("base-faltante", {"requirements": BASE["requirements"]}, "baseNetwork", "Falta el campo"),
    ("base-ceros", with_changes(baseNetwork="10.020.0.0/16"), "baseNetwork", "CIDR"),
    ("base-octeto", with_changes(baseNetwork="256.0.0.0/8"), "baseNetwork", "CIDR"),
    ("base-sin-prefijo", with_changes(baseNetwork="10.0.0.0"), "baseNetwork", "CIDR"),
    ("base-prefijo-33", with_changes(baseNetwork="10.0.0.0/33"), "baseNetwork", "CIDR"),
    ("base-numero", with_changes(baseNetwork=10), "baseNetwork", "texto"),
    ("holgura-301", with_changes(growthPercent=301), "growthPercent", "menor o igual a 300"),
    ("holgura-neg", with_changes(growthPercent=-1), "growthPercent", "mayor o igual a 0"),
    ("holgura-float", with_changes(growthPercent=1.5), "growthPercent", "entero"),
    ("holgura-texto", with_changes(growthPercent="20"), "growthPercent", "entero"),
    ("sin-reqs", with_changes(requirements=[]), "requirements", "al menos un"),
    ("reqs-objeto", with_changes(requirements={}), "requirements", "lista"),
    ("campo-extra", with_changes(dhcp=True), None, '"dhcp" no está permitido'),
    (
        "campo-extra-req",
        with_requirement(0, kind="sector"),
        "requirements[0]",
        '"kind" no está permitido',
    ),
    ("hosts-0", with_requirement(1, hosts=0), "requirements[1].hosts", "mayor o igual a 1"),
    ("hosts-texto", with_requirement(1, hosts="25"), "requirements[1].hosts", "entero"),
    ("hosts-bool", with_requirement(1, hosts=True), "requirements[1].hosts", "entero"),
    ("hosts-faltante", with_requirement(2, hosts=...), "requirements[2].hosts", "Falta"),
    ("nombre-vacio", with_requirement(0, name=""), "requirements[0].name", "vacío"),
    ("nombre-65", with_requirement(0, name="x" * 65), "requirements[0].name", "64"),
    (
        "holgura-req-301",
        with_requirement(4, growthPercent=301),
        "requirements[4].growthPercent",
        "300",
    ),
    ("raiz-lista", [BASE], None, "objeto"),
]


@pytest.mark.parametrize(
    ("request_body", "field", "fragment"),
    [case[1:] for case in INVALID_CASES],
    ids=[case[0] for case in INVALID_CASES],
)
def test_invalid_requests_are_400(
    client: TestClient, request_body: object, field: str | None, fragment: str
) -> None:
    response = client.post("/api/plan", json=request_body)

    assert response.status_code == 400
    body = response.json()
    assert_contract(body)
    assert body["error"]["code"] == "INVALID_INPUT"
    assert body["error"].get("field") == field
    assert fragment in body["error"]["message"]


def test_json_null_is_400(client: TestClient) -> None:
    response = client.post(
        "/api/plan", content=b"null", headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 400
    assert response.json()["error"]["message"] == "La solicitud debe ser un objeto JSON"


@pytest.mark.parametrize(
    "raw", [b"", b"{", b"no es json", b'{"baseNetwork": }', b"\xff\xfe"], ids=repr
)
def test_malformed_json_is_400(client: TestClient, raw: bytes) -> None:
    response = client.post("/api/plan", content=raw, headers={"Content-Type": "application/json"})

    assert response.status_code == 400
    body = response.json()
    assert_contract(body)
    assert body["error"]["code"] == "INVALID_INPUT"
    assert "JSON" in body["error"]["message"]


@pytest.mark.parametrize(
    "request_body",
    [case[1] for case in INVALID_CASES],
    ids=[case[0] for case in INVALID_CASES],
)
def test_schema_rejects_what_pydantic_rejects(request_body: object) -> None:
    assert not REQUEST_VALIDATOR.is_valid(request_body)
    with pytest.raises(ValidationError):
        PlanRequest.model_validate(request_body)


VALID_EDGE_CASES = [
    with_changes(baseNetwork="0.0.0.0/0"),
    with_changes(growthPercent=300),
    {"baseNetwork": "10.0.0.0/8", "requirements": [{"name": "A", "hosts": 1}]},
    with_requirement(0, name="x" * 64, growthPercent=0),
    with_requirement(0, name='x" ; /system reset-configuration $y \\'),
    with_requirement(0, hosts=10**12),
]


@pytest.mark.parametrize("request_body", VALID_EDGE_CASES)
def test_schema_and_pydantic_accept_edge_cases(request_body: dict) -> None:
    assert REQUEST_VALIDATOR.is_valid(request_body)
    model = PlanRequest.model_validate(request_body)
    assert model.model_dump(by_alias=True, exclude_none=True) == request_body


@pytest.mark.parametrize("name", [" ", "   ", "\t", " \n\t ", "\u00a0\u3000"], ids=repr)
def test_blank_name_after_trim_is_400(client: TestClient, engine_record, name: str) -> None:
    request = with_requirement(2, name=name)
    # El esquema solo exige minLength 1: esta regla es semántica (espejo del motor).
    assert REQUEST_VALIDATOR.is_valid(request)

    response = client.post("/api/plan", json=request)

    assert response.status_code == 400
    body = response.json()
    assert_contract(body)
    assert body["error"] == {
        "code": "INVALID_INPUT",
        "message": '"requirements[2].name" no puede estar vacío ni tener solo espacios',
        "field": "requirements[2].name",
    }
    assert not engine_record.exists(), "el motor no debe invocarse"


def test_name_with_surrounding_spaces_is_kept_as_is(client: TestClient, engine_record) -> None:
    request = with_requirement(0, name="  Administración  ")

    response = client.post("/api/plan", json=request)

    assert response.status_code == 200
    sent = engine_record.read_text(encoding="utf-8")
    assert '"  Administración  "' in sent
