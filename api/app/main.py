"""Aplicación FastAPI del Planificador VLSM.

Arranque: `uvicorn app.main:app` desde la carpeta `api/`.
"""

import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app import config, engine
from app.models import failure_body
from app.validation import RequestError, parse_plan_request

logger = logging.getLogger("vlsm.api")

BODY_TOO_LARGE_MESSAGE = (
    f"La solicitud excede el tamaño máximo de {config.MAX_BODY_BYTES // 1024} KB"
)


class BodyTooLarge(Exception):
    pass


async def read_limited_body(request: Request) -> bytes:
    """Lee el cuerpo sin pasar de `MAX_BODY_BYTES` (aunque no traiga Content-Length)."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > config.MAX_BODY_BYTES:
        raise BodyTooLarge
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > config.MAX_BODY_BYTES:
            raise BodyTooLarge
        chunks.append(chunk)
    return b"".join(chunks)


def error_response(status: int, code: str, message: str, field: str | None = None) -> JSONResponse:
    return JSONResponse(failure_body(code, message, field), status_code=status)


def create_app() -> FastAPI:
    app = FastAPI(
        title="Planificador VLSM",
        version="0.1.0",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )

    origins = config.cors_origins()
    if origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_methods=["GET", "POST"],
            allow_headers=["Content-Type"],
        )

    @app.exception_handler(Exception)
    async def unhandled_error(_request: Request, exc: Exception) -> JSONResponse:
        # Nunca se envían trazas al cliente; solo se registran en el servidor.
        logger.exception("error no controlado", exc_info=exc)
        return error_response(500, "INTERNAL_ERROR", "Ocurrió un error interno en la API")

    @app.get("/api/health")
    def health() -> JSONResponse:
        """Estado de la API y versión del motor (`ENGINE_BIN --version`)."""
        try:
            version = engine.engine_version()
        except engine.EngineFailure as exc:
            logger.warning("health: motor no disponible: %s", exc)
            return JSONResponse({"status": "unavailable", "engineVersion": None}, 503)
        return JSONResponse({"status": "ok", "engineVersion": version})

    @app.post("/api/plan")
    async def plan(request: Request) -> JSONResponse:
        """Valida la solicitud, invoca al motor y traduce su respuesta a HTTP."""
        try:
            body = await read_limited_body(request)
        except BodyTooLarge:
            return error_response(400, "INVALID_INPUT", BODY_TOO_LARGE_MESSAGE)

        try:
            plan_request = parse_plan_request(body)
        except RequestError as exc:
            return error_response(400, "INVALID_INPUT", exc.message, exc.field)

        try:
            output = await run_in_threadpool(engine.run_engine, plan_request.to_engine_json())
        except engine.EngineFailure as exc:
            logger.error("falla al invocar el motor: %s", exc)
            status, payload = engine.internal_error()
            return JSONResponse(payload, status_code=status)

        status, payload = engine.interpret(output)
        return JSONResponse(payload, status_code=status)

    static_root = config.static_dir()
    if static_root is not None:
        _mount_frontend(app, static_root)

    return app


def _mount_frontend(app: FastAPI, root: Path) -> None:
    """Sirve el frontend compilado con fallback a `index.html` (rutas de la SPA)."""
    index = root / "index.html"

    @app.get("/{full_path:path}", include_in_schema=False)
    async def frontend(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="No encontrado")
        if full_path:
            candidate = (root / full_path).resolve()
            # Evita salir de STATIC_DIR con rutas como ../../etc/passwd.
            if candidate.is_relative_to(root) and candidate.is_file():
                return FileResponse(candidate)
        if not index.is_file():
            raise HTTPException(status_code=404, detail="No encontrado")
        return FileResponse(index)


app = create_app()
