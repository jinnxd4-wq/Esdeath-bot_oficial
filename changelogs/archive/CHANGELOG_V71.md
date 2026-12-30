# Esdeath v2.6.71 — `!voz` ya no devuelve HTTP 400

## El fallo

`!voz` (y `!speak`/`!say`/`!decir`) trataba cualquier palabra de dos
letras como código de idioma: `!voz ok gracias` pedía `tl=ok` a
Google Translate TTS y Google respondía HTTP 400. El log de
producción del 2026-12-02 acumuló 6 errores `[voz:] HTTP 400`.

## El arreglo

- **Lista blanca de idiomas** (`lib/tts.js`): el primer argumento
  solo se trata como idioma si es un código válido de Google TTS
  (es, en, en-us, pt-br, ja, zh-cn…) o un alias inequívoco
  (eng→en, jap→ja, esp→es…). En cualquier otro caso, todo el texto
  se lee en español: `!voz ok gracias` ahora lee "ok gracias".
- **Reintento en español**: si Google devuelve 400 con un idioma
  válido distinto de español, se reintenta una vez con `tl=es` en
  vez de fallar.
- **Errores con diagnóstico**: el error HTTP lleva en el log un
  fragmento corto y saneado del cuerpo de la respuesta
  (`err.detail`); el mensaje al usuario sigue siendo breve
  ("HTTP 400"), sin HTML crudo.
- El parseo vive en `parseVozArgs` (`lib/tts.js`) y lo usan tanto el
  caso `voz`/`habla`/`saytts` de main.js como el plugin
  `speak`/`say`/`decir`.

Nota: palabras que sí son código válido ("el" griego, "de" alemán,
"no" noruego…) se siguen tratando como idioma, igual que antes; es
la ambigüedad propia de la sintaxis `!voz [lang] texto`.

## Tests

- Nuevo `tests/tts71.test.js` (20 casos): parseo de idioma
  (incluido el caso "ok gracias"), alias, reintento tras 400,
  error saneado y cableado en main.js/plugins/voz.js.
- Suites `test:plus` y `test:ai` en verde.
