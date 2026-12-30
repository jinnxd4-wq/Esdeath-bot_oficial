# Esdeath v2.6.76

## Arreglo: la lista de categorías del menú vuelve a verse (botón nativo)

En vivo en ByteNode (2026-12-02) la lista de categorías de `!menu` no
apareció: la 2.6.72 la mandaba como `listMessage` clásico vía
proto + `relayMessage`, WhatsApp no lo mostró y, como el relay no
lanza error, el menú decía "Toca Ver categorías" sin botón. El
crédito "Powered by ByteNode", que iba en el texto de esa lista,
tampoco se veía.

- `sendListMessage` ahora arma un `interactiveMessage` con botón
  nativo `single_select` (el formato que el fork generaba y que
  WhatsApp sí muestra), con el nodo `biz/interactive` en el relay.
- `menuTapToCommand` lee el tap de ese botón
  (`interactiveResponseMessage` → `paramsJson.id`); las respuestas
  clásicas de lista siguen funcionando.
- El crédito de hosting (`HOST_CREDIT`) también va en la caja INFO
  de la cabecera del menú, visible de inmediato y en la captura
  para el patrocinador. Sin `HOST_CREDIT` el menú queda como siempre.
- El respaldo no cambia: si el envío de la lista lanza error, se
  manda el menú completo en texto; `!menu cats` y
  `!menu <categoría>` siguen igual.

Tests: `tests/menuList76.test.js` (nuevo) y
`tests/menu-runtime.test.js` (crédito en la caja INFO).
