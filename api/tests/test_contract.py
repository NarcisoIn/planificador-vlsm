"""Pruebas de contrato: fixtures, esquemas y modelos Pydantic coinciden."""

import pytest
from conftest import (
    FIXTURE_CASES,
    REQUEST_VALIDATOR,
    RESPONSE_VALIDATOR,
    assert_contract,
    fixture_request,
    fixture_response,
)

from app import engine
from app.models import PlanFailure, PlanRequest, PlanSuccess


def test_there_are_fixtures() -> None:
    assert set(FIXTURE_CASES) >= {"empresa", "crecimiento", "no-cabe"}


@pytest.mark.parametrize("case", FIXTURE_CASES)
def test_fixture_request_matches_schema_and_model(case: str) -> None:
    request = fixture_request(case)
    assert REQUEST_VALIDATOR.is_valid(request)
    model = PlanRequest.model_validate(request)
    # Lo que se manda al motor es la misma solicitud (sin campos agregados).
    assert model.model_dump(by_alias=True, exclude_none=True) == request


@pytest.mark.parametrize("case", FIXTURE_CASES)
def test_fixture_response_matches_schema_and_model(case: str) -> None:
    response = fixture_response(case)
    assert_contract(response)
    model = PlanSuccess if response["ok"] else PlanFailure
    dumped = model.model_validate(response).model_dump(by_alias=True, exclude_none=True)
    assert dumped == response


def test_api_generated_errors_match_schema() -> None:
    _, body = engine.internal_error()
    assert RESPONSE_VALIDATOR.is_valid(body)


def test_response_model_rejects_extra_fields() -> None:
    response = fixture_response("empresa") | {"routerosScript": "# ..."}
    assert not RESPONSE_VALIDATOR.is_valid(response)
    with pytest.raises(ValueError):
        PlanSuccess.model_validate(response)
