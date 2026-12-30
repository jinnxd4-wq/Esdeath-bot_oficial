# Esdeath v2.6.88 — Baileys itsliaaa 0.5.6 + guardia de disco + arreglos

Base: la v2.6.87 de Jinn (motor de sub-bots reconstruido + `!smusic` 60 s).
Esta versión la deja lista para producción y para Nodaroo.

## Baileys

- `@whiskeysockets/baileys` → alias a **`@itsliaaa/baileys@0.5.6`** (fijada,
  sin `latest`). La 0.3.18-final de la 87 tenía una vulnerabilidad de
  suplantación de mensajes (GHSA-qvv5-jq5g-4cgg); la 0.5.6 la corrige.
- `better-sqlite3` vuelve a `^12.2.0`: la 0.5.6 acepta `>=11` (con la
  0.3.18 el `npm install` fallaba por conflicto de peers).
- El fork trae nativos `audioStickerMessage` (134) y
  `StickerMessage.audioMessage` (26): `lib/protoPatch.js` queda no-op,
  verificado con ida y vuelta de proto (menú single_select y sticker
  con sonido).
- `index.js`: el auto-install ahora detecta si la versión instalada de
  Baileys no es la fijada en package.json y reinstala solo (antes solo
  miraba dependencias web ausentes; un cambio de versión no se aplicaba).

## Guardia de disco (el ENOSPC de ByteNode)

La 87 traía el diskGuard viejo (v2.6.62). Ahora:

- Revisión al arrancar y cada 15 min, por niveles (aviso <1 GB o >80%;
  crítico <300 MB o >90%).
- Limpieza segura recursiva de `tmp/`/`temp/`, temporales huérfanos del
  /tmp del sistema con prefijos del bot, `data/viewonce` viejo, logs de
  errores viejos; en crítico también zips viejos de la raíz y la caché
  de npm. Nunca toca `auth_info*` ni el resto de `data/`.
- Nuevo comando **`!disk`** (alias `!disco`, `!espacio`, solo owner):
  espacio libre y carpetas que más pesan desde WhatsApp; si está bajo,
  limpia en el acto y dice cuánto liberó.

## Arreglos

- **PTV mal clasificado**: `unwrapViewOnce` aliasa `ptvMessage`→
  `videoMessage` y eso hacía que `getQuotedVideoInfo`/
  `getDirectVideoInfo` marcaran las notas de vídeo como vídeo normal
  (`isPtv: false`). Ahora ptv se comprueba antes que video.
- **`!vv`**: cuando el mensaje sí se guardó pero WhatsApp no deja
  descargar el media, el error ahora lo dice claro («El bot sí guardó
  el mensaje…») en vez de sugerir que no se capturó.
- Tests actualizados al contrato actual: `menuList76` (primer intento
  sin viewOnce, v2.6.86), `menuCoverage` (+`!disk` en OWNER),
  `fruit-runtime` (ya no asume que falta node-fetch) y nuevo
  `diskGuard85` en `test:plus`.

## Verificación

- `test:plus` completo en verde (por partes en esta máquina: el lote de
  ffmpeg agota la RAM del sandbox; cada archivo pasa por separado) y
  `test:ai` en verde.
- Arranque local: vigilante activo, «📦 Librería WhatsApp:
  @itsliaaa/baileys@0.5.6», panel web arriba, pide vinculación.

## Pendiente en vivo (tras desplegar)

`!version` (2.6.88), `!menu` (botón y `!menu cats`), `!smusic` con
sonido, `!vv` con foto nueva, `!disk`, un sub-bot reconectando y
`data/disconnect-log.json` si algo se cae (440 = otra copia con el
mismo número; no vincular el principal en Nodaroo mientras corre en
ByteNode).
