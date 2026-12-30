# Esdeath Bot — Changelog v11 (Alyacore primero + envío de video desde disco)

## Problema (con prueba)
- `!mp4` fallaba con `OptiShield (youtube-o): No se pudo descargar el video (HTTP 403)`.
  Los enlaces de YouTube que devuelve OptiShield están atados a la IP que los generó; al bajarlos desde el
  servidor del bot, YouTube responde 403. Los 3 reintentos repetían el mismo error.
- `mp4.js` pasaba la URL directa a Baileys (sin validar códec) y no usaba `prepareVideoFile` (modo disco).
- Un video de 42 min se intentaba descargar entero.

## Cambios
- **`lib/ytVideoDl.js`:** nuevo orden Alyacore → Esdeath → Stellar/Evogb → OptiShield (cobertura de 3 s, en
  paralelo). Alyacore prueba los 5 endpoints a la vez y, por cada uno, las keys en orden
  (`ALYACORE_YT_KEY` → `ALYACORE_KEY` → `ALYACORE_KEYS=a,b,c`), saltando las que no tienen saldo (429).
- **`plugins/mp4.js`:** descarga a disco en streaming → ffmpeg (remux si ya es H.264+AAC, si no transcode a 480p)
  → envío desde el archivo (`video`, o `documento` si pesa > 50 MB) → borra el temporal. Si una fuente da
  403 o devuelve un archivo roto, pasa sola a la siguiente.
- Tope de duración: por defecto 20 min (`MP4_MAX_DURATION`, en segundos). Mensaje claro, sin descargar nada.
- Se quitó la consulta HEAD de tamaño (una petición extra que también podía recibir 403).

## Variables nuevas (opcionales)
`MP4_MAX_DURATION=1200` · `MP4_MAX_DOWNLOAD_MB=150` · `ALYACORE_KEYS=key1,key2`

## Archivos
Modificados: `lib/ytVideoDl.js`, `plugins/mp4.js`. `main.js` NO se tocó.

## Probado (sandbox, servidor local)
H.264+AAC → remux (0.4 s) · VP9+Opus → transcode a H.264/AAC 854x480 · HTTP 403 → error limpio · temporales borrados.
No probado: llamadas reales a Alyacore (el sandbox no tiene red).
