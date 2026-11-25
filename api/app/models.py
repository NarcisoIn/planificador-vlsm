"""Modelos Pydantic que reflejan `contracts/plan-request.schema.json` y
`contracts/plan-response.schema.json`.

- El JSON usa camelCase (alias generados) y en Python se usa snake_case.
- `extra="forbid"` equivale a `additionalProperties: false`.
- `strict=True` evita conversiones silenciosas: `"25"` o `true` no son enteros.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel
from pydantic_core import PydanticCustomError

MAX_REQUIREMENTS = 256
MAX_NAME_LENGTH = 64
MAX_GROWTH_PERCENT = 300

_OCTET = r"(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])"
IPV4_PATTERN = rf"^({_OCTET}\.){{3}}{_OCTET}$"
CIDR_PATTERN = rf"^({_OCTET}\.){{3}}{_OCTET}/(3[0-2]|[12]?[0-9])$"

Cidr = Annotated[str, Field(pattern=CIDR_PATTERN)]
Ipv4 = Annotated[str, Field(pattern=IPV4_PATTERN)]
GrowthPercent = Annotated[int, Field(ge=0, le=MAX_GROWTH_PERCENT)]
Count = Annotated[int, Field(ge=0)]
Percent = Annotated[float, Field(ge=0, le=100)]

ErrorCode = Literal[
    "INVALID_INPUT",
    "INVALID_BASE",
    "DUPLICATE_NAME",
    "HOSTS_TOO_LARGE",
    "DOES_NOT_FIT",
    "INTERNAL_ERROR",
]

# Códigos que el motor devuelve con exit 1 (errores de dominio → HTTP 422).
DOMAIN_ERROR_CODES: frozenset[str] = frozenset(
    {"INVALID_BASE", "DUPLICATE_NAME", "HOSTS_TOO_LARGE", "DOES_NOT_FIT"}
)


class ContractModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        strict=True,
    )


# --- Solicitud -------------------------------------------------------------


class Requirement(ContractModel):
    name: Annotated[str, Field(min_length=1, max_length=MAX_NAME_LENGTH)]
    hosts: Annotated[int, Field(ge=1)]
    growth_percent: GrowthPercent | None = None

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str) -> str:
        # Espejo del motor: un nombre que queda vacío al recortar espacios es inválido.
        # El JSON Schema solo exige minLength 1, así que esta regla vive aquí y en el motor.
        if not value.strip():
            raise PydanticCustomError("blank_name", "El nombre queda vacío al recortar espacios")
        return value


class PlanRequest(ContractModel):
    base_network: Cidr
    growth_percent: GrowthPercent | None = None
    requirements: Annotated[list[Requirement], Field(min_length=1, max_length=MAX_REQUIREMENTS)]

    def to_engine_json(self) -> bytes:
        """JSON que recibe el motor por stdin: solo los campos del contrato."""
        return self.model_dump_json(by_alias=True, exclude_none=True).encode("utf-8")


# --- Respuesta -------------------------------------------------------------


class Subnet(ContractModel):
    name: Annotated[str, Field(min_length=1, max_length=MAX_NAME_LENGTH)]
    requested_hosts: Annotated[int, Field(ge=1)]
    planned_hosts: Annotated[int, Field(ge=1)]
    cidr: Cidr
    prefix: Annotated[int, Field(ge=0, le=30)]
    mask: Ipv4
    wildcard: Ipv4
    network: Ipv4
    first_host: Ipv4
    last_host: Ipv4
    broadcast: Ipv4
    usable_addresses: Annotated[int, Field(ge=2)]
    spare_addresses: Count


class Base(ContractModel):
    cidr: Cidr
    total_addresses: Annotated[int, Field(ge=4)]


class Summary(ContractModel):
    total_addresses: Count
    allocated_addresses: Count
    free_addresses: Count
    base_usage_percent: Percent
    block_efficiency_percent: Percent


class PlanSuccess(ContractModel):
    ok: Literal[True]
    engine_version: str
    base: Base
    subnets: Annotated[list[Subnet], Field(min_length=1)]
    free: list[Cidr]
    summary: Summary


class ErrorDetail(ContractModel):
    code: ErrorCode
    message: Annotated[str, Field(min_length=1)]
    field: str | None = None


class PlanFailure(ContractModel):
    ok: Literal[False]
    error: ErrorDetail


def failure_body(code: str, message: str, field: str | None = None) -> dict[str, object]:
    """Cuerpo de error con la forma del contrato (`{ok: false, error: {...}}`)."""
    error: dict[str, object] = {"code": code, "message": message}
    if field is not None:
        error["field"] = field
    return {"ok": False, "error": error}
