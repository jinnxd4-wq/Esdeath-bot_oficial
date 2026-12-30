# Esdeath v2.6.207 — Cupo 320 + API 1.6.1 (2026-12-28)

- **Cupo de sub-bots: 220 → 320** (`MAX_SUBBOTS` en config.js). Se ve en `!code`, `!sublist` y en el menú.
  - Ojo: si en el panel de ByteNode tienes la variable `MAX_SUBBOTS` puesta, esa manda sobre config.js: cámbiala a 320 o bórrala.
  - 320 es el cupo de vínculos; memGuard sigue cuidando la RAM (pausa los subs inactivos y los reactiva solos).
- **API nueva (ES-DEATH.API 1.6.1 en Altare):** la búsqueda de YouTube (`/search/yt` y `/api/youtube/search`, las que usan `!play`, `!mp4`, `!ytsearch`, `!spotify`) va primero por el carril rápido Innertube (4 s, caché 5 min) en vez del HTML (20 s). Trae canal, duración y vistas. El bot no necesita cambios para eso: es la misma ruta y el mismo formato.
- Acumulativa sobre v2.6.204: incluye todo lo de v2.6.205 y v2.6.206.
