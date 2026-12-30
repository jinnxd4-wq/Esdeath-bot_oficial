# CHANGELOG v2.6.85 — Stickers con sonido de hasta 60 segundos

## Qué cambia

`!smusic` ahora permite **audio de hasta 60 s** en cualquier fuente
(foto, sticker estático/animado o vídeo). Antes el audio se cortaba a 10 s
en vídeo y 30 s en foto/sticker.

## Cómo se logra

- **El audio viaja como `audioMessage` propio** dentro del
  `stickerMessage` (campo 26 vía `lib/protoPatch.js`), así que su duración
  NO influye en el peso del webp. 60 s de audio a 32 kbps ≈ 240 KB
  (tamaño de una nota de voz larga).
- **El visual de vídeo se recorta a `MAX_VISUAL_S` (15 s por defecto)** y
  se repite en bucle mientras suena el audio completo — los stickers
  siempre loopean, así que la animación no necesita durar lo que el audio.
  Sin este tope, 60 s de animación en ≤1 MB saldrían a 3-6 fps y borrosos;
  con el bucle el sticker se ve nítido y el audio suena completo.
- **Planificador por muestreo para clips largos (>12 s)**: se corta una
  muestra de 3 ventanas de 1 s del clip, se codifica a 7 calidades en
  paralelo y se mide el costo real en bytes por frame; con eso se elige la
  combinación fps/calidad/tamaño que quepa en el presupuesto (95 % de
  `SMUSIC_MAX_KB`) ANTES de codificar el clip completo, y si aún pesa se
  baja un escalón (máx. 4 re-encodes + intento final al mínimo). Técnica
  de los sound stickers probados (Baileys + ffmpeg).
  - Escalera de fps: 15→3, filtrada por `SMUSIC_MAX_FRAMES` (360 = 60 s a 6 fps).
  - Tamaños: 512/448/384/320. Calidades: 75→6.
  - `compression_level 4` y timeout de 240 s en los encodes largos.

## Configuración nueva (config.js)

| Variable | Default | Significado |
| --- | --- | --- |
| `SMUSIC_VISUAL_S` | `15` | Segundos máx. de animación del sticker (1-60). Se repite en bucle mientras suena el audio. Ponle `60` para conservar la animación completa del vídeo. |
| `SMUSIC_MAX_FRAMES` | `360` | Frames máx. del webp animado (60 s ≈ 6 fps). Más frames = más CPU. |
| `SMUSIC_MAX_S` | `60` | Audio máx. para foto/sticker (solo puede SUBIR el tope, nunca bajarlo). |

## Otros cambios

- `buildStickerAudio`: bitrate adaptativo (64 k ≤20 s, 32 k >20 s).
- `buildStickerMusicVideo` (modo `SMUSIC_MODE=video`): notas de vídeo de
  hasta 60 s (antes 30).
- `!toimg` sobre un sticker con sonido: convierte los 60 s completos.
- Detección de franjas negras limitada a los primeros 10 s del clip
  (suficiente, es una franja del vídeo).
- Menú, ayuda del comando y botKnowledge actualizados al nuevo tope.

## Tests

`tests/audioSticker.test.js` v2.6.85: 12 pruebas — regresiones históricas
(10 s/8 s idénticos en videoToStickerWebp y fitStickerWebp), constantes
nuevas, planificador puro (3 casos), sampleWindows, measureBytesPerFrame
real con ffmpeg, y prueba completa de 60 s (audio de 60 s medido con
ffprobe + visual de 60 s ≤1 MB y ≤360 frames, en videoToStickerWebp y
fitStickerWebp).
