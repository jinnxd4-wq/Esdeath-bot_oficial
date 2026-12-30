# Esdeath v2.6.211 — "Escribiendo…" al responder (2026-12-28)

Acumulativa sobre v2.6.204 (incluye 205 a 210).

- Al recibir un comando, el bot sale "escribiendo…" en ese chat al instante.
  No espera nada: la respuesta y el gacha salen igual de rápido que antes.
- En comandos largos (descargas, IA, !editar) el "escribiendo…" se mantiene mientras trabaja.
- Se quita solo en cuanto el bot responde (las reacciones no lo cortan). Tope de 2 minutos.
- Apagarlo en todo el bot: variable TYPING=off en el panel.
- Archivo nuevo: lib/typing.js.
