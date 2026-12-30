# v2.6.38 — Creador + web abajo del banner (2026-11-28)

## Lo que pidió Jinn
"Abajo del banner dice el nombre del creador y la web quiero q se vea
así la web es esta https://sdeath.optishield.uk/". En la captura de Alya,
abajo del banner dice:
```
Alya Kujou • AI Assistant
POWERED BY | —Ander
🔗 web.alya-team.xyz
```

## El cambio
- Nuevo `buildCreatorBlock()` en `lib/menuHome.js` (una sola fuente para
  los dos menús):
  ```
  ❄️ ᜊ Esdeath ᜊ ⚔️ • AI Assistant
  ✦ POWERED BY | —Jinn
  🔗 https://sdeath.optishield.uk/
  ```
- El bloque va **arriba del todo del caption** — es decir, justo abajo
  del banner/vídeo — tanto en el menú clásico (`!menu`) como en la
  tarjeta compacta (`!menu home`).
- La web también quedó como fila nueva en el panel INFO de los dos
  menús (`│ 🌐 Web › https://sdeath.optishield.uk/`), como el WEB del
  INFO de Alya. El resto del menú no cambia: misma lista completa,
  mismo orden, mismas secciones.
- La URL es una constante (`ESDEATH_WEB_URL` en `lib/menuHome.js`).

## Tests
- `tests/menu.test.js`: **62/62** (el bloque trae bot + AI Assistant,
  POWERED BY Jinn y la web exacta que dio Jinn; va arriba del todo en la
  tarjeta home y en el menú clásico; el INFO tiene la fila Web).
- Suite completa en verde: `test:ai` y `test:plus`.

## Archivos tocados
`lib/menuHome.js`, `main.js` (caso `menu`), `package.json`,
`tests/menu.test.js`.

## Qué probar tras desplegar
- `!version` debe decir **2.6.38**.
- `!menu`: abajo del banner tiene que verse el bloque con Esdeath,
  POWERED BY Jinn y la web; y el nombre del canal bajo "Reenviado".
