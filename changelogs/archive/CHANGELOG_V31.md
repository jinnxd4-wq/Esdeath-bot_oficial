# v2.6.25 — La IA por fin entiende "del" + comando !del (2026-11-27)

## El problema (reportado por Jinn con captura)
Jinn pidió dos veces a la IA del bot crear un comando que borre mensajes y se
llame **del**, y la IA respondió las dos veces "¿Cómo se va a llamar el
comando? Dime: crea el comando !nombre que ...", aunque el nombre ya estaba
dado. Dos causas:

1. El parser `parsePluginRequest()` excluía la palabra **"del"** de los
   posibles nombres de comando (estaba en la lista de palabras comunes). Por
   eso "crea el comando del que..." no encontraba nombre.
2. El parser nunca buscaba el nombre al final con **"se llame X"** ("crea un
   comando q borre mensajes q se llame del" tampoco encontraba nombre).

Además, el prompt de generación de plugins (CODEGEN_SYSTEM) no explicaba cómo
borrar mensajes, así que aunque la IA generara el comando, el código no
sabría usar `sock.sendMessage(from, { delete: ... })`.

## Arreglos
- `lib/pluginBuilder.js` — `parsePluginRequest()` reescrito:
  - Nuevo paso 0: nombre explícito al final con "que se llame X" / "llamado X"
    / "llámalo X" / "de nombre X" (ahí "del" sí vale como nombre).
  - "del" ahora vale como nombre cuando lo que sigue es "que..." / "para..."
    o nada ("crea el comando del que borre mensajes", "borra el comando del",
    "modifica el comando del para que..."). "crea el comando del grupo que..."
    sigue pidiendo el nombre, porque "del" ahí no es nombre.
  - `cleanSpec()` quita muletillas iniciales ("que", "q", "para que",
    "haga que"...) para que el spec quede limpio ("borre mensajes").
  - CODEGEN_SYSTEM ahora documenta cómo borrar mensajes: stanzaId +
    participant del contextInfo y `sock.sendMessage(from, { delete: ... })`,
    y `msg.key` para mensajes del propio bot.
- `lib/aiAgent.js` — cuando falta el nombre, la pregunta ahora repite lo que
  sí se entendió: "¿Cómo se va a llamar el comando? Entendí que quieres un
  comando que *borre mensajes*. Dime: *crea el comando !nombre que ...*".
- `plugins/del.js` — **nuevo comando `!del` / `!delete` / `!borrar` /
  `!eliminar`**: responde al mensaje a borrar y escribe `!del`. En grupos,
  borrar mensajes de otros exige que quien escribe Y el bot sean admins (los
  mensajes del propio bot se borran sin ser admin). En privado solo borra
  mensajes del bot. Sin mensaje citado explica el uso. Reacciona 🗑️ al borrar.
- `main.js` — línea de `!del` en el menú (sección admins de grupos).
- `lib/cmdCatalog.js` — `!del` ya aparece en el catálogo (origen
  `plugins/del.js`) y la IA lo conoce.

## Tests
- `tests/ai-safety.test.js` ampliado a **62/62** (antes 54): los dos mensajes
  exactos de Jinn ahora dan `{kind:"create", name:"del", spec:"borre mensajes"}`,
  más `!del`, "llamado del", borrar/modificar `del`, "del grupo" (pide nombre)
  y el check de CODEGEN_SYSTEM.
- Nuevo `tests/del-command.test.js` **13/13**: sin cita explica el uso, grupo
  admin borra con la clave citada (stanzaId + participant, fromMe false),
  no-admin no borra, bot no-admin no borra, mensaje propio del bot (fromMe
  true), privado solo mensajes del bot.
- Suite completa en verde: test:ai 169/169, 13/13, 17/17, 30/30, 62/62, 97 ok,
  13 ok; test:plus 37/37, 7/7, 9 ok, 17 ok, 42 ok, 31 ok.

## Para Jinn
Desplegar el zip y probar en el grupo: `!del` respondiendo a un mensaje, y
`!IA crea el comando del que borre mensajes` ya no debe preguntar el nombre.
