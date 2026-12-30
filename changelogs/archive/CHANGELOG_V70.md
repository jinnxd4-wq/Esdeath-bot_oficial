# Esdeath v2.6.70

## Arreglo 1 · `!vv` ya guarda las view-once

El síntoma era "El bot no guardó ese mensaje…" aunque la foto acabara de
llegar. Causas corregidas:

- Un stub de Baileys sin `msg.message` (solo `key.isViewOnce`) consumía
  el claim pasivo y la entrega buena posterior se saltaba: `remember`
  nunca guardaba. Ahora el claim solo se consume con contenido.
- El principal descartaba los upserts `append` enteros; ahora en
  `append` solo se guardan las view-once (sin ejecutar comandos).
- En sub-bots, el filtro de timestamp y la cola de pendientes
  descartaban mensajes antes de guardar su view-once; ahora se guarda
  antes de descartar.
- `messages.update` alimenta la caché si un update trae media view-once.
- La caché desenvuelve `deviceSentMessage` y `editedMessage`, y acepta
  `key.isViewOnce` como señal de view-once.
- `!vv` consulta la caché y el msgStore antes de la puerta
  wrapper/flag: un citado "pelado" ya no rechaza si el media está
  guardado; también acepta `stanzaId` sin `quotedMessage`.
- `!vv` prueba el nodo cacheado desenvuelto y
  `downloadContentFromMessage`, e incluye el último error real en el
  mensaje de fallo.
- Pre-descarga ansiosa también para vídeo/audio ≤ 16 MB (fotos ≤ 4 MB
  como antes), con un reintento y log si falla. Topes intactos:
  200 ítems / 100 MB / TTL 2 h.

## Arreglo 2 · Notas de vídeo (PTV) visibles + `!tovideo`

- `ptvMessage` ahora cuenta como vídeo en la detección directa y
  citada: `!sticker`, `!tourl`, `!say`, `!smusic`, `!pvt`, `!setbanner`
  y `!setvideogif` ven las notas de vídeo. La descarga usa el
  contenedor PTV con fallback a `videoMessage`.
- Nuevo comando `!tovideo` (alias `!ptv2video`, `!nota`): convierte una
  nota de vídeo circular en vídeo normal. Si el citado ya es un vídeo
  normal, avisa y no lo reenvía.
- El contexto de la IA (`describeQuoted`) describe una nota de vídeo
  como vídeo, y los álbumes incluyen PTV como vídeo.

Sin cambios de comportamiento fuera de estos dos arreglos.
