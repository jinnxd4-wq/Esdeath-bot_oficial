# v2.6.30 — APIs de respaldo Salya (2026-11-28)

## Lo que pidió Jinn
Añadir como respaldo las 9 APIs de `salya.alycore.xyz` con su clave (variable
`SALYA_API_KEY`, con respaldo en `settings.js` como las demás claves).

## Auth y formatos, verificados en vivo el 2026-11-28
- Auth: `?key=<clave>`. La API misma lo dice en su error 401
  ("Authorization: Bearer <key>, X-API-Key o ?key=<key>"); `?apikey=` da 401.
  Los headers tardaron demasiado en la prueba, así que se usa `?key=`.
- `search_youtube` → `{ results: [{ title, url, channel, duration (seg),
  thumbnails }] }` (4 resultados para "toji edit").
- `download_video` → `{ file_url, title, quality, duration, video_id }`.
  Lento a veces (un intento tardó más de 45 s): timeout 60 s.
- `download_audio` → `{ file_url, title, ... }` (verificado en vivo).
- `download_videoV2` → HTTP 500 para el video de prueba ("Requested format
  is not available", error con códigos ANSI que se limpian). Se prueba
  siempre DESPUÉS de V1, nunca en su lugar.
- `download_audioV2` → no respondió en 30 s en vivo: timeout 60 s.
- `Tiktok_videodl` → `{ video_url }` directo (verificado en vivo).
- `Tiktok_slidesdl` → `{ slides: [urls de imagen] }` (verificado en vivo).
- `Facebook_videodl` → endpoint existe (502 con una URL falsa, como era de
  esperar); acepta `video_url`/`file_url`/`url`.
- `upload-cookies` → GET devuelve un formulario HTML (multipart, campos
  `cookies` archivo .txt + `apikey` texto). `salyaUploadCookies()` lo replica
  por POST. No va a ningún comando de WhatsApp: es mantenimiento (refrescar
  la sesión cuando TikTok/YouTube bloqueen descargas).

## Dónde entra Salya como respaldo (nuevo `lib/salya.js`)
- `!tt` / TikTok por link (`plugins/tiktok.js`): Alyacore → Alyacore v2 →
  **Salya** (videodl para video, download_audio para --mp3) → Esdeath →
  OptiShield. Si el link es un slideshow de fotos (sin video), se mandan
  las imágenes con `Tiktok_slidesdl` (máx. 10).
- `!tts` (`main.js`): si el resultado no trae enlace directo y Esdeath
  falla, se prueba `Tiktok_videodl` de Salya.
- `!fb` (`plugins/fb.js`): Esdeath → Alyacore → **Salya** → OptiShield →
  Stellar/Evogb.
- YouTube video (`lib/ytVideoDl.js`): Alyacore → Esdeath → **Salya**
  (download_video, luego V2) → Stellar/Evo → OptiShield.
- `!play` audio (`plugins/play.js`): Esdeath → Alyacore → **Salya**
  (download_audio, luego V2) → OptiShield → Stellar/Evo.
- `!play` búsqueda (`plugins/play.js`): si `yt-search` falla,
  `search_youtube` de Salya como respaldo (duración en segundos → "m:ss").

## Tests
- Nuevo `tests/salya.test.js` 16/16 (sin red: fetch stub; clave falsa por
  env): los 9 endpoints, 401 con mensaje limpio, errores ANSI limpios y el
  POST multipart de upload-cookies.
- Suite completa verde (`test:ai` + `test:plus`).

## Para desplegar
Reemplazar archivos, reiniciar por completo y comprobar `!version` = 2.6.30.
Sin variables nuevas obligatorias (la clave va de respaldo; si Jinn quiere
ponerla en el panel, la variable es `SALYA_API_KEY`). Como siempre: no
compartir el zip en público, que lleva las claves.
