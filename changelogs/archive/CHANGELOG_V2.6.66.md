# Esdeath v2.6.66 — Menú completo y sin cortes

Auditoría completa del menú a petición de Jinn: que **todos** los comandos
del bot estén en el menú y que el menú **no se corte** al enviarse.

## El corte (medido)

El menú completo ronda los **65 000 caracteres** y viajaba entero como
*caption* del banner (vídeo/imagen). WhatsApp corta los captions de
media a **1024 caracteres**, así que la lista se cortaba al principio.
Además, ni como texto cabría en un solo mensaje (límite 65 536).

**Arreglo (mismo aspecto clásico, sin cambiar textos):**
- El banner (vídeo de Esdeath, personalizado o imagen) lleva solo la
  **cabecera** como caption: la caja de saludo + el panel INFO
  (~550 caracteres, siempre ≤1024).
- La **lista completa** viaja como texto en mensajes partidos por
  fronteras de categoría (máx. 15 000 caracteres por mensaje; salen
  unos 5 mensajes). El pie «Imperio de … / Hecho con amor por Jinn»
  cierra el último mensaje.
- Si el nombre del bot es tan largo que la cabecera pasaría de 1024,
  el caption lleva solo la caja y el INFO pasa al primer texto.
- Si el banner falla del todo, la cabecera también va como texto y el
  aviso «No se pudo adjuntar el banner» cierra el último mensaje.
- `!menu cats` y `!menu <categoría>` no cambian (la categoría más
  grande, UTILIDADES, ronda los 9 500 caracteres y cabe en un texto).

## Cobertura de comandos

Inventario real verificado: **2 230 nombres de comando** (954 etiquetas
del switch principal, 90 reacciones con sus alias y más de 1 100
nombres de plugins). El menú anunciaba 980; faltaban **1 250**. Ahora
el menú anuncia **2 229**: el único que sigue fuera es `!desmigraoptin`,
oculto a propósito (reversión solo para Jinn, como se decidió en la
2.6.62). No se encontró ninguna entrada muerta: todo lo que el menú
anuncia existe.

Añadido al menú, por categoría:

- **ECONOMÍA**: `!cofreprem` (y alias), `!clan`, `!ecoevent`, mascotas
  completas (`!adoptar`, `!darcomida`, `!expedicion`, `!cobrarexp`…),
  `!blackjack`, `!loteria`, `!logros`, y alias que faltaban
  (`!inventory`, `!business`, `!collect`, `!invest`, `!deudas`…).
- **JUEGOS**: `!cadena`/`!wordchain`, `!wordle`, `!buscaminas`,
  `!acertijo`/`!emojiquiz` (con `!pista`/`!respuesta`) y los alias de
  cancelación (`!akinatorstop`, `!chessstop`, `!fruitstop`…).
- **POKÉMON**: alias que faltaban (`!pokeinfo`, `!usaritem`,
  `!comprarball`, `!pokeballs`, `!aceptarbatalla`, `!atacar`, `!huir`,
  `!aceptartrade`…).
- **YU-GI-OH**: `!aceptarygotrade`, `!cancelarygotrade`.
- **GACHA**: `!rw5`/`!rw10` (y `!rwx5`/`!rwx10`), `!hbcancel`,
  `!aceptarharem`.
- **DESCARGAS**: `!song`/`!quecancion`/`!shazam`/`!whatmusic`,
  `!play2`/`!playvideo`, `!facebookmp3`, `!wallpapers`.
- **PERFILES**: `!rankcard`, `!amor`/`!shipo`.
- **GRUPOS**: `!setgoodbye` (faltaba; solo estaba `!setwelcome`),
  `!antidelete`, `!antivirtex`, automod (`!antispam`, `!antiflood`,
  `!antipalabras`…), `!autodl`, `!encuesta`, `!topactivos` y todo el
  pack de info de grupo (`!members`, `!ownergrupo`, `!descgrupo`,
  `!adminscount`, `!grupoid`, `!silenciados`, `!fantasma`…).
- **UTILIDADES**: `!acortar`, `!ipinfo`, `!dominio`, stalkers
  (`!stalkyt`, `!ttstalk`…), `!msginfo`, herramientas personales
  (`!timer`, `!crono`, `!nota`, `!tarea`, `!cumple`), `!recordatorio`,
  los **198 conversores** (`!km2mi`, `!c2f`, `!bin2dec`…), las mates
  y utilidades del pack extra (`!hipotenusa`, `!hashmd5`,
  `!generarclave`…) y los alias que faltaban (`!habla`, `!sugerir`,
  `!inspeccionar`…).
- **EXTRAS**: el pack de diversión completo, dados (`!d4`…`!d100`),
  horóscopo por signo, hora mundial (48 ciudades), `!menuextra` y
  `!menuplus`.
- **TEXTO**: los 40 estilos/herramientas del pack de texto
  (`!estilobold`, `!camelcase`, `!sinvocales`…) y fuentes extra.
- **MEDIDORES**: los 88 medidores enumerados (antes decía «…y muchos
  más») y `!gayrate`.
- **IMPERIO**: las ~100 frases/acciones del pack imperial.
- **SOCIAL**: las ~160 acciones sociales del pack.
- **STICKERS**: `!stickerinfo`.
- **NSFW**: las 21 reacciones completas (faltaban 13: `!cum`,
  `!boobjob`, `!footjob`, `!lickpussy`…).
- **IA**: alias de imagen (`!genimg`, `!editarimg`…).
- **ANIME**: `!anime`, `!animesearch`, `!animedl`, `!animecap`,
  `!animeep`.
- **GENERAL**: `!version`.
- **OWNER**: `!addowner`/`!delowner`/`!owners`, `!modeowner`,
  `!setlimits`, `!importsub`, `!delsubbot`/`!deletebot`,
  `!saveplugin`, `!reloadplugins`, `!check`, y alias premium que
  faltaban (`!premium`, `!listpremium`, `!delcode`, `!premiumstatus`,
  `!delpremiumbot`…).
- **SOCKET**: `!stopbot`, `!restartbot`, `!resetgoodbyebg`.

Conteos por categoría (líneas del menú): ECONOMÍA 54, JUEGOS 15,
POKÉMON 38, YU-GI-OH 17, GACHA 31, DESCARGAS 24, PERFILES 19,
GRUPOS 62, UTILIDADES 90, EXTRAS 33, TEXTO 9, MEDIDORES 11,
IMPERIO 12, SOCIAL 15, STICKERS 17, NSFW 3, IA 10, ANIME 73
(5 + 68 reacciones generadas), GENERAL 12, OWNER 54, SOCKET 27.

Extra: el contador «Cmds» del panel INFO ahora cuenta también los
plugins cargados y las reacciones (antes se quedaba corto con los
packs que usan `Object.keys`).

## Tests

- Nuevo `tests/menuCoverage.test.js`: inventario real vs menú (falla si
  un comando nuevo no entra al menú o si una entrada queda muerta),
  conteos por categoría y cableado anti-corte. La allowlist de ocultos
  contiene solo `desmigraoptin`, comentada.
- `tests/menu-runtime.test.js` actualizado a la nueva entrega (banner +
  textos) con un escenario nuevo de nombre larguísimo; ahora corre
  también dentro de `test:plus`, junto con el de cobertura.
- `tests/menu.test.js` actualizado a los nuevos envíos.

## Prueba en vivo

1. Despliega la 2.6.66 y manda `!version` → debe decir 2.6.66.
2. `!menu` → llega el banner con la caja + INFO y, justo después, la
   lista completa en varios mensajes de texto. Comprueba que el último
   mensaje trae SOCKET y el pie «Imperio de … / Hecho con amor por
   Jinn» (antes eso se cortaba).
3. Prueba comandos que faltaban: `!cofreprem`, `!version`, `!wordle`,
   `!km2mi 10`, `!menu utilidades`, `!menu medidores`.
4. Con el bot renombrado (p. ej. Denia), el menú debe seguir el nombre
   en la caja y en el pie.
