# V17 — Comandos nuevos (moderación, utilidades, RPG y juegos)

Todo son plugins en `plugins/` (se cargan solos). Datos nuevos se guardan en `DATA_DIR`
(`notas.json`, `tareas.json`, `cumples.json`, `loteria.json`); lo demás usa la economía existente.
`!novedades` muestra la lista dentro de WhatsApp. Tests: `npm run test:plus`.

## 🛡️ Moderación (solo admins) — `plugins/automod.js` + `lib/automod.js`
- `!antispam on|off|limite <n> [seg]` (alias `!antiflood`): borra el flood y avisa; 3 avisos = expulsión
  (si el bot es admin). Admins y owner exentos.
- `!antipalabras on|off|add|del|list` (alias `!badwords`): borra mensajes con palabras prohibidas
  (ignora tildes, mayúsculas, "leet" tipo t0nt0 y letras repetidas).
- `!unwarn @user` y `!resetwarns [@user|todos]` (usan el mismo almacén que `!warn`).
- `main.js`: gancho de automod tras el anti-link y contexto extra para plugins
  (`isGroup`, `isAdmin()`, `isBotAdmin()`, `getTarget()`).

## 🧰 Utilidades — `plugins/herramientas.js`
`!timer 25m texto` · `!crono [vuelta|stop]` · `!nota` · `!tarea`/`!tareas` · `!cumple 15/03` · `!cumples`

## 🐾 Economía / RPG — `plugins/rpgplus.js`
- Mascotas: `!adoptar` · `!mimascota` · `!darcomida` · `!paseomascota` · `!renombrar` · `!soltarmascota` · `!topmascotas`
- `!expedicion` + `!cobrarexp` (idle: la mascota trae monedas y XP)
- `!blackjack <apuesta>` (+ `pedir`/`plantarse`/`doblar`, alias `!veintiuna`)
- `!loteria` (bote del grupo, boleto 100, sorteo a las 24 h o `!loteria sortear`)
- `!logros` (13 logros con recompensa única)

## 🎮 Juegos — `plugins/juegosplus.js`
`!wordle` · `!buscaminas` + `!bm fila col` · `!acertijo` · `!emojiquiz` · `!resp` · `!pista`

## Notas
- Se evitaron colisiones con comandos existentes: por eso las mascotas usan `mimascota`, `darcomida`,
  `paseomascota` (ya existían `mascota`, `alimentar`, `pasear`, `bj` y `nuevos` con otro significado).

## 📏 Sub-bots y RAM (misma versión)
- `!subbots` (alias `!sublist`, `!listbots`; reporte de flota) ahora muestra el **costo real por sub-bot** (RSS actual − RSS antes de cargarlos,
  dividido entre los activos) y una **capacidad estimada estable** con tu límite de RAM.
- Cachés por sub-bot más ligeros por defecto: `SUBBOT_MSGSTORE_MAX` 300 → 120 y `GROUP_META_MAX` 300 → 150
  (ambos ajustables por variable de entorno).
- **Reactivación automática**: los sub-bots que se apagan solo por falta de RAM se anotan y `memGuard` los reactiva
  de a uno cuando la memoria baja de `SUBBOT_RESUME_RAM_RATIO` (62 % por defecto) y pasaron 15 min del último apagado.
  Los detenidos a mano (`!stopsub`) o desvinculados no se reactivan.
- `SUBBOT_SHED_MIN_IDLE_MIN` (por defecto 120) controla cuánto tiempo sin actividad hace falta para poder apagar un sub-bot.
- Variables nuevas documentadas en `.env.example`. Tests: `node tests/subbots-ram.test.js`.

## 🎚️ Límites de sub-bots por RAM (actualizado)
- `lib/ramTier.js`: **1 GB → 60 · 2 GB → 120 · 3 GB o más → 180** (antes 100 / 200 / 300).
  Sigue mandando `MAX_SUBBOTS` si lo defines, y `SERVER_RAM_GB` para fijar el tramo.
