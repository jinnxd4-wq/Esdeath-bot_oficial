# Esdeath Bot — Changelog v5

## Video / audio de YouTube
- **Nuevo `lib/ytdlp.js`**: descarga local con yt-dlp (H.264/AAC ≤480p, MP3 128k) a disco; auto-instalación y actualización diaria. Ver `YTDLP.md`.
- **`!mp4`**: yt-dlp primero → APIs de respaldo (se conservan linkCache, sondeo `mediaProbe` y vista previa en paralelo). Envío desde archivo (sin buffers en RAM). Más de 50 MB → documento.
- **`!play`**: yt-dlp primero → APIs (sin tocar el resto de su lógica: caché, cascada de keys, validación de audio).
- **`lib/videoNormalize.js`**:
  - Detecta códecs con `ffmpeg -i`; solo remuxea si ya es H.264 + AAC, si no transcodifica
    (antes `-c copy` dejaba pasar VP9/AV1/Opus → "algo falló con el archivo de video").
  - Modo disco: `probeRemote`, `downloadToFile` (streaming con tope), `prepareVideoFile`, `convertFileForWhatsApp`.
  - Máx. 2 transcodificaciones simultáneas, timeout de ffmpeg 180 s, limpieza de temporales huérfanos.
- Ruta por API (`sendVideoByUrl`): URL directa solo si el códec es compatible; si no, convierte en disco.
