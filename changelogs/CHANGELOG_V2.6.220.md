# Esdeath v2.6.220 · "Tres núcleos"

Acumulativa sobre v2.6.204 (incluye todo hasta v2.6.219 · Baileys 7.3.1).

## Qué cambia

Antes, el principal y **todos** los sub-bots vivían en **un solo proceso** de Node, o sea en **un solo núcleo**. Con muchos subs conectados, el cifrado, los sockets y las reconexiones le quitaban tiempo al principal.

Ahora el bot usa **3 procesos** (con `FLEET_WORKERS=2`):

| Proceso | Qué hace |
|---|---|
| **Principal** (`index.js` → `main.js`) | El número principal, **todos los comandos** (economía, gacha, niveles, IA, stickers, ffmpeg, descargas), el panel web y **todos los datos** (`data/`). |
| **Worker 1** (`fleet-worker.js`) | Las **conexiones** (sockets de WhatsApp, cifrado Signal, sesión, reconexión, vinculación) de la mitad de los sub-bots. |
| **Worker 2** (`fleet-worker.js`) | Las conexiones de la otra mitad. |

- Cada sub siempre va al mismo worker (reparto fijo por su número).
- Los mensajes que reciben los subs se pasan al principal, que responde con el mismo código de siempre. Por eso no cambia ningún comando y no hay dos procesos escribiendo los mismos archivos de datos.
- Si un worker se cae, el principal **no se cae**. Avisa en consola, lo vuelve a abrir (espera de 1 s a 30 s) y reconecta sus subs con el ritmo normal de arranque.
- Al apagar o reiniciar, el principal cierra los workers. Una sesión **nunca** se abre en dos procesos a la vez (eso daba el error 440).
- Sin límites ni pausas nuevas en los envíos. El gacha va igual de rápido.
- El tope de 320 subs no cambia, y los subs inactivos se siguen pausando igual.
- La RAM que vigila memGuard es la **suma** de los 3 procesos.

Archivos nuevos: `fleet-worker.js`, `lib/fleetMaster.js`, `lib/fleetWire.js`.
Archivos tocados: `subbots-engine.js`, `lib/authBackup.js`, `lib/viewOnceCache.js`, `lib/msgStore.js`, `lib/memGuard.js`, `plugins/version.js`, `plugins/servidor.js`, `config.js` (`FLEET_WORKERS`), `package.json`.

## ¿ffmpeg sigue igual?

Sí. ffmpeg, sharp, los stickers con audio (`!smusic`), `audioSticker`, la normalización de vídeo, las tarjetas de bienvenida, el TTS y los comandos de la IA se siguen ejecutando **en el principal**, igual que en v2.6.219:
- Las rutas son las mismas (`ffmpeg-static` si tiene libwebp; si no, el `ffmpeg` del sistema).
- La carpeta temporal es la misma (`tmp/` del bot).
- El límite de vídeos a la vez tampoco cambia.

Los workers solo heredan el entorno (PATH, TMPDIR) para lo que Baileys hace por dentro al enviar media, como las miniaturas. Sus archivos temporales usan nombres aleatorios, así que no chocan entre procesos.

## Antes de instalar (importante)

1. En el panel de ByteNode, **apaga** el bot.
2. Haz una copia de seguridad de las carpetas **`auth_info`**, **`auth_info_subbots`** y **`data`**. Puedes descargarlas o comprimirlas en un zip dentro del mismo servidor.
3. Sube `esdeath-v2.6.220-update.zip` y descomprímelo en la carpeta del bot, reemplazando los archivos.
4. Enciende el bot.

## Cómo comprobar que funciona

En la consola, al arrancar, deben salir líneas como estas:
```
🧩 Flota: modo 3 procesos activado (FLEET_WORKERS=2) · principal pid …
🧩 Flota: N sub-bot(s) guardados → worker 1: X · worker 2: Y
🧩 Flota: worker 1 listo (pid …).
🧩 Flota: worker 2 listo (pid …).
```
Además, cada cierto tiempo memGuard muestra `🧩 flota: principal X MB · w1: N subs Y MB · w2: M subs Z MB · total T MB`.

En WhatsApp:
- `!version` → debe decir **2.6.220** y mostrar `▸ Procesos: 3`, con los subs y la RAM de cada worker.
- `!servidor` → también muestra la línea de procesos.

## Volver a como estaba (1 solo proceso)

- **Panel de ByteNode:** crea o cambia la variable **`FLEET_WORKERS`** a **`0`** y reinicia.
- O en **`config.js`:** `FLEET_WORKERS: "0"` y reinicia.

⚠️ Si la variable existe en el panel, **gana sobre `config.js`**.
Con `0`, el bot funciona exactamente como v2.6.219 (todo en un proceso).

## RAM

Cada worker gasta unos 120–180 MB de base (Node + Baileys). Es una estimación, no está medido en el servidor real. En total puede caber algún sub menos a la vez (10–20) antes de que memGuard pause los inactivos.

## Qué se probó y qué no

Probado aquí con sockets **falsos** (sin WhatsApp, 38 de 38 pruebas OK):
- reparto en 2 procesos;
- mensajes que llegan al principal con su formato intacto (protobuf, Long, Buffer);
- envíos de 300 KB;
- errores de WhatsApp;
- reconexión;
- vinculación por código;
- `!delsubbot` y detener sub;
- caída de un worker con reconexión automática;
- cierre limpio sin procesos huérfanos;
- nunca una sesión abierta en dos procesos;
- `FLEET_WORKERS=0` deja todo como antes.

También se probó la conversión de mensajes con la librería protobuf real de Baileys 7.3.1.

**No probado:** con WhatsApp real ni en ByteNode. Revisa la consola, `!version` y que los subs respondan. Si algo raro pasa, `FLEET_WORKERS=0` y reinicia.
