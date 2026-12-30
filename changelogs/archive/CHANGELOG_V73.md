# Esdeath v2.6.73 — parche sobre la 2.6.72 de prueba (Baileys oficial)

La 2.6.72 aún no se desplegó: la 2.6.73 la sustituye para la prueba en
ByteNode. Sigue con `@whiskeysockets/baileys` **7.0.0 fijada exacta**
(la estable; no bajar a rc14) y con todas las adaptaciones de la 72
(lista del menú explícita, `!smusic` con campos proto manuales, packs
de stickers, álbumes). Este parche añade tres arreglos:

## 1. La limpieza de sesiones ya no borra archivos que Baileys 7 necesita

`lib/authCleanup.js` purgaba por antigüedad los `device-list-*.json`.
Baileys 7 necesita esos archivos (y los `lid-mapping-*` y `tctoken-*`)
para el mapeo LID/dispositivos: borrarlos puede romper el descifrado
y la identidad, y contribuir a las re-vinculaciones. Ahora
`isPurgeableSessionFile` nunca purga `device-list-*`, `lid-mapping-*`
ni `tctoken-*` (mismo refuerzo que ya tenían `pre-key-*` y
`app-state-sync-*`). Lo prescindible de siempre (`session-*`,
`sender-key-*` viejos) se sigue purgando igual, con el mínimo de 30
días.

## 2. Remitente @lid en privado: se reconoce por su número real

En chats privados, `sender` era el `remoteJid` tal cual y el número
real (`__senderPn`) solo se resolvía en grupos. Cuando WhatsApp
direcciona el privado por `@lid`, el owner no se reconocía y la
economía/premium quedaban bajo los dígitos del `@lid` (un usuario
fantasma). Ahora el handler resuelve el número real también en
privados: primero el `remoteJidAlt` que WhatsApp adjunta en la clave
del mensaje y, si no viene, el mapa LID→PN de Baileys
(`getPNForLID`). En privado la identidad pasa a ser el número real
(owner, economía, premium, cooldowns); las respuestas siguen yendo
al chat `@lid` como siempre. En grupos no cambia nada (`sender`
intacto, `__senderPn` como antes). Helpers puros nuevos en
`lib/resolvePhone.js`: `pickAltPnJid` y `normalizePnJid`.

## 3. Crédito de hosting en el menú (HOST_CREDIT)

El config de ByteNode ya traía `HOST_CREDIT: "Powered by ByteNode"`
pero el código no lo leía. Ahora:

- `config.js` declara `HOST_CREDIT: ""` (vacío por defecto) y el loop
  de siempre lo puentea a `process.env` solo si trae texto; la
  variable del panel gana.
- El menú muestra una línea de crédito `⚡ <texto>` en la lista de
  categorías y en la caja de cierre del menú completo (principal y
  sub-bots), solo si `HOST_CREDIT` no está vacío. Sin crédito, el
  menú queda byte a byte como siempre. Respeta el nombre configurado
  del bot (Denia) y los límites: la cabecera no se toca (≤1024) y el
  texto único se compacta con el sistema existente (≤65 536).

## 4. Auditoría exhaustiva de compatibilidad con Baileys 7.0.0

Jinn pidió verificación de que el Baileys oficial funciona con
absolutamente todo el bot. Se inventariaron TODOS los puntos de
contacto desde el código (main.js, subbots-engine.js, lib/, plugins/,
web/) y cada uno se verificó contra el paquete real
`@whiskeysockets/baileys@7.0.0` instalado (tipos .d.ts + proto en
runtime + construcción/codificación/decodificación de cada mensaje).
El inventario y las pruebas viven en `tests/baileysFullCompat.test.js`
(214 checks; forma parte de `test:plus` y falla si alguien añade un
método/campo nuevo sin verificar).

### Matriz: punto de contacto → verificado offline / adaptado / solo-en-vivo

| Punto de contacto | Estado | Cómo se verificó |
|---|---|---|
| Imports (makeWASocket, useMultiFileAuthState, makeCacheableSignalKeyStore, DisconnectReason, fetchLatest*, downloadMediaMessage, downloadContentFromMessage, generateWAMessageFromContent, prepareWAMessageMedia, proto, generateMessageIDV2, delay) | ✅ verificado | Existen en el paquete real; DisconnectReason con valores exactos (401/403/408/411/428/440/500/515) |
| Opciones de makeWASocket (12: version, auth, getMessage, msgRetryCounterCache, browser, syncFullHistory, markOnlineOnConnect, keepAliveIntervalMs, shouldIgnoreJid, generateHighQualityLinkPreview, cachedGroupMetadata, shouldSyncHistoryMessage…) | ✅ verificado | Todas en SocketConfig de la 7.0.0 |
| Auth (useMultiFileAuthState, saveCreds, creds.registered, makeCacheableSignalKeyStore) | ✅ verificado | Sesión real creada en carpeta temporal: creds.json escrito, keys get/set |
| Eventos ev.on (connection.update, creds.update, messages.upsert, messages.update, groups.update, group-participants.update) | ✅ verificado | Todos en BaileysEventMap; formas de payload (ConnectionState con qr/lastDisconnect, WAMessageUpdate, participantes como GroupParticipant[]) en los tipos |
| Métodos de envío (sendMessage, relayMessage con messageId/statusJidList) | ✅ verificado | Tipos + construcción de cada contenido (abajo) |
| Texto con menciones, quoted | ✅ verificado | generateWAMessage + encode/decode: mentionedJid, stanzaId y quotedMessage sobreviven |
| Imagen, vídeo (gifPlayback), audio, nota de voz (ptt), sticker, documento | ✅ verificado | Construcción con subida simulada: mediaKey/directPath/caption/fileName sobreviven al encode/decode |
| viewOnce (envío) | ✅ verificado | Sale envuelto en viewOnceMessageV2 |
| Encuesta (poll) | ✅ verificado | pollCreationMessageV3 con opciones y messageSecret |
| Reacción, edición, borrado | ✅ verificado | reactionMessage; protocolMessage MESSAGE_EDIT (14) y REVOKE (0) |
| Estado de texto (backgroundColor/font) | 🔧 adaptado | Iban en el contenido y Baileys (fork y oficial) los descartaba en silencio: ahora van en las opciones de sendMessage y el estado sale con color/fuente |
| Álbum (contenedor + items con albumParentKey) | ✅ verificado | albumMessage con conteos; item con messageAssociation MEDIA_ALBUM (1) y parentMessageKey |
| Lista del menú (listMessage explícito) | ✅ verificado offline · ⚠️ aceptación en vivo | Construcción+encode/decode con secciones/filas/footer intactos; que WhatsApp la muestre como lista tocable se confirma en ByteNode |
| Botón cta_copy (interactiveMessage + nativeFlowMessage en viewOnceMessage) | ✅ verificado offline · ⚠️ aceptación en vivo | Botón y copy_code sobreviven al encode/decode; el tap real se confirma en ByteNode (hay fallback a texto si falla) |
| Pack de stickers (stickerPackMessage + subida MMS propia) | ✅ verificado offline · ⚠️ aceptación en vivo | Todos los campos del pack y de cada sticker existen en el proto y sobreviven; refreshMediaConn devuelve hosts/auth; que WhatsApp acepte el pack y su miniatura se confirma en ByteNode |
| !smusic sticker con sonido (modos sticker y sticker-inner) | 🔧 adaptado (2.6.72) + ✅ verificado | El proto oficial no trae audioStickerMessage (134) ni StickerMessage.audioMessage (26): lib/protoPatch.js los codifica/recupera a mano; ida y vuelta con el camino real del bot (buildAudioStickerContent) en ambos modos, y lectura del audio entrante recuperado |
| Contactos vCard (!owner/!angel) | ✅ verificado | contactMessage con displayName y vcard (waid) intactos |
| PTV saliente ({video, ptv:true}) y descarga PTV | ✅ verificado | ptvMessage construido; getContentType→ptv y HKDF "WhatsApp Video Keys" |
| Descargas (downloadMediaMessage buffer/stream, downloadContentFromMessage image/video/audio/document, reuploadRequest=updateMediaMessage) | ✅ verificado offline · ⚠️ red en vivo | Tipos y HKDF presentes; la descarga real depende del CDN de WhatsApp (prueba en vivo con !vv/!sticker) |
| Grupos (groupMetadata, groupParticipantsUpdate, groupSettingUpdate, groupInviteCode/Revoke, groupCreate, groupLeave, groupAcceptInvite, groupGetInviteInfo, groupUpdateSubject/Description, groupFetchAllParticipating) | ✅ verificado | Todos en los tipos 7.0.0; participantes con id/lid/phoneNumber/admin/isAdmin/isSuperAdmin |
| Perfil y presencia (profilePictureUrl, updateProfilePicture/Status/Name, sendPresenceUpdate, readMessages, onWhatsApp, requestPairingCode) | ✅ verificado | Todos en los tipos 7.0.0 |
| Newsletter (newsletterMetadata, newsletterFollow, contextInfo forwardedNewsletter/externalAdReply) | ✅ verificado offline · ⚠️ respuesta en vivo | Métodos y campos del proto presentes; la respuesta real del servidor se confirma en vivo |
| LID (signalRepository.lidMapping.getPNForLID, remoteJidAlt/participantAlt, evento lid-mapping.update) | ✅ verificado | En tipos y proto; camino DM probado en tests/lidDm73.test.js |
| Lectura entrante: listResponse/buttonsResponse/templateButtonReply (taps), interactiveResponseMessage.nativeFlowResponseMessage (paramsJson vía getMessageText), conversation/extendedText/captions | ✅ verificado | Decode + funciones reales del bot (menuTapToCommand, getMessageText) sobre mensajes decodificados |
| Lectura viewOnce (V/V2/V2Extension, deviceSent, edited, protocolMessage.editedMessage, ephemeral) | ✅ verificado | inspect/unwrap reales de lib/viewOnceCache sobre mensajes decodificados |
| Lectura álbum entrante | ✅ verificado | Contenedor+item decodificados entran al msgStore real y getAlbum los reúne |
| Lectura protocolMessage REVOKE/EDIT (anti-delete), messageStubType | 🔧 adaptado | Enum verificado (REVOKE=0, MESSAGE_EDIT=14, STATUS_MENTION=25; StubType 27/28/32): el mapeo de bienvenidas ya no usa 20/21/31 (crear grupo/cambiar asunto/invitar) y el anti-status busca el tipo 25 en vez del 14 |
| Lectura pollUpdateMessage / reactionMessage entrantes | ✅ proto verificado (el bot no los parsea) | Campos presentes y decodificables; getAggregateVotesInPollMessage disponible si se quieren contar votos |
| !broadcast con sock.store | 🔧 adaptado | sock.store no existe sin makeInMemoryStore (ni fork ni oficial; el bot nunca lo enlazó) y el comando siempre decía "No hay chats": ahora cae a groupFetchAllParticipating (grupos del bot) |
| fetchLatestWaWebVersion/fetchLatestBaileysVersion | ⚠️ solo-en-vivo | Funciones presentes; consultan red (el bot ya cae de una a otra si fallan) |
| Conexión real (QR, pairing, reconexiones 440/401, recepción en vivo) | ⚠️ solo-en-vivo | Solo lo confirma la prueba de 24–48 h en ByteNode con el principal |

### Adaptaciones de esta auditoría (además de los 3 arreglos)

- `!gstatus` de texto: `backgroundColor`/`font` pasan del contenido
  a las opciones de `sendMessage` (en el contenido se perdían en
  silencio, también con el fork).
- Bienvenidas por stub: solo 27 (ADD), 28 (REMOVE) y 32 (LEAVE);
  fuera 20/21/31, que despedían a quien cambiaba el asunto del grupo
  y daban la bienvenida a invitados que aún no entraban.
- Anti-status: detección por `protocolMessage` tipo 25
  (STATUS_MENTION_MESSAGE) y `groupStatusMentionMessage` de Message;
  fuera las señales muertas (tipo 14 y campos que el proto no trae).
- `!broadcast`: sin `sock.store`, destinatarios = grupos del bot vía
  `groupFetchAllParticipating`.

## Cómo probarla en ByteNode (junto a la matriz de la 2.6.72)

1. Desplegar la 2.6.73 con el config de ByteNode (trae
   `HOST_CREDIT: "Powered by ByteNode"`), principal solo 24–48 h.
2. `!version` debe decir **2.6.73**.
3. `!menu`: la lista de categorías muestra `⚡ Powered by ByteNode`;
   tocar **Menú completo**: la caja de cierre trae la misma línea.
   En un servidor sin `HOST_CREDIT` (OptiShield/Cafirexos) el menú
   se ve como siempre, sin crédito.
4. Identidad LID/PN en privado: `!bal` en el privado del bot debe
   mostrar la cuenta de siempre (no una nueva en 0); `!gentoken`
   desde el privado del owner debe funcionar (owner reconocido).
5. Matriz de la 72: `!ping`, `!menu` tocando categorías, `!play`,
   `!vv`, `!tovideo`, `!smusic` (foto con canción 30 s y vídeo con
   su audio: debe sonar al tocarlo), pack de stickers, álbumes.
6. Puntos solo-en-vivo de la auditoría: la lista del menú se ve
   tocable y los taps responden; el botón "Copiar código" de
   `!code` copia; un pack de stickers se instala y se ve su
   miniatura; `!gstatus` de texto sale con fondo verde; `!broadcast`
   llega a los grupos; cambiar el asunto de un grupo ya NO despide
   a nadie; descargas reales (`!vv`, `!sticker` citando media).
7. Tras 24 h, revisar `data/disconnect-log.json`: códigos de caída
   (401/403/411/440/badSession) para confirmar la causa de las
   re-vinculaciones. Respaldo: volver a la 2.6.71.

## Tests

- Nuevos: `tests/lidDm73.test.js` (23 checks: mensaje falso DM @lid +
  remoteJidAlt → owner reconocido y economía bajo el número real),
  `tests/hostCredit73.test.js` (puente de config) y
  `tests/baileysFullCompat.test.js` (214 checks: inventario exhaustivo
  de puntos de contacto contra el paquete real 7.0.0; en `test:plus`).
- `tests/menu-runtime.test.js` escenarios 20–21: crédito visible con
  `HOST_CREDIT` y menú byte a byte idéntico sin él.
- `tests/session-hardening.test.js`: device-list/lid-mapping/tctoken
  nunca purgables.
- Suites completas `test:plus` y `test:ai` en verde, verificadas
  desde el zip extraído.
