# CHANGELOG V24 — v2.6.18 (2026-11-26)

## Lo que pidió Jinn
Mejorar la IA mucho más: que se equivoque lo menos posible, que ejecute
comandos con seguridad y que pueda añadir cosas nuevas al bot a petición del
owner. Hecho lo mejor posible, con una honestidad: perfecta al 100% no es
ninguna IA; lo que hace esta versión es ponerle frenos, reintentos y memoria
para que los errores sean raros y reversibles.

## 1) Añadir comandos nuevos a petición de Jinn (solo owner principal)
- `lib/pluginBuilder.js` (nuevo): genera, valida, guarda y deshace plugins.
  - `parsePluginRequest()`: entiende "añade un comando !saludo que...",
    "modifica el comando !x para que...", "borra el comando !x" y
    "deshaz el último cambio".
  - `CODEGEN_SYSTEM`: prompt para que DeepSeek genere el plugin en el formato
    exacto del bot (`module.exports = { name, ownerOnly, async run(ctx) }`,
    con `reply`, `react`, `isGroup`, `isAdmin`, `getTarget`...).
  - `validateCode()`: sintaxis con `vm.Script` (sin ejecutar nada) + lista
    de prohibidos: `require()`, shell, `eval`, `new Function`, `process.*`,
    disco, claves. Si el código sale rechazado, la IA lo reintenta una vez
    con el motivo del rechazo.
  - `savePlugin()`: escribe en `plugins/custom_<nombre>.js` (prefijo para no
    pisar plugins del núcleo), copia de seguridad en `plugins/.backups/`,
    recarga en caliente con `loadPlugins()` (sin reiniciar) y comprueba que
    el comando quedó cargado; si no cargó, restaura el anterior. Cambios en
    `data/plugin-changes.json`.
  - `undoLastChange()` / `deletePlugin()`: "deshaz el último cambio"
    restaura la copia o borra el creado; borrar también guarda copia.
- `lib/aiAgent.js` (P4): Jinn dice "añade un comando !saludo que..." → la IA
  genera el código → se lo muestra → Jinn responde "sí" o "no". Sin el "sí",
  NO se guarda nada. Crear un comando que ya existe se rechaza (si es
  generado, le sugiere modificarlo). Modificar solo funciona con plugins
  generados, no con comandos del núcleo. No-owner: "Solo Jinn puede pedir
  cambios al bot."
- La IA conoce el comando nuevo al instante: `loadPlugins()` ya reseteaba
  `cmdCatalog`, así que el índice de la v2.6.17 lo incluye solo.
- Complementa a `!saveplugin` (que ya existía para pegar código a mano).

## 2) Menos errores
- **Confirmación antes de lo destructivo** (`DESTRUCTIVE_CMDS`: kick, ban,
  remove, delete, block, reset, clear, wipe, leave, shutdown, restart,
  demote...): cuando la IA *infiere* una acción así (por lenguaje natural o
  por marcador TOOL), no la ejecuta: pregunta "voy a ejecutar !kick... ¿Confirmas?
  Responde sí o no". Los comandos escritos directos con `!kick` no pasan por
  aquí: esos los escribió el usuario tal cual. Las confirmaciones caducan a
  los 5 minutos y usan el mensaje original (menciones y citado intactos).
  También aplica a varias órdenes en un mensaje si alguna es destructiva.
- **Reintento automático**: si una acción falla porque el comando no existe,
  prueba una vez con el más parecido a lo pedido y, si acierta, lo anota
  como corrección aprendida.
- **Aprender de correcciones** (`lib/aiCorrections.js`, nuevo): cuando Jinn
  corrige ("no, era !mp4") o un reintento acierta, se guarda el par
  (equivocado → correcto) en `data/ai-corrections.json` (máx. 50) y
  `AGENT_RULES` lo inyecta como "CORRECCIONES APRENDIDAS" en cada petición.
  Borrar el archivo = olvidar las correcciones.
- La personalidad (`lib/esdeathPersonality.js`, `lib/botKnowledge.js`) ahora
  dice que lo destructivo se confirma y que Jinn puede pedir crear comandos.

## Tests
- Nuevo `tests/ai-safety.test.js`: **54/54** (destructivos, sí/no,
  correcciones, intención crear/modificar/borrar, validación de código,
  guardar/deshacer/borrar con copia, correcciones en el prompt).
- Prueba de humo del flujo completo (askFn falso): crear → vista previa →
  "sí" → guardado → catálogo conoce !saludo → "deshaz el último cambio" →
  eliminado; no-owner bloqueado; destructivo por marcador → confirmación →
  "sí" ejecuta / "no" cancela. (El archivo y el log se limpiaron tras la prueba.)
- Sin regresiones: `npm run test:ai` 169/169 + 13/13 + 17/17 + 30/30 + 54/54;
  `npm run test:plus` 37/37, subbots-ram 7/7, session-hardening 9 ok.
- `node --check` OK en los archivos tocados.

## Sin tocar
- Web: igual. Claves: sigue la v2.6.16 — nada hardcodeado, todo por variables
  de entorno. Antes de desplegar, pon las 5 variables en el panel del hosting
  y rota la de Esdeath y la de Permafrost (ver `SEGURIDAD_CLAVES.md`).
- Los plugins generados por la IA no pueden usar `require()`, shell, disco ni
  claves. Si Jinn quiere algo así, que lo pegue él con `!saveplugin`.
