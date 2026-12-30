# v2.6.36 — El canal arriba del todo (2026-11-28)

## Lo que pidió Jinn
"Pero también q diga el canal arriba": que el menú diga el canal en la
parte de arriba.

## El cambio
- La **primera línea del menú clásico** ahora es el enlace del canal:
  ```
  📡 Canal › https://whatsapp.com/channel/0029VbELOpwCsU9Q9J898A0C

  ╭━━━ ⌈ ❄️ Esdeath ⌋ ━━━╮
  ...
  ```
  (Si el sub-bot tiene su propio canal configurado con `!setchannel`,
  sale ese en vez del de Esdeath.)
- El enlace **sigue también en el panel INFO** (`│ 📡 Canal › ...`),
  como el WEB del menú de Alya. El resto del menú no cambia: misma lista
  completa, mismo orden, mismas secciones.
- Limpieza pequeña: el enlace del canal ahora se calcula una sola vez
  (`menuChannelLink`) y se usa en el menú clásico, en el panel INFO y en
  la tarjeta `!menu home`.

## Lo que NO se hizo (y por qué)
Que WhatsApp ponga la etiqueta "Reenviado desde [canal]" ENCIMA de la
burbuja del mensaje sería con la metadata de canal
(`forwardedNewsletterMessageInfo`), que es justo la que ya rompió la
entrega de mensajes una vez. Por eso el canal va escrito en el texto del
menú, bien arriba, y no en esa metadata. Si Jinn quiere que se pruebe
igual solo en el menú, se puede intentar, con el riesgo de que el menú
deje de llegar.

## Tests
- `tests/menu.test.js`: **47/47** (2 comprobaciones nuevas: el canal es
  la primera línea del menú clásico, antes de la caja; y sigue en el
  panel INFO).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`main.js` (caso `menu`), `package.json`, `tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.36**.
- `!menu`: la lista completa de siempre, como "Reenviado", con el enlace
  del canal en la primera línea.
