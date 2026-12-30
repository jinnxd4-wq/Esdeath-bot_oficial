# CHANGELOG v2.6.63 — !play con yt-dlp local, errores claros y anti-delete respeta !bot off

> Base: v2.6.62. Versión de arreglos: nada de lo que funcionaba cambia
> de comportamiento, salvo lo listado abajo.

## 1. `!play` ya no depende solo de las APIs: yt-dlp local primero

`!play` dependía al 100% de APIs remotas y fallaba "casi siempre":
Salya devolvía HTTP 502, Alyacore/ytmp3v2 fallaba, su endpoint yt-dlp
decía "servidor ocupado" y Stellarwa ya no acepta la key. Mientras
tanto `lib/ytdlp.js` (descarga local con caché y cortacircuitos) existía
pero `!play` no lo usaba.

- Nuevo starter **yt-dlp** como primer candidato de la cascada
  (yt-dlp → Esdeath → Alyacore → Salya → OptiShield → Stellar/Evogb).
  Si yt-dlp está en enfriamiento (bloqueo de bot, fallos seguidos o
  binario aún no listo) falla al instante con "yt-dlp en enfriamiento"
  y el hedge pasa a las APIs sin esperar. El trabajo pesado va por
  `withHeavySlot` (la misma cola de ffmpeg de siempre).
- El candidato yt-dlp trae el **buffer ya descargado** con su
  mimetype/ext (m4a por defecto, mp3 con `PLAY_AUDIO_FORMAT=mp3`) y se
  envía directo. Los candidatos de API siguen igual: Esdeath buffer
  primero, el resto URL primero con buffer de respaldo.
- `prepareAudio` (arranque anticipado con link directo) usa la misma
  cascada completa en vez de solo Esdeath: el primer éxito se deja
  materializado a buffer mientras se resuelve la metadata.
- `fetchSongAudio` (lo usa `!smusic`) también pasa por la cascada con
  yt-dlp primero. Contrato intacto: `{ buffer, title, url }`.
- Cachés: el candidato yt-dlp **no** va a `linkCache` (no es un link);
  sí pobla `audioCache`, que ahora guarda también mimetype/ext para no
  reenviar un m4a etiquetado como mp3.
- La lógica nueva vive en `lib/playCandidates.js` (starter inyectable,
  materialización de candidatos, resumen de fallos) para poder
  testearla sin red ni binario; `plugins/play.js` queda como capa fina.
  El plugin llama `ytdlp.warmup()` al cargar para que el binario esté
  listo en el primer `!play`.

## 2. Reintento SSL en yt-dlp

En redes con interceptación TLS, yt-dlp moría con
`CERTIFICATE_VERIFY_FAILED`. Ahora, ante ese fallo concreto, reintenta
**una vez** con `--no-check-certificates` (audio y vídeo) y lo deja en
el log. En red normal no cambia nada. El reintento de
`--js-runtimes` que ya existía queda igual.

## 3. `getBuffer` reintenta los 502 rápidos

Un solo 502 del CDN mataba el intento de descarga. Ahora `getBuffer`
reintenta **una vez** tras ~1,5 s si el fallo fue HTTP 5xx o de red
**y** el intento duró menos de 15 s (los 502 de CDN vuelven rápido y
suelen ser transitorios). Un 4xx no se reintenta, ni un timeout largo.
Firma y mensajes de error intactos.

## 4. Errores de `!play` que dicen qué fuente falló

Antes el error final era un montón de mensajes truncados a 200
caracteres sin decir qué backend falló. Ahora es un resumen compacto
por fuente, en orden de cascada y sin URLs:

> yt-dlp: en enfriamiento · Esdeath: HTTP 502 · Alyacore: servidor ocupado · Salya: HTTP 502

- Cada motivo ≤ 40 caracteres, total ≤ 190 (168 en la tarjeta de
  `!play`, que recorta a 200 con el prefijo).
- `lib/hedge.js` anota los fallos estructurados `{ name, message, index }`
  (vía `opts.failures` y `err.failures`) **sin cambiar** el formato de
  su error de siempre: `lib/ytVideoDl.js` no se ve afectado.
- `fetchSongAudio` usa el mismo resumen tras "No pude bajar la canción."

## 5. El anti-delete respeta `!bot off`

Encontrado en la 2.6.62 y cerrado ahora: el anti-delete reenviaba
mensajes borrados aunque el bot estuviera apagado en el grupo con
`!bot off` (también con el principal). Ahora `handleAntiDelete`
acepta `opts.isBotOff` y `main.js` le pasa el mismo `botOff` del gate
de mensajes (`db.getSettings(chat).botOff`). El toggle propio de
anti-delete y el gate opt-in de la 2.6.62 quedan como están.

## Tests

- Nuevo `tests/play63.test.js` (78 checks): starter yt-dlp con
  descargador falso (éxito → buffer+mimetype, enfriamiento → salto
  instantáneo, fallo → siguiente candidato), materialización,
  resumen de fallos (formato, topes, orden, dedupe), reintento SSL
  con runner falso, reintento de `getBuffer` con fetch falso
  (502 rápido sí, 404 no, 502 lento no, timeout no) y anti-delete
  con/sin `botOff`. Añadido a `npm run test:plus`.
- Suites completas en verde: `test:plus`, `test:ai` y
  `tests/menu-runtime.test.js`.

## Qué probar tras desplegar

1. `!version` → 2.6.63.
2. `!play rave phonk` (y un par de canciones más): debe sonar a la
   primera o casi; en la consola, `[play] OK modo=buffer fuente=yt-dlp`
   cuando gane la descarga local.
3. Si todas las fuentes fallan, la tarjeta de error lista cada fuente
   con su motivo corto en vez de un texto cortado.
4. `!smusic` sigue funcionando (usa la misma cascada por dentro).
5. En un grupo con `!bot off` y anti-delete activado: borrar un
   mensaje ya no lo reenvía; con `!bot on` vuelve a reenviarlo.
