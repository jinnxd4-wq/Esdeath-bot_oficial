# v2.6.35 — El menú se queda como estaba (2026-11-28)

## Lo que pidió Jinn
Al ver la vista previa de la tarjeta "home" de v2.6.34 dijo: "Solo quiero
mejorar el diseño y q esté más organizado no cambiarlo quiero dejarlo como
estaba". Tenía razón: la tarjeta compacta escondía la lista completa, y
eso era cambiar el menú, no mejorarlo.

## El cambio
- **`!menu` vuelve a ser la lista completa clásica, exactamente como
  estaba**: mismo texto, mismo orden, mismas 21 secciones, todos los
  comandos. No se tocó ni una línea del menú completo.
- **Lo que SÍ queda de v2.6.34** (eso era lo que pidió al principio):
  - El mensaje dice **"Reenviado"** (marca plana `isForwarded` +
    `forwardingScore: 1`, sin metadata de canal, solo en el menú).
  - El menú **cita el comando** del usuario (`quoted: msg`) en todos sus
    envíos, como el de Alya.
- La tarjeta compacta no se borró: quedó como opción en **`!menu home`**
  (también `!menu inicio`). `!menu todo` / `all` / `completo` / `lista`
  siguen mandando la lista completa, igual que `!menu` a secas.
- La pista al final del menú clásico ahora dice `!menu home` · tarjeta
  compacta (antes decía `!menu` · tarjeta principal).

## Tests
- `tests/menu.test.js` actualizado: **43/43** (la tarjeta home sigue
  probada; el cableado ahora comprueba que el menú por defecto es el
  clásico y que `!menu home` manda la tarjeta).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`main.js` (caso `menu`), `package.json`, `tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.35**.
- `!menu`: la lista completa de siempre, como "Reenviado" y citando tu
  `!menu`.
- `!menu home`: la tarjeta compacta (por si la quieres algún día).
- Si el menú NO llega, dímelo: quito el reenviado.
