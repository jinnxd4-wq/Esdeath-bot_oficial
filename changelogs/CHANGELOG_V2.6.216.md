# Esdeath v2.6.216 — CDN 24 horas

Lo que el bot sube al Permafrost CDN ahora dura **24 horas** (antes 7 días): `!tourl`, `!removebg`, `!shazam`/`!whatmusic` y demás subidas temporales. Las fotos de una sola vista, `!hd` y las ediciones ya duraban 24 h.

Los **banners** (`!setbanner`, menú) siguen **permanentes**, si no el menú se quedaría sin imagen al día siguiente.

Ojo: si en el panel de ByteNode hay una variable `PERMAFROST_RETENTION`, esa manda sobre config.js. Bórrala o ponla en `1d`.

Incluye v2.6.214 y v2.6.215. Acumulativa sobre v2.6.204.
