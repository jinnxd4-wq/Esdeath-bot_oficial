# CHANGELOG V23 — v2.6.17 (2026-11-26)

## Corrección de Jinn
Jinn aclaró que cuando pidió "mejorar la web" quiso decir **la IA, no la web**.
Los cambios de web de la v2.6.15 se quedan como están; esta versión es solo de IA.

## Conocimiento absoluto de la IA (lo que pidió Jinn)
Antes la IA solo tenía el texto fijo de `lib/botKnowledge.js` (que nombraba
~164 de 1450 comandos) más 14 candidatos por similitud en cada petición.
Ahora el catálogo le inyecta, generado siempre desde el código, justo lo que
necesita para ESTA pregunta:

- **Fichas exactas** (`lib/cmdCatalog.js: describeFull / mentionedCommands`):
  cuando el usuario menciona un comando — por `!nombre` o por nombre en una
  pregunta sobre el bot ("qué hace play") — la IA recibe su ficha real:
  descripción, uso, alias, permisos (solo Jinn / admin / grupo) y fuente.
  Ej: "¿qué hace !gstatus?" → ficha que dice que es solo Jinn.
- **Índice completo compacto** (`catalogIndexText`, 14.765 caracteres,
  ~4.000 tokens, cacheado): los 1450 comandos agrupados por sistema
  (Economía, Pokémon, Gacha, Juegos, Grupo/Admin, Stickers, Descargas,
  IA/Utilidades, Anime, Owner/Sub-bots, Otros) con marcas `[J]` solo Jinn,
  `[A]` admin, `[G]` solo grupos. Solo se inyecta cuando la pregunta es
  general ("qué comandos hay", "lista de comandos") o cuando mencionan un
  comando que NO existe — así la IA puede comprobar que no existe en vez de
  inventarlo. En charla normal ("qué hora es") no se inyecta nada.
- **Detección** (`isBotKnowledgeQuestion`, `needsCatalogIndex`,
  `botKnowledgeContext`): decide por pregunta qué inyectar.

## Cableado (todos los caminos de la IA, no solo uno)
- `lib/esdeathPersonality.js`: `systemPrompt()` acepta `catalogContext`
  (fichas + índice, prompt completo) y `shortCatalogContext` (solo fichas,
  prompt corto). Sin ellos, el prompt es el de siempre.
- `lib/deepseek.js` y `lib/qwen.js`: reenvían el contexto a `systemPrompt()`.
- `lib/aiAgent.js`: `catalogContextFor(text)` lo calcula una vez por mensaje
  y lo pasa al modo agente y a la charla normal; `AGENT_RULES` añade además
  las fichas de los comandos mencionados (mandan sobre los candidatos).
- `main.js` (`aiOptsWithContext`): el camino de `!ia` también recibe el
  contexto — antes solo llegaba `runtimeContext`.
- `lib/botKnowledge.js`: el párrafo "FUENTE DE VERDAD" ahora describe la
  inyección generada; el texto fijo ya no pretende listar todos los comandos.

## Tests
- Nuevo `tests/ai-knowledge.test.js`: **30/30** (índice total y marcas,
  fichas exactas, índice solo cuando toca, prompt con/sin contexto,
  prompt corto sin índice, agente y charla normal).
- Sin regresiones: `npm run test:ai` 169/169 + 13/13 + 17/17 + 30/30;
  `npm run test:plus` 37/37, subbots-ram 7/7, session-hardening 9 ok.
- `node --check` OK en los 8 archivos tocados.

## Sin tocar
- Web (`/comandos`, panel): igual que en v2.6.15/v2.6.16, por decisión de Jinn.
- Claves: sigue la v2.6.16 — nada hardcodeado, todo por variables de entorno.
  Recuerda: antes de desplegar, pon las 5 variables en el panel del hosting
  y rota la de Esdeath y la de Permafrost (ver `SEGURIDAD_CLAVES.md`).
