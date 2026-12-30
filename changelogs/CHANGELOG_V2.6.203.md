# Esdeath v2.6.203 — Revisión profunda y correcciones

Revisión archivo por archivo: plugins, lib, config, seguridad y detalles
pequeños. Baileys se mantiene en `@itsliaaa/baileys@0.5.6` (pedido).

## Bugs corregidos

- **`plugins/nsfwExtras.js` no se cargaba.** Usaba `commands`/`handler` en
  lugar del formato estándar `name`/`run` que exige `loadPlugins()`.
  Ahora `!hentai`, `!trap`, `!ecchi` y `!nekohentai` sí se registran.
- **`plugins/reloadplugins.js`**: `reply()` recibía un string en lugar de
  `{ text }`; unificado al formato del resto del bot.

## Mejoras de plugins

- **`version`**: muestra días de uptime, RSS y Node; build tag actualizado.
- **`calc`**: límite de longitud (120), defensa ante expresiones abusivas,
  mejor formato del resultado.
- **`clima`**: validación de longitud, headers y manejo de error más claro.
- **`confesar`**: poda del Map de cooldowns (máx. 2000) para no crecer sin
  límite en grupos grandes.
- **`currency`**: tope de cantidad, `description`, react protegido.
- **`del`**, **`aireset`**, **`comunidad`**, **`custom_puto`**, **`nuevos`**:
  formato, textos y robustez alineados con el resto.

## Config / seguridad

- Claves **Rule34 / Gelbooru** movidas a `settings.apis` con override por
  `R34_API_KEY`, `R34_USER_ID`, `GEL_API_KEY`, `GEL_USER_ID` (env).
- `.env.example` documenta esas variables.
- Session secret ya no viaja en el zip (v2.6.202); se genera al arrancar.

## Mantenimiento (desde 2.6.202)

- Carpeta `bot/` duplicada eliminada.
- Changelogs antiguos en `changelogs/archive/`.
- Rebrand completo Nightdrive → Esdeath.
- `package.json`: `main` → `index.js`, `engines` → `node >= 18`.

## Qué no se cambió

- Fork de Baileys (intencional).
- Claves de respaldo en código (diseño actual; panel/env mandan).
- Lógica de economía, gacha e IA de producción (solo se tocó lo listado).

## Notas

Tras desplegar: `npm install && npm start`.  
`!version` debe mostrar **2.6.203**.
