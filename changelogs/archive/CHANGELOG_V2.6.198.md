# v2.6.198 · Sticker de audio con nota de voz (!saudio)

Petición de Jinn (2026-12-23): «Quiero q el bot pueda crear stickers de
audio con nota de voz» + «Y con un vídeo amor?» + «Pero explicalo bien
en el bot».

## Uso
- `!saudio` citando una nota de voz → sticker con tu voz e imagen de
  Esdeath (`assets/bg/esdeath.jpg`).
- `!saudio` citando una foto/sticker → espera tu nota de voz hasta
  2 minutos y crea el sticker con esa imagen y tu voz.
- Foto/vídeo con caption `!saudio` → usa tu última nota de voz si fue
  hace menos de 2 minutos.
- `!saudio` citando un vídeo corto (o caption) → sticker animado con el
  sonido del vídeo; si mandas nota de voz (reciente o en la gracia de
  20 s), tu voz reemplaza el sonido del vídeo.
- Alias: `!stickeraudio`, `!audiosticker`, `!stickervoz`, `!sticker voz`.
- Sin citar nada: ayuda paso a paso en un mensaje. Menú STICKERS y
  catálogo IA actualizados con la misma explicación.

## Técnica
- El fork fijado `@itsliaaa/baileys@0.5.6` ya trae nativos
  `audioStickerMessage` (campo 134) y `StickerMessage.audioMessage`
  (campo 26); `lib/protoPatch.js` queda no-op. Sin cambiar fork ni
  dependencias nuevas.
- Reutiliza `lib/audioSticker.js`: subida cifrada separada de sticker y
  audio, envío en envoltorio `audioStickerMessage`, cola ffmpeg con un
  solo slot, enfriamiento de 20 s compartido con `!smusic`.
- Nuevo `lib/soundStickerVoice.js`: estado de espera (2 min), última voz
  reciente, gracia de vídeo (20 s con fallback al audio del vídeo),
  límites 10 s / 950 KB por parte. Audio Opus mono 48 kHz recortado a
  10 s; visual WebP 512x512 (animado si es vídeo).
- La llegada de la nota de voz se procesa tras el anti-replay y el
  dedup multi-bot (`__passiveOnce`): una sola vez entre principal y
  sub-bots, sin responder mensajes viejos.

## Tests
- `tests/saudio198.test.js`: payload campo 134 + decode
  `stickerMessage.audioMessage`, espera/caducidad, voz reciente, gracia
  de vídeo (la voz manda / fallback), recorte real 15 s→10 s, vídeo→WebP
  animado ≤950 KB, imagen Esdeath 512x512, ayuda con los 5 pasos.
- Regresión: host197, owner-orders196, pensando195, replay192,
  audioSticker, menuCoverage.

## Límite honesto
- Sin prueba viva en WhatsApp todavía: en clientes viejos el sticker
  puede verse sin sonido. Prueba: `!version` 2.6.198, citar nota de voz
  con `!saudio`, citar foto + nota de voz, citar vídeo corto y tocar
  cada sticker para oírlo.
