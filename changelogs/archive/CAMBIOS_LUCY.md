# Cambios (23 nov 2026)

1. **Error 500 en la web**: `web/routes/auth.js`, `lib/webPanel.js`, `web/views/error.ejs`, `web/routes/dashboard.js`.
2. **Fotos de bienvenida/despedida**: `main.js` usa la portada de !setwelcomebg / !setgoodbyebg.
3. **!perfil con foto**: `profiles.js` + nuevo `lib/profileCard.js`.
4. **Rendimiento con muchos sub-bots**:
   - `main.js`: si varios bots están en el mismo grupo, XP, contador, log y "ver una vez" se procesan UNA vez por mensaje (antes una vez por bot, y los contadores salían inflados).
   - `main.js`: la consola usa 1 línea por mensaje. `LOG_MESSAGES=full` vuelve al recuadro, `off` la apaga.
   - `profiles.js`, `economy.js`, `gacha.js`, `db.js` + nuevo `lib/debouncedSave.js`: guardan como mucho cada 2 s en vez de en cada mensaje. Al apagar se guarda lo pendiente.
   - `profiles.js`: se borran contadores diarios de más de 45 días (el archivo ya no crece para siempre).
   - `subbots-engine.js`: la info de grupos se refresca bien y solo se pide una vez a la vez por grupo.
5. **Se adapta a los CPU del servidor** (nuevo `lib/cpuInfo.js`):
   - Detecta los CPU reales del plan (límite del contenedor de Cafirexos/Pterodactyl, no los de la máquina física). Puedes fijarlo con `SERVER_CPUS` en `config.js`.
   - Ajusta los hilos de trabajo de Node (`index.js`): disco, compresión y cifrado usan los otros núcleos.
   - Las tarjetas (perfil, rank, ship, lista, bienvenida) se codifican en un hilo aparte, sin congelar el bot (`lib/*Card.js`).
   - Cuántos ffmpeg/vídeos a la vez según los CPU: 1 CPU → 1, 3 CPU → 2, 5+ → 4 (`lib/welcomeCard.js`, `lib/videoNormalize.js`).
   - Al arrancar sale `⚙️ CPU: ...` en la consola, y la línea `🧠 memGuard` muestra `cpu=` y `hilos=`.
6. **Comandos de servidor** (nuevo `plugins/servidor.js`, solo owners):
   - `!servidor` → muestra CPU, hilos, RAM usada/límite y sub-bots conectados.
   - `!setcpu 3` / `!setram 3` → cambia el valor en `config.js` y reinicia el bot. `auto` = que lo detecte solo. Agrega `norestart` para solo guardar.
   - Solo funciona desde el bot principal. Guarda una copia `config.js.bak` antes de cambiar.
   - Necesita el auto-reinicio del servidor activado (igual que `!restart`).
7. **!restart arreglado** (`index.js`, nuevo `lib/supervisor.js`, nuevo `lib/restartNotice.js`, `main.js`):
   - Antes el bot hacía `exit(1)` y dependía de que Cafirexos lo volviera a prender. Si el auto-reinicio del panel no estaba activo, el bot se quedaba apagado.
   - Ahora `index.js` arranca un "vigilante" que corre el bot por dentro y lo vuelve a prender solo en ~1 s. Esto también salva los reinicios de memGuard y los errores graves.
   - Con el botón STOP del panel, el bot guarda todo y se apaga de verdad (no se vuelve a prender).
   - Si se cae en bucle, espera cada vez más (hasta 60 s) para no quemar CPU.
   - `!restart` cierra limpio (guarda la sesión) y al volver avisa en el chat: "✅ Bot reiniciado (tardó Xs)".
   - Desde un sub-bot, `!restart` reinicia solo ese sub-bot; `!restart todo` reinicia todo.
   - Para desactivar el vigilante: `SUPERVISOR: "off"` en `config.js`.
8. **Bienvenidas/despedidas sin "rate-overlimit"** (`main.js`, `subbots-engine.js`) — según los logs del 16 al 23 de nov:
   - Antes, al entrar o salir alguien se BORRABA la info del grupo y todos los bots del grupo se la pedían a WhatsApp a la vez → WhatsApp los limitaba (~515 errores "rate-overlimit" en la semana) y la bienvenida no salía.
   - Ahora la info de grupos es una sola copia compartida por el principal y los sub-bots: una petición por grupo, se actualiza al entrar/salir alguien sin borrarse, y si WhatsApp limita se usa la copia anterior.
   - El bot principal no tenía esta caché: cada mensaje que mandaba a un grupo pedía la info a WhatsApp. Ya la tiene (respuestas más rápidas).
   - Se reserva quién da la bienvenida ANTES de pedir datos, así los otros bots no hacen ninguna petición.
   - Si sacan al propio bot de un grupo, ya no intenta despedirse (antes: errores "item-not-found" / "forbidden").
9. **Error 500 de la web: "Cannot read properties of undefined (reading 'expires')"** (`web/lib/sessionStore.js`) — confirmado con la consola de Cafirexos:
   - Había sesiones guardadas en `web/data/sessions.json` sin el dato "cookie". Cuando una persona con esa sesión abría cualquier página, la web explotaba con 500 (y le seguía pasando hasta borrar sus cookies).
   - Ahora las sesiones rotas o vencidas se descartan solas: a esa persona solo le toca iniciar sesión otra vez.
10. **Permafrost CDN propio** (`lib/permafrostCdn.js`, `main.js`, `config.js`):
   - Nuevas claves en config.js: `PERMAFROST_URL`, `PERMAFROST_API_KEY` (pega tu key pf_...), `PERMAFROST_RETENTION` (duración de !tourl, por defecto 7d).
   - Se usa PRIMERO en: !tourl (muestra cuánto dura el enlace), banners del menú (permanentes), HD/remini (1 día) y removebg.
   - También en la IA de imágenes: edición de fotos con IA (qwen, imagen de referencia) y las imágenes generadas con AI Horde (1 día).
   - Si el CDN falla o no hay key, el bot sigue con los hosts de siempre (uguu, 0x0, catbox, StellarWA, EvoGB).

Reinicia el bot después de reemplazar.

## 11. Sticker con música (!smusic) — v2.6.8
- Responde a un sticker (normal o animado), foto, gif o video con `!smusic nombre de la canción`.
- El bot busca la canción (mismo motor que !play), la une con el sticker y manda un video corto con sonido.
- Opcional: `!smusic canción | 0:45 | 20` → empieza en 0:45 y dura 20 s (de 5 a 30 s; por defecto 15).
- Alias: !stickermusica, !stickermusic, !musicsticker, !smusica. Espera de 20 s por usuario (los owners no esperan) para no cargar el CPU.
- Archivos: lib/stickerMusic.js, main.js, plugins/play.js.

## 12. Menú y conocimiento de la IA actualizados — v2.6.8
- Menú: !smusic (Stickers), !tourl con Permafrost, !perfil con tarjeta y foto, !restart / !restart todo, !servidor, !setcpu, !setram (Owner), !setwelcomebg / !setgoodbyebg con su uso real.
- lib/botKnowledge.js: la IA (Esdeath) explica bien esos mismos comandos.
- La página de comandos de la web se actualiza sola porque lee el menú.

## 13. !sublist muestra TODOS los sub-bots — v2.6.8
- Antes la lista iba en el pie de la imagen, que WhatsApp limita a ~1000 caracteres: con 51 sub-bots solo se veían unos pocos.
- Ahora la imagen lleva el resumen y la lista completa va en un mensaje aparte (se parte en varios si hay muchísimos, sin cortar ninguna fila).
- Cada sub-bot ocupa 2 líneas: estado, premium, nombre, @número, sesión (si es distinta), tiempo conectado y última actividad.

## 14. !smusic como "sticker con audio" + audio del propio video — v2.6.9
- Ahora se envía como nota de video (ptv): sin burbuja, se reproduce sola en silencio como un sticker y suena al tocarla (si WhatsApp no la acepta, se envía como video normal).
- Citando un video SIN escribir canción (`!smusic`), usa el audio del propio video (hasta 30 s). Si el video no tiene audio, el bot lo avisa.
- Menú, catálogo web y conocimiento de la IA actualizados.

## 15. !smusic → STICKER CON SONIDO de verdad — v2.6.10
- Ahora manda un sticker real (webp) con su audio dentro (audioStickerMessage, la función nueva de WhatsApp): suena al tocarlo. Audio OGG/Opus de hasta 10 s (8 por defecto).
- Citando un video sin canción usa el audio del propio video. Alias nuevo: !ssonido.
- Si WhatsApp rechaza el envío, cae solo a nota de video.
- config.js → SMUSIC_MODE: "" / "sticker" (defecto), "sticker-inner" (sin envoltorio) o "video" (como la v2.6.9).
- Nuevo !stickerinfo (solo owner): responde a un sticker con sonido hecho por otro bot y muestra su estructura (sin claves), para ajustar el formato si hiciera falta.

## v2.6.11 — !smusic siempre como sticker
- Ya NO se manda como video cuando WhatsApp rechaza el sticker con sonido.
- Si el sticker animado pasa de ~1 MB, se recomprime solo (menos fps/calidad/tamaño). Si ni así cabe, responde: "❌ No se puede hacer el sticker: el video es demasiado pesado…".
- Si piden más de 10 s de audio (`!smusic canción | 0:30 | 20`), responde que el máximo son 10 s.
- Cualquier otro rechazo responde "❌ No pude hacer el sticker con sonido" con el motivo (sin video).
- config.js: nuevo `SMUSIC_MAX_KB` (por defecto 1000).

## v2.6.12 — !toimg con stickers animados
- El ffmpeg de ffmpeg-static no sabe leer webp animados y ezgif fallaba ("no se obtuvo token"). Ahora se convierte EN LOCAL con sharp (ya estaba instalado): saca los cuadros y ffmpeg arma el mp4. ezgif queda solo de respaldo.
- Lo mismo para stickers fijos → png, y para todo lo que use webp2mp4 / convertWebpToMp4Buffer (también el !smusic al recomprimir stickers animados).

## v2.6.13 — Stickers sin bordes negros y con más calidad
- El relleno para dejar el sticker cuadrado salía NEGRO (el video está en yuv420p, sin transparencia). Ahora se pasa a rgba antes del pad → bordes transparentes. Arreglado también en !s con videos.
- !smusic con video: detecta y recorta las franjas negras que trae el propio video (cropdetect) antes de hacer el sticker.
- !smusic con video: empieza en calidad alta (15 fps, q80, escalado lanczos) y solo baja si no cabe en el límite de peso.

## v2.6.14 — !smusic: sticker lleno
- Ahora el sticker llena TODO el cuadrado (como los stickers de otros bots): el video/foto se agranda y se recorta lo que sobra a los lados, centrado. Sin bordes.
- Las franjas negras del propio video se recortan antes.
- config.js → SMUSIC_FIT: "cover" (lleno, por defecto) o "contain" (video entero con bordes transparentes).
