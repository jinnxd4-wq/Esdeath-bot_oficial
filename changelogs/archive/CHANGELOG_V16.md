# V16 — Arreglos: Akinator y MediaFire

## Akinator
- `games.js`: el parche de undici (`patchUndiciForAkinator`) ya solo se activa con undici >= 7.
  Con undici 6 no toca nada.
- En métodos de instancia se elimina `opts.dispatcher` (undici 7 lo rechaza con
  "opts.dispatcher is not supported by instance methods").
- Recomendado igualmente: borrar `node_modules` y `package-lock.json`, `npm install` y comprobar `npm ls undici` (6.21.0).

## MediaFire
- `lib/getBuffer.js`: nueva `downloadToFile()` (streaming a disco, sin usar RAM; límite de tamaño,
  timeout por inactividad y borrado del archivo parcial si falla).
- `plugins/mediafire.js`: ya no carga el archivo entero en memoria ni le pasa la URL a Baileys
  (error "Failed to fetch stream from…"). Descarga a un temporal, lo envía por stream y lo borra.
- Si el archivo supera el límite (`MF_MAX_MB`, por defecto 500) o la descarga falla, el bot responde
  con el enlace directo en vez de un error técnico.
