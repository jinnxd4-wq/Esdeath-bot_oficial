# Esdeath v2.6.219 — Baileys 7.3.1

El bot deja el fork `@itsliaaa/baileys` 0.5.6 (su autor ya no le agrega nada desde la 0.5.3) y pasa al **Baileys oficial 7.3.1**, que sí se mantiene.

Incluye v2.6.205–v2.6.218. Acumulativa sobre v2.6.204.

## Qué gana el bot
- Librería mantenida: arreglos y cambios de WhatsApp llegan primero aquí.
- Envíos a grupos grandes que ya no se traban esperando a toda la lista.
- Botones, listas y álbumes nativos de la librería, más el arreglo de álbumes en grupos.
- 6 arreglos de seguridad de la 7.3.1.
- **Las sesiones se conservan.** La 7.3.1 lee las sesiones del fork, así que el principal y los sub-bots no tienen que volver a vincularse.

## Qué cambió en el código (lo mínimo, para no romper nada)
- `package.json`: `"@whiskeysockets/baileys": "npm:baileys@7.3.1"`. El nombre que usa el código no cambia.
- Nuevo `lib/baileysCompat.js`. Convierte al formato oficial los atajos que solo entendía el fork:
  - `album: [fotos]` en `!pin` → contenedor + cada foto unida al álbum, sin pausas entre fotos. Sin esto, la 7.3.1 mandaba un álbum vacío sin dar error.
  - Lista `{ text, buttonText, sections }`, que es el respaldo del menú → botón nativo `single_select`.
  - Botones clásicos `buttons` e `interactiveButtons` en `!probarbotones` → botones nativos `quick_reply`.
  - Pack `{ cover, stickers }` en `!stickersearch` → `stickerPack` oficial. Si falla, sigue entrando el respaldo propio de siempre.
  - Todo lo demás (texto, fotos, audios, stickers, reacciones, encuestas, reenvíos…) pasa **igual que antes**.
- El menú principal sigue usando el mismo armado manual que ya funcionaba en vivo.
- `lib/authCleanup.js`: la 7.3.1 guarda cada llave con copia `.bak`. La limpieza ahora borra la copia junto con el archivo viejo, para que la sesión borrada no "resucite".
- Arranque: si la librería no carga, la consola lo dice clarito y explica cómo arreglarlo o cómo volver atrás.
- `index.js`: después de instalar solo, el log muestra la versión nueva y no la vieja.
- `tools/verify-baileys.js`: actualizado para la 7.3.1 y para probar el adaptador.

## Pasos en ByteNode
1. **Respaldo primero** (importante): descarga o copia las carpetas `auth_info`, `auth_info_subbots` y `data`.
2. Sube el zip y extráelo en la carpeta del bot, reemplazando todo.
3. Reinicia el servidor. Al arrancar, el bot ve que la librería cambió y corre `npm install` **solo**. La primera vez tarda un poco más.
   - Si en la consola sale `npm install falló`, escribe `npm install` en la consola y reinicia.
4. En la consola debe salir: `📦 Librería WhatsApp: baileys@7.3.1`
5. En WhatsApp: `!version` → **2026-12-28 · v2.6.219 Baileys 7.3.1**

## Qué probar
- `!menu`: que salga el botón de la lista y que al tocar una categoría responda.
- `!probarbotones`: decir qué letras (A–E) se ven como botón.
- `!pin` con 2 fotos o más: que llegue como álbum.
- `!stickersearch`: el pack instalable.
- `!smusic` / `!saudio`, `!vv`, una descarga con `!play`.
- Vincular un sub-bot con código.
- Algo que mande al canal.
- Un grupo grande: que responda rápido.

## Volver atrás (si algo sale mal)
1. En `package.json` pon otra vez: `"@whiskeysockets/baileys": "npm:@itsliaaa/baileys@0.5.6"`
2. Reinicia. Se reinstala solo; si no, escribe `npm install` en la consola y reinicia.
3. Si después de volver atrás algunos chats salen como "Esperando mensaje", restaura el respaldo de `auth_info` y `auth_info_subbots` del paso 1.
