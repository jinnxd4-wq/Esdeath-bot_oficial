# Esdeath Bot — Changelog v6 (velocidad de !play / !mp4)

## Audio (`!play`)
- **Sin recodificar a MP3**: se envía el M4A/AAC que sirve YouTube (`audio/mp4`). Ahorra 2-6 s de CPU por
  canción. `PLAY_AUDIO_FORMAT=mp3` restaura el comportamiento anterior.
- Si YouTube no ofrece M4A, se convierte una sola vez a AAC con ffmpeg.

## Video (`!mp4`)
- A 360p se pide primero el archivo progresivo H.264+AAC (una sola descarga, sin unir pistas).
  `YTDLP_VIDEO_QUALITY=360` lo activa por defecto.
- Respaldo por API: los 3 sondeos previos (¿es video?, tamaño, códec) ahora corren **en paralelo**.

## Ambos
- **Caché de archivos** (30 min, tope 300 MB / 15 archivos): la misma canción/video otra vez se envía al
  instante. Dos usuarios pidiendo lo mismo a la vez comparten **una** descarga.
- **Arranque anticipado**: si el comando trae un link de YouTube, yt-dlp empieza a descargar a la vez que
  se busca la metadata (antes esperaba a yt-search).
- **Cascada de APIs con cobertura** (`lib/hedge.js`): si el servidor 1 no responde en 3.5 s (o falla), se
  lanza el 2.º **sin esperar** a que expire el 1.º, y así sucesivamente. Gana el primero que responda.
  Antes: Alyacore (hasta 25 s) → Esdeath (hasta 45 s) → … en fila.
- Stellar/Evogb: de 8 intentos en fila (hasta 30 s c/u) a 4 en paralelo (12 s máx.).
- **Cortacircuitos de yt-dlp**: tras un bloqueo de bot de YouTube (o 3 fallos seguidos) se usan solo las
  APIs durante unos minutos, sin perder segundos en yt-dlp en cada comando.
- Timeouts de yt-dlp: 240 s → 60 s (audio) / 120 s (video); `--socket-timeout` 20 → 10 s;
  `--throttled-rate 100K` re-extrae el enlace si YouTube estrangula la descarga.
- yt-dlp ≥ 2025.11.12 recibe `--js-runtimes node:<ruta>` para resolver los desafíos de YouTube con el Node
  del bot. Si el binario no soporta la opción, se reintenta solo sin ella.

## Archivos
Nuevo: `lib/hedge.js`. Modificados: `lib/ytdlp.js`, `lib/ytVideoDl.js`, `plugins/play.js`, `plugins/mp4.js`,
`.env.example`.
