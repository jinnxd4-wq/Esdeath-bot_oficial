# Fix: !setprimary inestable + bot principal lento / sin responder

## Bot principal ignoraba mensajes
- `messages.upsert` del socket principal pasaba el lote completo a
  `handleMessages`, pero `handleMessagesInner` solo procesa `messages[0]`.
  Cuando Baileys agrupaba varios mensajes (carga o reconexión), el resto se
  perdía. Los sub-bots no tenían el problema (su motor entrega 1 a 1).
  Ahora cada mensaje del lote se procesa por separado.

## Lentitud en grupos
- `resolveSenderCandidates()` (usado por `isSocketOwner()`) llamaba
  `sock.groupMetadata()` SIN caché en cada verificación de grupo → varias
  consultas a WhatsApp por mensaje, rate-overlimit y timeouts. Ahora usa
  `getGroupMetadataCached()` (30 s).

## !setprimary
- Sin primario, todos los bots ejecutaban el comando a la vez: mensajes
  duplicados y cada uno guardaba el primario en formato distinto (número o
  @lid); ganaba el último. Ahora solo un socket lo ejecuta (`claimPrimaryCmd`).
- Al resolver un @lid se usaba `participants[].id`, que en grupos con
  privacidad de número es el propio @lid. Ahora se prefiere
  `phoneNumber`/`jid`, y si no, `lidMapping.getPNForLID`.
- Se guardan todas las identidades del primario (`primaryBotIds`: número +
  @lid) y el filtro las compara también contra la metadata del grupo en
  caché, así funciona aunque `sock.user.lid` aún no esté poblado.
- Aviso si el número elegido no es un bot conectado.
- Compatible con lo ya guardado (`primaryBot` sigue funcionando).
