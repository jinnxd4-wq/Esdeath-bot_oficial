# Esdeath Bot — Changelog v8 (!play y !mp4 más rápidos, mismo sistema)

Se mantiene EXACTAMENTE el sistema del bot "public-safe": mismas fuentes y mismo orden
(Esdeath → Alyacore → OptiShield → Stellar/Evogb) y mismo modo de envío
(!play: buffer con Esdeath, URL con el resto; !mp4: video por URL → documento → buffer).
Solo se quitaron esperas:

- **Vista previa en paralelo**: la foto ya no bloquea la consulta a las APIs; sigue llegando antes que el audio/video.
- **Arranque anticipado con links**: si el comando trae un link de YouTube, se consulta la API y se baja el
  audio (o se pide el link del video) mientras se resuelve la metadata.
- **Caché**: metadata (10 min), links de descarga (10 min) y audios ya bajados (15 min, máx. 12 / 120 MB).
  Pedir otra vez lo mismo se envía casi al instante.
- **Cascada con cobertura** (`lib/hedge.js`): si un servidor no responde en 3 s (o falla) se lanza el siguiente
  en paralelo, sin cancelar el anterior. Gana el primero que responda. Si el envío con un candidato falla,
  se prueba el siguiente.
- Stellar/Evogb: de 8 intentos en fila (20 s c/u) a 8 en paralelo (12 s máx.).
- Timeout de Esdeath: 45 s → 30 s.
- Consulta del tamaño del video en paralelo con la subida de la foto, con timeout de 3 s (antes 8 s).

Archivos: plugins/play.js, plugins/mp4.js, lib/ytVideoDl.js, .env.example (+ lib/hedge.js y lib/linkCache.js, ya existentes).
