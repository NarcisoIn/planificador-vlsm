# Progreso del proyecto — Planificador VLSM

Bitácora de lo construido, las decisiones tomadas y el estado de las pruebas. Se actualiza al cerrar cada fase.

Última actualización: 2026-11-25 10:43.

## Estado general

| Fase | Estado | Commit |
|---|---|---|
| 0. Base, contrato y diseño | Terminada y aprobada (punto de control 1) | `57e0a7c` |
| 1. Construcción en paralelo (motor, API, web) | Terminada | `e15beab` |
| 2. Integración, Docker, Makefile y E2E | Terminada; en punto de control 2, esperando aprobación | `8b61e0e` |
| 3. Revisión independiente (`qa-reviewer`) | Pendiente | — |
| 4. Documentación y material de exposición | Pendiente | — |

El sistema corre en **http://localhost:8080** con `make up` (o `docker compose up --build -d`).

## Fase 0: base, contrato y diseño

### Herramientas verificadas

GHC 9.10.3, cabal 3.16.1, Python 3.14, Node 22 LTS, docker 29 y podman 5. No faltó nada.

### Estructura

Carpetas de la §3 de `CLAUDE.md`, repositorio git en la rama `main`, `.gitignore` y `.editorconfig`.

### Contrato (`contracts/`)

- `plan-request.schema.json`: `baseNetwork` (CIDR con IPv4 estricta), `growthPercent` opcional de 0 a 300 y de 1 a 256 `requirements` con `{name 1–64, hosts ≥ 1, growthPercent?}`. Rechaza campos extra.
- `plan-response.schema.json`: éxito o error (`oneOf`). La subred trae `wildcard`, `firstHost` y `lastHost`; el error trae `code` (6 valores), `message` y `field` opcional.
- `README.md`: reglas que el esquema no expresa (orden, bloques libres, redondeo, `field`, normalización de nombres, exit codes, plantillas de mensajes, formato de la API y de `/api/health`).

Decisiones aprobadas en el punto de control 1:

1. `HOSTS_TOO_LARGE`: un requerimiento, por sí solo, necesita un bloque mayor que toda la red base.
2. Plantillas de mensaje fijas para que los fixtures las comparen textualmente. Como se asigna de mayor a menor y alineado, `DOES_NOT_FIT` siempre ocurre con 0 direcciones libres: "...y ya no quedan direcciones libres".
3. `field` usa el índice de la entrada original; en nombres duplicados apunta al segundo.
4. Porcentajes redondeados a 2 decimales, mitades hacia arriba, con aritmética entera.
5. Todo `INVALID_INPUT` sale con exit 2, también cuando es JSON malformado.

### Ejemplos y fixtures

Se calcularon con un script independiente (`ipaddress` de Python), se validaron contra los esquemas y se revisaron a mano.

| Caso | Red base | Resultado esperado |
|---|---|---|
| `empresa` | 192.168.50.0/24, holgura 0 % | 7 subredes, 224/256 asignadas (87.5 %), aprovechamiento 77.68 %, libre `192.168.50.224/27` |
| `crecimiento` | 172.16.0.0/23, holgura 50 % (enlaces WAN con 0 % propio) | 7 subredes, 440/512 (85.94 %), aprovechamiento 59.09 %, libres `172.16.1.184/29` y `172.16.1.192/26` |
| `no-cabe` | 10.0.5.0/24 | `DOES_NOT_FIT` en `requirements[3]` (Bodega, /27) |

### Design system (`design-system/`)

La skill ui-ux-pro-max (`--stack shadcn`) sugirió acento ámbar, fuentes Fira desde un CDN, sombras grandes, radios de 12–16 px y blur. Todo eso se descartó por la §8. `MASTER.md` documenta cada descarte y `MASTER.generado.md` guarda la salida original solo como referencia.

- Neutros slate: `#F8FAFC`, `#FFFFFF`, `#F1F5F9`, `#E2E8F0`, borde de inputs `#8492A6`; texto `#0F172A`, `#475569` y `#64748B`.
- Acento único, azul acero: `#3A6383` (hover `#2F5270`, suave `#E6EEF4`).
- Estados apagados: rojo `#A23B3B`, ámbar `#8A5A14` y verde `#2F6B4F`.
- Contraste AA calculado: texto 17:1, botón primario 6.4:1 y bordes de inputs 3.16:1.
- Tipografía: Inter y JetBrains Mono, auto-hospedadas con @fontsource.
- Tokens en `design-system/tokens.css`, con modo oscuro opcional.

### Subagentes (`.claude/agents/`)

`engine-haskell`, `api-python`, `web-frontend`, `qa-reviewer` (solo lectura) y `docs-presentacion`. Cada uno lee `CLAUDE.md`, `contracts/` y `design-system/`, modifica solo su carpeta y se detiene si el contrato necesita cambiar.

## Fase 1: construcción en paralelo

### Motor (`engine/`)

- Módulos `IPv4`, `Network`, `Types`, `Validate`, `VLSM`, `Json` y `Main`. Dependencias: `base`, `aeson`, `bytestring` y `containers`.
- Orden estable de mayor a menor, cursor con `foldM` en `Either` y bloques libres máximos con `unfoldr`.
- 9 postcondiciones puras con su fórmula lógica en comentarios: las 7 de `CLAUDE.md` más `libresMaximos` y `completo`.
- CLI `engine plan` y `engine --version`, con exit codes 0/1/2/3.

### API (`api/`)

- FastAPI con Pydantic v2 en modo estricto, camelCase y `extra="forbid"`.
- `subprocess.run([ENGINE_BIN, "plan"], ..., timeout=5)` sin `shell`.
- Límites: cuerpo de 64 KB y 256 requerimientos.
- Mapeo: 200, 400, 422 y 502 sin trazas. CORS solo para `localhost:5173` en desarrollo; en producción sirve el frontend desde `STATIC_DIR`.

### Web (`web/`)

- Vite, React y TypeScript estricto, con Tailwind v4, shadcn/ui, lucide-react, zod y react-hook-form.
- Componentes de la §7, más el detalle binario expandible, el CSV con escape de fórmulas y la descarga JSON.
- API simulada con los fixtures (`npm run dev:mock`) y modo oscuro opcional.

### Decisiones durante la fase

- **Sobre de errores de la API:** siempre `{ok: false, error: {code, message, field?}}`, para que toda respuesta valide contra el esquema. El cliente lee `body.error`. Quedó documentado en `contracts/README.md`.
- **`/api/health`:** responde 200 `{"status":"ok","engineVersion":"0.1.0"}` o 503 `{"status":"unavailable","engineVersion":null}`.
- **Nombres solo con espacios:** dan `INVALID_INPUT` en `requirements[i].name`, tanto en el motor como en la API.
- **Paquete `cn` del frontend:** lo instala la propia CLI de shadcn 4 y lo mantiene el autor de shadcn. Se revisó y se conserva.
- **"Faltan RouterOS, `kind` y `dhcp"`:** los tres agentes reportaron esa supuesta desviación, pero salió de una versión anterior de `CLAUDE.md`. No aplica.

## Fase 2: integración

- **Docker (`Dockerfile` y `docker-compose.yml`):**
  - Tres etapas sobre Debian 12: `haskell:9.10.3-bookworm`, luego `node:22-bookworm-slim` y al final `python:3.12-slim-bookworm`.
  - La imagen final instala `libgmp10`, corre como el usuario sin privilegios `vlsm` (uid 10001) y sirve la API y el frontend en el puerto 8080 desde el mismo origen.
  - Healthcheck sobre `/api/health`.
- **Fallas del build corregidas:**
  1. `cabal build --only-dependencies exe:engine` intentaba compilar la biblioteca local antes de copiar su código. Se cambió a `lib:engine`.
  2. Los archivos del repo tienen permisos 640, así que el usuario del contenedor no podía leerlos (`PermissionError`). Se agregó `chmod -R a+rX /app`.
- **`Makefile`:** `setup`, `dev`, `test` (`test-engine`, `test-api`, `test-web` y `test-e2e`), `build`, `up`, `down` y `screenshots`.
- **E2E con Playwright (`web/e2e/`):** se levanta uvicorn en el puerto 8091 con el motor real y `web/dist`; con `E2E_BASE_URL` corre contra el contenedor. Hay tres pruebas:
  1. Flujo principal: ejemplo, calcular, tabla, detalle binario y exportar CSV.
  2. `no-cabe` con el error y el requerimiento marcado.
  3. Escape de fórmulas en el CSV.
- **Ajustes pedidos al revisar la interfaz:**
  - El detalle binario ya no encima la dirección decimal sobre los bits: rejilla con columnas `auto` y `display: contents`.
  - La columna Nombre de requerimientos ya se lee completa (`table-fixed`).
  - El selector de ejemplos pasó a un botón discreto "Ejemplos" en el encabezado; el formulario arranca vacío. Se registró en la §7 de `CLAUDE.md`.
  - El subtítulo cambió a "Subneteo IPv4 con VLSM".
- **`CLAUDE.md` §11:** comandos actualizados.
- **Capturas en modo claro:** `docs/img/empresa.png`, `crecimiento.png` y `no-cabe.png`.
- **Contenedores ajenos:** se detuvieron, a petición del usuario, los 4 contenedores de `bss-cibergenius` (`docker stop`, sin borrar nada).

## Resultados de pruebas (al cierre de la Fase 2)

| Capa | Comando | Resultado |
|---|---|---|
| Motor | `cabal build all && cabal test` | Sin advertencias; 62 ejemplos y 0 fallas, con propiedades QuickCheck de 1000 casos cada una |
| API | `pytest` con `ENGINE_BIN` real, más `ruff` | 120 pasadas, 0 saltadas; ruff limpio |
| Web | `typecheck`, `lint`, `vitest`, `build` | En verde; 54 pruebas |
| E2E | `npx playwright test` (local y contra el contenedor) | 3 pasadas |
| Contenedor | 3 fixtures por HTTP, health, JSON malformado y fallback de la SPA | empresa y crecimiento 200, no-cabe 422 (idénticos a los fixtures), malformado 400, `engine --version` 0.1.0 y `libgmp.so.10` resuelta |

`make test` corre todo lo anterior en verde.

## Pendientes y observaciones

- **Fase 3:** revisión independiente con `qa-reviewer`, que incluye correctitud, seguridad, contrato, diseño y accesibilidad.
- **Fase 4:** README, ARQUITECTURA, CONCEPTOS-FUNCIONALES, GUION-EXPOSICION y CHECKLIST-PRESENTACION.
- Los botones de solo ícono miden de 28 a 32 px. Cumplen WCAG 2.2 AA (24 px), pero no los 44 px que recomienda la skill para pantallas táctiles.
- A 1440 px la tabla de subredes (10 columnas) se desplaza en horizontal dentro de su tarjeta, cosa que `MASTER.md` permite.
- La insignia "Datos de demostración" usa el tono ámbar de estado. Hay que confirmar en la Fase 3 que cumple la §8.
- `plan-vlsm-192.168.50.0_24.csv` está en la raíz del repo. Es una exportación de la app que se dejó en disco, pero quedó fuera de git (`.gitignore`).
