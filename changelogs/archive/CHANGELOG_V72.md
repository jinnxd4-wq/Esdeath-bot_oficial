# Esdeath v2.6.72 — Baileys oficial (versión de PRUEBA)

**Fecha:** 2026-12-02 · **Base:** v2.6.71 · **Objetivo:** probar si las
caídas con re-vinculación vienen del fork de Baileys.

## Qué cambia

- La librería de WhatsApp pasa de `@itsliaaa/baileys` (fork, instalada con
  `latest` sin fijar) a **`@whiskeysockets/baileys` 7.0.0 oficial, fijada
  exacta** en `package.json` (sin `^` ni `latest`: la versión que se
  instala es siempre la misma).
- Todos los `require` apuntan ahora al paquete oficial. El log de arranque
  imprime la librería y su versión reales.
- **No cambia ningún comando ni comportamiento visible.** Lo único que se
  tocó además del nombre del paquete son tres adaptaciones internas para
  que funciones que el fork resolvía "por atajo" sigan funcionando igual
  con el oficial (ver matriz).

## Por qué

El bot se cae seguido y hay que volver a vincular. El fork iba por detrás
del protocolo actual de WhatsApp; el oficial 7.0.0 trae el protocolo al
día (incluye mejoras de LID). Si las caídas eran por sesiones invalidadas
(401/403/411/badSession), el oficial debería reducirlas. Si eran por una
segunda copia del bot con el mismo número (440) o porque el hosting mata
el proceso, cambiar de librería no lo arregla: eso se confirma con
`data/disconnect-log.json` tras la prueba.

## Matriz de compatibilidad (verificada contra la 7.0.0 real)

Verificación hecha instalando la 7.0.0 y probando generación/lectura de
mensajes, tipos y métodos; los stickers con sonido se probaron además
decodificando con el proto del fork como oráculo.

### Soportado tal cual (sin tocar código)

- Conexión y autenticación: `makeWASocket`, `useMultiFileAuthState`,
  `makeCacheableSignalKeyStore`, código de emparejamiento
  (`requestPairingCode`) y QR.
- Sesiones: el formato de carpeta es el mismo (`creds.json` +
  `app-state-sync-key-*.json`, `pre-key-*`, `session-*`, `sender-key-*`),
  así que las sesiones existentes se conservan.
- `DisconnectReason`: loggedOut 401, forbidden 403, timedOut 408,
  connectionLost 408, multideviceMismatch 411, connectionClosed 428,
  connectionReplaced 440, badSession 500, restartRequired 515 — iguales a
  los que el bot espera; el manejo de badSession/440/credenciales no
  cambia.
- Eventos `sock.ev` usados: `connection.update`, `creds.update`,
  `messages.upsert`, `messages.update`, `messages.delete`,
  `groups.update`, `group-participants.update`, `presence.update`,
  `chats.*`, `contacts.*`, `message-receipt.update`,
  `messaging-history.set`, `call`.
- Opciones de `makeWASocket` usadas (browser, auth, logger, getMessage,
  msgRetryCounterCache, syncFullHistory, markOnlineOnConnect,
  generateHighQualityLinkPreview, cachedGroupMetadata,
  shouldSyncHistoryMessage, keepAliveIntervalMs, shouldIgnoreJid…).
- Botones nativos: `sendCopyableCode` (cta_copy) genera y codifica igual;
  lectura de `nativeFlowResponseMessage.paramsJson`,
  `listResponseMessage`, `buttonsResponseMessage` y
  `templateButtonReplyMessage`.
- Encuestas: creación (genera `pollCreationMessageV3`) y lectura
  V/V2/V3 + `pollUpdateMessage`.
- View-once: lectura y desempaquetado de `viewOnceMessage`,
  `viewOnceMessageV2`, `viewOnceMessageV2Extension`, `deviceSentMessage`
  y `editedMessage` (el `!vv` de la 2.6.70 sigue igual).
- PTV / notas de vídeo: lectura `ptvMessage` y descarga (la oficial
  descarga PTV con la etiqueta de vídeo; el bot ya descarga como
  vídeo/documento). `!tovideo` intacto.
- Reacciones, ediciones y borrados (`{ react }`, `{ edit }`,
  `{ delete }` generan `reactionMessage`/`protocolMessage` igual).
- Estados: envío a `status@broadcast` con `statusJidList`
  (`!setstatus`/`!gstatus`) y lectura de estados.
- Canal/newsletter: `newsletterMetadata` y `newsletterFollow`.
- Grupos y perfil: `groupMetadata`, `groupParticipantsUpdate`,
  `groupInviteCode`, `groupRevokeInvite`, `groupSettingUpdate`,
  `groupUpdateSubject/Description`, `groupCreate`, `groupLeave`,
  `groupAcceptInvite`, `groupGetInviteInfo`, `profilePictureUrl`,
  `updateProfilePicture`, `updateProfileName`, `updateProfileStatus`,
  `sendPresenceUpdate`, `readMessages`, `onWhatsApp`, `relayMessage`,
  `updateMediaMessage`, `waUploadToServer`, `refreshMediaConn`,
  `sock.end`, `sock.ws`, `sock.user`.
- LID: la oficial trae `remoteJidAlt`, `participantAlt`,
  `addressingMode` y `signalRepository.lidMapping.getPNForLID`; el bot ya
  usa `participantAlt` como respaldo en todas sus lecturas, así que no
  depende de campos solo-del-fork. Las notas de voz llegan como
  `audioMessage` con `ptt:true` (el bot ya lo lee primero).
- Recepción de álbumes (`albumMessage` con conteos y mensajes asociados).

### Adaptado (misma función, camino interno nuevo)

- **Lista del menú** (`!menu` tocable): la oficial ignora el atajo
  `{ buttonText, sections }` de `sendMessage` (lo mandaba como texto y la
  lista se perdía en silencio). Ahora `sendListMessage` construye el
  `listMessage` explícito con el proto y lo relaya. Si WhatsApp lo
  rechazara, el menú sigue cayendo al texto completo como antes.
- **Stickers con sonido** (`!smusic`): la oficial no trae
  `audioStickerMessage` (campo 134) ni `StickerMessage.audioMessage`
  (campo 26) en su proto — sin arreglo, los stickers saldrían sin sonido
  en silencio. Nuevo `lib/protoPatch.js`: al codificar añade esos campos
  a mano y al decodificar los recupera, así el envío suena igual y
  `!msginfo`/`!toimg` siguen viendo el audio de stickers entrantes.
  Probado ida y vuelta decodificando con el proto del fork: el audio
  aparece con su URL/directPath. Los dos modos (`sticker` y
  `sticker-inner`) funcionan.
- **Packs de stickers** (`!pack`): la oficial no conoce los tipos de
  media `sticker-pack`/`thumbnail-sticker-pack` (ni rutas ni claves
  HKDF). `lib/stickerPackSend.js` ahora cifra y sube localmente con las
  etiquetas y rutas correctas (`/mms/sticker-pack`,
  `/mms/thumbnail-sticker-pack`); la miniatura se cifra con la misma
  clave del pack, como antes. Ida y vuelta de cifrado verificada.
- **Álbumes de Pinterest**: la oficial no acepta `{ album: [...] }`.
  Ahora se envía el contenedor con los conteos y luego cada imagen con
  `albumParentKey` (flujo oficial). El respaldo a envíos individuales
  sigue ahí si algo falla.

### En riesgo (a vigilar en la prueba en vivo)

- Que WhatsApp acepte el `listMessage` explícito igual que el atajo del
  fork (si no, el menú cae a texto completo: se nota enseguida en
  `!menu`).
- La miniatura del pack de stickers con la clave compartida (se confirma
  instalando un pack de prueba).
- Akinator sigue dependiendo de la IP del servidor (Cloudflare); en
  ByteNode puede mejorar o no, no depende de Baileys.

## Cómo probarla

1. Desplegar en ByteNode con el config de ByteNode (Node 24).
2. Vincular **solo el bot principal** y dejarlo 24–48 h sin sub-bots.
3. Probar: `!version` (debe decir 2.6.72), `!ping`, `!menu` tocando
   categorías, `!play`, `!vv`, `!tovideo`, `!smusic` citando una foto con
   canción (30 s) y citando un vídeo sin canción (10 s) confirmando que
   el sticker suena al tocarlo, un pack de stickers, un álbum de
   Pinterest y el botón de copiar código.
4. Tras 24 h, revisar `data/disconnect-log.json`: si no hay
   401/403/411/badSession nuevos, la librería era (parte de) la causa.
5. Si todo estable, migrar las sesiones de sub-bots.

## Respaldo

Si algo falla, volver a la **v2.6.71** (zip entregado): las sesiones
usan el mismo formato en ambas librerías, así que el principal no debería
pedir re-vincular al bajar de versión.
