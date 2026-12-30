# Esdeath v2.6.200 — Minuto fácil en !smusic

Jinn: «también eso de poner el minuto exacto de la canción para los
stickers es bien difícil hazlo más fácil».

## Cómo queda

Respondiendo a un sticker/foto/GIF/vídeo:

- `!smusic despacito` — sin minuto: el bot busca la canción y ofrece
  opciones numeradas (inicio, 0:30, 1:00, mitad y coro según la duración
  real). El usuario responde solo el número (también vale «coro» o un
  minuto suelto). Espera de 90 s por usuario/chat, una sola vez entre
  principal y sub-bots (dedup + anti-replay).
- `!smusic despacito coro` — salta a la parte de mayor energía detectada
  (RMS en ventanas de 10 s sobre PCM mono 8 kHz) y dice desde qué minuto.
- `!smusic despacito 1:20` — desde ese minuto. También acepta `1.20`,
  `80s`, `minuto 1:20`, `desde el 1:20` y `al 1:20`.
- Duración por defecto 10 s, sin pedirla. Otro largo: `5s` al final
  (`!smusic despacito coro 5s`), máximo 60 s como antes.
- Sin separadores «||»: todo con espacios normales. Si alguien los escribe
  por costumbre, se aceptan y se limpian, pero la ayuda nunca los pide.
- Vídeo citado sin canción: su propio audio, como antes.
- Enfriamiento de 20 s y cola ffmpeg existentes, sin cambios.

## Archivos

- Nuevo `lib/smusicTime.js` (parser, opciones, detección de coro, espera).
- `main.js`: flujo de opciones + respuesta numerada pasiva, ayuda y menú.
- `lib/botKnowledge.js`: catálogo IA actualizado.
- `tests/smusic200.test.js`.

Acumulativa desde la 193 (incluye 194–200). Sin tocar `data/` ni sesiones.
