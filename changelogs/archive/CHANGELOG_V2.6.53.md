# v2.6.53 — La IA deja de pedir los archivos del bot

## El problema
Jinn: "La IA me pide los archivos del bot para todo". Cuando le pedía
arreglar o revisar algo del bot (con !IA o hablando con Esdeath), la IA
le pedía que le pasara los archivos en vez de leerlos ella misma.

## Causa raíz (medida, no supuesta)
La herramienta `read_file` **ya existía** (solo owner, `lib/aiTools.js`) y
estaba en el catálogo corto del agente — pero en el **índice 928** del
sistema del agente (`AGENT_CORE` 508 + catálogo corto). `lib/aiProvider.js`
recorta el sistema a sus **primeros 900 caracteres** para todos los
proveedores Alyacore que no son `gptprompt` (`sys.slice(0, 900)`), y
`gptprompt` es el único que ve el sistema completo. Cuando `gptprompt`
falla o pierde prioridad (el orden se reordena por fiabilidad reciente),
otro proveedor responde y el modelo **no ve ninguna herramienta de
archivos**: ni `read_file`, ni `write_file`, ni `shell`, ni `node_eval`.
Tampoco lo veía en ningún otro sitio: el prompt corto de personalidad
omite las secciones 3b/3c/3d (donde se describe el ciclo de arreglo) y
`AGENT_RULES` nunca mencionaba `read_file`. El modelo, sin acceso a los
archivos en su mundo, hacía lo único que podía: pedirlos.

## Qué cambió
- `lib/aiAgent.js` — `AGENT_CORE`: nueva regla que sobrevive a cualquier
  recorte (el núcleo va siempre primero): "Lee los archivos con
  `read_file`; nunca se los pidas al usuario."
- `lib/aiAgent.js` — `AGENT_RULES` (REGLAS FINALES): nueva regla
  "ARCHIVOS DEL BOT": la IA los lee ella misma con `read_file`; NUNCA le
  pide a Jinn ni a nadie que le pase los archivos; si un archivo no
  existe o no se puede leer, lo dice y sigue con lo que sabe (pide solo
  el dato concreto que falte, nunca el archivo). Cambiar código sigue
  siendo solo para Jinn, con su "sí" antes de guardar. Además, la regla
  de "algo NO FUNCIONA" ahora dice que, si la prueba falla, lea el
  archivo con `read_file` antes de diagnosticar.
- `lib/aiTools.js` — `toolsCatalogShort`: el bloque owner ahora empieza
  por `read_file` y `write_file` (antes iban detrás de `manage_owners`,
  `list_errors` y `bot_config`). Medido: `read_file` ahora está en el
  índice 530 del sistema (antes 928) y `read_file`, `write_file`,
  `manage_owners` y `list_errors` caben **todos** en los primeros 900
  caracteres. El encabezado se acortó sin quitar el formato ni el límite.
- `lib/aiTools.js` — `read_file` endurecido (v2.6.53):
  - Nueva `safeReadPath`: `.env`, `creds.json`, `auth_info*`,
    `node_modules` y `.git` siguen vetados también para leer.
  - `config.js` / `settings.js` ahora SÍ se pueden leer, pero sus valores
    de claves se redactan (ver abajo). Antes estaban vetados del todo.
  - Tope de tamaño 2 MB (`main.js` pesa ~0.85 MB) y tope de líneas 200.
  - Archivos binarios rechazados (contienen byte NUL).
  - La redacción se hace ANTES de cortar el texto a 3000 caracteres,
    para que un valor secreto partido por el corte no se filtre parcial.
  - Sigue siendo solo owner y sigue devolviendo el contenido solo al
    modelo (`observe: true`), nunca al chat.
- `lib/aiTools.js` — `scrub()`: segunda capa de redacción. Además de
  reemplazar los valores exactos recogidos de `settings`/`config`, ahora
  redacta cualquier asignación con pinta de secreto
  (`apiKey` / `token` / `secret` / `password` / `auth` / `session` /
  `key` … `=` / `:` `"valor"`) por `[oculto]`. Cubre claves escritas en
  plugins o en la salida de comandos, no solo las de `settings`/`config`.
  La IA nunca ve ni muestra un valor de clave en el chat.
- `lib/aiTools.js` — catálogo completo: `read_file` y `write_file`
  documentan la regla ("tú mismo; nunca pidas los archivos al usuario"
  / "solo Jinn, con su sí").

## Lo que NO cambió
- Crear o cambiar código por la IA sigue siendo solo para Jinn y con su
  "sí" antes de guardar (`write_file` hace backup `.ai-backup`).
- `!deepseek` / `!dpk` siguen siendo chat puro sin herramientas, por diseño.
- El menú sigue como en la v2.6.52 (lista clásica larga).
- Todo lo de la v2.6.51 (voz Opus, lentitud, sesión duplicada,
  `!topinactive`, `!use`, `smusic`, `!fruta`) sigue igual.

## Tests
- `tests/ai-fix33.test.js`: 77 → **98 ok, 0 fallos**. Nuevas pruebas:
  `read_file` y `write_file` dentro de los primeros 900 caracteres del
  sistema del agente; `AGENT_CORE` y `AGENT_RULES` prohíben pedir los
  archivos; `.env` / `auth_info` / fuera de la raíz bloqueados;
  no-owner denegado; un archivo con una clave de prueba sale redactado
  a `[oculto]` y el resto sí se lee; `config.js` se lee sin que ningún
  valor de clave salga en la respuesta; binario y > 2 MB rechazados;
  `lines` se topa en 200.
- `npm run test:ai` verde (ai-fix33 98/98; ai-safety 81/81; resto igual).
- `npm run test:plus` verde (plus 37/37, subbots-ram 7/7,
  session-hardening 20/20, message-filters 17/17, premium 42/42,
  resolve-phone 31/31, main-speed 12/12, menu 51/51, slow-bots 8/8,
  topinactive 4/4, use-item 9/9, audioSticker 4/4; fruit 195/195 y
  fruit-runtime 21/21 incluidos en la cadena).

## Cómo probarlo (tras desplegar)
1. `!version` debe decir **2.6.53** (el panel sigue atascado en la
   2.6.42: nada de esto corre hasta resolver el despliegue).
2. En privado o en el grupo, con !IA: "arregla el comando topinactive"
   (o "revisa si el comando !menu funciona"). La IA debe **leer el
   archivo ella misma** y responder con lo que encontró, **sin pedir
   que le pases ningún archivo**.
3. Pregúntale por algo del bot ("¿cómo funciona !fruta?"): debe
   responder con lo que leyó, sin pedir archivos.
4. Si un archivo no existe ("lee lib/noexiste.js"), debe decir que no
   existe y seguir, sin pedir el archivo.
