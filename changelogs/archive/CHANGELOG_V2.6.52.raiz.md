# v2.6.52 — El menú vuelve a ser como en el primer zip (2.6.14)

Jinn: "Deja el menu como antes en el primer zip q te mandé". El `!menu`
vuelve a mandar la lista completa clásica con su banner en UN mensaje,
como hacía el nightdrive-bot original (2.6.14). Se quitan la tarjeta home
compacta y la lista para tocar. Todo lo demás de la 2.6.51 se queda tal
cual (los 7 fixes: voz Opus, lentitud, sesión duplicada, topinactive,
!use, smusic).

## Qué hacía el menú original (2.6.14)

- `!menu` / `!help` / `!ayuda` (el mismo caso): caja de Esdeath ("Hola
  @usuario / ¿Qué deseas este día/esta noche?"), panel INFO (Bot, Canal,
  Tipo, Lema premium, Rol, Dev Jinn, Prefijo, Ver, Activo, Viajeros,
  Cmds), 3 líneas de pistas (`!menu cats`, `!menu <cat>`, "Nuevas:
  !menu texto · !menu medidores · !menu imperio · !menu social"), las 21
  categorías con todos sus comandos, y el pie "❄️ Imperio de Esdeath /
  ♡ Hecho con amor por Jinn". Todo en un mensaje con el banner (vídeo
  personalizado → vídeo de Esdeath → Pinterest → menu_banner.jpg).
- `!menu cats`: la lista de categorías en TEXTO (no lista nativa).
- `!menu <categoría>`: solo esa sección, con su cabecera y un pie que
  apunta a `!menu cats` y a `!menu`.
- `!menu home` y `!menu todo`: en el original NO existían esas ramas —
  daban "Categoría *home* / *todo* no encontrada". Se replica así.

## Qué se restauró / quitó / conservó

**Restaurado (main.js, caso menu):**
- `!menu` a secas vuelve a mandar `menuCaption` (la lista completa
  clásica) con el banner; los 5 envíos con banner llevan
  `caption: menuCaption`.
- Las 3 líneas de pistas originales (incluida la de "Nuevas:").
- `!menu cats` manda la lista de texto original (21 filas, cita el
  comando); `!menu <cat>` con su pie original ("`!menu` — menú
  completo") y citando el comando; categoría desconocida da el error
  original.
- Sin "Reenviado"/metadata de canal en el menú, sin bloque creador, sin
  fila Web. El canal sigue solo como texto en el panel INFO.

**Quitado:**
- La tarjeta home: borrado el bloque que construía `homeCaption` con
  `buildMenuHome` y `countMenuSections` (main.js), y `let captionToSend`.
- La lista para tocar: borrada `sendCategoryPicker` (main.js) y sus
  llamadas; `!menu` ya no manda nada detrás de la tarjeta (que tampoco
  existe).
- Las ramas `!menu home` / `!menu todo` (no existían en el primer zip).
- **Borrados `lib/menuHome.js` y `lib/menuPicker.js`**: nada más los
  importaba (solo el caso menu y los tests del menú, reescritos). Sus
  requires salieron de main.js.

**Conservado (no se revierte, mantiene el menú funcionando):**
- (a) Saludo y pie usan el nombre configurado del bot (v2.6.44): la
  caja dice el nombre que toca (Denia) y el pie "Imperio de Denia".
- (b) El saludo día/noche usa la hora de Cuba (v2.6.47): `getHavanaHour`
  se mudó de `lib/menuHome.js` a `lib/havanaTime.js` (misma función, sin
  cambios) y el menú la sigue requiriendo dentro del caso.
- (c) Un banner personalizado roto cae al vídeo por defecto (v2.6.44):
  el marcador `bannerSent` y su `if (!bannerSent)` siguen intactos.
- La LISTA de comandos es la actual (21 categorías, con `!fruta` en
  JUEGOS y todo lo añadido desde la 2.6.14): se restauró la plantilla
  y el comportamiento, no se borraron comandos.
- El manejo genérico de taps de listas en `getMessageText` (y
  `_extractText`) se deja como plomería: ya nada manda listas nativas,
  pero no estorba y no se toca el comportamiento del menú. Solo se
  actualizó su comentario (el picker se quitó en esta versión).

## Tests

- `tests/menu.test.js` reescrito (51/51): libs borrados, sin requires
  ni `buildMenuHome`/`sendCategoryPicker`/`MENU_FORWARDED_CONTEXT` en
  main.js, plantilla del primer zip, comportamiento restaurado
  (cats en texto, sin ramas home/todo, pie "`!menu` — menú completo"),
  y los 3 arreglos conservados. La hora de Cuba se prueba con fechas
  fijas contra `lib/havanaTime.js`.
- `tests/menu-runtime.test.js` reescrito (OK): ejecuta el caso real con
  sock falso — `!menu` → 1 mensaje con vídeo y la lista larga
  (36.837 caracteres, saludo según la hora de Cuba); `!menu cats` →
  texto con 21 filas; `!menu economia` → solo su sección;
  `!menu home` / `!menu todo` / `!menu foobar` → "Categoría no
  encontrada"; Denia en caja y pie; banner roto (vídeo/imagen/local)
  → vídeo de Esdeath; banner bueno → su vídeo.
- Suites verdes: `test:plus` y `test:ai` completas.

## Verificación pendiente (solo Jinn, tras desplegar)

`!version` = 2.6.52 (el panel sigue atascado en la 2.6.42 — sin esto
nada de lo de arriba está corriendo); `!menu` muestra la lista larga
clásica como en el primer zip; `!menu cats` la lista de texto;
`!menu economia` solo su sección; `!menu home` / `!menu todo` dan
"Categoría no encontrada".
