"""Traducción de errores de Pydantic a errores del contrato, en español.

El contrato reporta un solo error con `field` en la forma
`requirements[3].hosts`. Aquí se toma el primer error de Pydantic y se
convierte a esa ruta y a un mensaje que se puede mostrar tal cual.
"""

from collections.abc import Sequence

from pydantic import ValidationError
from pydantic_core import ErrorDetails

from app.models import MAX_NAME_LENGTH, MAX_REQUIREMENTS, PlanRequest

GENERIC_INVALID = "La solicitud no es válida"


class RequestError(Exception):
    """Entrada malformada: se responde 400 con `INVALID_INPUT`."""

    def __init__(self, message: str, field: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.field = field


def parse_plan_request(body: bytes) -> PlanRequest:
    """Valida el cuerpo crudo contra el contrato o lanza `RequestError`."""
    try:
        return PlanRequest.model_validate_json(body)
    except ValidationError as exc:
        errors = exc.errors(include_url=False, include_input=False)
        if not errors:
            raise RequestError(GENERIC_INVALID) from None
        message, field = translate_error(errors[0])
        raise RequestError(message, field) from None


def field_path(loc: Sequence[int | str]) -> str | None:
    """Convierte `('requirements', 3, 'hosts')` en `requirements[3].hosts`."""
    path = ""
    for part in loc:
        if isinstance(part, int):
            path += f"[{part}]"
        else:
            path += f".{part}" if path else part
    return path or None


# Plantillas por tipo de error de Pydantic. `{label}` es el campo entre comillas.
_TEMPLATES: dict[str, str] = {
    "model_type": "{label} debe ser un objeto JSON",
    "model_attributes_type": "{label} debe ser un objeto JSON",
    "dict_type": "{label} debe ser un objeto JSON",
    "list_type": "{label} debe ser una lista",
    "string_type": "{label} debe ser texto",
    "int_type": "{label} debe ser un número entero",
    "int_parsing": "{label} debe ser un número entero",
    "int_from_float": "{label} debe ser un número entero",
    "string_too_short": "{label} no puede estar vacío",
    "blank_name": "{label} no puede estar vacío ni tener solo espacios",
    "string_too_long": f"{{label}} admite como máximo {MAX_NAME_LENGTH} caracteres",
    "string_pattern_mismatch": "{label} tiene un formato inválido",
    "greater_than_equal": "{label} debe ser mayor o igual a {ge}",
    "less_than_equal": "{label} debe ser menor o igual a {le}",
    "too_short": "Debe haber al menos un requerimiento",
    "too_long": f"Se permiten como máximo {MAX_REQUIREMENTS} requerimientos",
}
_BASE_NETWORK_FORMAT = "La red base debe estar en notación CIDR IPv4, por ejemplo 10.20.0.0/16"


def translate_error(error: ErrorDetails) -> tuple[str, str | None]:
    """Devuelve (mensaje en español, field) para un error de Pydantic."""
    kind = error["type"]
    loc = tuple(error["loc"])

    if kind == "json_invalid":
        return "El cuerpo de la solicitud no es JSON válido", None

    if kind in {"extra_forbidden", "missing"}:
        # El último elemento de `loc` es el nombre del campo.
        name = str(loc[-1]) if loc else "?"
        if kind == "missing":
            return f'Falta el campo obligatorio "{name}"', field_path(loc)
        # Un campo de más se reporta en el objeto que lo contiene.
        parent = field_path(loc[:-1])
        where = f" en {parent}" if parent else ""
        return f'El campo "{name}" no está permitido{where}', parent

    field = field_path(loc)
    if kind == "string_pattern_mismatch" and field == "baseNetwork":
        return _BASE_NETWORK_FORMAT, field

    ctx = error.get("ctx") or {}
    template = _TEMPLATES.get(kind, "{label} no es válido")
    label = f'"{field}"' if field else "La solicitud"
    return template.format(label=label, ge=ctx.get("ge"), le=ctx.get("le")), field
