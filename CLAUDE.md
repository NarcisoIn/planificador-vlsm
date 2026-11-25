# Planificador VLSM — contexto del proyecto

Este archivo es la referencia permanente del proyecto. Léelo completo al iniciar cada sesión y pídele a cada subagente que también lo lea.

## 1. Qué es

Aplicación web para planificar subredes IPv4 con VLSM: el usuario da una red base y una lista de requerimientos de hosts, y el sistema devuelve la tabla de direccionamiento. Es el proyecto final de la materia Programación Lógica y Funcional (TecNM).

Principio central: **el cálculo de subneteo se hace solo en Haskell**. El motor es puro y determinista, y no tiene más efectos que leer stdin y escribir stdout. Las demás capas (API e interfaz) usan otras tecnologías, como se haría en un proyecto real.

Fuera de alcance: generar configuraciones para routers o conectarse a cualquier equipo de red.

## 2. Arquitectura

```
Navegador ──► web (React) ──HTTP/JSON──► api (FastAPI) ──stdin/stdout JSON──► engine (Haskell CLI)
```

- **engine/**: Haskell (cabal). Motor VLSM y validaciones, como ejecutable de línea de comandos.
- **api/**: Python ≥ 3.12 con FastAPI. Valida la entrada, aplica límites, invoca el motor como subproceso y traduce los errores a HTTP.
- **web/**: React + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui.
- **contracts/**: esquemas JSON y fixtures. Es la fuente única de verdad entre las tres capas.

## 3. Estructura del repositorio

```
engine/          proyecto cabal: src/, app/, test/
api/             app/, tests/, pyproject.toml
web/             src/, tests/
contracts/       plan-request.schema.json, plan-response.schema.json, fixtures/
examples/        casos de demostración (JSON)
design-system/   generado por la skill ui-ux-pro-max
docs/            ARQUITECTURA.md, CONCEPTOS-FUNCIONALES.md, GUION-EXPOSICION.md, CHECKLIST-PRESENTACION.md, img/
.claude/agents/  definiciones de subagentes
docker-compose.yml, Makefile, README.md
```

## 4. Contrato (borrador; se formaliza en la Fase 0)

Ningún subagente cambia el contrato. Si alguno necesita un cambio, se detiene y lo reporta al orquestador, que decide y actualiza esquemas, fixtures y las tres capas a la vez.

### Solicitud

```json
{
  "baseNetwork": "192.168.10.0/24",
  "growthPercent": 0,
  "requirements": [
    { "name": "Ventas", "hosts": 50, "growthPercent": 20 },
    { "name": "Administración", "hosts": 20 },
    { "name": "Enlace WAN", "hosts": 2 }
  ]
}
```

- `hosts`: cantidad de direcciones utilizables que necesita la subred, incluida la del router (como en los ejercicios de clase). Un enlace punto a punto es simplemente `hosts: 2` y queda en /30.
- `growthPercent` (holgura) es opcional, global y por requerimiento.

### Respuesta exitosa

Valores de la solicitud de arriba. Solo se muestra la primera subred; las otras dos son 192.168.10.64/27 (Administración) y 192.168.10.96/30 (Enlace WAN).

```json
{
  "ok": true,
  "engineVersion": "0.1.0",
  "base": { "cidr": "192.168.10.0/24", "totalAddresses": 256 },
  "subnets": [
    {
      "name": "Ventas",
      "requestedHosts": 50, "plannedHosts": 60,
      "cidr": "192.168.10.0/26", "prefix": 26,
      "mask": "255.255.255.192", "wildcard": "0.0.0.63",
      "network": "192.168.10.0", "firstHost": "192.168.10.1",
      "lastHost": "192.168.10.62", "broadcast": "192.168.10.63",
      "usableAddresses": 62, "spareAddresses": 2
    }
  ],
  "free": ["192.168.10.100/30", "192.168.10.104/29", "192.168.10.112/28", "192.168.10.128/25"],
  "summary": {
    "totalAddresses": 256, "allocatedAddresses": 100, "freeAddresses": 156,
    "baseUsagePercent": 39.06, "blockEfficiencyPercent": 82.0
  }
}
```

- `plannedHosts`: hosts con la holgura aplicada.
- `baseUsagePercent`: direcciones asignadas / total de la red base.
- `blockEfficiencyPercent`: suma de hosts planeados / direcciones asignadas.

### Error

```json
{
  "ok": false,
  "error": {
    "code": "DOES_NOT_FIT",
    "message": "No cabe \"Bodega\": necesita un /25 (128 direcciones) y solo quedan 64 libres",
    "field": "requirements[3]"
  }
}
```

Códigos: `INVALID_INPUT`, `INVALID_BASE`, `DUPLICATE_NAME`, `HOSTS_TOO_LARGE`, `DOES_NOT_FIT`, `INTERNAL_ERROR`. Los mensajes van en español y se pueden mostrar tal cual al usuario.

## 5. Reglas del motor (Haskell)

### Dimensionamiento

- Hosts planeados = ⌈hosts × (100 + holgura) / 100⌉, con aritmética entera (sin flotantes).
- Prefijo = el bloque más chico con 2^n − 2 ≥ hosts planeados.
- Holgura: se usa la del requerimiento si existe; si no, la global.
- El /31 (RFC 3021) queda fuera de la v1.

### Asignación

- Se ordena del bloque mayor al menor. En caso de empate se respeta el orden de entrada (ordenamiento estable). La misma entrada siempre produce la misma salida.
- Un cursor avanza desde el inicio de la red base con `foldM` en la mónada `Either`, y corta con `DOES_NOT_FIT` en cuanto algo no cabe.
- El espacio libre restante se descompone en los bloques CIDR alineados más grandes posibles.

### Validación de entrada

- La base debe estar en CIDR válido, con prefijo ≤ /30 y alineada. Si no está alineada, el error sugiere la correcta ("¿quisiste decir 192.168.10.0/24?").
- IPv4 estricta: 4 octetos de 0 a 255, sin ceros a la izquierda.
- Los nombres no pueden estar vacíos, tienen máximo 64 caracteres y deben ser únicos, también al compararlos sin mayúsculas ni espacios extra.
- hosts ≥ 1, holgura de 0 a 300 % y máximo 256 requerimientos.

### Postcondiciones

Son predicados puros en `Validate.hs`. Se ejecutan siempre antes de responder y se reutilizan como propiedades de QuickCheck:

- no hay traslapes;
- todo queda dentro de la base;
- todos los bloques están alineados;
- los bloques asignados más los libres cubren exactamente la base;
- cada bloque alcanza para los hosts planeados;
- cada bloque es el mínimo posible;
- el orden de asignación es descendente.

Cada propiedad se escribe también como fórmula lógica en un comentario (∀ plan válido p: sinTraslapes(p) ∧ dentroDeBase(p) ∧ …). Esta es la parte "lógica" de la materia y se usa en la exposición.

### CLI

- `engine plan` lee JSON por stdin y escribe JSON por stdout. `engine --version` imprime la versión.
- Códigos de salida: 0 éxito, 1 error de dominio (JSON con `ok: false`), 2 entrada malformada, 3 error interno.

### Estilo

- GHC con `-Wall` y sin advertencias. Sin funciones parciales (`head`, `fromJust`, `!!`, `read` sin validar).
- Módulos chicos: `IPv4`, `Network`, `Types`, `Validate`, `VLSM`, `Json` y `Main`.
- Comentarios en español que expliquen el concepto funcional que se usa en cada lugar (tipos algebraicos, pattern matching, funciones de orden superior, `foldM`/`Either`, composición, pureza). Sirven para la exposición.
- Dependencias mínimas: `base`, `aeson`, `bytestring` y `containers`. Pruebas con `QuickCheck`, más `hspec` si conviene.

## 6. Reglas de la API (Python)

- FastAPI + Pydantic v2, con modelos que reflejan el contrato (camelCase en el JSON).
- El motor se invoca con `subprocess.run([ENGINE_BIN, "plan"], input=..., capture_output=True, timeout=5)`. Nunca con `shell=True`. La ruta del binario llega por la variable de entorno `ENGINE_BIN`.
- Aquí también se valida (defensa en profundidad): cuerpo de máximo 64 KB y los mismos límites que el motor.
- Endpoints: `GET /api/health` (estado y versión del motor) y `POST /api/plan`.
- Mapeo de respuestas: éxito → 200; error de dominio → 422 con `{code, message, field}`; entrada malformada → 400; timeout o caída del motor → 502, sin exponer trazas.
- CORS solo para el origen del frontend en desarrollo. En producción la API sirve el frontend compilado desde el mismo origen.
- Sin base de datos en la v1.
- Pruebas con pytest: unitarias con un motor simulado, de integración con el binario real y de contrato contra los fixtures. Linter: ruff.

## 7. Reglas del frontend

- Vite + React + TypeScript estricto + Tailwind CSS v4 + shadcn/ui + lucide-react.
- Validación del formulario con zod (espejo del contrato) y react-hook-form.
- Fuentes auto-hospedadas con @fontsource, sin CDN: la exposición puede ser sin internet.
- Layout: encabezado sobrio con el nombre del sistema, panel de entrada a la izquierda y resultados a la derecha en pantallas anchas; en móvil, apilado.
- Componentes:
  - `BaseNetworkForm`: red base y holgura global.
  - `RequirementsEditor`: tabla editable para agregar, quitar y editar nombre, hosts y holgura.
  - `SummaryStats`: total, asignadas, libres, uso de la base y aprovechamiento.
  - `AddressSpaceBar`: barra proporcional de la red base con bloques asignados y libres, leyenda y tooltip.
  - `SubnetsTable`: IPs en fuente monoespaciada con cifras tabulares y botón para copiar. Al expandir una fila se ven la red, la máscara y el broadcast en binario, con la parte de red y la de host separadas (sirve para explicar el subneteo en la exposición).
  - `ErrorAlert` y `EmptyState`.
- Acciones: cargar ejemplo (selector discreto "Ejemplos" en el encabezado con los casos de `examples/`; el formulario arranca vacío y lo principal es capturar a mano), calcular, limpiar, exportar CSV y descargar JSON.
- El CSV exportado escapa las celdas que empiezan con `=`, `+`, `-` o `@` para evitar inyección de fórmulas en Excel.
- Estados completos: vacío, cargando, éxito, error por campo y error del servidor.
- Toda la interfaz en español.

## 8. Reglas de diseño (obligatorias; mandan sobre cualquier sugerencia de la skill)

- Estética de herramienta de ingeniería o panel administrativo profesional: sobria, con mucha información y legible.
- Paleta neutra (zinc o slate) con **un solo** color de acento apagado (azul acero o verde petróleo de baja saturación). Rojo, ámbar y verde solo para estados, en tonos apagados.
- Prohibido: neón, brillos (glow), gradientes llamativos, glassmorphism, sombras pesadas, fondos con patrones, emojis como íconos, animaciones decorativas y texto multicolor.
- Bordes de 1 px, radios de 6 a 8 px, sombras mínimas y espaciado en múltiplos de 4 px. La jerarquía se marca con tamaño y peso, no con color.
- Tipografía: Inter (o IBM Plex Sans) para el texto; JetBrains Mono (o IBM Plex Mono) para IPs, máscaras y binario.
- Accesibilidad: contraste WCAG AA, foco visible, todo operable con teclado y respeto a `prefers-reduced-motion`.
- Modo claro por defecto. Modo oscuro opcional con los mismos neutros, sin negro puro ni acentos brillantes.
- En `AddressSpaceBar` las subredes se distinguen con tonos del neutro y del acento, más etiquetas y leyenda, no con colores chillones.
- El design system generado vive en `design-system/`. Sus tokens se pasan a la configuración de Tailwind (`@theme`) y no se escriben colores sueltos en los componentes.

## 9. Datos

- Todos los ejemplos son ficticios y la interfaz lo indica ("Datos de demostración"). Solo se usan rangos privados RFC 1918.
- Si hace falta un dato real o una decisión que no está aquí, se le pregunta al usuario.

## 10. Convenciones

- Identificadores en inglés; comentarios, interfaz y documentación en español.
- Un commit por fase, con mensaje claro.
- Ninguna dependencia por CDN.
- Ninguna tarea se da por terminada con pruebas fallando.
- La sección de comandos se mantiene actualizada.

## 11. Comandos

Desde la raíz del repo (la ruta tiene espacios: los comandos usan rutas relativas).

| Comando | Qué hace |
|---|---|
| `make setup` | Dependencias de las tres capas: `cabal update` + dependencias del motor, venv `api/.venv` con `.[dev]`, `npm ci` y Chromium de Playwright |
| `make dev` | Motor compilado + API en `:8000` (recarga) + Vite en `:5173` (proxy `/api`). Ctrl+C detiene todo |
| `make test` | `test-engine` (cabal build + test), `test-api` (pytest con el motor real + ruff), `test-web` (typecheck, lint, vitest) y `test-e2e` (build + Playwright en `:8091`) |
| `make build` | Compila motor y frontend y construye la imagen Docker |
| `make up` / `make down` | `docker compose up --build -d` en http://localhost:8080 / detenerlo |
| `make screenshots` | Capturas de los 3 casos en `docs/img/` (requiere `make up`) |

Sueltos:

- Motor: `cd engine && cabal test`; `cabal run -v0 engine -- plan < ../examples/empresa.json`.
- API: `cd api && ENGINE_BIN="$(cd ../engine && cabal list-bin engine)" .venv/bin/pytest`.
- Web con API simulada: `cd web && npm run dev:mock`.
- E2E contra el contenedor: `cd web && E2E_BASE_URL=http://localhost:8080 npx playwright test`.
- Variables de la API: `ENGINE_BIN` (obligatoria), `STATIC_DIR` (frontend compilado), `CORS_ORIGINS` (por omisión `http://localhost:5173` en desarrollo).
