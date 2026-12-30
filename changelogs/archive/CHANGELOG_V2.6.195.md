# v2.6.195

- Spam de «Pensando…» (roleplay rápido): un solo placeholder por
  chat+usuario con coalescencia — si el usuario sigue escribiendo
  mientras la IA responde, se guarda solo su último mensaje y se
  procesa al terminar si aún es fresco. Nunca dos «Pensando…» vivos
  del mismo usuario.
- El «Pensando…» solo se manda al obtener hueco de IA (antes salía
  también para quien esperaba en cola y quedaba colgado). Tope de
  2 agentes por chat, cola de 15 s y un solo aviso de saturación
  por chat y minuto.
- Edición del placeholder con clave completa (fromMe + remoteJid):
  antes podía fallar en silencio y el «Pensando…» quedaba fijo.
- Dedup por id de mensaje dentro de la IA e identidad estable
  lid/número: multi-bot no duplica respuesta.
- Anti-replay más estricto (responde mensajes viejos): viejo >30 s
  no se ejecuta, gracia de reconexión 15 s → 2 s, colas de lote
  45 s → 30 s, sin timestamp o type append tampoco en la IA, y el
  techo total de la IA incluye la espera en cola.
- IA de texto igual que la 194: FreeLLMAPI principal → Alyacore
  respaldo → Pollinations.
