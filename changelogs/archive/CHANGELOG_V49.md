# v2.6.43 — Arreglo urgente: `!menu` / `!help` roto (2026-11-28)

## Lo que pasó
Jinn desplegó la v2.6.42 y reportó "No sirve" con captura: la tarjeta
del menú llegaba bien (`!version` decía **2.6.42**), pero después llegaba
un error: **"catArg is not defined"** y la lista de categorías nunca
llegaba. Afectaba a `!menu`, `!help`, `!menu home` y `!menu todo`
(todos los que llegan al banner); `!menu cats` y `!menu <categoría>`
no, porque salen antes por su propio `break`.

## La causa
Todo el cuerpo del menú vive dentro de un bloque `{ ... }` (abre justo
después de `await reactToMessage`). `const catArg` y `sendCategoryPicker`
solo existen DENTRO de ese bloque. En v2.6.42 la línea
`if (!catArg) await sendCategoryPicker();` quedó FUERA del bloque, así
que al ejecutarse no existía `catArg` → `ReferenceError`.

## El arreglo
La línea se movió DENTRO del bloque, justo después del envío del banner
(y antes del cierre del bloque). Nada más cambia.

## Por qué ningún test lo vio (y qué se hizo)
`node --check` solo mira sintaxis y `tests/menu.test.js` solo comprueba
que las líneas EXISTEN en el código, no que se puedan ejecutar. Por eso
se creó **`tests/menu-runtime.test.js`**: extrae el cuerpo REAL del caso
menu/help de main.js y lo EJECUTA con un sock falso en 5 escenarios
(`!menu`, `!menu todo`, `!menu home`, `!menu cats`, `!menu economia`).
Comprobado: con el código de v2.6.42 este test falla con el mismo
"catArg is not defined" de producción; con el arreglo pasa limpio.

## Tests
- `tests/menu-runtime.test.js`: **19/19** (nuevo).
- `tests/menu.test.js`: **81/81** (nueva comprobación de ámbito v2.6.43:
  la llamada a la lista tiene que estar ANTES del cierre del bloque).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`main.js` (1 línea movida dentro del bloque), `package.json`,
`tests/menu.test.js`, `tests/menu-runtime.test.js` (nuevo).

## Qué probar tras desplegar
- `!version` debe decir **2.6.43**.
- `!menu` y `!help`: llega la tarjeta y justo después el botón
  "❄️ Ver categorías", SIN mensaje de error.
- `!menu todo`, `!menu home`, `!menu cats`, `!menu economia`: sin error.
