# Esdeath v2.6.98 — La IA por fin crea, edita y borra comandos

Base: v2.6.96 (el zip que Jinn subió el 2026-12-06, sin tocar nada más).
Esta versión SOLO mejora la IA. No cambia economía, sub-bots, juegos, menú
ni ningún otro sistema. La IA sigue sin responder en privado si no la llaman
(Esdeath… / !ia): eso quedó como estaba, a propósito.

## Lo que se arregló

### 1. El "sí" ya llega a la IA (el fallo principal)
Cuando la IA mostraba un plugin y decía "¿Lo guardo? Responde sí", un "sí"
solo NO activaba la IA: en privado solo responde si la llaman, y un "sí" no
la menciona. La confirmación se quedaba esperando y caducaba a los 5 minutos.
Por eso crear, editar o borrar "no hacía nada".
- Ahora, responder (citar) a un mensaje del bot con "sí" / "no" / "dale" /
  "ok" / "confirmo" SÍ activa la IA y ejecuta la confirmación pendiente.
- La vista previa ahora dice "Responde a este mensaje con *sí* o *no*".
- También vale `!ia sí` o "Esdeath sí", como antes.

### 2. Editar y borrar comandos del núcleo (ya no dice "no se encontró el plugin")
Antes, modificar o borrar solo funcionaba con plugins GENERADOS (custom_*.js);
cualquier comando normal se negaba con "No encontré un plugin generado…".
- **Modificar un comando del núcleo ahora sí se puede:**
  - Si vive en `plugins/*.js`, se edita el archivo directo (con copia en
    `plugins/.backups/` y recarga en caliente, sin reiniciar).
  - Si vive en el switch de `main.js`, se reemplaza solo su `case` (con
    copia en `.ai-backup/` y validación del archivo completo antes de
    escribir). **Hay que reiniciar el bot para que se aplique.**
  - Si el comando es demasiado largo (>140 líneas), la IA lo dice y no lo toca.
- **Borrar:** antes pedía el "sí" y solo entonces decía que no existía.
  Ahora comprueba ANTES de preguntar: si es del núcleo, explica que no se
  puede borrar desde la IA (por seguridad) y ofrece modificarlo; si no
  existe ningún comando con ese nombre, lo dice claro. Borrar un plugin
  generado sigue igual (con copia en `plugins/.backups/`).
- **Deshacer:** "deshaz el último cambio" también restaura una edición de
  `main.js` (y avisa que hay que reiniciar).

### 3. La IA ya sabe quién es quién en privado
- Jinn escribiendo desde el teléfono del número del bot (fromMe) ya no queda
  como si fuera la otra persona: el remitente pasa a ser la cuenta del bot.
  Esto arregla también `!profile`, la economía y los hilos de IA en ese chat.
- Un `@lid` ya NO se muestra a la IA como número de teléfono: solo ve el
  nombre de la persona. Así deja de confundir a cualquiera con Jinn.
- `!ia reset` / `!deepseek reset` / `!dpk reset` en privado ahora borran
  TODOS los hilos de ese chat (antes solo el de un usuario y el hilo
  contaminado `<otro>__<otro>` seguía vivo).

### 4. La IA sabe más del bot
- Cuando la pregunta es sobre el bot pero no nombra ningún comando ("cómo se
  hace un sticker", "comando para silenciar"), ahora la IA recibe las fichas
  de los comandos que más encajan con la pregunta (antes las fichas quedaban
  vacías y adivinaba). El índice completo y las fichas exactas siguen
  generándose solos desde el código, así que al agregar un comando la IA ya
  lo conoce.

### 5. Seguridad (sin cambios para Jinn)
- El código generado sigue sin poder usar require(), shell, eval, disco ni
  claves. El cuerpo de un `case` pasa los mismos filtros y debe terminar en
  `break;`. Si el cambio rompería `main.js`, no se escribe nada.
- Solo Jinn puede pedir cambios al bot (como antes).

## Cómo desplegar (ByteNode)
1. Sube los archivos del zip ligero a sus mismas rutas (main.js, package.json,
   lib/aiAgent.js, lib/aiMention.js, lib/cmdCatalog.js, lib/pluginBuilder.js,
   lib/deepseek.js, tests/ai98.test.js, CHANGELOG_V98.md). No toques data/,
   auth_info ni auth_info_subbots.
2. Reinicia el bot (los cambios en main.js y lib/ necesitan reinicio).
3. En el privado contaminado, escribe `!ia reset` una vez para borrar el
   hilo viejo (el reset nuevo ya limpia todo el chat).

## Pruebas
- `node tests/ai98.test.js` → 62/62 comprobaciones.
- Sin regresiones: ai-routing 169/169, ai-fix33 98 ok, dm75 38 ok,
  lidDm73 23 ok, del-command 13 ok, resolve-phone 32 ok.

## Archivos cambiados
- main.js (remitente fromMe, resets por chat)
- package.json (2.6.98)
- lib/aiAgent.js (P4/P1: borrar con comprobación previa, modificar núcleo,
  etiqueta @lid, vista previa)
- lib/aiMention.js (confirmación respondiendo al bot)
- lib/cmdCatalog.js (caseRange/caseBody, fichas por búsqueda)
- lib/pluginBuilder.js (savePluginFile, replaceSwitchCase, validateCaseBody,
  CASEGEN_SYSTEM, deshacer edición de main.js)
- lib/deepseek.js (resetDeepseekChat, resetDpkChat)
- tests/ai98.test.js (nuevo)
