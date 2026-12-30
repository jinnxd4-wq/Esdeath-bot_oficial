# v2.6.19 — WhatsApp Web ya no queda mudo (filtro 3EB0)

## El problema
A Carlos, dueño de un sub-bot, no le funcionaba **ningún** comando en el
grupo, mientras a todos los demás sí. El bot no respondía nada, en silencio.

Causa: el filtro anti-loop de `handleMessagesInner()` (`main.js`) descartaba
todos los mensajes cuyo ID empezara por `3EB0`. Pero **WhatsApp Web y
WhatsApp Desktop generan justo esos IDs para mensajes reales de usuarios**.
Si el dueño del sub-bot (o cualquier usuario) escribe desde la Web, el bot
tiraba sus mensajes a la basura sin procesar ni un comando. El propio
comentario del código ya lo advertía ("WhatsApp Web/Desktop usa ids
'3EB0…'"), pero el filtro los descartaba igual.

## El arreglo
- **Nuevo `lib/messageFilters.js`**: `isLoopMessageId(id)` — devuelve `true`
  solo para IDs generados por Baileys/otros bots: `BAE5…` de 16 caracteres y
  `B24E…` de 20. Los `3EB0…` ya **no** se descartan.
- **`main.js`**: el filtro anti-loop ahora usa `isLoopMessageId()`. La
  protección contra loops sigue intacta por tres vías: los mensajes del
  propio bot se filtran por `_nightdriveSentIds` (fromMe), los de otros bots
  Baileys caen por `BAE5`/`B24E`, y el mensaje sintético del agente IA sigue
  exento con `__esdeathAgentExec`.

## Tests
- Nuevo `tests/message-filters.test.js`: **17/17**. Cubre que los IDs
  `3EB0…` (Web/Desktop, varias longitudes) ya no se descartan, que `BAE5`
  de 16 y `B24E` de 20 se siguen descartando, que el mismo prefijo con otra
  longitud no se descarta, que los IDs normales de celular no se descartan,
  y una guardia de regresión: `main.js` ya no contiene el filtro `3EB0`.
- Suite completa sin regresiones: `test:ai` (13/13, 17/17, 30/30, 54/54) y
  `test:plus` (37/37, 7/7, 9 ok).

## Para Jinn
Actualizar el zip en el hosting y reiniciar. Después, que Carlos pruebe
`!menu` desde WhatsApp Web: ahora el bot le responde igual que a todos.
(Siguen pendientes las 5 variables del panel + las 2 rotaciones de claves
de la v2.6.16.)
