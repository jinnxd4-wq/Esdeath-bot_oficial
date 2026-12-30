# v2.6.161 — IA avanzada y sin errores

- SEGURIDAD: un impostor que decía ser Jinn ya no pasa los guards de owner
  de la IA (crear/borrar comandos, cambiar owners, deshacer): solo isOwner===true.
- Conocimiento actualizado: play tarjeta 2 mensajes + ID3, mp4 Altare yt-dlp,
  pay citando, !menunsfw, !gacha/!economia/!nsfw on|off, anime solo información.
- Sinónimos nuevos en catálogo (biblia, desactivar, sinopsis...).
- !ia nunca silencio (agente vacío avisa) y sin error crudo al usuario.
- Proveedores: respuestas de error/rate-limit/«soy ChatGPT» se descartan y
  sigue la cadena Alyacore/FreeLLMAPI.
- Memoria: 12 pares por usuario/chat, 200 hilos persistentes.
- Instrucciones: no inventar comandos/saldos, no revelar claves, toggles solo
  con orden expresa de admin/owner, anime nunca episodios.
