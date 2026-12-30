# v2.6.56 — !smusic sin picos de CPU, !toimg con sonido y stickers de álbum

## Lo que pidió Jinn
1. "El bot se pone lento / la CPU se va al 300% con !smusic". Causa: cada
   `!smusic` dispara varios ffmpeg (video→webp, detección de bandas negras,
   hasta 5 re-encodes si pesa >1 MB, más el audio Opus) y los ffmpeg de
   `lib/audioSticker.js` se lanzaban directos, SIN pasar por el límite de
   trabajos pesados que ya existía (`withHeavySlot` en `lib/cpuInfo.js`,
   máx. 2 a la vez con 3 CPUs).
2. "`!toimg` con un sticker con sonido debería devolver un video con
   música, no una imagen sin sonido".
3. "Si respondo a una foto de un álbum con el comando de sticker, que haga
   un sticker por cada foto del álbum, en orden".

## 1. Cola ffmpeg para !smusic (el pico de CPU)
- Todas las invocaciones ffmpeg/ffprobe de `lib/audioSticker.js`
  (`ffmpeg()`, `probeDuration`, `hasAudioStream`, `detectBlackBars`,
  `buildStickerAudio`, `videoToStickerWebp`, `imageToStickerWebp`,
  `fitStickerWebp`) pasan ahora por `withHeavySlot` de `lib/cpuInfo.js`.
- **Un sticker completo ocupa UN solo slot de principio a fin**: el
  `withStickerSlot` (con `AsyncLocalStorage`) toma el slot una vez y
  todas las llamadas internas lo reutilizan, sin volver a pedirlo. El
  handler de `!smusic` en `main.js` envuelve además toda la conversión
  del modo sticker en `as.withStickerSlot(...)`; el envío (`sendAudioSticker`)
  queda FUERA del slot, para no retenerlo subiendo el archivo.
- `-threads 1` (de `cpuInfo.getCpuInfo().ffmpegThreads`) en cada ffmpeg,
  como ya hacían `lib/stickerMusic.js` y `lib/welcomeCard.js`.
- Timeout por proceso de 150 s con kill al expirar (antes 120 s / 90 s
  según la llamada; `detectBlackBars` tenía 30 s y ahora 120 s).
- Salidas idénticas: mismo webp/opus, tope 10 s (`SMUSIC_DEFAULT_S`),
  `MAX_STICKER_BYTES` 1 MB. El cooldown de 20 s por usuario de `!smusic`
  no se toca y los mensajes al usuario no cambian.
- Investigación previa (otros bots Baileys): todos usan cola en proceso
  con límite 1–2; `worker_threads` NO arregla esto porque ffmpeg ya es
  proceso aparte — el cuello es la CPU, no el hilo de Node.

## 2. Planificador por muestreo: NO se hizo (se conserva la escalera)
- Se valoró sustituir la escalera de 5 re-encodes de `fitStickerWebp`
  por estimar tamaño/calidad con una muestra y hacer 1 encode + como
  mucho 1 ajuste (como el bot de referencia DavidRamirez206).
- **No se hizo**: no hay vídeos reales con los que calibrar un predictor
  de tamaño, y una predicción errónea rompería stickers que hoy sí caben.
  La cola de slots ya quita el pico de CPU, que era el problema real.
  La escalera sigue, pero ahora entera bajo el slot único del sticker.
  Queda anotado en el código (`fitStickerWebp`, nota v2.6.56).

## 3. !toimg con stickers con sonido → video con música
- `case "toimg"/"toimage"` en `main.js`: si el sticker citado es un
  sticker con sonido (un `stickerMessage` que trae `audioMessage`, es
  decir, la salida de `!smusic`), se convierte en **video con música**
  y se manda como video normal, reutilizando
  `lib/stickerMusic.js` `buildStickerMusicVideo` (que ya usa
  `withHeavySlot`): visual = webp del sticker, audio = Opus embebido.
  El sticker con sonido llega envuelto en `audioStickerMessage`, así que
  el citado se desempaqueta igual que en `!smusic` (`getQuotedStickerMessage`
  solo ve `stickerMessage`).
- Animado: webp→mp4 por el camino de siempre y luego el video con música.
  Estático: el webp directo como imagen del video.
- Duración del video: los segundos del audio (tope 30 s).
- Si algo falla (audio no descargable, conversión), **cae al flujo de
  siempre** (video/imagen sin sonido) sin romperse.
- Sin audio, el comportamiento queda exactamente igual (animado → video
  con `gifPlayback`, estático → imagen).
- La línea del menú de `toimg` no cambia (ya dice "imagen o video").
  En `lib/botKnowledge.js` se corrige la línea vieja que decía que no
  había sticker→video.

## 4. !sticker sobre álbumes (nuevo)
- Responder a una foto de un álbum con `!sticker` (o mandar la foto del
  álbum con `!sticker` como pie) hace **un sticker por cada foto del
  álbum, en orden**, con el mismo pipeline de siempre (mismos límites de
  tamaño/peso, mismas formas/efectos y mismo pack/autor para todos).
- Cómo se detecta el álbum (Baileys): cada foto/vídeo del álbum llega
  como mensaje propio con
  `messageContextInfo.messageAssociation = { associationType: 1
  (MEDIA_ALBUM), parentMessageKey: { id }, messageIndex: n }`, más un
  mensaje contenedor `albumMessage` con los conteos esperados. El bot
  NO tenía nada de esto: es nuevo.
- Las fotos hermanas se reúnen del store de mensajes en RAM del socket
  (nuevo índice de álbumes en `lib/msgStore.js`, acotado: 100 grupos,
  30 fotos por grupo, 1 h; `getAlbum(parentId)`). La store se consulta
  por el id del mensaje citado, porque el `quotedMessage` no siempre
  trae el `messageContextInfo` del original.
- Si alguna foto ya no está disponible (descarga fallida o fuera de RAM),
  se convierte solo las que sí estén, sin romperse. Si el álbum ya no
  está en RAM (p. ej. tras reiniciar), se hace 1 sticker como siempre.
- **Tope: 10 stickers por álbum**, con aviso si el álbum tenía más
  ("El álbum tenía *15* fotos/vídeos y solo hago los primeros *10*
  stickers"). Los vídeos del álbum también se convierten (sticker
  animado), como un vídeo suelto.
- Sin álbum, el comportamiento queda exactamente igual: 1 sticker.
  `!sticker` no tenía cooldown propio; el álbum corre bajo la misma
  invocación del comando, sin cooldown por foto. En modo álbum se saltan
  los avisos por foto (duración/tamaño) para no spamear; los límites
  (10 s, 1 MB) se aplican igual.
- Menú (`!sticker`): "Responde a una foto de un álbum y hace un sticker
  por cada foto (máx. 10)". `lib/botKnowledge.js` también lo documenta.
- Nuevo `lib/albumPhotos.js` (puro y testeable): lectura de la asociación
  (también dentro de viewOnce/ephemeral), orden por `messageIndex`,
  tope y deduplicado.

## 5. Tests (nuevos, todos en `npm run test:plus`)
- `tests/smusicQueue56.test.js` (4 ok): 4 `!smusic` concurrentes se
  serializan al límite de slots (1 slot por sticker, no uno por llamada;
  `-threads` en cada ffmpeg); `withStickerSlot` anidado no se bloquea;
  `fitStickerWebp` con 1.5 MB re-codifica y queda ≤1 MB con webp válido
  bajo 1 solo slot; si ya cabe, no re-codifica.
- `tests/toimg56.test.js` (4 ok): sticker animado/estático con sonido →
  video mp4 con audio (ffprobe lo confirma), video normal sin
  `gifPlayback`; sin sonido → video con `gifPlayback` / imagen, como
  siempre. El audio usa `buildStickerMusicVideo` real (ffmpeg del
  sistema); el webp→mp4/png online se sustituye por fixtures.
- `tests/albumPhotos.test.js` (29 ok): asociación (numérica y texto,
  envuelta, otros tipos → null), orden por `messageIndex`, tope,
  índice de álbumes del store (contenedor + hijos en desorden).
- `tests/stickerAlbum56.test.js` (19 ok): ejecuta el `case "sticker"`
  real con sock falso — álbum de 3 fotos → 3 stickers en orden (la
  citada se descarga 1 vez); foto suelta → 1 sticker; álbum de 15 →
  10 + aviso; una foto que falla se salta sin error al usuario; foto
  directa del álbum (comando como pie) → 3 stickers.
- `npm run test:plus` y `npm run test:ai` en verde; `menu-runtime`
  también en verde (se tocó una línea del menú).

## 6. Qué quedó fuera (para después, no en esta versión)
- Rutas ffmpeg que siguen sin pasar por `withHeavySlot` (fuera del
  alcance de esta versión): `lib/ytdlp.js` (descarga de la canción en
  `!smusic`), `lib/webpConvert.js` (`localWebp2mp4`, usado por `!toimg`),
  `runFfmpeg` en `main.js` (respaldo de `!toimg`) y el modo video de
  `!smusic` (`webp2mp4` / `convertWebpToMp4Buffer`).
- El predictor por muestreo de `fitStickerWebp` (ver sección 2).
