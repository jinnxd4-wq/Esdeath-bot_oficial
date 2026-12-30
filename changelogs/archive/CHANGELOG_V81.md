# v2.6.81 — FreeLLMAPI local: primera vía de IA con respaldo Alyacore

- Nuevo `lib/freellmapi.js`: supervisor del proxy local FreeLLMAPI
  (carpeta `freellmapi/` junto al bot, paquete aparte). Lo arranca como
  proceso hijo en 127.0.0.1:3001 (nunca expuesto a internet), lo
  reinicia si cae y vigila su salud con ping cada 30 s.
- `lib/aiProvider.js`: la IA de texto prueba primero FreeLLMAPI
  (API OpenAI local, modelo `auto`) con el sistema y el historial
  completos por POST, sin el recorte a ~7 KB que impone el GET de
  Alyacore. Si FreeLLMAPI no está instalado, no responde o acumula
  2 fallos (pausa 3 min), cae a la cadena Alyacore + ES-DEATH.API
  de siempre, sin que el usuario note nada.
- Nuevo comando `!freellm` / `!freellmapi` (solo owner): estado del
  proxy, modelos disponibles, reinicios y último error.
- `settings.ai.freellm`: configuración (enabled, baseUrl, apiKey,
  model, timeoutMs). La clave unificada se lee de
  `freellmapi/unified-key.txt` si no se pone en settings/env.
- Sin carpeta `freellmapi/` el bot se comporta exactamente como en
  la 2.6.80. Para apagarlo: `FREELLMAPI_ENABLED=off`.
- FreeLLMAPI consume ~140 MB de RAM: recomendado en ByteNode (4 GB);
  en servidores de 1 GB funciona con vigilancia de RAM.
- Tests: `freellm81` 4/4 (supervisor, chat sin recorte, respaldo y
  pausa, desactivado sin carpeta). test:plus y test:ai verdes.
