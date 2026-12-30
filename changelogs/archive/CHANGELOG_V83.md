# v2.6.83 — !vv: rescata view-once recibidas tras reconexiones

- **Historial tras reconexión**: los mensajes que llegan por sincronización
  de historial (`messaging-history.set`) ahora también se guardan en la
  caché de view-once, en el principal y en los sub-bots. Antes, una foto
  "ver una vez" recibida mientras el bot estaba caído nunca se guardaba y
  `!vv` respondía "El bot no guardó ese mensaje".
- **Rescate por re-subida**: si el mensaje citado llega sin URL ni
  directPath ("No valid media URL or directPath present in message"),
  `!vv` pide a WhatsApp que el dispositivo del remitente re-suba el media
  (`updateMediaMessage`) y descarga desde el nodo fresco.
- Incluye la v2.6.82 (crédito «⚡ Powered by ByteNode Hosting»).
