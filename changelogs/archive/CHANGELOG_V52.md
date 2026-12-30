# v2.6.46 — El menú vuelve a ser como estaba antes, con los botones (2026-11-28)

## Lo que pidió Jinn
"Dejemos el menú como estaba antes. Déjale los botones todo como
está ahora cámbiale todo lo otro a como estaba antes."

## Qué cambió
- `!menu` vuelve a mandar la **lista completa clásica**, como antes:
  sin "Reenviado", sin citar el comando, sin el bloque creador de
  Alya ("Esdeath • AI Assistant / Hecho con amor / web") arriba, sin
  la fila Web en el INFO. Empieza con la caja de Esdeath
  ("Hola @user / ¿Qué deseas este día?") y el INFO de siempre.
- Los **botones se quedan como están ahora**: después de la lista
  completa llega la lista para tocar (21 categorías, botón
  "❄️ Ver categorías"), y `!menu cats` y `!menu <cat>` igual que
  antes. La lista para tocar sigue yendo como "Reenviado" con el
  nombre del canal (es lo único que conserva ese look).
- La **tarjeta compacta (home) ya no existe**: `!menu home` manda el
  menú completo (no da error). `lib/menuHome.js` sigue ahí con
  `buildMenuHome` por si Jinn la quiere de vuelta, pero main.js ya no
  la usa.
- Se mantiene lo de la v2.6.44: el pie sigue el nombre configurado
  ("Imperio de Denia") y un banner personalizado roto cae al vídeo de
  Esdeath en vez de romper el menú.

## Tests
- `tests/menu.test.js`: **98/98** (el clásico ya no lleva bloque
  creador ni Web; por defecto se manda la lista completa; el
  Reenviado solo queda en los 2 envíos de la lista para tocar).
- `tests/menu-runtime.test.js`: **OK** (39 comprobaciones: !menu
  manda lista completa + botones, sin Reenviado y sin citar; !menu
  todo/home/cats/economia; nombre Denia; banner roto y bueno).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`main.js` (menú clásico sin Alya; !menu = lista + botones),
`package.json`, `tests/menu.test.js`, `tests/menu-runtime.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.46**.
- `!menu`: llega la lista completa clásica (sin "Reenviado", sin
  citar el comando) y después la lista para tocar con las 21
  categorías. Al tocar una categoría llega esa sección.
- `!menu todo` y `!menu home`: la lista completa, sin botones.
- OJO: el despliegue sigue atascado en la 2.6.42 (Jinn reemplaza los
  archivos y la versión no cambia). Hasta que el panel coja la
  2.6.46, el bot seguirá mostrando el menú viejo con el error catArg.
