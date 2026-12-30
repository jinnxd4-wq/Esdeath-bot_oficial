# v2.6.44 — El menú aguanta nombre y banner personalizados (2026-11-28)

## Lo que pidió Jinn
Su amiga (la que tiene el bot principal) cambió el nombre del bot a
"Denia" y el banner. Jinn quiere que el menú funcione bien aunque
cambien el nombre y el banner, sin errores.

## Problema 1: el nombre
El saludo de la tarjeta decía **"Soy Esdeath" fijo** aunque el bot se
llamara Denia, así que el menú decía "Denia" en todos lados menos en
el saludo. El pie también decía "Imperio de Esdeath" fijo.
- Fix: la tarjeta ahora recibe el nombre plano (`botNamePlain`) y el
  saludo dice "Soy Denia, la general del hielo." y el pie "Imperio de
  Denia". Si el nombre vuelve a ser Esdeath, queda igual que antes.
- El pie del menú clásico (`!menu todo`) también usa el nombre
  configurado. El resto de "Esdeath" en el menú son descripciones de
  comandos y temática del Imperio, eso no cambia.

## Problema 2: el banner
Si el banner personalizado estaba roto (archivo borrado, URL muerta),
el menú entero caía al texto sin banner: el error del banner
personalizado saltaba directo al `catch` final.
- Fix: el intento del banner personalizado ahora tiene su propio
  `try/catch` (`bannerSent`): si falla, se ignora y se usa el vídeo
  de Esdeath de siempre (y luego Pinterest y menu_banner.jpg, como
  antes). El menú solo cae a texto si TODO falla.

## Tests
- `tests/menu-runtime.test.js`: **36/36** (nuevos escenarios con el
  nombre "Denia" y con banner personalizado roto de vídeo, de imagen
  y local, más banner bueno que sí se usa).
- `tests/menu.test.js`: **89/89** (saludo y pie con el nombre
  configurado; marcador `bannerSent`).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js` (saludo y pie con el nombre), `main.js` (pasa el
nombre plano, pie clásico con el nombre, fallback del banner),
`package.json`, `tests/menu.test.js`, `tests/menu-runtime.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.44**.
- Con el nombre en "Denia": `!menu` dice "Soy Denia" y "Imperio de
  Denia", sin errores.
- Con el banner personalizado roto (o quitado): `!menu` sigue
  llegando con el vídeo de Esdeath, sin mensaje de error.
- Si tu amiga pone un banner bueno: `!menu` lo muestra a él.
