# v2.6.151 — !play nunca mudo tras la reacción

- Causa probable del silencio >5 min (2026-12-18): `sock.sendMessage`
  sin timeout y el aviso de error esperando la reacción ❌ antes de
  responder; un envío colgado en Baileys tapaba audio y error.
- Timeouts duros: envío audio 60 s, descarga del buffer 45 s,
  etiquetado 15 s, reacción 10 s (sin bloquear), aviso de error 20 s,
  link fresco 30 s. Tope total sigue en 90 s.
- Logs `[play] paso=...` en inicio, búsqueda, candidato, descarga,
  etiquetado, envío y error para ver en consola dónde se queda.
- Si el envío vence por timeout no se reintenta por URL ni con otro
  candidato (pudo llegar tarde: sin duplicados).
