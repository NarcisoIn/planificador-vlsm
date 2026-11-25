# API del Planificador VLSM

FastAPI + Pydantic v2. Valida la solicitud (defensa en profundidad), invoca el motor Haskell como subproceso y traduce su respuesta a HTTP. No tiene base de datos.

## Estructura

```
api/
  pyproject.toml        dependencias y configuración de ruff y pytest
  app/
    main.py             create_app(), rutas /api/health y /api/plan, CORS y frontend estático
    config.py           variables de entorno y límite de 64 KB
    models.py           modelos Pydantic que reflejan contracts/*.schema.json
    validation.py       errores de Pydantic → INVALID_INPUT en español con `field`
    engine.py           subprocess.run del motor e interpretación de su salida
  tests/
    fake_engine.py      motor simulado (responde con contracts/fixtures/ y simula fallas)
    conftest.py         entorno de pruebas, validadores jsonschema y utilidades
    test_*.py           unitarias, de contrato, de límites y de integración
```

## Instalación

```bash
cd api
python3 -m venv .venv            # o: uv venv .venv --python 3.14
.venv/bin/pip install -e '.[dev]'  # o: uv pip install --python .venv/bin/python -e '.[dev]'
```

Requiere Python ≥ 3.12 (probado con 3.14).

## Pruebas y lint

```bash
cd api
.venv/bin/pytest                      # unitarias + contrato; integración se salta sin motor
.venv/bin/ruff check .
.venv/bin/ruff format --check .

# Integración con el binario real del motor:
ENGINE_BIN=/ruta/al/engine .venv/bin/pytest -m integration
```

Las pruebas unitarias usan siempre `tests/fake_engine.py`, aunque `ENGINE_BIN` esté definida. Las de integración (`@pytest.mark.integration`) usan el `ENGINE_BIN` del entorno y se saltan si no apunta a un ejecutable.

## Ejecución

```bash
cd api
ENGINE_BIN=/ruta/al/engine .venv/bin/uvicorn app.main:app --reload --port 8000
```

Documentación interactiva: `http://localhost:8000/api/docs`.

## Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `ENGINE_BIN` | Sí | Ruta al ejecutable del motor. Se invoca como `[ENGINE_BIN, "plan"]` y `[ENGINE_BIN, "--version"]`, nunca con shell. Sin ella, `/api/plan` responde 502 y `/api/health` 503. |
| `STATIC_DIR` | No | Carpeta del frontend compilado (`web/dist`). Si existe, la API lo sirve en `/` con fallback a `index.html`. Las rutas `/api/*` nunca caen al fallback. |
| `CORS_ORIGINS` | No | Orígenes permitidos, separados por comas. Sin la variable: `http://localhost:5173` (Vite) en desarrollo y ninguno si hay `STATIC_DIR` (producción, mismo origen). Vacía: CORS desactivado. `*` se ignora. |

## Endpoints

### `GET /api/health`

- 200 `{"status": "ok", "engineVersion": "0.1.0"}` si `ENGINE_BIN --version` responde.
- 503 `{"status": "unavailable", "engineVersion": null}` si el motor falta o falla.

### `POST /api/plan`

Cuerpo según `contracts/plan-request.schema.json`. Respuesta según `contracts/plan-response.schema.json` en todos los casos (también en los errores que genera la API).

| Situación | HTTP | Cuerpo |
|---|---|---|
| Éxito (motor exit 0) | 200 | El del motor (`ok: true`) |
| Error de dominio (motor exit 1) | 422 | `{"ok": false, "error": {code, message, field}}` del motor |
| Cuerpo > 64 KB, JSON inválido, tipos o rangos fuera del contrato, motor exit 2 | 400 | `INVALID_INPUT` con mensaje en español y `field` cuando aplica |
| Motor ausente, timeout (5 s), exit 3, señal, salida no JSON o que no cumple el contrato | 502 | `INTERNAL_ERROR` con mensaje genérico, sin trazas |
| Error inesperado de la propia API | 500 | `INTERNAL_ERROR` genérico, sin trazas |

El detalle de las fallas (stderr del motor, código de salida) solo se escribe en el log del servidor.

Al motor se le envía la solicitud ya validada y re-serializada (solo los campos del contrato), por stdin.

## Motor simulado

`tests/fake_engine.py` se comporta como el binario: `--version` imprime `0.1.0` y `plan` busca en `contracts/fixtures/` la solicitud con la misma `baseNetwork`. Con `FAKE_ENGINE_MODE` simula fallas: `timeout`, `crash` (SIGKILL), `exit3`, `garbage`, `empty`, `exit2`, `bad-shape`, `internal-exit1` y `version-fail`. Con `FAKE_ENGINE_RECORD=<archivo>` guarda lo que recibió por stdin.

También sirve para levantar la API sin el motor real:

```bash
ENGINE_BIN="$PWD/tests/fake_engine.py" .venv/bin/uvicorn app.main:app --port 8000
```
