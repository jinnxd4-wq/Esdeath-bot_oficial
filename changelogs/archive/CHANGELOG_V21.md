# V21 — Estados solo para Jinn + web con conocimiento total (v2.6.15)

## 🔒 Estados solo para Jinn (owner principal)

Antes cualquiera podía publicar estados con `!gstatus`, y `!statusview`
no tenía ningún permiso. `!setstatus` lo podía usar cualquier owner del
socket (incluido el dueño de un sub-bot).

Ahora los tres comandos solo los puede usar Jinn, el owner principal
(`settings.bot.ownerNumber`), en el bot principal y en cualquier sub-bot.
Ni owners extra (`lib/owners.js`), ni owner del socket (`!setowner`),
ni el propio número del sub-bot pueden usarlos.

- `main.js` — nuevo helper `requirePrimaryOwner()` (junto a
  `requireSocketOwner()`), con `isPrimaryOwner()` (mismo criterio que
  `!premiumcode` / `!prem`, con @lid / participantPn / participantAlt).
  Quien no es Jinn recibe: "🚫 Solo el *owner principal* (Jinn) puede
  usar este comando."
  - `!gstatus` / `!estadowa`: SIN permiso antes → ahora `requirePrimaryOwner()`
    al inicio del case, antes de descargar media o publicar.
  - `!statusview`: SIN permiso antes → ahora `requirePrimaryOwner()` al
    inicio del case.
  - `!setstatus`: antes `requireSocketOwner()` → ahora `requirePrimaryOwner()`.
- El permiso se aplica también cuando la IA ejecuta el comando
  (`!ia` → `run_command` pasa por el mismo `switch` de `main.js`), así
  que nadie puede saltárselo pidiéndoselo a Esdeath.
- Menú (`!menu`), `README.md` y `lib/botKnowledge.js` ya dicen
  "Solo Jinn (owner principal)" en los tres comandos.

## 🌐 Web con conocimiento absoluto del bot

`web/lib/commandsCatalog.js` antes solo parseaba el menú de `main.js` y
escondía OWNER y NSFW. La web no conocía los comandos que solo viven en
el `switch`, en `plugins/*.js` o en reacciones, ni sabía quién podía
usarlos.

Ahora la fuente de verdad es `lib/cmdCatalog.js` (el mismo catálogo que
usa la IA): menú + cada `case` + plugins + reacciones + runtime.

- `/comandos` y `/comandos.json` muestran TODO el bot (antes ~357 en el
  menú; el catálogo completo tiene 1450 entradas). Los que no están en
  ninguna categoría del menú van a "🔌 Plugins" y "✨ Otros comandos".
- Solo se sigue ocultando NSFW en la página pública. OWNER ya se muestra,
  con la insignia "Solo Jinn" — mostrar el nombre no ejecuta nada; el
  permiso real lo aplica `main.js`.
- Cada comando lleva `owner`, `admin`, `premium`, `group` y `source`.
  `/comandos.json` además devuelve `catalogTotal`, `ownerOnly` y `source`
  (`cmdCatalog+menu` o `menu` si el catálogo falla).
- Si `lib/cmdCatalog` falla, la web degrada sola al parseo del menú
  (comportamiento anterior), nunca se rompe.
- `web/public/panel/js/comandos.js`: el `access` ahora es
  `owner → Solo Jinn` (antes el código del badge existía pero nunca se
  asignaba), el contador de categorías ya no está fijo en "9" y la nota
  del pie ya no dice que OWNER está oculto.
- `web/views/commands.ejs`: insignia "👑 Solo Jinn" (`badge-owner`).
- CSS: `.badge-owner` en `web/public/css/esdeath.css` y en
  `web/public/panel/css/components.css`.
- `WEB.md` actualizado.

## 🧠 IA con conocimiento total

- `lib/cmdCatalog.js` — `analyzeBlock()` ahora detecta owner con
  `isPrimaryOwner`, `isMainOwnerOnly`, `isJinn`, `requirePrimaryOwner`
  y `requireSocketOwner` (antes solo `isOwner`/`senderIsOwner`, así que
  `gstatus`, `statusview` y `setstatus` salían como públicos).
  Además `add()` marca `owner` cuando la descripción del menú dice
  "Solo Jinn" / "solo owner principal".
  `gstatus`, `estadowa`, `statusview` y `setstatus` entran en
  `SENSITIVE`: la IA no los ejecuta por coincidencia aproximada.
- `lib/botKnowledge.js` — nueva sección "📵 ESTADOS DE WHATSAPP —
  SOLO JINN" con los tres comandos, qué hace cada uno y qué responde el
  bot si no eres Jinn. `!setstatus` y `!statusview` salen de la lista de
  SOCKET. La sección OWNER remite a ESTADOS. El texto base ahora dice
  que el catálogo dinámico es la fuente de verdad y que si este texto y
  un candidato discrepan, manda el candidato. `BOT_KNOWLEDGE_SHORT`
  también menciona los estados solo-Jinn.

## Verificación

- `node --check` en `main.js`, `lib/cmdCatalog.js`, `lib/botKnowledge.js`,
  `lib/aiAgent.js`, `web/lib/commandsCatalog.js`, `lib/webPanel.js`.
- Catálogo: `require('lib/cmdCatalog').stats()` → total 1450, con
  descripción 1396. `lookup('gstatus')`, `lookup('statusview')` y
  `lookup('setstatus')` → `flags.owner: true`, `describe()` muestra
  "[solo owner]".
- Web: `require('web/lib/commandsCatalog').getCatalog()` → `total` >
  menú, `ownerOnly` > 0, incluye `gstatus` con `owner: true` y las
  categorías "Plugins" / "Otros comandos". Sin entradas NSFW.
- `node --check` en los JS del panel (`comandos.js`).
