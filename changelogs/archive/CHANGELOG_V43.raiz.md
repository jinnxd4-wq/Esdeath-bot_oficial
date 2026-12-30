# v2.6.37 — El nombre del canal bajo "Reenviado" (2026-11-28)

## Lo que pidió Jinn
Mandó la captura del menú de Alya otra vez y dijo: "Nooo así nooo osea
mira abajo de reenviado dice el nombre del canal quiero q se vea así".
En la captura, debajo de "Reenviado" sale en verde el nombre del canal
("Alya Kujou • Channel"). Eso es lo que quería desde el principio — no
una línea de texto con el enlace arriba del menú (eso era la v2.6.36, y
tenía razón al decir que así no).

## El cambio
- El `contextInfo` del menú (`lib/menuHome.js`, `MENU_FORWARDED_CONTEXT`)
  ahora trae `forwardedNewsletterMessageInfo` con el JID y el nombre del
  canal oficial de Esdeath (`0029VbELOpwCsU9Q9J898A0C@newsletter`,
  `❄️ ᜊ Esdeath ᜊ ⚔️`), así WhatsApp muestra el nombre del canal debajo
  de "Reenviado", como en la captura de Alya.
- La variante es la MÍNIMA, distinta a la que rompió la entrega una vez:
  - `forwardingScore: 1` (antes 9999).
  - SIN `serverMessageId` (antes 1 — un id falso del canal).
  - SIN `externalAdReply` (la captura de Alya no muestra tarjeta de link).
  - SOLO en los 9 envíos del menú, nunca global.
- Se quitó la línea de texto con el canal arriba del menú (v2.6.36): el
  menú clásico vuelve a empezar con la caja de Esdeath, como estaba. El
  enlace del canal sigue en el panel INFO (como el WEB de Alya).

## El riesgo, con honestidad
Esta es la metadata que una vez dejó mudo al bot cuando se aplicó a
TODOS los mensajes. Ahora va solo en el menú y sin los dos campos
sospechosos (score 9999 y serverMessageId falso), y el bot de Alya hace
lo mismo y le funciona. Aun así, si al desplegar el `!menu` NO llega,
hay que quitarlo al momento y volver al reenviado plano de v2.6.35.

## Tests
- `tests/menu.test.js`: **52/52** (el contexto trae el JID y el nombre
  del canal; score 1; sin serverMessageId ni externalAdReply; el JID
  coincide con `NIGHTDRIVE_NEWSLETTER_JID` de main.js; el menú ya no
  empieza con línea de texto del canal).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js`, `main.js` (caso `menu`), `package.json`,
`tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.37**.
- `!menu` LO PRIMERO: tiene que llegar y verse "Reenviado" con
  `❄️ ᜊ Esdeath ᜊ ⚔️` debajo. Si NO llega, avísame enseguida y lo quito.
