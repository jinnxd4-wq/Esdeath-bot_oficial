# v2.6.49 — Menú corto por categorías

Jinn: "El menu está bien pero no quiero q sea largo quiero q sea por
categorías". El `!menu` ya no manda la pared larga de comandos.

## Cómo queda ahora

- `!menu` (a secas) → **tarjeta compacta + lista para tocar**. La tarjeta
  trae el banner, el saludo (día/noche según la hora de Cuba, v2.6.47),
  el panel INFO y las **21 categorías con su nº de comandos**; justo
  debajo, el botón "❄️ Ver categorías" para tocar la que quieras.
  La tarjeta mide ~1.400 caracteres (la lista completa, ~36.700).
- `!menu todo` → la lista completa clásica de siempre (sin cambios).
- `!menu home` → solo la tarjeta (sin lista para tocar).
- `!menu cats` → solo la lista para tocar.
- `!menu <categoría>` → solo esa sección (su pie ahora dice
  "`!menu todo` — lista completa", porque `!menu` ya no es la lista).

## Look

La tarjeta lleva el look clásico, como el menú completo desde v2.6.46:
**sin bloque creador de Alya y sin fila Web**. La tarjeta de v2.6.42 sí
los traía; Jinn ya los había quitado del menú, así que la tarjeta nueva
no los trae. `lib/menuHome.js: buildMenuHome` ya no usa
`buildCreatorBlock` (la función se conserva exportada, por compatibilidad
y por los tests). El pie sigue diciendo "♡ Hecho con amor por Jinn".

El nombre configurado se sigue (Denia): la caja, el "Soy Denia" y el pie
"Imperio de Denia" usan el nombre del socket (v2.6.44). El banner
personalizado roto sigue cayendo al vídeo de Esdeath (v2.6.44).

## Archivos

- `main.js`: el caso `menu`/`help` construye `homeCaption` con
  `buildMenuHome` (hora de Cuba, nombre, rol, tipo, versión, uptime,
  nº de comandos y viajeros, canal, lema, secciones con conteos) y lo
  manda por defecto; `!menu todo` sigue mandando `menuCaption`.
- `lib/menuHome.js`: `buildMenuHome` sin bloque creador ni Web.

## Tests

- `tests/menu.test.js` **105/105** y `tests/menu-runtime.test.js` **OK**:
  el `!menu` real (caso ejecutado con sock falso) manda tarjeta + lista;
  la tarjeta es corta (< 4.000 caracteres), no es la lista larga, lista
  las categorías con su comando, el saludo sigue la hora de Cuba, dice
  ^2.6.49, sin bloque creador ni Web; `!menu todo` sigue trayendo la
  lista completa; `!menu home` solo la tarjeta; Denia sigue el nombre.
- Suites verdes: `test:plus` y `test:ai`.

## Despliegue

Como siempre: reemplazar los archivos, reiniciar y comprobar que
`!version` diga **2.6.49** (el panel sigue atascado en la 2.6.42; si dice
otra versión, el zip no reemplazó o el proceso no reinició).
