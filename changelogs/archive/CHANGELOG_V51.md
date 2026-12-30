# v2.6.45 — El nombre del canal sale debajo de "Reenviado" (2026-11-28)

## Lo que pidió Jinn
"Y pq arriba de reenviado no sale el canal como en la foto xd" —
en la captura de Alya, debajo de "Reenviado" sale el nombre del canal
en verde; en el menú de Esdeath salía solo "Reenviado".

## Causa
El nombre SÍ se estaba mandando (`newsletterName` en el contexto),
pero WhatsApp no lo muestra si falta el número del mensaje original
dentro del canal (`serverMessageId`). Lo habíamos quitado a propósito
en la v2.6.37 porque un id falso era uno de los sospechosos de la vez
que el bot dejó de entregar mensajes (pero eso fue aplicándolo a TODOS
los mensajes, con score 9999 y externalAdReply).

## Fix
- `lib/menuHome.js`: el contexto del menú ahora lleva
  `serverMessageId: 1` (el primer mensaje del canal, un id plausible).
  Sigue siendo SOLO en el menú, score 1, sin externalAdReply.
- Jinn aprobó probarlo. Si el menú deja de llegar, se quita el id y
  se vuelve al reenviado plano de antes.

## Tests
- `tests/menu.test.js`: **95/95** (el id está en el contexto, el JID
  y el nombre no cambiaron, sigue sin externalAdReply).
- `tests/menu-runtime.test.js`: **OK** (la tarjeta que se envía de
  verdad lleva JID + nombre + id del mensaje del canal).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js`, `package.json`, `tests/menu.test.js`,
`tests/menu-runtime.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.45**.
- `!menu`: debajo de "Reenviado" debe salir
  `❄️ ᜊ Esdeath ᜊ ⚔️ • Channel ◇` en verde, como en la foto de Alya.
- Si el menú NO llega: avísame al momento, se quita el id (el resto
  del menú no cambió, y lo de la v2.6.44 — nombre Denia y banner —
  sigue igual).
