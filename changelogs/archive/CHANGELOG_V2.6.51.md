# v2.6.51 — Los 7 reportes de Jinn (voz rota, lentitud, sesión duplicada, topinactive, !use, stickers cortos, menú sin "Ver categoría")

Jinn reportó 7 problemas a la vez (2026-11-28). Todos investigados con su
causa raíz y arreglados en esta versión. Nada cambia de comportamiento
salvo lo que se pidió.

## 1) !voz / !speak: el audio llegaba roto (0:01, "algo falló con el archivo")

**Causa:** el bot mandaba el MP3 de Google Translate TTS con `ptt: true`,
pero WhatsApp exige Opus en OGG para las notas de voz. Determinista, no
intermitente. Tampoco se validaba casi nada la respuesta.

**Arreglo:** nuevo `lib/tts.js` (`textToVoiceNote`, compartido por las dos
rutas): valida la respuesta (`res.ok`, content-type audio/, ≥ 1000 bytes,
magic bytes MP3, rechaza páginas HTML de error) y convierte MP3 → Opus/OGG
con ffmpeg (`-vn -ac 1 -ar 48000 -c:a libopus -b:a 64k`, validado con
ffprobe, OGG ≥ 200 bytes). Se manda `{ audio: ogg, mimetype:
"audio/ogg; codecs=opus", ptt: true }`. Si ffmpeg falla, el fallback es
MP3 con `ptt: false` o solo texto — **nunca** MP3 con `ptt: true`.
Tocadas la ruta de `main.js` (`!voz`/`!habla`/`!saytts`) y
`plugins/voz.js` (`!speak`/`!say`/`!decir`); la cabecera de `voz.js` ya no
promete `!tts` (ese es el buscador de TikTok).

**Verificación:** `tests/voz.test.js` 14/14 (nuevo, en `test:ai`).

## 2) Bots lentos

No había un solo culpable; eran varias cosas juntas:

- `lib/errorWatcher.js`: `saveLog()` hacía `writeFileSync` del log entero
  en CADA error. Ahora usa el guardado debounced de
  `lib/debouncedSave.js` (máx. 1 escritura cada 2 s; `writeFileSync` solo
  al salir).
- `subbots-engine.js`: los mensajes que llegaban mientras el sub-bot
  reconectaba se DESCARTABAN sin dejar rastro. Ahora se encolan (tope 50,
  60 s) y se procesan al abrir la conexión.
- Sin dedup: un reintento del usuario ejecutaba el comando 2 veces. Nuevo
  `isDuplicateCommand` en `lib/improvements.js` (mismo remitente +
  comando + args en 5 s se ignora; la clave incluye el mensaje citado,
  para que dos `!del` rápidos a mensajes distintos no choquen).
- Watchdog: antes forzaba reconectar con una sola sonda fallida de 15 s.
  Ahora timeout 30 s y hacen falta 2 sondas fallidas seguidas.
- Sub-bots saltados al arrancar por `bootGate` (RAM > 88%) nunca se
  reintentaban: ahora hay un segundo pase a los 60 s
  (`SUBBOT_BOOT_RETRY_MS`).
- El parse de comandos usaba `.split(" ")`: `!use  potion` (doble espacio)
  daba argumento vacío. Ahora `.split(/\s+/)`.

**Verificación:** `tests/slow-bots.test.js` 8/8 (nuevo, en `test:plus`).

## 3) Alerta falsa de "sesión duplicada"

**Causa:** el detector solo contaba 4 `connectionReplaced` (440) en 30 min
y afirmaba "hay OTRA copia", sin verificar nada. Lo más probable: el
panel y el supervisor relanzan el bot a la vez, o el proceso viejo no
muere antes de que arranque el nuevo al reiniciar/redeployar (Jinn no
tiene otra copia).

**Arreglo:**
- `lib/sessionGuard.js` reescrito: ventana de gracia de 60 s tras arrancar
  (`opts.graceMs`); la pausa de 30 min y el aviso solo salen con
  **evidencia** (socket estable > 60 s en al menos 2 hits, o recaída por
  440 en < 120 s tras reconectar). Sin evidencia, el 4º hit solo espera 5
  min, sin pausar ni avisar. El aviso es honesto: dice cuántas
  desconexiones 440 hubo y cómo verificarlo (2 procesos node en el panel,
  comparar `!version` en ambos).
- `lib/singleInstance.js` (nuevo): lockfile/PID en `data/.esdeath.lock`.
  Si otro `node index.js` de la misma carpeta ya corre, el segundo se
  apaga limpio sin lanzar otro bot. Lo toma el proceso lanzador en
  `index.js` (el hijo del supervisor no lo vuelve a tomar). Lock huérfano
  (proceso muerto) se recupera solo.
- `gracefulShutdown` (`main.js`) ya no sale a los 1200 ms fijos: espera a
  que los sockets confirmen el cierre (máx. 5 s).
- El contador se resetea a los 5 min estables (antes 10 min), en el
  principal y en los sub-bots. Los dos call sites pasan evidencia
  (`uptimeMs`).

**Verificación:** `tests/session-hardening.test.js` 20/20 (9 que ya había
+ 11 nuevos: gracia, hits débiles/fuertes, call sites, reseteo a 5 min,
aviso honesto, cierre de sockets, instancia única).

## 4) !topinactive listaba hasta a los más activos

**Causa:** los stats se guardan con la identidad cruda del remitente
(`@lid` o `@s.whatsapp.net`) y `handleTopInactive` comparaba por igualdad
de cadena: el usuario activo quedaba con 0 y salía arriba de la lista.

**Arreglo:** en `handleTopInactive` (`main.js`) todo se normaliza con
`bareNumber` en ambos lados; se consideran `p.id`, `p.lid` y
`p.phoneNumber` del participante; si un usuario tiene stats bajo las dos
identidades, se suman. Sin migración de datos.

**Verificación:** `tests/topinactive.test.js` 4/4 (nuevo, en `test:plus`):
activo bajo `@lid` con participante en `@s.whatsapp.net` (y viceversa),
stats partidas que se suman, mensajes de hace 40 días fuera de la ventana
de 30 días.

## 5) !use: el "Uso:" salía aunque la poción sí se activaba

**Causa:** el "Uso:" solo sale con invocación mala (vacío, doble espacio,
"pocion" en español — no había alias). Además `mega_shield` es
`consumable` en la tienda pero no tenía rama: `!usar mega_shield`
terminaba en silencio, sin mensaje y sin gastar nada.

**Arreglo:** `economy.js` (`cmdUseItem`): alias en español (`pocion` /
`poción` → `potion`, `escudo` → `shield`, `megaescudo` → `mega_shield`),
`.trim()` al argumento, texto de uso listando los ítems válidos, y rama
para `mega_shield`. Nota: como el escudo, el mega escudo se activa SOLO
cuando intentan robarte (`economy.js` lo gasta 1 por intento de `!steal`),
así que usarlo a mano NO lo gasta: confirma que está activo y cuántos
quedan (gastarlo a mano sería perder 1400 coins sin efecto).

**Verificación:** `tests/use-item.test.js` 9/9 (nuevo, en `test:plus`):
`!use potion` → 1 mensaje, inventario −1, salud +50; `!use` vacío → 1
mensaje de uso; `!use mega_shield` → 1 mensaje sin gastar; `!use pocion`
→ éxito; salud al máximo → aviso sin gastar; sin pociones → "No tienes…".

## 6) Stickers con sonido salían más cortos que antes

**Causa:** topes distintos: `videoToStickerWebp` hasta 10 s, pero
`fitStickerWebp` recodificaba a 8 s cuando el webp pesaba > 1 MB, mientras
el audio seguía en 10 s. El defecto (8 s) estaba repartido en varios
sitios.

**Arreglo:** una sola constante `SMUSIC_DEFAULT_S = 10` (exportada desde
`lib/audioSticker.js`): `buildStickerAudio`, `videoToStickerWebp`,
`fitStickerWebp` (ahora `Math.min(MAX_AUDIO_S, …)` en vez de
`Math.min(8, …)`) y el `!smusic` en `main.js` la usan. El menú dice "10
por defecto". El límite de WhatsApp (`MAX_AUDIO_S = 10`) no se tocó.

**Verificación:** `tests/audioSticker.test.js` 4/4 (nuevo, en `test:plus`):
`videoToStickerWebp` y `fitStickerWebp` con 10 s sobre el mismo vídeo
pesado dan AMBOS 10 s exactos (medido parseando los chunks ANMF del
webp); control con 8 s da 8 s; por defecto 10 s en visual y audio.

## 7) Menú: quitar "Ver categoría"

**Arreglo:** borrada la línea `if (!catArg) await sendCategoryPicker();`
de `main.js` y actualizados sus comentarios. No se tocó
`sendCategoryPicker`, la rama `cats`, el `require`, `lib/menuPicker.js`
ni `lib/menuHome.js`.

**Resultado:** `!menu` → solo la tarjeta (1 mensaje); `!menu cats` →
la lista nativa de 21 categorías; `!menu todo` y `!menu <cat>` sin
cambios; `!menu home` queda como alias de `!menu`.

**Verificación:** `tests/menu.test.js` 106/106 y
`tests/menu-runtime.test.js` OK (obligatorio: ejecuta el caso real).

## Tests

- `test:plus` verde: plus 37/37, subbots-ram 7/7, session-hardening 20/20,
  message-filters 17/17, premium 42/42, resolve-phone 31/31, main-speed
  12/12, menu 106/106, fruit 195/195, fruit-runtime 21/21, slow-bots 8/8,
  topinactive 4/4, use-item 9/9, audioSticker 4/4.
- `test:ai` verde: ai-routing, ai-chain 13/13, ai-multi 17/17,
  ai-knowledge 30/30, ai-safety 81/81, command-tester 97/97, del-command
  13/13, error-watcher 33/33, ai-improve 20/20, tiktok-search 12/12,
  salya 16/16, ai-fix33 77/77, voz 14/14.
- `tests/menu-runtime.test.js`: OK.

## Archivos

- Nuevos: `lib/tts.js`, `lib/singleInstance.js`, `tests/voz.test.js`,
  `tests/slow-bots.test.js`, `tests/topinactive.test.js`,
  `tests/use-item.test.js`, `tests/audioSticker.test.js`.
- Tocados: `main.js`, `plugins/voz.js`, `economy.js`,
  `lib/sessionGuard.js`, `lib/errorWatcher.js`, `subbots-engine.js`,
  `lib/improvements.js`, `lib/audioSticker.js`, `index.js`,
  `package.json` (versión + tests en `test:plus`/`test:ai`),
  `tests/session-hardening.test.js`, `tests/menu.test.js`,
  `tests/menu-runtime.test.js`.

## Pendiente (solo Jinn lo puede verificar tras desplegar)

- `!version` = 2.6.51 (el panel sigue atascado en la 2.6.42; sin esto
  nada de lo de arriba está corriendo).
- `!voz may te amo` devuelve una nota de voz que se escucha, no un 0:01.
- `!menu` manda solo la tarjeta; `!menu cats` sigue mostrando la lista.
- `!smusic` con el mismo sticker dura lo mismo que antes.
- `!topinactive` ya no lista a los activos.
- `!use potion` / `!use pocion` / `!usar mega_shield` dan un solo mensaje.
- Si la alerta de sesión duplicada deja de aparecer y si los bots dejan
  de sentirse lentos.
