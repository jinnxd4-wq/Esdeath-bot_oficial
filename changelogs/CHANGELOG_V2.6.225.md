# Esdeath v2.6.225 «Más seguro» — 2026-12-30

Acumulativa sobre la v2.6.224 «Álbumes HD» (trae todo lo anterior: 222, 223 y 224).
Sale de la revisión de la 224 (`mejoras-v2.6.224.md`). Son cambios pequeños de seguridad y limpieza.
**No cambia:** Baileys, la caché de mensajes, `MAX_SUBBOTS` (260), `FLEET_WORKERS` (2), la admisión de subs,
el gacha (sin límites ni pausas), `!play`/`!mp4`, la identidad @lid ni el XP.

## Seguridad

1. **`!get` / `!fetch` ya no pueden tumbar el bot.** Antes cualquiera podía pedir un archivo enorme o un
   stream sin fin (si el servidor no mandaba el tamaño, se bajaba todo a la RAM) o leer direcciones internas
   del servidor (`127.0.0.1:25504`, IPs privadas de ByteNode, `169.254.169.254`).
   Ahora (nuevo `lib/safeFetch.js`):
   - Corta la descarga **mientras llega** al pasar de **60 MB** (también respuestas *chunked* y comprimidas).
   - **30 s** como máximo en total.
   - Bloquea localhost, IPs privadas/internas, link-local/metadata, CGNAT, IPv6 locales y formas raras
     (`2130706433`, `0x7f.1`…). Resuelve el DNS y revisa **todas** las IPs, y se conecta solo a la IP revisada
     (sirve contra *DNS rebinding*). Cada redirección se vuelve a revisar; máximo 5.
   - Sigue abierto a todos; los errores salen en español, sin datos técnicos.
2. **Descargas por enlace con la misma protección:** `!sticker <url>` (20 MB, 30 s), `!setvideogif <url>`
   (50 MB, 120 s) y el zip de `!gitclone` (90 MB, 120 s).
3. **`!exec`/`!ex`/`!e`, `!shell`/`!r`, `!addowner` y `!delowner`/`!removeowner`: solo Jinn.**
   Se reconoce a Jinn por su número aunque WhatsApp mande @lid, sufijo de dispositivo o el mensaje salga de su
   propio teléfono (mismas identidades que ya usa el bot para los owners). Los demás owners conservan todo
   lo demás y pueden seguir viendo `!owners`. Mensaje: «🚫 Este comando es solo para el owner principal (Jinn).»
4. **ffmpeg con tiempo máximo:** 120 s por proceso (variable `FFMPEG_TIMEOUT_MS`, mínimo 10 s). Si se cuelga:
   SIGTERM, a los 4 s SIGKILL, y se borra el archivo a medias. **No** hay cola: todo sigue en paralelo como antes.

## Rendimiento y limpieza

5. **`owners.json` en memoria.** Antes se leía del disco en cada mensaje. Ahora se lee una vez, se revisa su
   fecha como mucho cada 2 s (si lo editas a mano en el panel, se nota solo) y al añadir/quitar owners se
   actualiza al instante.
6. **Errores limpios.** Los ~44 mensajes «🔧 Detalle técnico» (y 4 más con el error crudo) ahora dan una pista
   corta en español (tardó demasiado / servicio saturado / bot no es admin / sin conexión / sin resultados).
   El error completo sale en la consola del panel.
7. **`temp_audio/` se limpia sola** cada 30 min: borra solo archivos de esa carpeta con más de 2 h
   (además de la limpieza que ya hacía el guardián de disco cuando el disco está bajo).

## Menú

8. - Entran al menú los **30 comandos que faltaban** (+3 alias más que salieron al revisar): `!economy`,
     `!comunidad` y alias, `!menuaudio`/`!audioslista`/`!menuadios`, `!stickermov`/`!smov`, `!stickermusic`/
     `!musicsticker`/`!stickersonido`, `!hentai`/`!ecchi`/`!trap`/`!nekohentai`, `!animetrending`,
     `!sellbusiness`/`!venderbiz`, `!upgradenegocio`/`!upgradebusiness`, los alias de quitar premium,
     `!delcustom`/`!quitarcomando`/`!borrarcomando`, `!ordenes`/`!orders`/`!orden` y `!ordenimperio`.
     `!puto` (comando creado por la IA) sale en «Comandos personalizados», como todos los custom.
   - `!exec` y `!shell` dicen «Solo Jinn» en el menú.
   - **`!menu economia` ya funciona**: antes no encontraba la sección (su cabecera es distinta) y mandaba el menú
     entero. El aspecto del menú no cambia.
   - En IMPERIO, `!orden` (que es para las órdenes de Jinn) se cambió por `!ordenimperio` (la frase del Imperio).
   - **10 nombres tapados:** el comando del núcleo ya era el que respondía y es el que la gente usa, así que
     **se queda igual**; se quitó el nombre repetido del plugin y de su ayuda para que no engañe:
     `!count` (contador de mensajes; el de contar letras sigue en `!contar`/`!chars`), `!reverse` (efecto de
     audio; texto al revés en `!reverso`/`!alreves`), `!elegir` (Pokémon; elegir al azar en `!pick`/`!elige`),
     `!groupinfo`, `!invocar`/`!invoke` (ritual de economía), `!dominio` (info de un dominio web),
     `!palabras` (cadena de palabras), `!espacio` (disco, solo owner) y `!listanum` (miembros por prefijo).
   - `!freeze`/`!congelar`/`!rangoimperio` estaban en dos plugins; responde el de siempre (`esdeathExtra.js`) y
     se quitaron del otro. Ya no sale el aviso de duplicados al arrancar.

## Código muerto

9. - Fuera 17 funciones de `main.js` que nadie usaba (helpers viejos de reacciones, búsquedas de YouTube
     viejas, etc.) y el código inalcanzable de `checkPinterestLimit`.
   - Fuera `lib/akinatorClient.js`, `lib/deepseek.js` y `lib/ytdlp.js` (nadie los cargaba; ytdlp iba contra
     «!play solo APIs»).
   - Twitter: el respaldo de tweeload ya no lee una cabecera de un pastebin ajeno.

## Panel (sin código)

10. **Pon la variable `TRUST_PROXY=1` en el panel de ByteNode** (si aún no está). La web va detrás del Worker
    de Cloudflare: sin esa variable todos los visitantes cuentan como la misma IP, así que con 5 registros en
    una hora nadie más puede registrarse y un solo abusón bloquea el login de todos. Con ella, cada visitante
    cuenta con su IP real.

## Borrar a mano en el servidor (el zip no borra archivos)

Nuevos de esta versión:
- `lib/akinatorClient.js`
- `lib/deepseek.js`
- `lib/ytdlp.js`

Pendientes de la 222 (si aún no los borraste):
- carpeta `bot/`
- `esdeath.js` (el de la raíz)
- `lib/freeAi.js`, `lib/gachaExtra.js`, `lib/mediaProbe.js`, `lib/rateLimit.js`, `lib/youtube-scraper.js`, `lib/ytFast.js`

Si se quedan, no pasa nada: nadie los carga.

## Pruebas (sin WhatsApp real)

- Nuevas: `sec225.test.js` (servidores locales + DNS falso: bloqueos, redirecciones, rebinding, topes con
  chunked y gzip, timeouts; solo-Jinn con todas las formas de identidad; caché de owners; ffmpeg colgado falso;
  limpieza de temp_audio; menú; código muerto; versión).
- `tests/menuCoverage.test.js`: 0 fallos (antes 8).
- Las de siempre de la 224 y la flota con sockets falsos.
- Falta probar en vivo: `!get` con un archivo grande real, `!exec`/`!addowner` desde tu número (y desde otro
  owner), un ffmpeg real largo, y el respaldo de Twitter (tweeload) sin la cabecera del pastebin.

## Instalar

Igual que la 224: descomprimir encima, reemplazar todo y reiniciar. No borrar `auth_info*`, `data/`, banners
ni `node_modules`. `!version` → **2026-12-30 · v2.6.225 Más seguro**.
