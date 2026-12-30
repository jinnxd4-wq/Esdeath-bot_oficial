# Esdeath v2.6.205 — Altare primero + limpieza

## Altare primero (de verdad)
- `ALYACORE_BASE` ahora apunta por defecto a ES-DEATH.API en Altare (`config.js`, `settings.js`, `lib/alyacoreDl.js`). Antes iba a api.alyacore.xyz, con keys muertas.
  - Afecta a `!sc`, `!ams`, `!apk`, `!removebg`, interacciones de anime, `!lyrics` y la segunda vía de casi todas las descargas.
  - Manda la owner key primero (`x-api-key` + `?key=`). El POST ahora también lleva `x-api-key`.
  - Las etiquetas "vía" salen de `apiLabel()`: dicen *ES-DEATH.API* cuando va a Altare.
- `!mp4` (`lib/ytVideoDl.js`): **una sola petición** a Altare (antes eran dos por vídeo).
  - Permafrost solo se pide si el directo falla o no se pudo enviar.
  - Los respaldos externos entran a los 15 s (antes 3 s). Variable nueva: `VIDEO_HEDGE_MS`.
  - El tramo "Alyacore" se salta cuando la base ya es Altare.
  - Se limpian los timers del timeout.

## Arreglos
- `!twitter`: el candado ahora es por chat. Antes era global y solo permitía una descarga de X a la vez en todo el bot y sus sub-bots.
- Keepalive: queda apagado en Altare, porque Altare no duerme las apps. Se puede forzar con `KEEPALIVE=on`. Si corre, manda la key, así que ya no salen 401 cada 10 min.
- IA: los plugins "solo Jinn" (`primaryOwnerOnly`) se verifican con `isPrimaryOwner()`. Antes bastaba con ser cualquier owner.

## Comandos que se tapaban
- Ahora los atiende el plugin: `!calc` (acepta coma decimal y %), `!lyrics`/`!letra` (Altare → LRCLIB → lyrics.ovh, con timeout), `!qr` (acepta mensaje citado), `!clima` (formateado) y `!shazam`/`!whatmusic` (antes solo decían "desactivado").
- Se queda el del switch, porque es otra función, y se le quitó ese alias al plugin:
  - `!reload`: sesión de sub-bot.
  - `!math`: reto de economía.
  - `!img`: búsqueda de imágenes. La IA de imágenes sigue en `!genimg`/`!iaimg`.
  - `!level`: XP del perfil.
  - `!say`/`!decir`: repetir mensaje. La voz sigue en `!speak`.

## Limpieza
- `package.json`: se quitó `prestart` (hacía `npm install` en cada `npm start`; `index.js` ya instala lo que falta).
- `main.js`: se quitaron 6 handlers de descarga muertos (fb, tiktok, ig, mediafire, spotify, twitter) y sus helpers huérfanos. También salieron safeCalc, handleQrGenerate, handleOptishieldClima y handleShazam.
- Libs sin uso borradas: `lib/ytFast.js`, `lib/gachaExtra.js`, `lib/mediaProbe.js`, `lib/rateLimit.js`, `lib/youtube-scraper.js`, `lib/freeAi.js` y `esdeath.js` (raíz).

## Qué no cambió
- Keys en el código, `!play` solo con APIs, gacha sin límites, Baileys 0.5.6.
- El arranque de sub-bots y las frases de la IA quedan para v2.6.206.

Tras desplegar: `!version` debe decir 2.6.205. Prueba `!sc <link>` (el pie debe decir vía ES-DEATH.API), `!mp4`, `!lyrics` y `!calc 2,5*10%`.
