# Esdeath v2.6.213 — Web sin zoom

- La web ya no se agranda ni se achica con los dedos (pellizco) ni con doble toque, para que se sienta como una app.
  - Viewport con `maximum-scale=1, user-scalable=no` en todas las páginas (y en /panel).
  - `touch-action: manipulation` en la página.
  - Bloqueo extra en `app.js` para Safari de iPhone, que ignora el viewport.
- Los campos de texto siguen en 16px, así el teléfono tampoco hace zoom al escribir.
- Se fuerza recargar el CSS/JS nuevo (`?v=213`).
- Acumulativa sobre v2.6.204 (incluye todo hasta v2.6.212).
