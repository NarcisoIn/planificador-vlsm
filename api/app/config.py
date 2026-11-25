"""Configuración leída de variables de entorno.

Se lee en cada uso (no al importar) para que las pruebas puedan cambiarla y
para que la app refleje el entorno con el que se arrancó uvicorn.
"""

import logging
import os
from pathlib import Path

logger = logging.getLogger("vlsm.api")

# Límite del cuerpo de la solicitud (defensa en profundidad, igual que el motor).
MAX_BODY_BYTES = 64 * 1024

# Origen del servidor de desarrollo de Vite.
DEFAULT_DEV_ORIGIN = "http://localhost:5173"


def engine_bin() -> str | None:
    """Ruta del ejecutable del motor (`ENGINE_BIN`), o None si no está definida."""
    value = os.environ.get("ENGINE_BIN", "").strip()
    return value or None


def static_dir() -> Path | None:
    """Carpeta del frontend compilado (`STATIC_DIR`), solo si existe."""
    value = os.environ.get("STATIC_DIR", "").strip()
    if not value:
        return None
    path = Path(value)
    if not path.is_dir():
        logger.warning("STATIC_DIR=%s no es una carpeta; no se sirve el frontend", value)
        return None
    return path.resolve()


def cors_origins() -> list[str]:
    """Orígenes permitidos por CORS (`CORS_ORIGINS`, separados por comas).

    - Sin la variable: `http://localhost:5173` en desarrollo; ninguno si hay
      `STATIC_DIR` (producción, mismo origen).
    - Con la variable vacía: CORS desactivado.
    - El comodín `*` se ignora: solo se aceptan orígenes explícitos.
    """
    raw = os.environ.get("CORS_ORIGINS")
    if raw is None:
        return [] if os.environ.get("STATIC_DIR", "").strip() else [DEFAULT_DEV_ORIGIN]
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    if "*" in origins:
        logger.warning("CORS_ORIGINS no admite '*'; se ignora")
        origins = [origin for origin in origins if origin != "*"]
    return origins
