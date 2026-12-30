# v2.6.29 — La IA ya no pide el nombre dos veces + !tts vuelve a buscar (2026-11-27)

## Lo que reportó Jinn (capturas, 23:37)
1. Le pidió a la IA un comando que mencione a todos y diga hola. La IA misma
   propuso `!hola`. Jinn dijo "si añade el comando" → la IA preguntó "¿Cómo se
   va a llamar el comando?". Jinn lo dijo explícito: "si añade el comando el
   Hola" → la IA preguntó el nombre OTRA VEZ. Y `!hola` nunca se creó
   ("Comando desconocido").
2. `!tts en una fiesta conosi una niña` → "ESDEATH /api/tiktok/search
   HTTP 404" (página HTML).

Mismo fallo que con "del" en v2.6.25, pero en otra forma: el nombre ya estaba
dado y la IA lo volvió a pedir.

## 1) "el Hola" ya vale como nombre — `lib/pluginBuilder.js`
- `parsePluginRequest()`: en el camino sin nombre, si lo que sigue a
  "comando" es "el/la + palabra" (`el Hola`), esa palabra ES el nombre y el
  resto es la descripción. No valen palabras comunes ni "comando/plugin/
  grupo/bot/chat" como nombre ("el grupo", "el que borre..." siguen pidiendo
  el nombre, como antes).
- Verbos "añadir" y "crear" (infinitivos) ahora también abren una petición de
  comando: "puedes añadir un comando q al escribirlo mencione a todos..."
  ya se entiende (antes devolvía null).

## 2) La IA recuerda el nombre que ella misma propuso — `lib/aiAgent.js`
- Nuevo `recoverPluginRequest(userId)`: cuando Jinn confirma sin repetir el
  nombre ("si añade el comando"), el agente mira su historial persistente
  (v2.6.27) y recupera el nombre de su propia propuesta ("el comando !hola")
  y la descripción de la petición original de Jinn. Si no hay nada reciente,
  pregunta como antes. La confirmación final muestra el nombre y el código
  antes de guardar, así que un nombre viejo no se cuela sin que Jinn lo vea.
- P4 ahora intenta recuperar antes de preguntar "¿Cómo se va a llamar?".

## 3) !tts: Alyacore primero, Esdeath de respaldo — nuevo `lib/tiktokSearch.js`
- Probado en vivo el 2026-11-27: ESDEATH `/api/tiktok/search` está caído
  (HTTP 404 con HTML en el panel; timeout de 30 s desde aquí), mientras
  Alyacore `/search/tiktok` devolvió 10 resultados para "toji edit".
- `handleTiktokSearch` (main.js) solo probaba Esdeath. Ahora usa
  `searchTiktokVideos()` (Alyacore primero, Esdeath de respaldo, misma
  lógica que ya tenía `plugins/tiktok.js` para `!tt`).
- Los resultados se normalizan a `{ id, url, title, author, authorId, plays,
  dl }` y el envío usa el enlace directo `dl` de Alyacore sin pasar por
  ESDEATH; si no lo trae, descarga como antes.
- Corregido de paso: se pasaba `{ count: N }` (objeto) donde `tiktokSearch`
  espera un número.

## Tests
- `tests/ai-safety.test.js`: 62 → 67 (5 casos nuevos: "el Hola", "el Hola
  que...", infinitivo "añadir", "el grupo" y "el que..." siguen pidiendo el
  nombre).
- Nuevo `tests/tiktok-search.test.js` 12/12: normalización (forma Alyacore y
  forma Esdeath), Alyacore OK no toca Esdeath, caída de Alyacore → Esdeath,
  caen los dos → lista vacía, recorte por count, y recuperación del nombre
  "hola" + descripción desde el historial.
- Suite completa verde (`test:ai` + `test:plus`).

## Para desplegar
Reemplazar archivos, reiniciar por completo y comprobar `!version` = 2.6.29.
Luego probar en el grupo: `!IA si añade el comando el Hola` (debe crear
`!hola` sin volver a preguntar el nombre) y `!tts toji edit` (debe traer
videos). Sin variables nuevas de panel.
