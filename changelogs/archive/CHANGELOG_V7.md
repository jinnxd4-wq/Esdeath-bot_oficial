# Esdeath Bot — Changelog v7

## !play y !mp4 reemplazados por el flujo del bot "public-safe"
- `plugins/play.js`, `plugins/mp4.js` y `lib/ytVideoDl.js` ahora son los del otro bot:
  - Orden de fuentes: **Esdeath → Alyacore → OptiShield → Stellar/Evogb** (se consulta la siguiente solo si falla el envío).
  - **!play**: foto + caption, luego el audio MP3. Con Esdeath se envía por **buffer**; con las demás fuentes por **URL** y buffer de respaldo.
  - **!mp4**: foto + caption, luego `video: { url }` directo; si falla → documento por URL → buffer normalizado con ffmpeg. Más de 50 MB → documento.
- Se mantuvieron TUS keys: `ALYACORE_KEY` en `play.js` ya no queda vacía (lee `ALYACORE_YT_KEY` / `settings.apis.alyacoreYt`),
  y Stellar/Evogb conservan su respaldo.
- Se conservó tu `lib/esdeath.js`, `lib/videoNormalize.js` y `settings.js` (los del otro bot traían las keys vaciadas).

## Ya no se usan (siguen en el proyecto, sin cargarse)
`lib/ytdlp.js`, `lib/hedge.js`, `lib/mediaProbe.js`, `lib/linkCache.js` y `YTDLP.md`.
Ya no se descarga el binario de yt-dlp al arrancar.
