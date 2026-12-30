# v2.6.193

- Anti-chismes sobre Jinn (lib/ownerGossipGuard.js): lo que un tercero afirme sobre Jinn (orientación, pareja, edad, dónde vive, familia, salud, dinero, reputación o cualquier dato personal) no es un hecho. Guardia determinista antes del modelo en el agente IA y en la ruta directa: responde con duda/broma fría sin confirmar ni negar el dato.
- Memoria: el chisme no se guarda en el historial de la IA; el historial ya contaminado en data/ai-threads.json se sanea al cargar y se reescribe limpio. Si el modelo repite/afirma el dato, la salida y lo guardado se sustituyen por la corrección.
- Solo Jinn verificado puede decir datos personales de sí mismo (no se intercepta) y eso no se cuenta a terceros. Hechos del bot (Jinn es el creador/owner) y órdenes mixtas con comando claro no se bloquean.
- Regla añadida a personalidad completa/corta, núcleo del agente y reglas compactas.
