# Planificador VLSM: tareas comunes. La ruta del repo puede tener espacios, por eso
# todo se ejecuta con rutas relativas y el binario del motor se resuelve con cabal.

ENGINE_BIN = $$(cd engine && cabal list-bin engine)
API_PY     = api/.venv/bin

.PHONY: setup dev test test-engine test-api test-web test-e2e build up down screenshots

setup: ## Instala dependencias de las tres capas y el navegador de Playwright
	cd engine && cabal update && cabal build all --only-dependencies --enable-tests
	cd api && python3 -m venv .venv && .venv/bin/pip install -q -e '.[dev]'
	cd web && npm ci && npx playwright install chromium

dev: ## Motor + API (:8000) + Vite (:5173) con recarga; Ctrl+C detiene todo
	cd engine && cabal build exe:engine
	trap 'kill 0' INT TERM EXIT; \
	ENGINE_BIN="$(ENGINE_BIN)" $(API_PY)/uvicorn app.main:app --app-dir api --reload --reload-dir api/app --port 8000 & \
	(cd web && npm run dev) & \
	wait

test: test-engine test-api test-web test-e2e ## Todas las pruebas

test-engine:
	cd engine && cabal build all && cabal test

test-api:
	cd engine && cabal build exe:engine
	cd api && ENGINE_BIN="$$(cd ../engine && cabal list-bin engine)" .venv/bin/pytest -q
	cd api && .venv/bin/ruff check . && .venv/bin/ruff format --check .

test-web:
	cd web && npm run typecheck && npm run lint && npm test

test-e2e:
	cd engine && cabal build exe:engine
	cd web && npm run build && npx playwright test

build: ## Compila motor y frontend, y construye la imagen
	cd engine && cabal build exe:engine
	cd web && npm run build
	docker compose build

up: ## Levanta todo en http://localhost:8080
	docker compose up --build -d
	@echo "Planificador VLSM en http://localhost:8080"

down:
	docker compose down

screenshots: ## Capturas de los 3 casos en docs/img (requiere `make up`)
	cd web && CAPTURAS=1 E2E_BASE_URL=http://localhost:8080 npx playwright test e2e/capturas.spec.ts
