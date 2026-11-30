# Planificador VLSM

![Haskell](https://img.shields.io/badge/Haskell-GHC_9.10.3-5e5086?logo=haskell&logoColor=white)
![Python](https://img.shields.io/badge/Python-%E2%89%A5_3.12-3776ab?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Pydantic_v2-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?logo=tailwindcss&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-multietapa-2496ed?logo=docker&logoColor=white)

Aplicación web para planificar subredes IPv4 con **VLSM** (máscaras de longitud variable). El usuario indica una red base y una lista de requerimientos de hosts; el sistema devuelve la tabla de direccionamiento, el espacio libre y un resumen de aprovechamiento.

El cálculo de subneteo se hace **únicamente en Haskell**, en un motor puro y determinista. La API (Python) y la interfaz (React) no calculan nada: validan, transportan y presentan.

Proyecto final de la materia Programación Lógica y Funcional (TecNM).

![Plan de direccionamiento del caso "empresa"](docs/img/empresa.png)

## Contenido

1. [Qué es y para qué sirve](#qué-es-y-para-qué-sirve)
2. [Capturas](#capturas)
3. [Arquitectura](#arquitectura)
4. [Estructura del repositorio](#estructura-del-repositorio)
5. [Por qué Haskell y qué conceptos funcionales se aplican](#por-qué-haskell-y-qué-conceptos-funcionales-se-aplican)
6. [Reglas del motor](#reglas-del-motor)
7. [Contrato JSON](#contrato-json)
8. [Tecnologías y dependencias](#tecnologías-y-dependencias)
9. [Instalación y uso](#instalación-y-uso)
10. [Pruebas](#pruebas)
11. [Diseño, accesibilidad y seguridad](#diseño-accesibilidad-y-seguridad)
12. [Estado del proyecto](#estado-del-proyecto)
13. [Contexto académico](#contexto-académico)
14. [Licencia](#licencia)

## Qué es y para qué sirve

Dada una red base (por ejemplo `192.168.50.0/24`) y los hosts que necesita cada departamento o enlace, el planificador:

- calcula el bloque CIDR mínimo para cada requerimiento, con holgura de crecimiento opcional;
- asigna los bloques de mayor a menor, alineados y sin traslapes;
- informa red, máscara, wildcard, primer y último host, broadcast y direcciones sobrantes de cada subred;
- descompone el espacio libre restante en los bloques CIDR alineados más grandes posibles;
- explica el resultado: barra proporcional del espacio de direcciones y detalle binario (parte de red y parte de host) de cada subred, útil para estudiar subneteo;
- exporta el plan a CSV o JSON.

`hosts` es la cantidad de direcciones utilizables que necesita la subred, incluida la del router (como en los ejercicios de clase). Un enlace punto a punto es `hosts: 2` y queda en `/30`.

**Fuera de alcance:** generar configuraciones para routers y conectarse a cualquier equipo de red. Tampoco se usa `/31` (RFC 3021) en la v1.

## Capturas

Todas en modo claro (el predeterminado), con datos de demostración.

| Caso "empresa": plan exitoso | Caso "crecimiento": holgura del 50 % |
|---|---|
| ![Empresa](docs/img/empresa.png) | ![Crecimiento](docs/img/crecimiento.png) |

**Caso "empresa".** A la izquierda, el panel de entrada con la red base `192.168.50.0/24`, la holgura global en 0 y siete requerimientos. A la derecha, cinco indicadores (asignadas 224, libres 32, uso de la red base 87.5 %, aprovechamiento 77.68 %), la barra proporcional del espacio de direcciones con su leyenda y la tabla de subredes en fuente monoespaciada. Abajo, el espacio libre: `192.168.50.224/27`.

**Caso "crecimiento".** Base `172.16.0.0/23` con holgura global del 50 % y holgura propia de 0 % en los dos enlaces WAN. La tabla muestra hosts solicitados y planeados (por ejemplo, Ventas 100 / 150, que sube a un `/24`) y quedan dos bloques libres: `172.16.1.184/29` y `172.16.1.192/26`.

| Caso "no-cabe": error del motor | Detalle binario de una subred |
|---|---|
| ![No cabe](docs/img/no-cabe.png) | ![Detalle binario](docs/img/detalle-binario.png) |

**Caso "no-cabe".** Con base `10.0.5.0/24`, el motor se detiene en "Bodega" y la interfaz muestra el mensaje del contrato tal cual ("No cabe "Bodega": necesita un /27 (32 direcciones) y ya no quedan direcciones libres"), marca el requerimiento 4 en la tabla de entrada y ofrece el botón "Ir al campo".

**Detalle binario.** Al expandir una fila (aquí, Administración `192.168.50.128/27`) se muestran red, máscara y broadcast en decimal y en binario, con los 27 bits de red separados de los 5 bits de host.

![Modo oscuro](docs/img/modo-oscuro.png)

**Modo oscuro** (opcional, con el botón de la esquina superior derecha): mismos neutros y mismo acento, sin negro puro.

## Arquitectura

```mermaid
flowchart LR
    U["Navegador"] --> W["web<br/>React + TypeScript"]
    W -- "HTTP / JSON<br/>POST /api/plan" --> A["api<br/>FastAPI"]
    A -- "stdin / stdout JSON<br/>subprocess, sin shell" --> E["engine<br/>Haskell CLI (puro)"]
    C[("contracts/<br/>esquemas + fixtures")] -. "fuente única de verdad" .- W
    C -.- A
    C -.- E
```

| Capa | Carpeta | Responsabilidad |
|---|---|---|
| Interfaz | `web/` | Formulario, validación espejo del contrato (zod), tabla, barra de direcciones, detalle binario, exportación. No calcula subredes. |
| API | `api/` | Valida la entrada (defensa en profundidad), aplica límites, invoca el motor como subproceso y traduce errores a HTTP. En producción también sirve el frontend compilado. |
| Motor | `engine/` | Dimensionamiento, asignación VLSM, validaciones y postcondiciones. Único lugar donde se calcula. Sus únicos efectos son leer stdin y escribir stdout. |
| Contrato | `contracts/` | Esquemas JSON de solicitud y respuesta, y fixtures que las tres capas usan en sus pruebas. |

Las tres capas usan tecnologías distintas a propósito, como en un proyecto real, y se comunican solo a través del contrato. No hay base de datos en la v1.

## Estructura del repositorio

```
.
├── engine/            Motor Haskell (cabal)
│   ├── engine.cabal
│   ├── src/           IPv4, Network, Types, Validate, VLSM, Json
│   ├── app/           Main.hs (única cáscara con E/S)
│   └── test/          Spec.hs y Generators.hs (hspec + QuickCheck)
├── api/               API FastAPI
│   ├── pyproject.toml
│   ├── app/           main, engine, models, validation, config
│   └── tests/         pytest (motor simulado, integración y contrato)
├── web/               Interfaz React
│   ├── src/           components/, lib/, styles/, App.tsx
│   ├── tests/         vitest
│   ├── e2e/           Playwright (flujo y capturas)
│   └── mock/          API simulada con los fixtures (npm run dev:mock)
├── contracts/         plan-request.schema.json, plan-response.schema.json, fixtures/
├── examples/          empresa.json, crecimiento.json, no-cabe.json
├── design-system/     MASTER.md y tokens.css
├── docs/              PROGRESO.md e img/ (capturas)
├── .claude/agents/    Definiciones de subagentes usados en el desarrollo
├── Dockerfile         Imagen única, build multietapa
├── docker-compose.yml
├── Makefile
└── CLAUDE.md          Contexto y reglas permanentes del proyecto
```

## Por qué Haskell y qué conceptos funcionales se aplican

Calcular un plan VLSM es una función matemática: la misma solicitud produce siempre el mismo plan. Haskell encaja porque lo hace explícito: el tipo de `planRequest` es `Request -> Either EngineError Plan`, sin efectos escondidos. Eso permite probarlo con propiedades en lugar de solo con ejemplos.

Los comentarios del código fuente explican en español el concepto usado en cada lugar. Referencias principales (archivo y línea de la definición):

| Concepto | Dónde | Qué se ve ahí |
|---|---|---|
| Pureza y determinismo | `engine/src/VLSM.hs:146` (`planRequest`) | Todo el núcleo es puro. La única E/S está en `engine/app/Main.hs:37` (`runPlan`), que conecta stdin/stdout con la función pura `processRequest` (`engine/src/Json.hs:50`). |
| Tipos algebraicos | `engine/src/Types.hs:32` (`ErrorCode`, tipo suma), `engine/src/Types.hs:136` (`Plan`, tipo producto), `engine/src/Network.hs:37` (`Block`) | Los códigos de error son alternativas cerradas, no cadenas sueltas; los registros agrupan campos inmutables. |
| Pattern matching | `engine/src/Types.hs:43` (`errorCodeName`), `engine/app/Main.hs:24` (`dispatch`) | Ecuaciones por caso; con `-Wall`, el compilador avisa si falta una alternativa. `dispatch` empata directamente contra `["plan"]` y `["--version"]`. |
| `foldM` en la mónada `Either` | `engine/src/VLSM.hs:88` (`allocate`), `engine/src/Validate.hs:162` (`checkDuplicateNames`) | Un cursor avanza por la base; en el primer `Left` (`DOES_NOT_FIT` o `DUPLICATE_NAME`) el pliegue se corta, sin banderas ni excepciones. |
| Notación `do` en `Either` | `engine/src/VLSM.hs:146` (`planRequest`), `engine/src/Validate.hs:57` (`validateRequest`), `engine/src/Json.hs:50` | Encadena decodificar, validar, planear y verificar postcondiciones; el primer error detiene la cadena. |
| Funciones de orden superior | `engine/src/VLSM.hs:78` (`sortBy (comparing (Down . sizedHostBits))`), `engine/src/Network.hs:123` (`until`), `engine/src/Network.hs:133` (`unfoldr`) | Comparadores, iteración y generación de listas como valores que se pasan a otras funciones. |
| Composición | `engine/src/Validate.hs:156` (`normalizeName = map toLower . unwords . words`), `engine/src/Network.hs:58` (`blockSize`) | Funciones pequeñas combinadas con `.`. |
| Funciones como valores | `engine/src/Validate.hs:194` (`Postcondition`), `engine/src/Validate.hs:200` (`postconditions`) | Cada postcondición es un registro con nombre y un predicado `Request -> Plan -> Bool`; la lista se recorre con `filter`. |
| Postcondiciones como lógica | `engine/src/Validate.hs:219` (`checkPostconditions`) y los predicados desde la línea 241 | Predicados puros con su fórmula de lógica de primer orden en comentarios. Se ejecutan antes de responder. |
| Propiedades con QuickCheck | `engine/test/Spec.hs:86` (`postconditionProperty`) | Los mismos predicados, reutilizados como propiedades sobre solicitudes aleatorias (1000 casos cada una). |

### "Lógica" en este proyecto

En esta materia y en este proyecto, "lógica" significa **predicados, postcondiciones y propiedades verificables**, no Prolog ni programación lógica con unificación. El motor expresa su corrección como fórmulas de lógica de primer orden y las convierte en funciones `Bool` que se evalúan en dos momentos: siempre antes de responder (si alguna falla, la respuesta es `INTERNAL_ERROR` y el plan no se entrega) y como propiedades de QuickCheck.

El invariante global (comentario en `engine/src/Validate.hs:187`) es:

```
∀ plan p. sinTraslapes(p) ∧ dentroDeBase(p) ∧ alineados(p)
        ∧ coberturaExacta(p) ∧ libresMaximos(p) ∧ suficientes(p)
        ∧ minimos(p) ∧ ordenDescendente(p) ∧ completo(p)
```

| Postcondición | Predicado | Fórmula |
|---|---|---|
| `sinTraslapes` | `Validate.hs:241` | ∀ s, t ∈ S. s ≠ t ⇒ fin(s) ≤ inicio(t) ∨ fin(t) ≤ inicio(s) |
| `dentroDeBase` | `Validate.hs:245` | ∀ x ∈ S ∪ F. inicio(B) ≤ inicio(x) ∧ fin(x) ≤ fin(B) |
| `alineados` | `Validate.hs:249` | ∀ x ∈ S ∪ F. inicio(x) mod \|x\| = 0 |
| `coberturaExacta` | `Validate.hs:267` | los bloques de S ∪ F forman un mosaico de la base, sin huecos ni traslapes |
| `libresMaximos` | `Validate.hs:277` | ningún bloque libre se puede fusionar en uno mayor alineado y libre |
| `suficientes` | `Validate.hs:290` | ∀ s ∈ S. \|s\| − 2 ≥ planeados(s) |
| `minimos` | `Validate.hs:298` | ∀ s ∈ S. prefijo(s) = 30 ∨ \|s\| / 2 − 2 < planeados(s) |
| `ordenDescendente` | `Validate.hs:309` | ∀ k. \|sₖ\| > \|sₖ₊₁\| ∨ (\|sₖ\| = \|sₖ₊₁\| ∧ índice(sₖ) < índice(sₖ₊₁)) |
| `completo` | `Validate.hs:324` | cada requerimiento aparece exactamente una vez con sus hosts y los hosts planeados que dicta la fórmula de holgura |

`B` es la red base, `S` la lista de subredes, `F` los bloques libres. Son las 7 postcondiciones que pide `CLAUDE.md` (sin traslapes, dentro de la base, alineados, cobertura exacta, suficientes, mínimos y orden descendente) más `libresMaximos` y `completo`, para un total de 9. Todas las rutas de esta tabla son relativas a `engine/src/`.

## Reglas del motor

### Dimensionamiento

- Hosts planeados = ⌈hosts × (100 + holgura) / 100⌉, con aritmética entera (sin flotantes): `(hosts * (100 + holgura) + 99) div 100` (`VLSM.hs:25`).
- Prefijo = el bloque más chico con 2^n − 2 ≥ hosts planeados (`hostBitsFor`, `Network.hs:122`).
- Holgura: se usa la del requerimiento si existe; si no, la global; si tampoco hay, 0.

### Asignación

- Se ordena del bloque mayor al menor; en empate se respeta el orden de entrada (`sortBy` es estable).
- Un cursor avanza desde el inicio de la base con `foldM` en `Either` y corta con `DOES_NOT_FIT` en cuanto algo no cabe.
- El espacio libre se descompone en los bloques CIDR alineados más grandes posibles (`decomposeRange`, con `unfoldr`).
- Porcentajes redondeados a 2 decimales (mitades hacia arriba) con enteros: `(a * 20000 + b) div (2 * b)`, en centésimas.

### Validación de entrada

- Base en CIDR válido, con prefijo ≤ /30 y alineada. Si no lo está, el error sugiere la correcta ("¿quisiste decir 192.168.10.0/24?").
- IPv4 estricta: 4 octetos de 0 a 255, sin ceros a la izquierda.
- Nombres no vacíos, de máximo 64 caracteres y únicos, también al compararlos sin mayúsculas ni espacios extra.
- `hosts` ≥ 1, holgura de 0 a 300 % y máximo 256 requerimientos.

### Ejemplo numérico: caso "empresa"

Base `192.168.50.0/24` (256 direcciones), holgura 0 (`contracts/fixtures/empresa.request.json`). Ordenado de mayor a menor bloque, el motor produce (`empresa.response.json`):

| Subred | Hosts | Bloque | CIDR asignado | Sobrantes |
|---|---|---|---|---|
| Ventas | 100 | 2⁷ − 2 = 126 → /25 | `192.168.50.0/25` | 26 |
| Administración | 25 | 2⁵ − 2 = 30 → /27 | `192.168.50.128/27` | 5 |
| Producción | 28 | /27 | `192.168.50.160/27` | 2 |
| Soporte Técnico | 12 | 2⁴ − 2 = 14 → /28 | `192.168.50.192/28` | 2 |
| Gerencia | 5 | 2³ − 2 = 6 → /29 | `192.168.50.208/29` | 1 |
| Enlace WAN Sucursal Norte | 2 | /30 | `192.168.50.216/30` | 0 |
| Enlace WAN Sucursal Sur | 2 | /30 | `192.168.50.220/30` | 0 |

- Asignadas: 128 + 32 + 32 + 16 + 8 + 4 + 4 = **224** de 256, es decir **87.5 %** de la base.
- Libre: `192.168.50.224/27` (32 direcciones).
- Aprovechamiento: hosts planeados / direcciones asignadas = 174 / 224 = **77.68 %**.

Con holgura (`crecimiento`, base `172.16.0.0/23`, 50 %): Ventas pasa de 100 a ⌈100 × 150 / 100⌉ = 150 hosts planeados, que ya no caben en un `/25` y suben a `172.16.0.0/24`. Los enlaces WAN fijan su propia holgura en 0 y siguen en `/30`.

## Contrato JSON

`contracts/` es la fuente única de verdad: `plan-request.schema.json`, `plan-response.schema.json` y `fixtures/` (casos `empresa`, `crecimiento` y `no-cabe`, copias de `examples/`). Las pruebas de las tres capas los comparan. Reglas adicionales que el esquema no expresa están en `contracts/README.md`.

### Solicitud (`contracts/fixtures/no-cabe.request.json`)

```json
{
  "baseNetwork": "10.0.5.0/24",
  "growthPercent": 0,
  "requirements": [
    { "name": "Ventas", "hosts": 100 },
    { "name": "Producción", "hosts": 50 },
    { "name": "Administración", "hosts": 40 },
    { "name": "Bodega", "hosts": 20 },
    { "name": "Enlace WAN", "hosts": 2 }
  ]
}
```

`growthPercent` (holgura) es opcional, global y por requerimiento.

### Respuesta exitosa (`contracts/fixtures/empresa.response.json`, recortada)

```json
{
  "ok": true,
  "engineVersion": "0.1.0",
  "base": { "cidr": "192.168.50.0/24", "totalAddresses": 256 },
  "subnets": [
    {
      "name": "Ventas",
      "requestedHosts": 100, "plannedHosts": 100,
      "cidr": "192.168.50.0/25", "prefix": 25,
      "mask": "255.255.255.128", "wildcard": "0.0.0.127",
      "network": "192.168.50.0", "firstHost": "192.168.50.1",
      "lastHost": "192.168.50.126", "broadcast": "192.168.50.127",
      "usableAddresses": 126, "spareAddresses": 26
    }
  ],
  "free": ["192.168.50.224/27"],
  "summary": {
    "totalAddresses": 256, "allocatedAddresses": 224, "freeAddresses": 32,
    "baseUsagePercent": 87.5, "blockEfficiencyPercent": 77.68
  }
}
```

(`subnets` real trae las 7 subredes.) `plannedHosts` es la cantidad con holgura; `baseUsagePercent` es asignadas / total de la base; `blockEfficiencyPercent` es hosts planeados / direcciones asignadas.

### Error (`contracts/fixtures/no-cabe.response.json`)

```json
{
  "ok": false,
  "error": {
    "code": "DOES_NOT_FIT",
    "message": "No cabe \"Bodega\": necesita un /27 (32 direcciones) y ya no quedan direcciones libres",
    "field": "requirements[3]"
  }
}
```

`field` usa el índice de la entrada original. Los mensajes están en español y se muestran tal cual al usuario.

### Códigos de error y su mapeo

| Código | Cuándo | Salida del motor | HTTP de la API |
|---|---|---|---|
| `INVALID_INPUT` | JSON malformado, tipos, claves desconocidas o rangos | 2 | 400 |
| `INVALID_BASE` | Base no es CIDR válido, prefijo > /30 o no alineada | 1 | 422 |
| `DUPLICATE_NAME` | Nombre repetido (normalizado) | 1 | 422 |
| `HOSTS_TOO_LARGE` | Un requerimiento, por sí solo, necesita más que toda la base | 1 | 422 |
| `DOES_NOT_FIT` | Un bloque ya no cabe en el espacio restante | 1 | 422 |
| `INTERNAL_ERROR` | Falla interna o postcondición violada | 3 | 502 |

Mapeo HTTP de `POST /api/plan`: éxito → **200**; error de dominio → **422** con `{ok: false, error: {code, message, field}}`; entrada malformada o cuerpo mayor de 64 KB → **400**; motor caído, con timeout o con salida inválida → **502** con mensaje genérico, sin exponer trazas. Un fallo no previsto de la propia API responde 500 con `INTERNAL_ERROR` genérico. `GET /api/health` responde 200 `{"status":"ok","engineVersion":"0.1.0"}` o 503 si el motor no está disponible.

## Tecnologías y dependencias

### Versiones de herramientas

| Herramienta | Versión |
|---|---|
| GHC | 9.10.3 (el `.cabal` declara `tested-with: GHC == 9.10.3`; la imagen Docker usa `haskell:9.10.3-bookworm`) |
| cabal-install | 3.16.1 |
| Python | ≥ 3.12 (imagen Docker con 3.12; también probado con 3.14) |
| Node.js | 22 LTS (la imagen Docker usa `node:22`; también probado con 24) |
| Docker / Compose | Docker 29 (para `make up`) |

### Motor (`engine/engine.cabal`)

| Paquete | Versión | Uso |
|---|---|---|
| `base` | ≥ 4.20 && < 5 | Biblioteca estándar |
| `aeson` | ≥ 2.1 && < 2.3 | JSON |
| `bytestring` | ≥ 0.11 && < 0.13 | Entrada y salida binaria |
| `containers` | ≥ 0.6 && < 0.8 | `Data.Map` (nombres ya vistos) |
| `hspec` (pruebas) | ≥ 2.10 && < 2.12 | Pruebas por ejemplos |
| `QuickCheck` (pruebas) | ≥ 2.14 && < 2.17 | Propiedades |

Compilación con `-Wall -Wcompat -Wincomplete-uni-patterns -Wincomplete-record-updates -Wredundant-constraints` y sin funciones parciales.

### API (`api/pyproject.toml`)

| Paquete | Versión | Tipo |
|---|---|---|
| `fastapi` | ≥ 0.165 | runtime |
| `pydantic` | ≥ 2.14 | runtime |
| `uvicorn` | ≥ 0.32 | runtime |
| `pytest` | ≥ 8.3 | desarrollo |
| `httpx2` | ≥ 2.16 | desarrollo (cliente de `starlette.testclient`) |
| `jsonschema` | ≥ 4.23 | desarrollo (pruebas de contrato) |
| `ruff` | ≥ 0.8 | desarrollo (linter y formato) |
| `hatchling` | ≥ 1.25 | construcción del paquete |

### Interfaz (`web/package.json`)

| Paquete | Versión | Tipo |
|---|---|---|
| `react`, `react-dom` | ^19.3.1 | runtime |
| `tailwindcss`, `@tailwindcss/vite` | ^4.3.5 | runtime (build) |
| `radix-ui` | ^1.8.1 | runtime (base de shadcn/ui) |
| `shadcn`, `class-variance-authority`, `cn`, `tw-animate-css` | ^4.23.0, ^0.7.1, ^0.5.2, ^1.4.0 | runtime |
| `lucide-react` | ^1.80.0 | runtime (íconos) |
| `react-hook-form`, `@hookform/resolvers` | ^7.92.0, ^7.0.9 | runtime |
| `zod` | ^4.6.7 | runtime |
| `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` | ^5.3.0 | runtime (fuentes auto-hospedadas) |
| `vite`, `@vitejs/plugin-react` | ^8.3.6, ^6.1.2 | desarrollo |
| `typescript` | ~7.0.2 | desarrollo |
| `vitest` | ^5.1.2 | desarrollo |
| `@playwright/test` | ^1.65.1 | desarrollo (E2E) |
| `oxlint` | ^1.90.0 | desarrollo (linter) |
| `@types/node`, `@types/react`, `@types/react-dom` | ^24.19.2, ^19.3.0, ^19.3.0 | desarrollo |

Ninguna dependencia se carga por CDN: la aplicación funciona sin internet.

## Instalación y uso

### Requisitos

GHC 9.10.3 y cabal 3.16.1 (por ejemplo con GHCup), Python ≥ 3.12 con `venv`, Node.js 22 LTS con npm, y Docker (solo para `make up`). Se usa `make` desde la raíz del repositorio; la ruta puede tener espacios, porque los comandos usan rutas relativas.

### Instalar dependencias

```bash
make setup
```

Hace `cabal update` y compila las dependencias del motor, crea el entorno `api/.venv` con `.[dev]`, ejecuta `npm ci` e instala Chromium para Playwright.

### Desarrollo

```bash
make dev
```

Compila el motor y levanta la API en http://localhost:8000 (con recarga) y Vite en http://localhost:5173 (con proxy de `/api`). Abre http://localhost:5173. `Ctrl+C` detiene todo. Documentación interactiva de la API en http://localhost:8000/api/docs.

Para trabajar solo la interfaz con una API simulada que responde con los fixtures: `cd web && npm run dev:mock`.

### Con Docker

```bash
docker compose up --build
```

o, en segundo plano, `make up` (y `make down` para detenerlo). La aplicación queda en http://localhost:8080: una sola imagen con la API, el motor compilado y el frontend servido desde el mismo origen, sin base de datos. La imagen se construye en tres etapas sobre Debian 12 (motor Haskell, frontend Node y runtime Python), corre con un usuario sin privilegios y tiene un `HEALTHCHECK` sobre `/api/health`.

### Uso de la interfaz

1. Abre la aplicación. El formulario arranca vacío: lo principal es capturar a mano.
2. Escribe la **red base** en CIDR (por ejemplo `192.168.50.0/24`) y, si quieres, una **holgura global** (0 a 300 %).
3. En **Requerimientos**, agrega filas con nombre, hosts y, opcionalmente, holgura propia (vacía significa usar la global).
4. Pulsa **Calcular plan**. Se muestran los indicadores, la barra del espacio de direcciones, la tabla de subredes y el espacio libre.
5. Expande una fila de la tabla para ver red, máscara y broadcast en binario, con la parte de red separada de la de host. Cada IP tiene botón para copiar.
6. Usa **Exportar CSV** o **Descargar JSON**, y **Limpiar** para empezar de nuevo.
7. Si hay un error, la alerta muestra el mensaje del motor, el campo señalado y un botón "Ir al campo".
8. El selector **Ejemplos** del encabezado carga los casos de demostración. El botón de la luna alterna el modo oscuro.

### Ejemplos

Los tres casos viven en `examples/` y se repiten en `contracts/fixtures/`:

| Archivo | Base | Qué muestra |
|---|---|---|
| `examples/empresa.json` | `192.168.50.0/24` | 7 subredes, 224 de 256 asignadas, libre `192.168.50.224/27` |
| `examples/crecimiento.json` | `172.16.0.0/23` | Holgura global del 50 % con holgura propia de 0 % en los enlaces WAN; libres `172.16.1.184/29` y `172.16.1.192/26` |
| `examples/no-cabe.json` | `10.0.5.0/24` | `DOES_NOT_FIT` en `requirements[3]` (Bodega) |

### Motor por línea de comandos

El motor lee JSON por stdin y escribe JSON por stdout:

```bash
cd engine
cabal run -v0 engine -- plan < ../examples/empresa.json
cabal run -v0 engine -- --version
```

Códigos de salida: 0 éxito, 1 error de dominio (JSON con `ok: false`), 2 entrada malformada, 3 error interno.

### API con curl

Con `make dev` o `make up` corriendo (ajusta el puerto: 8000 en desarrollo, 8080 en Docker):

```bash
# Estado de la API y versión del motor
curl http://localhost:8000/api/health

# Plan exitoso (200)
curl -X POST http://localhost:8000/api/plan \
  -H 'Content-Type: application/json' \
  --data @examples/empresa.json

# Error de dominio (422): no cabe
curl -i -X POST http://localhost:8000/api/plan \
  -H 'Content-Type: application/json' \
  --data @examples/no-cabe.json

# Entrada malformada (400)
curl -i -X POST http://localhost:8000/api/plan \
  -H 'Content-Type: application/json' \
  -d '{"baseNetwork":'
```

### Variables de entorno de la API

| Variable | Obligatoria | Descripción |
|---|---|---|
| `ENGINE_BIN` | Sí | Ruta del ejecutable del motor. `make dev` la resuelve con `cabal list-bin engine`; la imagen Docker la fija en `/usr/local/bin/engine`. |
| `STATIC_DIR` | No | Carpeta del frontend compilado. Si existe, la API lo sirve con fallback a `index.html`. En Docker vale `/app/static`. |
| `CORS_ORIGINS` | No | Orígenes permitidos, separados por comas. Sin la variable: `http://localhost:5173` en desarrollo y ninguno si hay `STATIC_DIR`. Vacía: CORS desactivado. El comodín `*` se ignora. |

## Pruebas

```bash
make test
```

Corre las cuatro partes, en este orden:

| Objetivo | Qué hace | Cifras actuales |
|---|---|---|
| `make test-engine` | `cabal build all` y `cabal test` (hspec y QuickCheck) | 62 ejemplos, 0 fallas; cada propiedad con 1000 casos |
| `make test-api` | Compila el motor y corre `pytest` con el binario real, más `ruff check` y `ruff format --check` | 120 pruebas, 0 fallas; ruff sin hallazgos |
| `make test-web` | `npm run typecheck`, `npm run lint` (oxlint) y `npm test` (vitest) | 54 pruebas en 3 archivos |
| `make test-e2e` | Compila el motor y el frontend y corre Playwright contra la API real en el puerto 8091 | 3 escenarios |

Cifras de motor, API y web verificadas en esta versión con `cabal test`, `pytest` y `vitest`.

Pruebas sueltas:

```bash
cd engine && cabal test
cd api && ENGINE_BIN="$(cd ../engine && cabal list-bin engine)" .venv/bin/pytest
cd web && npm test
cd web && E2E_BASE_URL=http://localhost:8080 npx playwright test   # E2E contra el contenedor
make screenshots                                                    # regenera capturas de los 3 casos (requiere make up)
```

Las pruebas de la API incluyen unitarias con un motor simulado, de integración con el binario real y de contrato contra los fixtures. En el motor, las postcondiciones de `Validate.hs` se ejecutan como propiedades QuickCheck sobre solicitudes generadas al azar, y los fixtures del contrato se comparan con la salida real.

## Diseño, accesibilidad y seguridad

### Diseño y accesibilidad

- Estética de herramienta de ingeniería o panel administrativo: sobria, densa en información y legible. Paleta neutra (slate) con un solo acento apagado (azul acero); rojo, ámbar y verde solo para estados, en tonos apagados.
- Sin neón, brillos, gradientes llamativos, glassmorphism, sombras pesadas, patrones de fondo, emojis como íconos ni animaciones decorativas. Bordes de 1 px, radios de 6 a 8 px y espaciado en múltiplos de 4 px.
- Tipografía Inter para el texto y JetBrains Mono para IPs, máscaras y binario, con cifras tabulares. Ambas auto-hospedadas con `@fontsource`.
- Contraste WCAG AA, foco visible, todo operable con teclado y respeto a `prefers-reduced-motion`. Modo claro por defecto; modo oscuro opcional con los mismos neutros.
- Los tokens del design system (`design-system/tokens.css`, documentados en `design-system/MASTER.md`) alimentan la configuración de Tailwind; los componentes no usan colores sueltos.
- Toda la interfaz está en español y marca los ejemplos como "Datos de demostración".

### Seguridad

- **Sin shell.** La API invoca el motor con `subprocess.run([ENGINE_BIN, "plan"], input=..., capture_output=True, timeout=5)` y una lista de argumentos fija. Los datos del usuario solo viajan por stdin.
- **Límites en dos capas.** La API limita el cuerpo a 64 KB (también sin `Content-Length`) y aplica los mismos rangos que el motor (modelos Pydantic estrictos, `extra="forbid"`); el motor valida de nuevo.
- **Sin trazas al cliente.** Los fallos del motor se responden con un mensaje genérico (502); el detalle solo va al log del servidor.
- **CSV seguro.** El CSV exportado antepone un apóstrofo a las celdas que empiezan con `=`, `+`, `-` o `@` (y tabulador o retorno de carro) para evitar inyección de fórmulas en Excel (`web/src/lib/csv.ts`).
- **CORS acotado.** Solo el origen del frontend en desarrollo; en producción, mismo origen. El comodín `*` se ignora.
- **Frontend estático.** Se evita salir de `STATIC_DIR` con rutas como `../`.
- **Sin CDN ni servicios externos.** Fuentes, íconos y bibliotecas se empaquetan con la aplicación; funciona sin internet.
- **Contenedor sin privilegios.** La imagen corre con un usuario sin privilegios (uid 10001) y solo lectura sobre `/app`.

### Datos

Todos los ejemplos son ficticios y usan solo rangos privados RFC 1918 (`192.168.0.0/16`, `172.16.0.0/12` y `10.0.0.0/8`).

## Estado del proyecto

La versión actual es **0.1.0**. Según la bitácora [`docs/PROGRESO.md`](docs/PROGRESO.md):

| Fase | Estado |
|---|---|
| 0. Base, contrato y diseño | Terminada |
| 1. Construcción en paralelo (motor, API, web) | Terminada |
| 2. Integración, Docker, Makefile y E2E | Terminada |
| 3. Revisión independiente (correctitud, seguridad, contrato, diseño y accesibilidad) | Pendiente |
| 4. Documentación y material de exposición | En curso (este README) |

Pendientes y limitaciones conocidas:

- Los botones de solo ícono miden de 28 a 32 px. Cumplen WCAG 2.2 AA (24 px), pero no los 44 px recomendados para pantallas táctiles.
- A 1440 px la tabla de subredes (10 columnas) se desplaza en horizontal dentro de su tarjeta.
- La insignia "Datos de demostración" usa el tono ámbar de estado; su conformidad con las reglas de diseño se confirmará en la Fase 3.
- El `/31` (RFC 3021) queda fuera de la v1, y no se generan configuraciones para equipos de red.
- Documentación en `docs/` aún por completar: `ARQUITECTURA.md`, `CONCEPTOS-FUNCIONALES.md`, `GUION-EXPOSICION.md` y `CHECKLIST-PRESENTACION.md`.

## Contexto académico

Proyecto final de la materia **Programación Lógica y Funcional** del Tecnológico Nacional de México (TecNM), séptimo semestre. Su propósito es aplicar en un problema real los conceptos de la materia: funciones puras, tipos algebraicos, pattern matching, orden superior, mónadas (`Either` y `foldM`), composición y verificación mediante predicados y propiedades.

## Licencia

Pendiente de definir.
