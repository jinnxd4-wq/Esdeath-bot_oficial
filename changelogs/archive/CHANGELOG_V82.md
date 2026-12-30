# v2.6.82 — Crédito del patrocinio con el nombre completo

ByteNode Hosting pidió el 2026-12-03 (Ticket #28) que el crédito del
menú diga «⚡ Powered by ByteNode Hosting» (ByteNode a secas es también
un compilador JS; el nombre de la empresa es ByteNode Hosting).

- `config.js`: `HOST_CREDIT: "Powered by ByteNode Hosting"`. Sin tocar
  el panel; la variable del panel `HOST_CREDIT=off` sigue ocultándolo
  por servidor y cualquier texto en esa variable sigue ganando.
- El crédito sale igual que antes en los 3 sitios: caja INFO del menú,
  lista de categorías («Ver categorías») y cierre del menú completo.
- Tests actualizados: `tests/hostCredit73.test.js` y
  `tests/unified79.test.js` fijan el texto nuevo.
- Sin cambios de comportamiento: es solo el texto del crédito y el
  número de versión.

Verificación tras desplegar: `!version` = 2.6.82 y `!menu` muestra
«│ ⚡ Powered by ByteNode Hosting» en la caja INFO (captura para el
Ticket #28).
