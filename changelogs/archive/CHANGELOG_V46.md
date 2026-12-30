# v2.6.40 — "Hecho con amor por Jinn" en vez de POWERED BY (2026-11-28)

## Lo que pidió Jinn
"Podemos cambiar ese powered by por otra cosa" — eligió "Hecho con amor
por Jinn".

## El cambio
- La 2ª línea del bloque creador (abajo del banner) pasa de
  `✦ POWERED BY | —Jinn` a `♡ Hecho con amor por Jinn`:
  ```
  ❄️ ᜊ Esdeath ᜊ ⚔️ • AI Assistant
  ♡ Hecho con amor por Jinn
  🔗 https://sdeath.optishield.uk/
  ```
  Igual que el pie del menú clásico ("♡ Hecho con amor por Jinn"). El
  cambio vale para el menú clásico y para la tarjeta `!menu home` (el
  bloque es el mismo en los dos). Nada más cambia.

## Tests
- `tests/menu.test.js`: **62/62**.
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js`, `package.json`, `tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.40**.
- `!menu`: abajo del banner tiene que decir "Hecho con amor por Jinn".
