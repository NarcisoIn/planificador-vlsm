# Imagen única del Planificador VLSM (build multietapa).
# Las tres etapas usan Debian 12 (bookworm), así el binario de Haskell enlaza
# contra la misma glibc y libgmp que la imagen final.

# --- 1. Motor Haskell -------------------------------------------------------
FROM haskell:9.10.3-bookworm AS engine
WORKDIR /src/engine
# Primero solo el .cabal para cachear la descarga y compilación de dependencias.
COPY engine/engine.cabal engine/cabal.project ./
RUN cabal update && cabal build --only-dependencies lib:engine
COPY engine/ ./
RUN cabal build exe:engine \
 && mkdir -p /out && cp "$(cabal list-bin engine)" /out/engine \
 && strip /out/engine

# --- 2. Frontend --------------------------------------------------------------
FROM node:22-bookworm-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# vite.config.ts importa ../examples y ../contracts en tiempo de build.
COPY examples/ /src/examples/
COPY contracts/ /src/contracts/
RUN npm run build

# --- 3. API + motor + frontend compilado ---------------------------------------
FROM python:3.12-slim-bookworm
# libgmp10: dependencia en tiempo de ejecución del binario de GHC.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgmp10 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /app vlsm
WORKDIR /app
COPY api/pyproject.toml ./
COPY api/app/ ./app/
RUN pip install --no-cache-dir .
COPY --from=engine /out/engine /usr/local/bin/engine
COPY --from=web /src/web/dist/ /app/static/
ENV ENGINE_BIN=/usr/local/bin/engine \
    STATIC_DIR=/app/static \
    PYTHONUNBUFFERED=1
# El repo puede tener permisos 640; el usuario sin privilegios necesita leer el código
# y el frontend. Solo lectura: nada en /app es escribible por vlsm.
RUN chmod -R a+rX /app
# Prueba de humo en el build: el motor arranca dentro de la imagen final.
RUN engine --version
USER vlsm
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8080/api/health').status==200 else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
