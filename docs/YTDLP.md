# yt-dlp local (fuente principal de !mp4 y !play)

`!mp4`/`!play2` y `!play`/`!mp3` ahora intentan primero **yt-dlp local**:

- Pide a YouTube H.264 + AAC directamente (compatible con WhatsApp, sin recodificar).
- Todo se procesa en **disco**, nunca en RAM, y se envía desde archivo.
- Si falla, caen solos a las APIs de siempre (Esdeath → Alyacore → OptiShield → Stellar/Evogb).

## Instalación

No hace falta nada: al arrancar, el bot descarga el binario de yt-dlp a `./bin/yt-dlp`
(no requiere Python) y lo actualiza una vez al día. Si prefieres uno propio: `YTDLP_PATH=/ruta/yt-dlp`.

## Si YouTube bloquea la IP del hosting

En consola verás: `YouTube bloquea la IP de este servidor`. Opciones:

1. Cookies: exporta las cookies de YouTube a `cookies.txt` y define `YTDLP_COOKIES=./cookies.txt`
   (mejor con una cuenta secundaria).
2. Proxy residencial: `YTDLP_PROXY=http://user:pass@host:puerto`.
3. Argumentos extra: `YTDLP_EXTRA_ARGS="--extractor-args youtube:player_client=web_safari"`.

Mientras no funcione, el bot sigue usando las APIs de respaldo.

## Variables (todas opcionales)

| Variable | Qué hace |
|---|---|
| `YTDLP_DISABLE=1` | Desactiva yt-dlp (solo APIs) |
| `YTDLP_PATH` | Binario concreto |
| `YTDLP_COOKIES` | Ruta a cookies.txt |
| `YTDLP_PROXY` | Proxy |
| `YTDLP_EXTRA_ARGS` | Argumentos extra para yt-dlp |
| `YTDLP_MAX_DURATION` | Segundos máx. de video (def. 1200) |
| `YTDLP_MAX_AUDIO_DURATION` | Segundos máx. de audio (def. 3600) |
| `ALYACORE_YT_KEY` | Key de Alyacore (también la usa `!play`) |

## Logs útiles

`[mp4] OK fuente=yt-dlp modo=remux|transcode`, `[videoNormalize] archivo: video=… audio=…`
