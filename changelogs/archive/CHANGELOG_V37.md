# v2.6.31 — El principal deja de congelarse cada 5 s (2026-11-28)

## Lo que reportó Jinn
"Aún el bot principal está un poco lento y los subs no" — después de la
v2.6.28, que ya había quitado la escritura síncrona a disco.

## La causa que quedaba: el guardado seguía serializando 1500 mensajes de golpe
- v2.6.28 hizo asíncrono el `writeFile`+`rename`, pero `buildPayload()` en
  `lib/msgStore.js` seguía haciendo `JSON.stringify` de los 1500 mensajes
  enviados **de una vez, en el hilo principal, cada 5 s** (solo el principal
  persiste en disco; los subs son solo memoria, por eso no lo notaban).
- Medido en esta máquina con mensajes realistas (texto + cita + mediaKey):
  **14–39 ms seguidos** por guardado. En la CPU compartida del panel puede
  ser más. Es un congelamiento periódico: 1 de cada ~5 s el bucle se para y
  cualquier `!ping` o respuesta que caiga ahí sale tarde. Eso se siente como
  "un poco lento" aunque el promedio sea bueno.

## El arreglo: serialización incremental
- Cada mensaje enviado se serializa **una vez al guardarse** (mediana
  0,005 ms, repartida en el tiempo) y se guarda el texto ya serializado en
  un `Map` paralelo (`sentJson`).
- `buildPayload()` ahora solo une esos textos (sin recorrer objetos ni
  re-codificar Buffers a base64): el guardado completo con 1500 mensajes
  (serializar + escribir ~1 MB) baja a **4–8 ms** en la misma medición.
- La caché se mantiene en sincronía con el mapa principal: al expulsar el
  mensaje más viejo se borra de los dos; al recargar desde disco se repuebla
  con los textos ya guardados (sin re-serializar). Los mensajes de más de
  64 KB siguen en memoria pero no se persisten, igual que antes; el
  `flush()` síncrono de apagado/reinicio usa el mismo camino rápido.
- Sin cambios de comportamiento: el archivo `esdeath-sent-store.json` tiene
  el mismo formato y los reintentos "Esperando mensaje" funcionan igual.

## Qué se revisó y NO era (auditoría del camino de cada mensaje)
- `db.getSettings()` ya está cacheado en memoria (no lee disco por mensaje).
- `isSocketOwner()` ya estaba memorizado por mensaje (v2.6.28).
- `viewOnceCache.remember()` solo inspecciona; solo descarga fotos
  "ver una vez" de menos de 4 MB.
- El wrapper de `sendMessage` no hace trabajo por envío (la traducción solo
  actúa si el idioma es inglés; el log es un `console.log`).
- Los bloqueos y los códigos premium ya están cacheados o no se leen por
  mensaje. `markOnlineOnConnect` y el keepalive ya estaban en 60 s (v2.6.28).

## Tests
- `tests/main-speed.test.js`: 8 → 12. Nuevos: mensaje gigante en memoria
  pero no persistido; tope y orden del guardado con 52 enviados; round-trip
  con `Uint8Array` intacto; flush tras recargar conserva todo.
- Suite completa verde (`test:ai` + `test:plus`).

## Para desplegar (importante)
Reemplazar archivos, reiniciar por completo y comprobar `!version` = 2.6.31.
Si `!version` dice una versión vieja, el panel sigue con el bot viejo y
ninguna de estas mejoras está activa — avisar qué dice antes de seguir
diagnosticando. Después comparar `!ping` en el principal y en un sub-bot.
