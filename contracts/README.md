# Contrato

Fuente única de verdad entre `engine/`, `api/` y `web/`. Solo el orquestador lo cambia.

- `plan-request.schema.json`: solicitud (`POST /api/plan` y stdin de `engine plan`).
- `plan-response.schema.json`: respuesta (`oneOf` éxito/error). La API devuelve el mismo cuerpo: 200 con éxito y 422 con `{code, message, field}` en los errores de dominio.
- `fixtures/<caso>.request.json` y `<caso>.response.json`: casos `empresa`, `crecimiento` y `no-cabe` (copias de `examples/`). Las pruebas los comparan como JSON parseado (sin importar el orden de las claves ni si `87.5` se escribe `87.50`).

## Reglas que el esquema no expresa

- **Orden de `subnets`**: el de asignación, primero el bloque mayor; los empates respetan el orden de entrada.
- **`free`**: bloques CIDR alineados lo más grandes posible, en orden ascendente de dirección; `[]` si no queda espacio.
- **Porcentajes**: `round_half_up(a * 10000 / b) / 100`, calculado con enteros, por ejemplo `(a*20000 + b) div (2*b)` y luego entre 100.
- **Holgura**: la del requerimiento si existe, si no la global y si tampoco hay, 0.
- **`field`**: usa el índice de la entrada original (no el de la asignación). Puede ser `baseNetwork`, `requirements`, `requirements[i]`, `requirements[i].name`, `requirements[i].hosts` o `requirements[i].growthPercent`.
- **Normalización de nombres** para `DUPLICATE_NAME`: recortar, colapsar espacios internos y pasar a minúsculas. El `field` apunta al segundo nombre repetido.
- **Exit codes del motor**: 0 éxito; 1 error de dominio; 2 JSON malformado o tipos incorrectos (`INVALID_INPUT`); 3 `INTERNAL_ERROR`. En todos los casos stdout lleva JSON válido según el esquema.

## Mensajes (en español, se muestran tal cual)

Se usan textualmente, porque los fixtures los comparan:

| Código | Plantilla |
|---|---|
| `DOES_NOT_FIT` | `No cabe "<nombre>": necesita un /<p> (<n> direcciones) y ya no quedan direcciones libres` cuando quedan 0; si no, `... y solo quedan <r> libres` |
| `HOSTS_TOO_LARGE` | `"<nombre>" necesita un /<p> (<n> direcciones) y la red base <cidr> solo tiene <total>` |
| `INVALID_BASE` (no alineada) | `La red base no está alineada: ¿quisiste decir <cidr-correcto>?` |
| `INVALID_BASE` (prefijo > /30) | `La red base debe tener prefijo /30 o menor` |
| `DUPLICATE_NAME` | `El nombre "<nombre>" está repetido` |

En los demás casos (`INVALID_INPUT` e `INVALID_BASE` por formato) el texto es libre pero debe ser claro, estar en español y nombrar el campo.

Nota: como los bloques se asignan de mayor a menor y alineados, lo que queda libre siempre es múltiplo del bloque actual. Por eso `DOES_NOT_FIT` en la práctica ocurre con 0 libres, y cuando un bloque solo es más grande que toda la base el error es `HOSTS_TOO_LARGE`.

## Resultados esperados

| Caso | Base | Resultado |
|---|---|---|
| empresa | 192.168.50.0/24, holgura 0 | 7 subredes, 224/256 asignadas (87.5 %), aprovechamiento 77.68 %, libre `192.168.50.224/27` |
| crecimiento | 172.16.0.0/23, holgura 50 % (enlaces WAN con 0 %) | 7 subredes, 440/512 (85.94 %), aprovechamiento 59.09 %, libres `172.16.1.184/29` y `172.16.1.192/26` |
| no-cabe | 10.0.5.0/24 | `DOES_NOT_FIT` en `requirements[3]` (Bodega, /27) |
