"""Invocación del motor Haskell como subproceso y traducción de su salida a HTTP.

Seguridad:
- Se pasa una lista de argumentos fija (`[ENGINE_BIN, "plan"]`) y nunca
  `shell=True`: los datos del usuario solo viajan por stdin, nunca como
  argumentos ni por un intérprete de comandos.
- Tiempo máximo de 5 s; si se agota, `subprocess.run` mata al proceso.
- Cualquier falla del motor se responde con un mensaje genérico. El detalle
  (stderr, códigos) solo va al log del servidor.
"""

import json
import logging
import re
import subprocess
from dataclasses import dataclass

from pydantic import ValidationError

from app import config
from app.models import DOMAIN_ERROR_CODES, PlanFailure, PlanSuccess, failure_body

logger = logging.getLogger("vlsm.api.engine")

ENGINE_TIMEOUT_SECONDS = 5

# Códigos de salida del motor (contracts/README.md).
EXIT_OK = 0
EXIT_DOMAIN_ERROR = 1
EXIT_INVALID_INPUT = 2

INTERNAL_MESSAGE = "El motor de cálculo no está disponible o falló. Intenta de nuevo más tarde."

_VERSION_RE = re.compile(r"\d+\.\d+(?:\.\d+)*\S*")


class EngineFailure(Exception):
    """El motor no respondió de forma utilizable (→ HTTP 502)."""


@dataclass(frozen=True)
class EngineOutput:
    returncode: int
    stdout: bytes


def _require_bin() -> str:
    engine_bin = config.engine_bin()
    if engine_bin is None:
        raise EngineFailure("ENGINE_BIN no está definida")
    return engine_bin


def run_engine(payload: bytes) -> EngineOutput:
    """Ejecuta `ENGINE_BIN plan` con `payload` por stdin."""
    engine_bin = _require_bin()
    try:
        completed = subprocess.run(
            [engine_bin, "plan"],
            input=payload,
            capture_output=True,
            timeout=ENGINE_TIMEOUT_SECONDS,
        )
    except subprocess.TimeoutExpired as exc:
        raise EngineFailure(f"tiempo agotado ({ENGINE_TIMEOUT_SECONDS} s)") from exc
    except (OSError, ValueError) as exc:
        raise EngineFailure(f"no se pudo ejecutar el motor: {exc}") from exc

    if completed.stderr:
        logger.info("stderr del motor: %s", completed.stderr[:2000].decode("utf-8", "replace"))
    return EngineOutput(returncode=completed.returncode, stdout=completed.stdout)


def engine_version() -> str:
    """Versión reportada por `ENGINE_BIN --version`."""
    engine_bin = _require_bin()
    try:
        completed = subprocess.run(
            [engine_bin, "--version"],
            capture_output=True,
            timeout=ENGINE_TIMEOUT_SECONDS,
        )
    except subprocess.TimeoutExpired as exc:
        raise EngineFailure("tiempo agotado al pedir la versión") from exc
    except (OSError, ValueError) as exc:
        raise EngineFailure(f"no se pudo ejecutar el motor: {exc}") from exc

    text = completed.stdout.decode("utf-8", "replace").strip()
    if completed.returncode != EXIT_OK or not text:
        raise EngineFailure(f"--version terminó con código {completed.returncode}")
    # Acepta "0.1.0" o "engine 0.1.0": se toma el primer número de versión.
    match = _VERSION_RE.search(text)
    return match.group(0) if match else text.splitlines()[0][:64]


def internal_error() -> tuple[int, dict[str, object]]:
    return 502, failure_body("INTERNAL_ERROR", INTERNAL_MESSAGE)


def interpret(output: EngineOutput) -> tuple[int, dict[str, object]]:
    """Traduce (código de salida, stdout) del motor a (estado HTTP, cuerpo).

    - 0 → 200 con el cuerpo del motor (debe ser un éxito válido).
    - 1 → 422 con el error de dominio del motor.
    - 2 → 400 con el error `INVALID_INPUT` del motor.
    - Cualquier otra cosa (3, señal, salida no JSON o con forma incorrecta) → 502.
    """
    try:
        data = json.loads(output.stdout)
    except (ValueError, UnicodeDecodeError):
        logger.error("el motor devolvió una salida que no es JSON (código %s)", output.returncode)
        return internal_error()

    try:
        if output.returncode == EXIT_OK:
            PlanSuccess.model_validate(data)
            return 200, data
        if output.returncode == EXIT_DOMAIN_ERROR:
            failure = PlanFailure.model_validate(data)
            if failure.error.code in DOMAIN_ERROR_CODES:
                return 422, failure.model_dump(by_alias=True, exclude_none=True)
        elif output.returncode == EXIT_INVALID_INPUT:
            failure = PlanFailure.model_validate(data)
            if failure.error.code == "INVALID_INPUT":
                return 400, failure.model_dump(by_alias=True, exclude_none=True)
    except ValidationError as exc:
        logger.error(
            "la salida del motor no cumple el contrato (código %s): %s",
            output.returncode,
            exc.errors(include_url=False, include_input=False)[:3],
        )
        return internal_error()

    logger.error("el motor terminó con código %s", output.returncode)
    return internal_error()
