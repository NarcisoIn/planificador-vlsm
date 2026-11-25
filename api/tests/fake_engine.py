#!/usr/bin/env python3
"""Motor simulado para las pruebas de la API (sustituye al binario Haskell).

Uso, igual que el real:
    fake_engine.py --version
    fake_engine.py plan < solicitud.json

Con `FAKE_ENGINE_MODE=fixtures` (por omisión) busca en `contracts/fixtures/`
la solicitud con la misma `baseNetwork`, imprime la respuesta esperada y sale
con 0 (éxito) o 1 (error de dominio). JSON inválido → exit 2 con
`INVALID_INPUT`. Sin fixture → exit 3 con `INTERNAL_ERROR`.

Otros modos para probar fallas: timeout, crash, exit3, garbage, empty,
exit2, bad-shape, internal-exit1, version-fail.

Si `FAKE_ENGINE_RECORD` apunta a un archivo, se guarda ahí lo recibido por stdin.
"""

import json
import os
import signal
import sys
import time
from pathlib import Path

FIXTURES = Path(__file__).resolve().parents[2] / "contracts" / "fixtures"


def emit(body: object, code: int) -> None:
    sys.stdout.write(json.dumps(body, ensure_ascii=False))
    sys.stdout.flush()
    sys.exit(code)


def failure(code: str, message: str) -> dict[str, object]:
    return {"ok": False, "error": {"code": code, "message": message}}


def find_fixture(base_network: object) -> dict[str, object] | None:
    for request_path in sorted(FIXTURES.glob("*.request.json")):
        request = json.loads(request_path.read_text(encoding="utf-8"))
        if request.get("baseNetwork") == base_network:
            response_path = request_path.with_name(
                request_path.name.replace(".request.json", ".response.json")
            )
            return json.loads(response_path.read_text(encoding="utf-8"))
    return None


def plan(mode: str) -> None:
    raw = sys.stdin.buffer.read()
    record = os.environ.get("FAKE_ENGINE_RECORD")
    if record:
        Path(record).write_bytes(raw)

    match mode:
        case "timeout":
            time.sleep(30)
        case "crash":
            sys.stderr.write("Traceback (most recent call last): fallo simulado\n")
            sys.stderr.flush()
            os.kill(os.getpid(), signal.SIGKILL)
        case "exit3":
            emit(failure("INTERNAL_ERROR", "Falla de postcondición simulada"), 3)
        case "garbage":
            sys.stdout.write("esto no es JSON <html>")
            sys.exit(0)
        case "empty":
            sys.exit(0)
        case "exit2":
            emit(failure("INVALID_INPUT", "Simulado: entrada rechazada por el motor"), 2)
        case "bad-shape":
            emit({"ok": True, "subnets": "no es una lista"}, 0)
        case "internal-exit1":
            emit(failure("INTERNAL_ERROR", "Código inconsistente con el exit"), 1)

    try:
        request = json.loads(raw)
    except ValueError:
        emit(failure("INVALID_INPUT", "El cuerpo no es JSON válido"), 2)
    if not isinstance(request, dict):
        emit(failure("INVALID_INPUT", "La solicitud debe ser un objeto"), 2)

    response = find_fixture(request.get("baseNetwork"))
    if response is None:
        emit(failure("INTERNAL_ERROR", "El motor simulado no tiene fixture para esta red"), 3)
    emit(response, 0 if response.get("ok") else 1)


def main() -> None:
    mode = os.environ.get("FAKE_ENGINE_MODE", "fixtures")
    args = sys.argv[1:]
    if args == ["--version"]:
        if mode == "version-fail":
            sys.exit(3)
        print("0.1.0")
        return
    if args == ["plan"]:
        plan(mode)
        return
    sys.stderr.write("uso: engine plan | engine --version\n")
    sys.exit(2)


if __name__ == "__main__":
    main()
