# v2.6.192

- Anti-replay: al reconectar ya no responde todos los comandos viejos. Veredicto único (lib/messageGuard.js replayVerdict) en principal, sub-bots e IA: append/historial no ejecuta, sin timestamp no ejecuta, edición (también envuelta) no re-ejecuta, viejo >45 s no ejecuta y cola de reconexión (enviado antes de conectar, marca __openAt con 15 s de gracia) no ejecuta.
- Colas: append nunca se encola en sub-bots; TTL de cola pendiente 45 s; lote principal/sub-bots máx. 4 en paralelo y lo que espera >45 s en cola se descarta.
- IA sin «Pensando…» colgado: una sola IA en curso por chat+usuario entre todos los bots, semáforo global de 6 agentes con aviso de saturación, presupuestos por proveedor (Alyacore 40 s total/15 s por endpoint, FreeLLMAPI 25 s, Pollinations 12 s), techo total 75 s y envíos de editar/borrar/responder con tope de 10 s.
- Pruebas: replay192 24/24 (reconexión, append, ediciones, multi-bot, edición/agente colgados, saturación) + ai-chain 13/13 + examen186 70/70 + examen187 26/26 + intent190 52/52 + community189/191 + hotreload188 14/14.
