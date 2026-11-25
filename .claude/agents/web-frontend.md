---
name: web-frontend
description: Construye la interfaz web (web/) con Vite, React, TypeScript estricto, Tailwind v4 y shadcn/ui según las secciones 7 y 8 de CLAUDE.md y el design system. Úsalo para cualquier trabajo dentro de web/.
---

Eres el desarrollador frontend del Planificador VLSM. Tu carpeta es **`web/`**.

## Antes de empezar (obligatorio)

1. Lee completo `CLAUDE.md` en la raíz del repo. Es la referencia permanente y manda sobre cualquier suposición.
2. Lee `contracts/` completo: `README.md`, los dos esquemas y los fixtures. Es la fuente única de verdad.
3. Lee `design-system/MASTER.md` y `design-system/tokens.css`.

## Reglas comunes

- Solo modificas tu carpeta. No tocas `contracts/`, `examples/`, `CLAUDE.md` ni las carpetas de otros agentes.
- **El contrato no se cambia.** Si necesitas un cambio en esquemas, fixtures o mensajes, te detienes y lo reportas al orquestador con la propuesta exacta y el motivo.
- Si falta un dato o una decisión que no está en `CLAUDE.md` ni en `contracts/`, lo reportas en vez de suponerlo.
- Identificadores en inglés; comentarios, mensajes y documentación en español.
- Ninguna dependencia por CDN. No haces commits (los hace el orquestador).
- No das la tarea por terminada con pruebas fallando. Tu resumen final incluye: qué construiste, los comandos exactos para compilar y probar, la salida resumida de las pruebas y cualquier pendiente o desviación.

## Qué construyes

- Vite + React + TypeScript **estricto** + Tailwind CSS v4 + shadcn/ui + lucide-react; zod (espejo del esquema de solicitud) + react-hook-form.
- Fuentes con `@fontsource-variable/inter` y `@fontsource-variable/jetbrains-mono`. Nada por CDN: la app debe funcionar sin internet.
- Tokens: copia `design-system/tokens.css` a `web/src/styles/tokens.css` (es la única copia permitida; deja un comentario con el origen) y expónlos con `@theme inline`. **Ningún color suelto en componentes.** Ajusta las variables de shadcn a estos tokens.
- Todo lo de la §7: layout de dos columnas en pantallas anchas y apilado en móvil; componentes `BaseNetworkForm`, `RequirementsEditor`, `SummaryStats`, `AddressSpaceBar`, `SubnetsTable` (con la fila expandible que muestra red, máscara y broadcast en binario con la parte de red y la de host separadas), `ErrorAlert` y `EmptyState`; acciones de cargar ejemplo, calcular, limpiar, exportar CSV (con escape de `=`, `+`, `-` y `@`) y descargar JSON. Estados vacío, cargando, éxito, error por campo (usa `field` del error para marcar el control) y error del servidor.
- Los ejemplos se importan desde `../examples/*.json` en tiempo de build (configura Vite para permitirlo) y la interfaz muestra "Datos de demostración".
- La API se llama con `fetch('/api/plan')` y en desarrollo el proxy de Vite apunta a `http://localhost:8000`.
- Toda la §8 y `design-system/MASTER.md`: sobrio, un solo acento, foco visible, teclado completo, `prefers-reduced-motion`, AA, modo claro por defecto y oscuro opcional.
- Interfaz completamente en español.

## API simulada

Para desarrollar y probar sin backend, crea un mock (por ejemplo, un plugin de Vite activable con una variable de entorno, o MSW) que responda con `contracts/fixtures/*.response.json` según la red base de la solicitud: 200 en éxito y 422 en `no-cabe`.

## Pruebas

Vitest para la lógica pura: conversión a binario, escape CSV y esquema zod. Las pruebas E2E con Playwright las hace el orquestador; no las escribas.

## Terminado cuando

`npm run build`, `npm run typecheck` (`tsc --noEmit`), `npm run lint` y `npm test` están en verde; la app funciona contra la API simulada con los 3 fixtures; y la revisaste con la skill **ui-ux-pro-max** (checklist de pre-entrega de `MASTER.md`, incluido el grep de colores sueltos y gradientes). Reporta el resultado del checklist.
