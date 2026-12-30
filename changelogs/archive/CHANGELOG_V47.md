# v2.6.41 — Categorías para tocar: `!menu cats` con botones (2026-11-28)

## Lo que pidió Jinn
"Q podemos hacer para facilitar ver el menu de cada cosa?" — eligió
"Botones para tocar".

## El cambio
- **`!menu cats` ahora manda la lista nativa de WhatsApp** (listMessage)
  con las 21 categorías: sale un botón "❄️ Ver categorías" que abre la
  lista; al tocar una categoría, el bot manda esa sección del menú.
  Cada fila trae su emoji, su título y su nº de comandos
  (ej. "💎 ECONOMÍA — 45 comandos").
- **El tap se enruta como un comando escrito**: el `rowId` de cada fila
  ES el comando (`!menu economia`, con el prefijo real del bot), y
  `getMessageText()` en main.js ahora lee `listResponseMessage` — así no
  hizo falta un handler nuevo: el tap entra por el router normal y
  responde la sección como si Jinn hubiera escrito `!menu economia`.
- **Respaldo**: si el cliente no soporta la lista, el bot cae al texto
  de siempre (la lista de categorías escrita). Nada se pierde.
- Lo demás no cambia: `!menu` sigue siendo la lista completa clásica,
  `!menu <categoría>` y los atajos (`!menu eco`, `!menu poke`…) siguen
  igual.

## Lo que hay que probar en vivo (con honestidad)
La lista nativa depende de que el WhatsApp de cada quien la muestre:
en Android/iOS actuales se ve el botón y al tocarlo abre la lista con
las 21 filas. Si en algún teléfono no sale el botón o al tocar no pasa
nada, dímelo y lo cambio por botones rápidos (3 por mensaje, con
paginación) — esa es la alternativa segura, porque el bot ya usa botones
nativos para lo de copiar código.

## Tests
- `tests/menu.test.js`: **77/77** (15 comprobaciones nuevas: las filas
  con su comando y su nº de comandos, el prefijo real, el tap extraído,
  y el cableado en main.js con su respaldo de texto).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuPicker.js` (nuevo), `main.js` (getMessageText + caso `menu`),
`package.json`, `tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.41**.
- `!menu cats`: tiene que salir el botón "❄️ Ver categorías"; al
  tocarlo abre la lista con las 21; al tocar "💎 ECONOMÍA" llega la
  sección de economía.
- Si no sale el botón o el tap no hace nada, avísame.
