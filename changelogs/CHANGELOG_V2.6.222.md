# Esdeath v2.6.222 · "Reacciones exactas"

Acumulativa sobre v2.6.204: **incluye todo lo de v2.6.221 "Menos RAM"** (sin copia doble de mensajes, RAM real en `!sublist`/`!servidor`/`!version`) **y el arreglo de `!marry` / `!divorce`**. Sigue con Baileys 7.3.1 y los 3 procesos (`FLEET_WORKERS=2`). Si todavía no instalaste la 221, esta la trae.

## Qué estaba mal

Los comandos de interacción (`!hug`, `!kiss`, `!wave`, `!wink`, `!love`, `!sad`, `!peek`…) mandaban GIFs que no tenían nada que ver, y siempre los mismos:

1. **Se mezclaban acciones "parecidas" en el mismo sorteo.** Aunque hubiera GIFs de la acción correcta, el bot metía en el mismo montón otros "parecidos": `wave`→happy, `wink`→blush, `smile`→happy, `love`→blush, `sad`→cry, `shy`→blush, `highfive`→clap, `nope`→pout, `smug`→laugh, `stare`→think, `tickle`→poke, `bonk`→punch, `blowkiss`→kiss, `handhold`/`comfort`/`prenar`→cuddle. Por eso un `!wave` podía salir con alguien feliz y un `!love` con alguien sonrojado.
2. **La API propia devolvía un ABRAZO para todo lo que no conoce.** `!love`, `!sad`, `!shy`, `!eat`, `!kill`, `!bonk`, `!peek` y todo el set nuevo (`thinkhard`, `curious`, `sniff`, `trip`, `snuggle`, `cold`, `sing`, `scream`, `push`, `jump`, `heat`, `gaming`, `draw`, `call`, `seduce`, `kisscheek`, `bully`, `cringe`, `dramatic`, `spit`, `step`, `walk`) recibían un GIF de **abrazo**, y el bot lo metía al sorteo siempre.
3. **Muy pocos GIFs.** El catálogo local tiene solo 4 clips por acción, nekos.best se pedía en un solo lote de 20 y waifu.pics/purrbot de a uno. El anti-repetición recordaba solo los últimos 8.

## Qué cambió

1. **Solo la acción exacta.** Cada comando manda únicamente GIFs de su propia acción (o de la misma acción con otro nombre en la API, por ejemplo `eat` = "nom", `nope` = "no", `blowkiss` = "airkiss", `kisscheek` = "peck", `scream` = "shout", `coffee` = "sip").
2. **Lo "parecido" solo como último recurso:** si NINGUNA fuente tiene ni un GIF exacto (por ejemplo `!comfort` o `!prenar`, que no existen en ninguna API), se usa el parecido de antes (cuddle). El texto del mensaje no cambia.
3. **La API propia ya no cuela abrazos.** Su clip solo se usa si no hubo ningún GIF exacto **y** si la acción que devuelve es la misma que se pidió. Si devuelve "hug" para `!sad`, se descarta. Si no hay nada de nada, se manda solo el texto (como cuando fallaba antes), nunca un GIF de otra cosa.
4. **Muchísimos más GIFs.** Nuevo `lib/reactionPool.js`: por cada acción arma un montón desde 4 APIs públicas gratis (sin key):
   - **purrbot.site**: lista COMPLETA de la categoría de una vez (hug 91, kiss 115, pat 87, cuddle 53…).
   - **otakugifs.xyz**: 70+ reacciones (love, sad, shy, peek, sing, scared, bleh, airkiss, nom, no…); se van sumando GIFs nuevos en cada relleno.
   - **nekos.best**: 2 lotes de 20 por relleno.
   - **waifu.pics**: lote de 30 (`/many`).
   - **Clips locales** de `assets/anime` solo si la carpeta se llama igual que el comando.
   Las listas de categorías de nekos.best, otakugifs y waifu.pics se leen **en vivo** una vez al día, así que si añaden reacciones nuevas el bot las usa solo.
5. **Rápido, sin pausas ni límites.** La primera vez que se usa una acción espera como máximo ~2,5 s (igual que antes) y manda con lo que haya llegado; el resto se va llenando solo. Luego responde al instante con la caché y se refresca en segundo plano cada 30 min. No hay cooldowns ni límites nuevos.
6. **Menos repetición.** Recuerda los **últimos 60** GIFs enviados por chat y acción (antes 8). Mientras haya GIFs que no salieron hace poco, nunca repite; con pocos GIFs, usa el más viejo y nunca el mismo dos veces seguidas.
7. **RAM pequeña.** Solo se guardan direcciones (texto), nunca los videos: máximo 150 por acción y 120 acciones (las menos usadas se olvidan). Lleno del todo ocupa ≈1 MB. El caché de videos de siempre (80 clips) no cambia.

## MediaFire (`!mf` / `!mediafire` / `!mfdl`)

Probado en vivo con tu API: APK, ZIP e ISO chicos/medianos **sí salían**; lo que fallaba era el comando del bot y los archivos gigantes.

1. **Saca el link aunque venga con más texto** (`!mf mira esto https://...`) o del mensaje al que respondes con `!mf`. Acepta `/file/`, `/file_premium/`, `/download/`, `?action=check` y links viejos `mediafire.com/?xxxx`.
2. **Tipo real de cada archivo**: APK, ZIP, RAR, 7Z, ISO, EXE, JAR, PDF, DOCX, MP3, MP4, MKV, imágenes… (antes todo salía como "archivo genérico"). La tarjeta muestra el tipo.
3. **Más de 2 GB** (tope de WhatsApp): no intenta mandarlo; manda la tarjeta con nombre, tamaño y el link directo. Sin límites extra (opcional: `MF_MAX_MB` en el panel por si algún día quieres bajarlo).
4. **50 MB o más**: aviso "📤 Enviando *archivo* (X MB)…". Sin pausas.
5. **Verificación anti-bots de MediaFire** (pasa con archivos muy grandes, p. ej. un ISO de 2.34 GB): mensaje claro y el link para bajarlo directo, en vez del error técnico.
6. **Si WhatsApp no acepta el envío**: explica por qué (tardó demasiado, link caducado, sin espacio…) y da el link directo. Antes solo mandaba el link pelado.
7. **Carpetas**: mensaje claro (solo archivos sueltos).
8. Los errores completos van a la consola; en el chat solo texto corto, nunca HTML.

## Pruebas hechas (sin WhatsApp real)

- `node --check` en todos los .js del zip: OK.
- Pool de reacciones (red falsa): 23/23 — solo GIFs exactos, sinónimos reales (`eat`→nom, `nope`→no), `love` exacto en vez de blush, acción sin fuente → vacío, último recurso, red colgada no frena más del tope, nekos.best bloqueado y las otras siguen, caché y refresco en segundo plano, anti-repetición (60 seguidos sin repetir), topes de RAM.
- `handleAnimeReaction` sacado de `main.js` con stubs: 10/10 — `!hug` exacto sin llamar a la API propia, `!sad` rechaza el abrazo de la API y manda solo texto, `!wink` usa el clip exacto de la API, `!comfort` último recurso cuddle, `!trip` solo texto, 30 `!hug` seguidos sin repetir.
- `!mf` con API y socket falsos: 27/27 (link con texto extra, link citado, tipos APK/ZIP/RAR/ISO/7Z/PDF/MP3/MKV, aviso ≥50 MB, >2 GB, verificación anti-bots, fallo de envío, carpeta, respaldo Alyacore).
- `!mf` **con tu API real** (socket falso, sin WhatsApp): APK 2.3 MB, ZIP 13.8 MB e ISO 33.9 MB → documento con su tipo correcto en 4–5 s; ISO de 2.34 GB → mensaje de verificación anti-bots con el link.
- Modo 3 procesos con sockets falsos: 50/50 (las 49 de la 221 + documento por URL de `!mf` desde un sub). `!marry`/`!divorce`: 17/17. Apagado sin procesos huérfanos. `FLEET_WORKERS=0`: igual que antes.
- **No probado:** WhatsApp real ni el servidor de ByteNode (el envío real de documentos grandes a WhatsApp tampoco). Desde mi entorno de pruebas nekos.best bloquea la conexión y waifu.pics no respondió, así que esas dos solo se probaron con red falsa; purrbot y otakugifs sí se probaron en vivo.

## Archivos cambiados

- `main.js` (reacciones: selección exacta, API propia validada)
- `lib/reactionPool.js` (**nuevo**)
- `plugins/mediafire.js` (MediaFire)
- `plugins/version.js`, `package.json`, `package-lock.json` (versión)
- `CHANGELOG_V2.6.222.md` (este archivo)

## Instalar

1. Sube el zip a la carpeta del bot y descomprímelo encima (reemplaza archivos).
2. Reinicia el bot desde el panel. No hace falta `npm install`.
3. Escribe `!version` → debe decir **2026-12-29 · v2.6.222 Reacciones exactas**.
4. Prueba `!wave`, `!wink`, `!love`, `!sad`, `!peek` y un `!hug` varias veces seguidas.
5. Prueba `!mf` con un APK, un ZIP y un ISO (y uno con texto antes del link).

## Volver atrás

Sube de nuevo el zip de la v2.6.221 y reinicia (el `lib/reactionPool.js` que queda no molesta: nadie lo usa).

## Cupo de sub-bots: 260
- `MAX_SUBBOTS` en config.js bajó de 320 a 260 (pedido de Jinn). Si el panel tiene la variable MAX_SUBBOTS, esa manda.

## AFK mejorado
- Avisa **cada vez** que alguien menciona o cita a una persona AFK. Antes, después del primer aviso se callaba 60 s por persona (por eso el 🔥🔥🔥 citando a ivo no avisó).
- Lee **todas** las menciones del mensaje, no solo la primera. Si hay varios AFK, sale **un solo aviso** con todos.
- Reconoce a la persona aunque WhatsApp la mande como @lid, como número o con sufijo de dispositivo.
- Mandar `!afk` otra vez estando AFK solo cambia el motivo ("sigue AFK") y conserva desde cuándo está ausente; ya no sale "dejaste de estar AFK" por el propio comando.
- Sigue saliendo un solo aviso por mensaje aunque haya muchos bots, y solo del bot primario si el grupo tiene uno.
- Anti-flood mínimo: si la misma persona cita/menciona al mismo AFK más de 3 veces en 10 s, se salta el aviso (solo spam real).
- Citar o mencionar al propio bot no da aviso.
- El AFK sigue siendo por grupo, como antes.

## Quitar premium
- `!unsetpremium` ahora también responde a `!quitarpremium`, `!quitarprem`, `!sacarpremium`, `!delprem`, `!unprem`, `!removeprem`, `!removepremium` (solo Jinn; número, @mención o respondiendo). `!delpremium` sigue siendo el de revocar tokens.
- Si el número **no tenía** premium, lo dice y no cambia nada.
- Si lo tenía, muestra cuándo vencía (o si era permanente), desde cuándo lo tenía y si el sub sigue conectado como sub normal (no se borra la sesión).
- Pierde lo premium al instante; en modo 3 procesos ahora también se avisa a los workers en el momento (antes hasta 60 s).
- También limpia la entrada del sub si estaba guardada bajo otra forma de ID.

## Raíz ordenada
- La raíz del bot tenía ~160 changelogs y documentos sueltos. Ahora en la raíz quedan solo los archivos que el bot necesita para arrancar (~23).
- Changelogs recientes (v2.6.202 en adelante) → `changelogs/`. Los viejos ya estaban en `changelogs/archive/`. Documentos (web, yt-dlp, seguridad de claves) → `docs/`.
- Como el zip no puede borrar archivos del servidor, el bot los ordena solo al arrancar (`lib/tidyRoot.js`, solo el proceso principal). En consola sale una línea: `🧹 Raíz ordenada: N documentos movidos a changelogs/ y docs/`.
- Solo mueve `CHANGELOG_*.md`, `CAMBIOS_LUCY.md`, `INTEGRACION_MEJORAS.md`, `SEGURIDAD_CLAVES.md`, `WEB.md` y `YTDLP.md`. Nunca toca `.js`, `.json`, `.txt`, sesiones ni `data/`.
- Nunca se pierde nada: si ya hay una copia idéntica, borra la de la raíz; si hay una distinta, guarda las dos (sufijo `.raiz`).
- Desactivar: variable de panel `TIDY_ROOT=0`.
- Este changelog ahora vive en `changelogs/CHANGELOG_V2.6.222.md`. README.md con la nueva estructura de carpetas.
