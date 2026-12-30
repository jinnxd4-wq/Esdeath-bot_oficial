# Esdeath v2.6.69 — Menú por categorías tocable

Petición de Jinn: «hagamos el menú por categorías con los botones». Los
botones rápidos de WhatsApp solo permiten 3 por mensaje, así que el menú
usa el mensaje de lista de WhatsApp, que admite las 21 categorías como
filas tocables.

## Qué cambia

- **`!menu`** manda el banner de siempre (cabecera en el caption) y
  después una **lista tocable** con el botón **«📋 Ver categorías»**:
  - 🎮 *Diversión y juegos*: JUEGOS, POKÉMON, YU-GI-OH, GACHA, ANIME,
    SOCIAL, EXTRAS, MEDIDORES.
  - 💎 *Economía y contenido*: ECONOMÍA, DESCARGAS, PERFILES, STICKERS,
    TEXTO, NSFW, IA.
  - 🛡️ *Grupos y bot*: GRUPOS, UTILIDADES, IMPERIO, GENERAL, OWNER,
    SOCKET, y al final **📋 Menú completo**.
  - Cada fila dice cuántos comandos tiene su categoría (contados del
    menú real).
- **Al tocar una categoría**, el bot responde con esa sección (la misma
  que da `!menu <categoría>`), con su cabecera y el recordatorio para
  volver con `!menu`.
- **Al tocar «Menú completo»**, llega la lista entera en un solo texto,
  como en la 2.6.68.
- Funciona en el bot principal y en los sub-bots.
- **Respaldo automático:** si WhatsApp rechaza la lista en algún
  teléfono, el bot manda el menú completo en texto como la 2.6.68. Nada
  se pierde.
- `!menu cats` y `!menu <categoría>` por texto quedan igual que siempre.

## Cómo probarlo en vivo

1. Despliega la 2.6.69 y confirma con `!version` → 2.6.69.
2. Escribe `!menu`: llega el banner y debajo el botón
   **«📋 Ver categorías»**.
3. Tócalo, elige una categoría (ej. ECONOMÍA) y debe llegar solo esa
   sección.
4. Vuelve a `!menu` y toca **«Menú completo»**: llega la lista entera en
   un solo mensaje.
5. Si en algún teléfono no aparece la lista, el bot manda el texto
   completo solo; cuéntame qué se ve en ese teléfono.

## Tests

- `tests/menuList.test.js` (nuevo): traducción del tap, sección tocada,
  menú completo y rowIds ajenos ignorados — ejecutando el código real.
- `tests/menu-runtime.test.js`: escenarios actualizados (lista tras el
  banner, fallback si la lista es rechazada, nombres largos).
- Suites `test:plus` y `test:ai` en verde.
