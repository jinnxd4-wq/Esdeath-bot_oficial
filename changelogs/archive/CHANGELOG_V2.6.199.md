# v2.6.199 · Aviso FreeLLMAPI sin spam + modelos alternativos

Captura de Jinn (2026-12-23): tres avisos iguales «Sin saldo/cuota en
FreeLLMAPI… Te aviso una sola vez por este episodio» en 13 minutos.

Causa raíz: `recordSuccess()` cerraba el episodio con un solo éxito —y el
sondeo `/models` de `!freellm` también lo llamaba, sin gastar cuota de
chat—, así que el siguiente 429 abría «otro episodio» y reavisaba. El
estado además se cacheaba en memoria sin releer disco.

Arreglo en `lib/freellmapi.js`:
- Estado releído de `data/freellm-balance-alert.json` en cada decisión y
  escrito atómicamente (tmp+rename): principal, sub-bots y reinicios
  comparten el mismo episodio.
- Reclamo persistente antes de enviar; si el envío falla se libera.
- Episodio solo se cierra con recuperación sostenida: 3 respuestas de
  chat seguidas y ≥10 min desde el aviso. Éxito suelto entre 429 o
  sondeo `/models` no rearma el aviso.
- Si sigue caído, reaviso como mucho una vez cada 6 h.
- Cadena IA: un 429 de la ruta `auto` ya no corta FreeLLMAPI; prueba los
  modelos siguientes dentro del mismo presupuesto (techo total 75 s y
  orden FreeLLMAPI → Alyacore → Pollinations intactos). Aviso solo si
  todos los modelos fallan por cuota.

Tests: `tests/freellm199.test.js` (episodio, persistencia, recuperación,
6 h, modelo alternativo, /models). Sin tocar claves ni panel FreeLLMAPI.

Prueba viva: `!version` 2.6.199; con FreeLLMAPI en 429, un solo aviso por
privado aunque la IA se use varias veces y aunque se reinicie el bot.
