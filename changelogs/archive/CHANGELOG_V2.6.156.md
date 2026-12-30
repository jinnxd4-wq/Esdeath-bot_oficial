# v2.6.156 — !play: tarjeta clásica primero, acuse paciente

En vivo con la 155: el audio simple llegó (1,2 MB, 1:16) pero sin
tarjeta y con error detrás por falso sin-acuse. Jinn: «antes salía la
tarjeta rápido».

- Primera variante = payload EXACTO de la tarjeta original (v2.6.145):
  thumbnailUrl grande (renderLargerThumbnail), mediaType 1, sourceUrl
  de YouTube, fileName y SIN seconds (el fork calcula duración/waveform
  como antes).
- Escalera corta: tarjeta clásica → tarjeta en bytes con seconds →
  audio simple. Fuera documento y tarjeta-url suelta.
- Acuse paciente: 15 s por variante (antes 6 s).
- Detección de acuse correcta: messages.update (status numérico o
  texto SERVER_ACK/DELIVERY_ACK), message-receipt.update y eco propio
  en messages.upsert; listener adjunto antes de enviar.
- Si el simple se envía y el acuse no se detecta, se da por entregado
  (probado en vivo que llega): nunca error detrás de un audio que llegó.
