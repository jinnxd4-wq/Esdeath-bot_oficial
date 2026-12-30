# CHANGELOG v2.6.64 — !play vuelve a ser solo APIs (cadena reforzada)

> Base: v2.6.63. Por decisión del dueño, `!play` NO usa nada local:
> se quita yt-dlp de la cadena de audio y se refuerzan las APIs para
> que dejen de fallar "casi siempre" con HTTP 502. El resto de la
> 2.6.63/2.6.62 queda intacto (yt-dlp sigue existiendo para video,
> con su reintento SSL).

## 1. `!play` solo con APIs otra vez

- Fuera el starter yt-dlp y el warmup de `plugins/play.js`; fuera
  `makeYtdlpStarter` de `lib/playCandidates.js`. La cascada vuelve a
  ser Esdeath → Alyacore → Salya → OptiShield → Stellar/Evogb
  (hedged, `API_HEDGE_MS`), y `fetchSongAudio` (`!smusic`) usa la
  misma cadena. El envío por candidato no cambia: Esdeath buffer
  primero, el resto URL primero con buffer de respaldo.
- **Endpoints de Alyacore por fiabilidad medida** (2026-12-01):
  `ytmp3` → `ytmp3v2` → `ytdlpmp3` (antes ytmp3v2 iba primero y es
  el que más falla; ytdlpmp3 suele responder "servidor ocupado").

## 2. Degradación por salud (health demotion)

Registro en memoria por proveedor: si un proveedor falla en una
corrida queda marcado con la hora, y durante 3 minutos va **al final**
de la cascada en las corridas siguientes (se sigue intentando, solo
después). Un éxito limpia la marca. Así, si Salya está devolviendo
502, deja de ser de las primeras en intentarse hasta que se recupere,
sin necesidad de tocar código ni reiniciar.

## 3. Reintento completo de la cadena

Si una corrida de `!play` (o de `!smusic`) termina sin audio y algún
proveedor falló por un motivo **transitorio** (HTTP 5xx, timeout,
error de red, "servidor ocupado", respuesta no-JSON de un gateway
caído), se hace **una segunda pasada** tras ~3 s solo con esos
proveedores y con links frescos. Si todos los fallos fueron duros
(4xx, key no registrada, "sin link"), no hay segunda pasada: daría
lo mismo. El error final refleja el motivo de la última pasada de
cada proveedor.

## 4. Link fresco ante 502 en la descarga

Si la API entrega un link pero el archivo devuelve 5xx al bajarlo
(el clásico link que nace muerto), se re-pide **un link nuevo al
mismo proveedor** y se reintenta la descarga una vez antes de pasar
al siguiente candidato. Con 4xx no se re-pide nada. El modo URL
(WhatsApp baja el archivo) no cambia: si falla, cae a buffer y ahí
sí aplica esta regla.

## 5. Lo que se conserva de la 2.6.63

- Resumen de errores por fuente en la tarjeta ("Esdeath: HTTP 502 ·
  Salya: HTTP 502"), ahora con los motivos de la última pasada.
- Reintento único de `getBuffer` ante 5xx/red rápidos.
- Reintento SSL de yt-dlp (`--no-check-certificates`) para video.
- Anti-delete respeta `!bot off` y el gate opt-in.
- Caché de links (10 min) y de audios (15 min) como siempre.

## Tests

- Nuevo `tests/play64.test.js` (sustituye a `play63.test.js`):
  clasificación transitoria, salud por proveedor (degrada, ordena,
  limpia, expira a los 3 min), segunda pasada solo con transitorios,
  resumen de la última pasada, link fresco ante 502 (y no ante 404),
  más las regresiones de SSL, getBuffer, anti-delete y cableado
  (play.js sin yt-dlp, starters solo APIs, endpoints ordenados).
- `npm run test:plus` y `npm run test:ai` en verde.
