# CHANGELOG v2.6.61 — Stickers con sonido más largos (foto/sticker hasta 30 s)

> Base: v2.6.60 (que a su vez es 2.6.57 + 3 hotfixes: headers Alyacore
> `x-api-key`, parche undici 6/7 para akinator, `MAX_SUBBOTS="100"`).

## 1. El problema

Jinn reportó que sus amigos pueden hacer stickers con sonido más largos
que los del bot. El tope del bot era **10 s de audio para todo**
(`MAX_AUDIO_S = 10`, `lib/audioSticker.js:64`), un límite que el bot se
impone a sí mismo porque el editor oficial de WhatsApp recorta ahí.

Investigación previa (medido con ffmpeg, no estimado): el audio Opus a
64 kbps pesa ~8 KB por segundo (10 s ≈ 98 KB, 30 s ≈ 300 KB) y el tope de
1 MB del sticker solo se aplica al webp, nunca al audio. El webp de
**foto/sticker es un solo cuadro y no crece con la duración**, así que
30 s de audio no cuestan calidad ni peso. El webp de **vídeo sí crece
~lineal con la duración** (30 s ≈ 3×): casi todo saldría en los peldaños
bajos de la escalera (8–12 fps, q30–50, 320–448 px, movido y borroso) y
los vídeos con mucho detalle superarían 1 MB incluso en el peldaño más
bajo → más fallos `STICKER_TOO_BIG`.

## 2. El arreglo: tope partido por fuente

**Foto/sticker hasta 30 s, vídeo sigue en 10 s. El default sigue en 10 s.**

- `lib/audioSticker.js:70-75` — nueva constante `MAX_AUDIO_STATIC_S = 30`,
  configurable con la variable nueva `SMUSIC_MAX_S` (sigue el modelo de
  `SMUSIC_MAX_KB`). Nunca baja del tope de vídeo (10 s). `config.js:53`
  la define con default `"30"` y el puente de `config.js:59-61` la pasa
  a `process.env` si el panel no la tiene puesta.
- `lib/audioSticker.js:141` — `buildStickerAudio` acepta `maxSeconds`
  (default `MAX_AUDIO_S`): el audio se recorta al tope efectivo de la
  fuente en vez de siempre a 10 s.
- `lib/audioSticker.js:250,301` — `videoToStickerWebp` y `fitStickerWebp`
  aceptan `maxSeconds` (default `MAX_AUDIO_S`): el **visual de vídeo
  sigue recortado a 10 s** aunque el audio sea más largo.
- `main.js:17645-17653` — el handler de `!smusic` calcula `maxS` según
  la fuente citada: `stk`/`img` → `MAX_AUDIO_STATIC_S` (30 s);
  sin ellos → vídeo → `MAX_AUDIO_S` (10 s). Modo video (`SMUSIC_MODE`)
  sigue en 30 s como antes. El mensaje de rechazo dice el tope correcto
  según la fuente. El GIF cuenta como vídeo (llega como `videoMessage`).
- `main.js:17740,17754,17756` — el visual pasa `MAX_AUDIO_S` explícito;
  el audio pasa `maxSeconds: maxS`.
- Textos actualizados (y de paso se corrigen los "8 por defecto" que
  quedaban desactualizados desde la 2.6.51): menú (`main.js:9234`),
  ayuda del comando (`main.js:17669`, ahora explica el tope partido y
  el default real de 10 s) y `lib/botKnowledge.js:176`.

## 3. Qué NO cambia

- `MAX_AUDIO_S = 10` para vídeo; `MAX_STICKER_BYTES` / `SMUSIC_MAX_KB`
  (1 MB); cooldown de 20 s por usuario; cola ffmpeg `withHeavySlot`
  (un sticker = un solo slot) y timeout de 150 s por llamada.
- Modo vídeo (`SMUSIC_MODE=video`, `lib/stickerMusic.js`) y su tope de
  30 s: intactos. `!toimg` (ya leía hasta 30 s del audio del sticker),
  `!msginfo`, el parche del WAProto de Baileys (pendiente aparte),
  subGroupMode/opt-in y el resto del menú: intactos.
- El default sigue en 10 s: para más hay que pedirlo con la sintaxis
  del comando (`!smusic canción | 0:00 | 30`).

## 4. Tests

- `tests/audioSticker.test.js` — 7/7 (3 casos nuevos): audio de 30 s
  con `maxSeconds: 30` (y 10 s sin él, segunda capa intacta); visual de
  vídeo con 30 s pedidos sigue en 10 s; `SMUSIC_MAX_S` se lee del
  entorno (hijo con `SMUSIC_MAX_S=45` → 45; `config.js` puentea 30 por
  defecto). El test de constantes ahora fija `MAX_AUDIO_STATIC_S = 30`
  y el texto del menú con el tope partido; `botKnowledge` ya no dice
  "8 por defecto".
- `tests/smusicQueue56.test.js` — sin cambios (usa el default de 10 s).
- `npm run test:plus` y `npm run test:ai` en verde.

## 5. Cómo probarlo en vivo (tras desplegar)

> ⚠️ Esto es una **prueba**: WhatsApp acepta el audio de 10 s en su
> editor oficial, pero el bot nunca ha mandado más de 10 s por protocolo.
> Si el servidor lo rechaza o lo trunca, el cambio no sirve y se vuelve
> al tope único de 10 s.

1. En un grupo o PV, responde a una **foto** con `!smusic <canción> | 0:00 | 30`.
   Debe llegar un sticker que suene **30 s enteros** al tocarlo.
2. Responde a una foto con `!smusic <canción> | 0:00 | 31` → debe rechazar
   ("el máximo son 30 s").
3. Responde a un **vídeo** con `!smusic <canción> | 0:00 | 15` → debe
   rechazar ("el máximo son 10 s"). Con `| 0:00 | 10` debe salir normal.
4. Sin segundos (`!smusic <canción>`) sigue en 10 s por defecto.
5. `!menu stickers` y la ayuda de `!smusic` (sin citar nada) muestran el
   tope partido.
