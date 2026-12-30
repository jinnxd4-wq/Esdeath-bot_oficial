# v2.6.153

- !play: la tarjeta de canción se alinea con la de marca que sí se
  entrega (portada en bytes reducida a ≤320px, sin thumbnailUrl, sin
  renderLargerThumbnail) y se quita jpegThumbnail del audio, campo
  que no existe en audioMessage.
- Verificación de entrega: se espera el acuse de WhatsApp
  (messages.update status>=2); sin acuse en 8 s se reintenta con
  variante alt y luego el MP3 como documento con portada/caption,
  siempre con tarjeta. Logs con destino, id y acuse.
