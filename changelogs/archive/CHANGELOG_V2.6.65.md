# Esdeath v2.6.65 — Verificación en vivo de las APIs de !play y !mp4

Se probaron EN VIVO todas las APIs de audio (!play) y video (!mp4):
petición del link + descarga real del archivo (bytes y magic bytes).
Con la evidencia se corrigieron las cadenas. !play sigue SOLO con APIs
(sin yt-dlp local, como pidió el dueño). El yt-dlp de video no se tocó.

## Estado de las APIs (verificado el 2026-12-01)

### Audio (!play)

| Proveedor / endpoint | Estado | Tiempo típico | Qué se hizo |
|---|---|---|---|
| Esdeath /api/youtube | ✅ OK (link + descarga mp3) | ~2 s | Sigue primero |
| Alyacore ytmp3 | ✅ OK | ~2 s | Sigue primero de Alyacore |
| Alyacore ytmp3v2 | ⚠️ Intermitente: casi siempre "Info sin datos" (fallo del proveedor); funcionó una vez | ~1-3 s | Ahora se envían `key` y `apikey` juntos (sin eso nunca respondió; con eso respondió una vez). Queda segundo |
| Alyacore ytdlpmp3 | ⚠️ "Servidor ocupado" | <1 s (falla rápido) | Queda último de Alyacore |
| Salya download_audio / V2 | ❌ Host caído (HTTP 502 en todo el host) | <1 s | Queda en la cadena: falla rápido, la salud lo manda al final y volverá solo si el host revive |
| OptiShield youtube-o | ✅ OK (devuelve m4a) | ~2-3 s | **Pasa a primero de OptiShield** (antes iba youtubedl) |
| OptiShield youtubedl | ✅ OK (mp3) pero lento a veces (1-74 s) | ~1-2 s típico | **Arreglada la extracción**: el link viene en `selected.audio`/`available.audio` y el bot no lo leía → OptiShield audio nunca funcionaba |
| Evogb /dl/ytmp3 | ✅ OK pero lento | ~21-24 s | **Timeout subido de 12 s a 35 s** (antes moría siempre por timeout). Solo se pide ese path (los demás dan 404) |
| Stellarwa | ❌ Key no registrada (401) / mantenimiento (503) | — | Solo se intenta si hay una key real configurada en settings; con la key por defecto ya no se pierde tiempo en él |

### Video (!mp4)

| Proveedor / endpoint | Estado | Tiempo típico | Qué se hizo |
|---|---|---|---|
| Esdeath /api/youtube | ✅ OK | ~1 s | **Pasa a primera fuente de video** (la más rápida y fiable) |
| Alyacore ytmp4v2 | ✅ OK | ~3 s | Queda segundo (primero de Alyacore) |
| Alyacore ytmp4v3 | ⚠️ "No se pudo iniciar la conversión" | <1 s | Queda (falla rápido, puede recuperarse) |
| Alyacore ytdlpmp4 / ytmp4 | ⚠️ "Servidor ocupado" | <1 s | Quedan (fallo rápido) |
| Alyacore ytmp4downloader | ❌ Timeout >60 s siempre | — | **Retirado** de la cadena |
| Salya download_video / V2 | ❌ Host caído (502) | <1 s | Queda (falla rápido) |
| Evogb /dl/ytmp4 | ✅ OK | ~15 s | Timeout 35 s (antes 12 s: moría siempre) |
| Stellarwa /dl/ytmp4 | ❌ 503 mantenimiento + key no registrada | — | Solo con key real configurada |
| OptiShield youtube-o | ✅ OK | ~4 s | Queda último (sus links pueden ir atados a IP) |
| OptiShield youtubedl | ✅ OK pero lento (69 s una vez) | variable | **Arreglada la extracción** (`selected.video`/`available.video`) |

## Cambios de código

- **lib/optiPick.js (nuevo)**: extracción pura de URLs/meta de
  respuestas OptiShield. Lee la forma real de youtubedl
  (`result.data.selected.{audio,video}`, `available.{audio,video}[0].url`)
  además de las formas clásicas. `lib/optiDl.js` y `lib/ytVideoDl.js`
  lo usan (el `pickOptiVideo` duplicado de ytVideoDl se eliminó).
- **plugins/play.js**:
  - Alyacore envía `key` + `apikey` en paralelo (ytmp3v2 lo necesita
    para responder alguna vez; ytmp3 lo acepta sin problema).
  - OptiShield audio: youtube-o primero, youtubedl después, con
    preferencia de audio al extraer el link.
  - Stellar/Evo con el helper compartido (ver abajo).
  - Fuera el código muerto `alyFetchWithKeys` y `fetchAlyacoreAudio`
    (sin referencias desde la 2.6.64).
- **lib/playCandidates.js**:
  - `sniffAudioType`: el mimetype/ext de las descargas API salen de
    los magic bytes (ftyp → m4a, OggS → ogg, ID3 → mp3). Antes todo
    se enviaba como mp3, incluido el m4a de OptiShield youtube-o.
  - `buildEvoStellarJobs` + `isRealKey` + timeout 35 s, compartidos
    por audio y video: Evogb siempre con su único path vivo;
    Stellarwa solo con key real en settings.
- **lib/ytVideoDl.js**: cascada Esdeath → Alyacore → Salya →
  Stellar/Evo → OptiShield; ytmp4downloader retirado.
- Se conserva todo lo de la 2.6.64: hedge, degradación por salud,
  reintento completo ante fallos transitorios, link fresco ante 502,
  resumen de errores por fuente y reintento de getBuffer.

## Tests

- Nuevo `tests/play65.test.js` (56 aserciones): extracción OptiShield
  con la forma real de youtubedl, sniffing de magic bytes, trabajos
  Stellar/Evo y cableado de las cadenas.
- `tests/play64.test.js` sigue verde (134 aserciones).
- Suites completas `test:plus` y `test:ai` en verde.

## Pruebas en vivo tras desplegar

1. `!version` → 2.6.65.
2. `!play rave phonk` → debe bajar rápido (Esdeath/Alyacore). Si
   fallara, la consola mostrará el resumen por fuente.
3. `!mp4 <canción>` → Esdeath primero (~1-3 s).
4. Si Esdeath y Alyacore cayeran a la vez, OptiShield y Evogb ahora
   sí pueden rescatar la descarga (antes no: extracción rota y
   timeout corto).
