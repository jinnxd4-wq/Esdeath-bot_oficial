# ❄ Esdeath Bot — Changelog v4

## IA por mención ("Esdeath hola")
- Se quitó el aviso "Un momento, aún estoy respondiendo…".
- Ahora se envía "❄ Pensando…" y se **borra** al llegar la respuesta (o el error).
- Si el usuario escribe otra vez mientras se piensa, se ignora en silencio.
- El control de "en curso" ahora es por bot+chat+usuario (antes era compartido
  entre el bot principal y los sub-bots, y se bloqueaban entre sí).

## Bot primario (!setprimary)
- La mención sin prefijo ("Esdeath ...") ahora respeta el bot primario del grupo.
  Antes solo los comandos con prefijo lo respetaban.
- Sin primario: un solo bot responde por mensaje (dedupe por id de mensaje).

## Dependencias
- Agregado `better-sqlite3` (requerido por @itsliaaa/starforge).

## Comandos ejecutados por la IA
- Los comandos de reacción (hug, kiss, slap… y sus alias, ~140) ahora cuentan como
  existentes; antes la IA respondía "No existe el comando".
- El mensaje sintético del agente ya no se descarta por el filtro anti-loop cuando el
  id del mensaje del usuario empieza por "3EB0" (WhatsApp Web/Desktop).
- Si el usuario adjunta imagen/video/documento, se conserva al ejecutar el comando
  (sticker, toimg, etc. fallaban porque la media se perdía).

## Lenguaje natural (sin escribir el comando)
- Nuevo `naturalIntent` en `lib/aiAgent.js`, se resuelve localmente (rápido, sin depender de la IA):
  - Música: "busca la canción X", "ponme X", "quiero escuchar X", "mándame la música de X",
    "descárgame X", "toca X", "reproduce X" → `play`
  - Video: "mándame el video de X", "quiero ver el video de X" → `mp4`
  - Letras: "letra de X" → `lyrics`
  - Links (con verbo de descarga o solo el link): YouTube, Instagram, Facebook, Twitter/X,
    Spotify, MediaFire, TikTok → comando de cada plataforma
  - "hazme un sticker" → `sticker`
- Se conservan mayúsculas, ñ y tildes del título; no se recorta el "La/El" inicial de un título.
- Lo que no coincide sigue yendo a la IA como antes.

## Cobertura de TODOS los comandos por lenguaje natural
- Nuevo `lib/cmdCatalog.js`: catálogo (nombre, alias, uso, descripción) construido del menú de
  main.js (~350 comandos con descripción) + switch + plugins + reacciones (~670 nombres).
- "esdeath <comando> <args>" funciona con cualquier comando o alias real, sin prefijo
  (ej. "esdeath tagall", "esdeath balance", "esdeath hug @user").
- Para frases libres, a la IA se le pasan los 12 comandos más probables con su uso y
  descripción (antes solo conocía ~45), y `find_command` busca también por descripción.
- También entra en modo agente cuando la frase coincide claramente con un comando del catálogo.
- Respaldo si la IA falla: ejecuta el mejor candidato solo si es claramente superior, no es
  sensible (kick, ban, promote, etc.) y no necesita argumentos; si no, sugiere 2-3 comandos.

## Peticiones tipo "esdeath dime el ping"
- Si tras un verbo de petición (dime, muéstrame, dame, cuál es, quiero ver…) aparece un único
  nombre de comando sin argumentos obligatorios, se ejecuta (ping, balance, menu, etc.).
- "ping", "latencia" y "qué tan rápido eres" → `ping`.

## Video roto de 8 kB (mp4)
- `plugins/mp4.js`: antes de enviar, se sondea la URL (tipo de contenido, tamaño y primeros bytes).
  Si la fuente devolvió JSON/HTML/error o un archivo < 60 KB, se descarta y se prueba el siguiente
  servidor/mirror, en vez de mandar un "video" roto.
- El envío por buffer exige al menos 60 KB.
- `cleanQuery`: se colapsan muletillas repetidas ("de la la canción" → "de la canción").

## Alyacore primero en todas las APIs
Ya iban con Alyacore primero: mp4, play, TikTok, Instagram, Facebook, Twitter/X, Spotify,
MediaFire, Pinterest, waifu/neko/rw y la búsqueda de YouTube del canal. Se cambió el resto:
- Búsqueda de YouTube de main.js: Alyacore → evogb/stellarwa → yt-search (antes al revés).
- IA: ChatGPT (`/ai/gptprompt`) y DeepSeek (`/ai/deepseek`) prueban Alyacore primero.
- Descarga de TikTok del canal de waifus: Alyacore → Esdeath.
- Nuevo en `lib/alyacoreDl.js`: `fetchAlyacoreAI` con tope de 12 s y pausa automática de
  5 min si Alyacore falla (sin saldo, caído…), para no frenar cada respuesta.
- Sin cambios a propósito: las reacciones (hug, kiss…) siguen con los clips locales primero
  y Alyacore de respaldo, porque no son una API y ahorran saldo.

## Envío de audio y video estilo HuTao (play / mp4)
- `play`: ya no manda el audio por URL. Baja el audio completo a un buffer, valida (≥ 20 KB y
  que no sea JSON/HTML) y lo envía como buffer (`audio/mpeg`). Si la fuente da un archivo malo,
  pasa al siguiente servidor (Alyacore → Esdeath → OptiShield → Stellar/Evo) en vez de enviarlo.
- `mp4`: baja el video a un buffer, valida (≥ 60 KB, no texto) y lo envía como buffer.
  Archivos > 50 MB se mandan como documento. La URL directa queda solo de respaldo.

## Envío más rápido (play / mp4)
- Alyacore (audio): los 3 endpoints se consultan EN PARALELO (gana el primero con link).
- La miniatura/info se envía EN PARALELO con la consulta a la API; siempre llega antes del archivo.
- Envío por URL (streaming de Baileys) tras un sondeo de ~2 KB que descarta JSON/HTML/archivos
  diminutos; el buffer completo queda de respaldo. Esdeath sigue por buffer (su URL va atada a la IP).
  Variables para volver al modo HuTao: PLAY_AUDIO_MODE=buffer y PLAY_VIDEO_MODE=buffer.
- Caché de 10 min (`lib/linkCache.js`): misma búsqueda y mismo link de descarga no se repiten.
- Nuevo `lib/mediaProbe.js` (sondeo compartido por play y mp4).
