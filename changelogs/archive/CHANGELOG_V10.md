# Esdeath Bot — Changelog v10 (la IA ve citados y menciones, y etiqueta mejor)

## Problemas encontrados (con prueba)
- La IA solo leía el mensaje citado si tu respuesta era de tipo texto. Si respondías con una foto, video o
  sticker, o el grupo tenía mensajes temporales, no veía nada.
- No sabía a quién mencionabas con @ (veía solo un número) ni quién era el autor de un citado.
- La herramienta `mention` no entendía "mentioned", y buscar por nombre fallaba con tildes/mayúsculas
  ("maria" no encontraba "María López").
- Al reescribir el prompt (v9) se habían perdido los ejemplos de etiquetado.

## Cambios
- **`lib/msgContext.js` (nuevo):** lee el contextInfo de cualquier tipo de mensaje (incluye mensajes temporales y
  "ver una vez"); describe el citado (texto, imagen, video, gif, audio, nota de voz, sticker, documento,
  ubicación, contacto, encuesta); lista a los mencionados sin contar al bot; traduce ids internos (@lid) a número.
- **Aprende nombres:** `lib/msgStore.js` guarda el nombre (pushName) de quien escribe, en cada mensaje que
  recibe el bot. Así la IA ve "Pedro (+54…)" y puede resolver "etiqueta a Pedro".
- **Contexto de la IA:** ahora incluye "Mensaje citado (tipo): «texto»", "Autor del mensaje citado" y
  "Personas mencionadas con @", con nombre, número y si son admin.
- **`mention` (herramienta):** acepta quoted / mentioned / sender / número / nombre (sin importar tildes o
  mayúsculas); sin objetivos usa al citado o a los mencionados; ignora al propio bot.
- **Prompt:** ejemplos de etiquetado y de "resume/traduce el mensaje citado" (responde con texto), y aviso
  honesto de que la IA no ve el contenido de imágenes/videos/audios citados.

## Archivos
Nuevo: lib/msgContext.js. Modificados: lib/aiAgent.js, lib/aiTools.js, lib/msgStore.js. main.js NO se tocó.

## Límites
- Los nombres se aprenden desde que el bot arranca (en memoria; se pierden al reiniciar) y solo de quien escribe.
- La IA no ve el contenido de medios (foto/audio/video) citados: no tiene visión ni transcripción.
