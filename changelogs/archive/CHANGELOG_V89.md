# Esdeath — ajustes para @itsliaaa/baileys 0.5.6 + arreglo del código de vinculación

No se sube la versión de package.json; son parches sobre la 2.6.88.

## Código de vinculación (error "No se pudo vincular el dispositivo")
- Perfil de navegador de escritorio (`settings.baileys.pairingBrowser`, Ubuntu/Chrome)
  solo mientras la sesión NO está vinculada (bot principal y sub-bots). Ya vinculada
  vuelve al perfil de siempre (`["Chrome","Android","13.0.0"]`).
- `chooseLinkMethod`: un `creds.json` con `registered:false` ya no cuenta como sesión;
  se vuelve a pedir el número.
- Aviso en consola: el código vale ~1 min y, si sale otro, usar el último.

## Adaptación al fork (probando primero la forma del fork, con respaldo)
- **Menú / listas (`sendListMessage`)**: primero el atajo nativo del fork
  `{ text, title, footer, buttonText, sections }` (la librería arma el single_select y
  su propio nodo biz). Si lanza error → armado manual con relayMessage → texto numerado.
  Escape: `MENU_LIST_MODE=manual` en `.env` fuerza el armado manual.
- **Álbum de Pinterest**: `sock.sendMessage(jid, { album: [...] })` (fork). Si esa
  versión no la entiende (TypeError) → flujo oficial (contenedor + `albumParentKey`).
  Cualquier otro error → fotos sueltas, sin duplicar.
- **Packs de stickers (`!stickersearch`)**: primero el `{ cover, stickers, name,
  publisher, description }` nativo del fork; `lib/stickerPackSend.js` queda de respaldo.
- Nuevo `tools/verify-baileys.js`: comprueba contra la librería REAL instalada los
  exports, campos proto, claves de sendMessage y métodos del socket (no envía nada).
- `tests/menuList76.test.js` actualizado al nuevo orden (+ casos nativo y manual).

## Estabilidad: reinicios solos y subs que dejan de responder
- **`lib/crashGuard.js` (nuevo) + `index.js`**: antes CUALQUIER `uncaughtException`
  hacía `process.exit(1)`, reiniciando el bot principal y dejando mudos a todos los
  subs. Ahora los errores transitorios (ECONNRESET, ETIMEDOUT, Connection Closed,
  Timed Out, Stream Errored, Boom de Baileys…) se registran y se sigue; si hay más
  de 15 en 5 min (bucle) o es un error real, se reinicia como antes. El motivo se
  guarda en `data/last-crash.json` y al volver se imprime en consola (NO se manda
  por PV: el owner pidió solo avisos de saldo). Stack completo en
  `logs/errors-AAAA-MM-DD.log`.
- **Sonda activa en sub-bots (`subbots-engine.js`)**: el vigilante de flota solo
  detectaba WebSockets cerrados. Un sub con el WS "abierto" pero sin recibir nada
  (se queda mudo sin cerrarse) no se detectaba; el principal ya tenía una sonda
  (`onWhatsApp`) y los subs no. Ahora cada sub se prueba cada ~5 min (máx. 3 por
  pasada) y con 2 sondas seguidas sin respuesta se reconecta.
- **Sesión de sub tras 3×401/403**: se borraba sin copia. Ahora se copia antes a
  `auth_info_subbots_perdidas/<número>` (fuera de la carpeta de subs, porque al
  arrancar se levanta como sub cualquier carpeta con `creds.json`).
- Tests nuevos: `crashGuard89` (en `test:plus`) y 2 casos de sonda en `subbotsEngine87`.

## Botones (menú por categorías)
- **`tapInfo()` (main.js)**: lee el toque de cualquier botón/lista entrante y lo
  desenvuelve (ephemeral / viewOnce / documentWithCaption). Con mensajes temporales
  activados el toque llegaba envuelto y no se reconocía. Acepta `id`, `selectedRowId`,
  `row_id`, `rowId` y `selectedId`. Si llega un toque sin id reconocible, lo avisa en consola.
- **`!probarbotones` (owner)**: manda 5 estilos de botón (A lista nativa del fork, B lista
  manual single_select, C botones clásicos, D `interactiveButtons` quick_reply, E atajo
  `{text,id}`) y al tocar cualquiera responde "✅ Toque recibido" con el id y el tipo.
  Sirve para saber qué estilo pinta TU WhatsApp y si el toque llega.
- `sendListMessage` acepta `forceManual` (lo usa la prueba B).
- Tests: `menuList76`/`menuList` extraen también `tapInfo`; `menuCoverage` ve el comando nuevo.

## Disco lleno (ENOSPC) — causa de reinicios, subs mudos y fallos de descargas/stickers
El log `errors-2026-12-05.log` tenía 756 líneas con ENOSPC (236 `uncaughtException`, 47
`unhandledRejection`, y fallos de `!menu` (banner), `!smusic`, stickers, `!rw`, `!fruta`…),
de las 02:34 a las 17:xx: el disco estuvo lleno TODO el día. Cada ENOSPC sin capturar
reiniciaba el proceso (y nada de reiniciar libera espacio).
- **`lib/crashGuard.js`**: ENOSPC/EDQUOT ya NO reinicia; hace una limpieza de emergencia
  (`cleanupSafeTemps({critical:true})`, máx. 1 por minuto) y deja UNA línea clara en consola.
  `index.js` hace lo mismo con `unhandledRejection`. "Cannot call write after a stream was
  destroyed" (consecuencia del ENOSPC) se tolera.
- **`lib/diskGuard.js`**: además del chequeo de 15 min, una lectura barata cada 2 min que
  dispara la limpieza en cuanto el espacio baja del umbral de aviso.
- **Copias de sesión acumuladas**: main.js crea `auth_info_backup_<ts>` (copia COMPLETA) en
  cada cierre de sesión y nada las borraba. Ahora se conserva la más reciente y se borran las
  de más de 3 días (todas las anteriores si el disco está en crítico). No toca `auth_info*`
  ni `auth_info_subbots_perdidas`.
- Test nuevo: `diskFull89` (en `test:plus`).

### Corrección del diagnóstico: el volumen tenía 20 GB libres, lo que se llenaba era el /tmp
Todos los sitios que fallaban escriben en `os.tmpdir()` (ffmpeg de `!smusic`, `audioSticker`,
yt-dlp, el cifrado temporal de Baileys al subir vídeos como el banner del menú). En
Pterodactyl/Docker el /tmp del contenedor suele ser un tmpfs o una capa pequeña, aparte del
volumen del bot; `diskGuard` solo medía el volumen, así que veía GB libres y nunca limpiaba.
- **`lib/tmpDir.js` (nuevo) + `index.js`**: al arrancar, `TMPDIR/TMP/TEMP` apuntan a `<bot>/tmp`
  (volumen grande); los hijos (ffmpeg, yt-dlp, supervisor) lo heredan. Se imprime una línea de
  arranque con el espacio y los inodos de cada sitio. `ESDEATH_TMPDIR=off` lo desactiva;
  `ESDEATH_TMPDIR=/ruta/absoluta` usa otra carpeta. Si la carpeta no es escribible, se queda el /tmp.
- **`lib/diskGuard.js`**: cada 2 min mide también el sistema de archivos de `os.tmpdir()` y los
  inodos (ENOSPC también sale al agotar inodos con miles de ficheros pequeños); en crítico los
  huérfanos del bot en el tmp se borran con >15 min (antes 2 h).

## No verificado (sin red en el sandbox)
Nada de esto se probó contra WhatsApp ni contra el paquete real instalado, ni las APIs
de descarga. Ver la lista de comprobaciones en vivo en el mensaje de entrega.
Los tests `baileys72` y `baileysFullCompat` son fotos de la 7.0.0 oficial y no están
en `test:plus`: ya no aplican.
