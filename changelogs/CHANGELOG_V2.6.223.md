# Esdeath v2.6.223 · "Descargas firmes"

Acumulativa sobre v2.6.204: **incluye todo lo de v2.6.222 "Reacciones exactas"** (y por tanto 221 "Menos RAM", `!marry`, MediaFire, AFK, `!unsetpremium`, `MAX_SUBBOTS` 260, `FLEET_WORKERS` 2). Sigue con Baileys 7.3.1. `!version` debe decir **2026-12-30 · v2.6.223 Descargas firmes**.

## Qué estaba mal (queja de nana: música, series y minidramas que no llegaban)

1. **`!mp4` empezaba por un link de Google (googlevideo) atado a la IP del servidor de la API (Altare).** Desde el bot ese link da 403 o baja lentísimo, y se perdían hasta 60 s antes de probar otra cosa.
2. **Los links pegados no miraban la duración.** Un minidrama de 2 h se intentaba bajar igual y acababa en error o en silencio.
3. **Con texto se tomaba el primer resultado**; si era un recopilatorio de 2 h se rechazaba todo, aunque el 2.º fuera el capítulo de 20 min.
4. **TikTok largos (4-5 min)**: la API tardaba ~51 s y el bot cortaba a los 60 s.
5. **`!play` decía "La canción bajó mal"** para todo: audio de más de 25 MB, servidor sin espacio o un corte de red.
6. **El servidor de la API se quedaba sin espacio** (error "No space left on device" con un capítulo de 43 min). Eso se arregla en la API 1.6.3 (aparte).

## Qué cambió

### `!mp4` / `!ytmp4` / `!play2` / `!playvideo`
- **ES-DEATH.API solo por el CDN** (link Permafrost válido 24 h). Los links googlevideo se descartan siempre.
- Con la **API 1.6.3**: los videos largos bajan de calidad solos para caber (canción 480p, 20 min 360p, 43 min 240p…), y si el servidor aún está preparando el video responde "procesando" y el bot vuelve a pedir sin empezar de cero.
- **Límite de 1 h también para links pegados**: el bot mira la duración (búsqueda rápida del ID, máx. 8 s) y la API 1.6.3 también lo rechaza. Mensaje claro: *"El video dura 1:30:00 y el máximo es 1:00:00. Prueba con uno más corto (o un capítulo/parte)."* Si es demasiado largo no se prueban los respaldos (ninguno lo arreglaría).
- **Con texto se elige el primer resultado de menos de 1 h.**
- **Tope total de 150 s** (`MP4_DEADLINE_MS`): pasado ese tiempo avisa y no manda nada tarde.
- **Videos grandes sin cargarlos en RAM**: si el video no es apto para WhatsApp tal cual y pesa más de 40 MB (`MP4_BUFFER_MAX_MB`), va como **documento por URL** en vez de bajarlo a memoria y pasar ffmpeg en el principal. Los aptos siguen yendo como video por URL igual que antes.
- Si el servidor de descargas está sin espacio, el error lo dice y se prueban los respaldos (Salya, Stellar/Evo, OptiShield) como siempre.

### `!tiktok` / `!tt`
- Espera a la API **110 s** (antes 60 s; `TIKTOK_API_TIMEOUT_MS`).
- Si "Alyacore" apunta a la misma ES-DEATH.API, ya no se le pregunta dos veces lo mismo.

### `!play` / `!mp3` / `!ytmp3`
- Mensajes claros: **"Esa canción/audio es muy larga…"**, **"El servidor de descargas está sin espacio ahora mismo…"**, "No pude bajar el audio desde el servidor…" (en vez de "bajó mal").
- **Un reintento** si la API o la descarga fallan por error 5xx, timeout o red (sin pausas). Si es "muy larga" no se reintenta.
- **Audios de más de 25 MB van como documento** (mp3) por URL, con la tarjeta de siempre, en vez de fallar. `PLAY_LONG_AS_DOC=0` lo apaga.
- `!smusic` no cambia (si el audio es demasiado grande dice "muy larga").

### Interno
- `lib/esdeath.js`: los errores de la API llevan `status` y `code` (TOO_LONG, PROCESSING, NO_SPACE, TIMEOUT). Con la API 1.6.2 el texto "No space left on device" también se reconoce.
- `lib/hedge.js`: opción `fatal` para cortar la cascada ante un error definitivo.
- `lib/ytVideoDl.js`: `fetchEsdeathVideoCdn` (CDN + reintento si "procesando", presupuesto `VIDEO_API_BUDGET_MS` 140 s).

## Sin cambios
- Reglas de siempre: solo APIs (ningún descargador local en el bot), gacha sin límites ni pausas.
- `FLEET_WORKERS "2"`, `MAX_SUBBOTS "260"` y todo lo de la 222.

## Funciona con la API 1.6.2
Sí. Con la 1.6.2 no llegan los avisos "procesando" / "muy largo" de la API (el bot igual mira la duración de los links), y los videos largos pueden seguir fallando por espacio hasta instalar la **API 1.6.3**.

## Pruebas (sandbox, sin WhatsApp real)
- Nuevas: `downloads223` 33/33 + tope de `!mp4` 1/1.
- De la 222: tidyRoot 27/27, afk_premium 27/27, mediafire 27/27, reacciones 23/23 + 10/10, marry 17/17, harness de flota 50/50.
- `node --check` en 375 archivos JS: 0 errores.
- No probado en vivo: envíos reales por WhatsApp (documento por URL incluido), API 1.6.3 en Altare.
