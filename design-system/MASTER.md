# Design system — Planificador VLSM

Generado con la skill ui-ux-pro-max (`search.py ... --design-system --persist -p "Planificador VLSM" --stack shadcn`) y **ajustado a la sección 8 de `CLAUDE.md`**, que manda. La salida original sin editar está en `MASTER.generado.md` solo como referencia; no se usa.

Tokens: `tokens.css`. Los componentes usan solo clases que salen de esos tokens; no se escriben colores hex sueltos.

## Qué se descartó de la sugerencia original y por qué

| Sugerencia | Decisión |
|---|---|
| Acento ámbar `#F59E0B` y secundario `#3B82F6` | Fuera. La §8 pide un solo acento apagado: azul acero `#3A6383`. |
| Texto azul `#1E3A8A` | Fuera. El texto es neutro (slate) y la jerarquía se marca con tamaño y peso. |
| Fira Code + Fira Sans desde Google Fonts | Fuera. Inter + JetBrains Mono auto-hospedadas con @fontsource, sin CDN. |
| Sombras md/lg/xl | Fuera. Solo `--shadow-xs` en popovers/tooltips; tarjetas con borde de 1 px. |
| Radios de 12 y 16 px | Fuera. 6 px en controles y 8 px en tarjetas. |
| `backdrop-filter: blur` en modales | Fuera (glassmorphism). Overlay sólido y semiopaco. |
| Hover con `translateY` en tarjetas y botones | Fuera. Hover solo cambia el fondo o el borde. |
| Patrón "Enterprise Gateway" (hero, logos, contacto) | No aplica: es una herramienta, no una landing page. |

Se conserva: escala de espaciado en múltiplos de 4 px, estilo *data-dense*, transiciones de 150–200 ms solo en color y fondo, íconos lucide y el checklist de pre-entrega.

## Paleta

### Modo claro (por defecto)

| Token | Hex | Uso |
|---|---|---|
| `bg` | `#F8FAFC` | Fondo de página |
| `surface` | `#FFFFFF` | Tarjetas, tablas, inputs |
| `muted` | `#F1F5F9` | Cabecera de tabla, fila expandida |
| `border` | `#E2E8F0` | Bordes de tarjetas y tablas |
| `border-input` | `#8492A6` | Borde de controles de formulario |
| `fg` | `#0F172A` | Texto principal |
| `fg-muted` | `#475569` | Texto secundario y etiquetas |
| `fg-subtle` | `#64748B` | Ayudas; solo sobre surface o bg |
| `accent` | `#3A6383` | Botón primario, foco, enlaces y segmento principal |
| `accent-hover` | `#2F5270` | Hover del primario |
| `accent-soft` / `accent-soft-fg` | `#E6EEF4` / `#2F5270` | Insignias, fila seleccionada |
| `danger` / `danger-soft` | `#A23B3B` / `#F8ECEC` | Errores |
| `warning` / `warning-soft` | `#8A5A14` / `#F8F1E5` | Avisos |
| `success` / `success-soft` | `#2F6B4F` / `#E9F3EE` | Confirmaciones (copiado, etc.) |

### Barra del espacio de direcciones

Las subredes ciclan `seg-1` a `seg-4` en orden de asignación y cada segmento lleva su etiqueta. Hay leyenda y tooltip. Lo libre usa `seg-free`.

| Token | Fondo | Texto |
|---|---|---|
| `seg-1` | `#3A6383` | `#FFFFFF` |
| `seg-2` | `#5F87A6` | `#0F172A` |
| `seg-3` | `#8FAEC6` | `#0F172A` |
| `seg-4` | `#C3D4E2` | `#0F172A` |
| `seg-free` | `#E2E8F0` | `#475569` |

### Modo oscuro (opcional, clase `.dark`)

Fondo `#0F172A`, superficie `#1E293B`, muted `#273449`, borde `#334155`, texto `#E2E8F0` / `#A3B1C4` / `#8C9AAE`, acento `#7FA3C2` con texto `#0F172A`, danger `#E08A8A`, warning `#D9B26F` y success `#86C2A2`. No hay negro puro ni acentos brillantes.

## Contraste (calculado, WCAG 2.1)

| Par | Ratio |
|---|---|
| fg / bg | 17.06 |
| fg-muted / surface | 7.58 |
| fg-subtle / surface | 4.76 (sobre muted da 4.34, por eso no se usa ahí) |
| blanco / accent (botón primario) | 6.38 |
| accent-soft-fg / accent-soft | 6.99 |
| danger, warning, success sobre su `-soft` | 5.64, 5.26, 5.55 |
| border-input / surface (componente no textual, ≥ 3:1) | 3.16 |
| Segmentos: seg-1 + blanco, seg-2/3/4 + fg | 6.38, 4.68, 7.68, 11.76 |
| Oscuro: fg/bg, fg-muted/surface, accent-fg/accent | 14.48, 6.72, 6.73 |

## Tipografía

- Texto: **Inter** (`@fontsource-variable/inter`), 400/500/600.
- IPs, máscaras, CIDR y binario: **JetBrains Mono** (`@fontsource-variable/jetbrains-mono`) con `font-variant-numeric: tabular-nums`.
- Escala: 12 (ayudas, leyenda), 14 (cuerpo y tablas), 16 (títulos de tarjeta, 600), 20 (título de página, 600). La jerarquía se marca con tamaño y peso.

## Forma y espaciado

- Bordes de 1 px. Radios: 6 px (`--radius-sm`) en controles e insignias y 8 px (`--radius-md`) en tarjetas y alertas.
- Espaciado en múltiplos de 4 px: 4, 8, 12, 16, 24 y 32.
- Sombra: solo `--shadow-xs` en tooltips y popovers.
- Foco: `outline: 2px solid var(--color-ring); outline-offset: 2px` en todo elemento interactivo (`:focus-visible`).
- Movimiento: transiciones de 150 ms solo en `color`, `background-color` y `border-color`. Con `prefers-reduced-motion` se anulan. No hay animaciones decorativas; el spinner de carga es el único movimiento.

## Componentes (shadcn/ui)

- `Table` semántica (`TableHeader`, `TableBody`, `TableRow`, `TableHead`). No hace falta TanStack: la tabla es chica y no tiene paginación.
- Formulario con react-hook-form + zod (`Form`, `FormField`, `FormMessage`) y errores por campo debajo del control.
- Botones: primario (accent sólido), secundario (surface + borde) y fantasma (solo íconos con `aria-label`).
- `Alert` de shadcn con variante destructiva para `ErrorAlert`: fondo `danger-soft`, texto `danger` e ícono lucide `CircleAlert`.
- Tooltip de shadcn en `AddressSpaceBar`. Cada segmento es enfocable y su contenido es accesible por teclado.

## Prohibido (§8)

Neón, glow, gradientes, glassmorphism y `backdrop-filter`, sombras mayores que `--shadow-xs`, fondos con patrones, emojis como íconos, animaciones decorativas, texto multicolor, colores hex sueltos en componentes y `transform` en hover.

## Checklist de pre-entrega

- [ ] Sin emojis como íconos; todos de lucide-react.
- [ ] `cursor-pointer` en todo lo clicable.
- [ ] Hover con transición de color de 150 ms, sin desplazar el layout.
- [ ] Contraste de texto ≥ 4.5:1 y de controles ≥ 3:1 (tabla de arriba).
- [ ] Foco visible en todo elemento interactivo; todo operable con teclado.
- [ ] `prefers-reduced-motion` respetado.
- [ ] Responsive en 375, 768, 1024 y 1440 px; sin scroll horizontal en móvil (las tablas anchas hacen scroll dentro de su contenedor).
- [ ] Ningún contenido oculto bajo un encabezado fijo.
- [ ] Sin colores sueltos: `grep -rnE "#[0-9a-fA-F]{3,8}|rgb\(|hsl\(" web/src` solo devuelve el archivo de tokens.
- [ ] Sin `gradient`, `backdrop-blur`, `shadow-(md|lg|xl|2xl)` ni `glow` en `web/src`.
- [ ] La leyenda "Datos de demostración" está visible al cargar un ejemplo.
