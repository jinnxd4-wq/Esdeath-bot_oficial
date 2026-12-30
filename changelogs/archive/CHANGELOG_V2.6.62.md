# CHANGELOG v2.6.62 — Textos multilínea, !vv persistente, Akinator propio, anti-caídas y migración opt-in

> Base: v2.6.61. Versión de arreglos: nada de lo que funcionaba cambia
> de comportamiento, salvo lo listado abajo.

## 1. `!setwelcome` / `!setgoodbye` ya no deforman el texto

El parseo de comandos parte el mensaje con `split(/\s+/)` y los comandos
reconstruían el texto con `args.join(" ")`: una ficha multilínea pegada
en `!setwelcome` salía toda corrida en la vista previa y en el envío.

- Nuevo `lib/rawCommandText.js`: `extractRawCommandText(body, usedPrefix)`
  extrae el texto crudo tras el comando conservando saltos de línea y
  Unicode tal cual (solo recorta los extremos).
- Lo usan ahora: `!setwelcome`, `!setgoodbye`, `!setgpdesc`,
  `!avisarprem`, `!avisarsub`, `!broadcast`, `!gstatus`, `!hidetag`,
  `!say`, `!exec` y `!shell` (en código/shell los saltos también
  importan: un comentario `//` ya no se come el resto).
- Los plugins reciben `ctx.rawText` (el `ctx.text` de siempre no
  cambia): `!confesar`, `!decreto` y `!nota`/`!tarea` conservan sus
  saltos de línea.
- Los comandos de una sola línea (nombres, prefijo, lema, moneda…) no
  se tocaron. `reset` y el mensaje sin argumentos quedan igual.

## 2. `!vv` ya no se olvida al reiniciar

La caché de "ver una vez" era solo memoria (80 ítems / 30 min): cada
reinicio la vaciaba y con 53 sub-bots los 80 ítems se expulsaban en
minutos.

- `lib/viewOnceCache.js` reescrita con capa en disco (`data/viewonce/`):
  guarda el nodo del mensaje y, para fotos ≤ 4 MB, el buffer. TTL
  **2 h**, topes **200 ítems / 100 MB**, limpieza al arrancar y cada
  10 min. Sobrevive reinicios. Misma API (`remember`/`get`).
- Los Buffers y Longs del nodo se serializan y reviven tal cual
  (`mediaKey` vuelve como Buffer listo para descargar).
- Mensajes de error de `!vv` más claros: distingue "el bot no guardó
  ese mensaje (llegó antes de estar activo o pasaron más de 2 h)" de
  "WhatsApp ya no deja descargar el media", y qué hacer en cada caso.

## 3. Akinator: cliente propio contra el bloqueo 403

`silent-akinator-pro` hacía POST `/game` sin cookies ni warmup y con un
User-Agent truncado; akinator.com responde 403 con reto Cloudflare
("Just a moment...") a IPs de datacenter.

- Nuevo `lib/akinatorClient.js`, misma interfaz que usa `games.js`
  (start/answer/back/win/exclude/choice), sin dependencias nuevas
  (fetch de Node 24, parseo HTML con regex acotadas).
- Warmup GET a la home capturando cookies y reenviándolas; cabeceras
  completas de navegador; 2 intentos en español y, si hay bloqueo
  (403/503 o cuerpo con reto), 2 intentos en inglés marcando
  `fallbackRegion="en"`: el primer mensaje avisa
  "(en inglés: el servidor en español está bloqueado ahora)".
- Si todo falla, error claro: "Akinator está bloqueando la IP de este
  servidor… Inténtalo de nuevo en unos minutos."
- De paso: la foto de la adivinanza ahora llega como URL absoluta
  (antes `games.js` buscaba `absolute_picture_path` y la librería solo
  traía `photo`, así que la imagen nunca se mandaba); `exclude` ya no
  pierde una segunda proposición; `completion: "KO"` cierra la partida.
- Se eliminan `silent-akinator-pro` de `package.json` (y su override)
  y el parche undici de `games.js`, que solo servía para esa librería.

## 4. Defensas anti-caídas (sesiones que piden re-vincular)

- **Respaldo de creds tras cada guardado** (`lib/credsBackup.js`): tras
  cada `saveCreds` bueno se copia `creds.json` a `creds.json.bak`
  (throttle 5 s por sesión, solo si el JSON parsea). Antes el respaldo
  era solo cada 15 min: morir a mitad de una escritura dejaba la copia
  sana hasta 15 min vieja. Al arrancar cada sesión (principal y subs),
  si `creds.json` falta o no parsea y hay `.bak` válido, se restaura
  antes de `useMultiFileAuthState` y queda logueado.
- **Diario de desconexiones** (`lib/disconnectLog.js`): cada cierre de
  conexión deja `{ts, bot, reason, code}` en
  `data/disconnect-log.json` (tope 300). Ahora se puede ver si las
  caídas son loggedOut (401), conflicto 440, badSession (500) o red.
- **Guardia de disco** (`lib/diskGuard.js`): al arrancar y cada hora,
  `fs.statfsSync` sobre la carpeta del bot; con menos de 300 MB libres
  o uso > 90% avisa en el log y limpia solo temporales seguros
  (`tmp/`/`temp/` > 24 h, `logs/errors-*.log` > 7 días). Nunca toca
  `auth_info*`, `data/` ni sesiones. Un disco lleno corrompe
  `creds.json` al guardar y obliga a re-vincular: esto avisa antes.

## 5. Huecos de opt-in cerrados

- Verificado: `!importsub` (importación de sesión por zip) ya llamaba
  `markSubOptIn`, igual que `!code` y el panel web.
- Verificado: anti-link, anti-status, anti-virtex, mute y automod
  corren después del gate opt-in de mensajes; bienvenidas/despedidas y
  alertas de grupo ya tenían su gate.
- Hueco encontrado y cerrado: el **anti-delete** reenviaba mensajes
  borrados en grupos sin mirar el gate. Un sub opt-in apagado en el
  grupo ya no reenvía borrados ahí (`lib/improvements.js` +
  `messages.update` en `main.js`).

## 6. Migración opt-in de los sub-bots viejos (una sola vez)

Decisión del dueño (2026-12-01): los subs vinculados antes del modo
opt-in también pasan a **apagados en grupos por defecto**.

- Al arrancar, si no existe `data/optin-migration-v62.json`, se marca
  `subGroupMode="optin"` en cada sub conocido legacy (vía
  `markSubOptIn`, respetando claves número/real) antes de que los subs
  carguen. Registro `{done, at, migrated:[números]}`: idempotente.
- Aviso a cada dueño **una vez**, por el socket de su propio sub, con
  pausas de 2,5–4 s (dedupe por dueño; `notifiedOwners` persistido
  para no repetir tras un reinicio):
  "🔕 *Aviso:* tu sub-bot ahora viene *apagado en los grupos* por
  defecto. Para activarlo en un grupo, escribe *!bot on* dentro de ese
  grupo. En privado sigue respondiendo normal. — Esdeath"
- Reversión (solo owner principal, sin entrada en el menú):
  `!desmigraoptin` explica y pide confirmación;
  `!desmigraoptin confirmar` limpia `subGroupMode` de los migrados y
  confirma cuántos subs restauró. El registro queda marcado como
  revertido para que el próximo arranque no vuelva a migrar.
- El principal nunca se migra. Los subs que ya eran opt-in no se tocan.

## 7. Candado de instancia: PID reciclado ya no bloquea para siempre

En contenedores, el PID guardado en el lock (p. ej. 7) puede pasar a
ser otro proceso cuando el bot muere; `pidAlive()` solo comprobaba
existencia y todo arranque nuevo era rechazado ("Ya hay otra instancia
(PID 7)") aunque el bot ya no corriera.

- `lib/singleInstance.js`: ahora verifica que el PID **es este bot**
  leyendo `/proc/<pid>/cmdline` (debe ser `node` corriendo el
  `index.js` de la carpeta del lock; script relativo se resuelve con
  `/proc/<pid>/cwd`). Si el cmdline no coincide → lock huérfano
  recuperado, con motivo en el log (`pid-reciclado`, `pid-muerto` o
  `lock-corrupto`). Sin `/proc`, cae al chequeo de existencia de
  siempre. Aplica al lock de carpeta y al global de `/tmp`.
- Si el otro proceso SÍ es el bot, el rechazo es el mismo de siempre
  (ese candado evita los 440).

## Tests

- Nuevos: `tests/rawText62.test.js` (33), `tests/viewonce62.test.js`
  (21), `tests/akinator62.test.js` (36), `tests/sessionGuard62.test.js`
  (53), `tests/optin62.test.js` (40). Añadidos a `npm run test:plus`.
- `tests/premium54.test.js`: dos aserciones de fuente actualizadas a la
  nueva extracción de texto (el comportamiento del broadcast no cambia).
- Suites completas en verde: `test:plus`, `test:ai` y
  `tests/menu-runtime.test.js`.

## Qué probar tras desplegar

1. `!version` → 2.6.62.
2. `!setwelcome` con una ficha multilínea: la vista previa y la
   bienvenida real salen idénticas a lo pegado.
3. `!vv` sobre una foto de una sola vista tras reiniciar el bot: sigue
   revelando (caché en disco).
4. `!akinator`: arranca en español o avisa el respaldo en inglés; si
   Cloudflare bloquea todo, el error lo dice claro.
5. Al primer arranque: los subs viejos quedan apagados en grupos y sus
   dueños reciben el aviso 🔕 una sola vez. `!desmigraoptin` revierte.
6. En un servidor donde el lock quedó con un PID reciclado, el bot
   arranca solo y el log dice "huérfano recuperado (pid-reciclado…)".
