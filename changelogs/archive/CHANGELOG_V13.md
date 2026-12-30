# V13 — Pack 2000 comandos

- **+364 comandos nuevos** (de 1733 a **2097** nombres de comando), todos funcionales y sin APIs externas.
- Nuevos plugins: `extraConv`, `extraFun`, `extraText`, `extraMath`, `extramenu` (la lógica vive en `lib/extraPack.js`).
- `!menuextra` / `!comandosextra`: lista las categorías con ejemplos.
- Categorías: conversores de unidades y bases (198), dados (7), horóscopo por signo (12), hora en 48 ciudades,
  estilos de texto unicode (19), herramientas de texto (21), mates y geometría (37), hashes/codificadores/generadores (20).
- `tools/genExtraPlugins.js` regenera los plugins (omite nombres que ya existan en `main.js` u otros plugins).
- Límite de sub-bots por RAM del servidor: 1 GB → 50, 2 GB → 100, 3 GB o más → 150 (`SERVER_RAM_GB` lo fija; `MAX_SUBBOTS` lo fuerza, ver `lib/ramTier.js`).
- `!vv` corregido: los mensajes de una sola vista se guardan al llegar (`lib/viewOnceCache.js`), así ya no sale "No valid media URL or directPath".
- Cambios de ffmpeg de esta versión (hilos reducidos, reintento, modo lossy y respaldo con sharp en stickers) revertidos: ffmpeg funciona como en la versión base.
- Límite de RAM automático por tier: 850 MB (1 GB), 1700 MB (2 GB), 2550 MB (3 GB o más); `MEM_LIMIT_MB` lo fuerza.
