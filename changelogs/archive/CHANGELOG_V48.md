# v2.6.42 — `!menu` abre el menú por categorías (2026-11-28)

## Lo que pidió Jinn
Le pregunté qué sugiero para que el menú sea perfecto y eligió la
sugerencia 1: "El menú por categorías".

## El cambio
- **`!menu` a secas ya no suelta los ~438 comandos de una vez.** Ahora
  manda dos mensajes seguidos:
  1. La tarjeta home (banner, creador + web, saludo, INFO, índice de
     las 21 categorías con su nº de comandos).
  2. La lista de categorías para tocar (botón "❄️ Ver categorías" que
     abre las 21; al tocar una llega esa sección).
- **La lista completa clásica no se pierde**: queda en `!menu todo`
  (también `all` / `completo` / `lista`).
- `!menu home` manda solo la tarjeta; `!menu cats` solo la lista para
  tocar; `!menu <categoría>` y los atajos (`!menu eco`, `!menu poke`…)
  siguen igual.
- Para no duplicar código, la lista vive en una función local
  `sendCategoryPicker()` dentro del caso `menu`, que usan tanto
  `!menu cats` como el `!menu` a secas (con su respaldo de texto si el
  cliente no soporta la lista).

## Tests
- `tests/menu.test.js`: **80/80** (el `!menu` por defecto es la tarjeta
  home, `!menu` a secas manda la lista después, `!menu cats` usa la
  misma función).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`main.js` (caso `menu`), `package.json`, `tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.42**.
- `!menu`: llega la tarjeta y justo después el botón
  "❄️ Ver categorías"; al tocarlo abre las 21; al tocar "💎 ECONOMÍA"
  llega la sección de economía.
- `!menu todo`: la lista completa clásica de siempre.
- Si el botón no sale o el tap no hace nada, avísame.
