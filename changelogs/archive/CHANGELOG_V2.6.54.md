# v2.6.54 — Más comandos premium, broadcast a los bots y prems más rápidos

## Lo que pidió Jinn
Más comandos para premiums, el menú actualizado con los nuevos comandos y
sus funciones, un comando para mandar un mensaje al PV de los bots
(reparto elegido por Jinn: **uno para los prems y otro para los subs
normales**) y que los prems vayan un poco más rápidos.

## 7 comandos nuevos (todos solo Jinn, salvo !beneficios)
- `!premexp` / `!porvencer` / `!vencen [días]` — premiums por vencer en
  ≤7 días (o los días indicados), ordenados por vencimiento.
- `!premstats` / `!estadisticasprem` — premium activos (temporales y
  permanentes), normales, cuántos vencen en 7/3/1 días, vencidos en el
  último mes y otorgados/renovados/transferidos en el último mes.
- `!transferprem` / `!moverprem <origen> <destino> [días]` — mueve el
  premium de un sub a otro: el origen lo pierde y el destino lo gana con
  los días restantes del origen (o los días indicados; si el origen es
  permanente y no se dan días, el destino queda permanente). Si el origen
  no es premium o el destino ya lo es, avisa y no hace nada. Queda
  registrado como "transferido" en el historial.
- `!esprem` / `!checkprem <número>` — consulta rápida: ¿premium? ¿hasta
  cuándo? ¿desde cuándo? ¿permanente o temporal? Acepta número, @mención
  o responder, como !prem (incluido el aviso cuando WhatsApp manda @lid
  sin resolver).
- `!beneficios` / `!beneficiosprem` — muestra qué incluye el premium, a
  cualquiera, sin ser premium.
- `!avisarprem` / `!bcprem` / `!difusionprem <mensaje>` — manda el mensaje
  al PV de los dueños de los subs **premium**.
- `!avisarsub` / `!bcsub` / `!difusionsub <mensaje>` — manda el mensaje al
  PV de los dueños de los subs **normales**.

## Broadcast (!avisarprem / !avisarsub)
- El `!broadcast` de siempre manda a los chats del propio socket: no
  sirve para esto. Estos dos mandan al PV de cada dueño desde el socket
  principal, con el texto `📢 *Mensaje de Jinn (Esdeath)*` + el mensaje.
- Destinatarios: unión de subs en memoria + sesiones en disco (incluye
  los apagados por inactividad o RAM). El dueño se resuelve por
  `ownerChatId` / `linkedOwner`; si ese JID es un grupo (@g.us) o un @lid,
  se cae al número del propio sub-bot (el sub corre en la cuenta del
  dueño, así que ese número ES su PV). Un dueño con varios subs recibe un
  solo mensaje. El bot principal se excluye.
- Anti-spam: envío secuencial con pausa de 2,5–4 s entre envíos (sin
  pausa, WhatsApp puede marcar la ráfaga como spam y banear el principal).
  Avisa al inicio ("Enviando a N dueños…") y al final devuelve resumen:
  enviados X/Y + fallos con motivo (sin PV conocido, no está en WhatsApp,
  error de envío), sin exponer JIDs crudos.
- Nueva `lib/premiumBroadcast.js` (pura, sin red ni disco): resolución de
  destinatarios, clasificación de errores y resumen.

## Prems más rápidos ("siempre online y primero")
No hay ningún retardo artificial por mensaje que recortar (la ruta de
comandos es por eventos, sin sleep): la ganancia real es que el premium
nunca desaparece y vuelve antes.
- Exención de apagado por inactividad: el watcher de 24 h nunca detiene
  un sub premium (`idleStopCandidates` en subbots-engine.js).
- Shed por RAM: los premium van los últimos (solo se apagan si no hay
  suficientes normales inactivos para cubrir el cupo).
- Arranque: los premium cargan primero tras un reinicio del proceso.
- Reconexión tras corte: 1 s si es premium, 3 s si es normal (el backoff
  del 440 de la v2.6.51 no se toca).
- Cola al reconectar: tope 100 mensajes / 120 s para premium (50 / 60 s
  para normales).
- Bienvenida: los subs premium ya no esperan 2 s (responden de inmediato).
- El motor no conoce el premium: main.js lo inyecta vía
  `subbotsEngine.init({ isPremium })`; sin él, todo es como antes.

## Menú actualizado
- La sección OWNER trae ahora los 7 comandos nuevos con su descripción
  y, por fin, los de gestión que faltaban: `!prem`, `!renewprem`,
  `!listprem`, `!premhistory`, `!unsetpremium` y `!mipremium` (antes solo
  estaba `!unpremiumall`). Siguen siendo 21 secciones: no se creó
  categoría nueva.
- `lib/botKnowledge.js` y `lib/cmdCatalog.js` actualizados para que la IA
  conozca los comandos nuevos (incluidos `!listprem`, `!renewprem`,
  `!premhistory` y `!unpremiumall`, que tampoco estaban descritos).

## Cambios internos
- Nuevos helpers en main.js: `listAllSubBotNumbers()`,
  `listPremiumInfos()`, `clearSubBotPremium()` (limpieza centralizada de
  premium, que ahora usa también `!unsetpremium`) y
  `sendSubBotBroadcast()`.
- `lib/premiumHistory.js`: nueva acción "transferido" (icono 🔀 en
  `!premhistory`).
- `subbots-engine.js`: dep `isPremium` + helpers exportados
  (`isPremiumNumber`, `reconnectDelayMs`, `pendingLimitsFor`,
  `sortBootNumbers`, `idleStopCandidates`).

## Lo que NO cambió
- El menú sigue siendo la lista clásica larga de la v2.6.52.
- `!prem` sigue reiniciando desde hoy; `!renewprem` sigue sumando.
- El backoff de sesión duplicada (440) de la v2.6.51, el watcher de
  avisos de vencimiento, `!setlimits` y el canje de códigos (sin comando,
  decisión de Jinn) no se tocan. Los límites de IA/Pinterest siguen
  desactivados para todos.
- Todo lo de la v2.6.51 (voz Opus, lentitud, sesión duplicada,
  `!topinactive`, `!use`, `smusic`, `!fruta`) y de la v2.6.53 (la IA lee
  los archivos ella misma) sigue igual.

## Tests
- Nuevo `tests/premium54.test.js`: **23/23** (broadcast: clasificación
  premium/normal, grupo/@lid → número del sub, dedupe, exclusión del
  principal, resumen y errores; historial "transferido"; motor: auto-stop
  salta premium, shed deja premium último, arranque premium primero,
  reconnect 1 s/3 s, cola 100/120 s vs 50/60 s; main.js: los 7 casos, el
  helper de broadcast, el menú OWNER con los 13 comandos y 21 secciones,
  botKnowledge/cmdCatalog).
- `tests/resolve-phone.test.js`: 30 → **31/31** (ahora son 5 comandos
  premium que leen `unresolved`: se suma `!esprem`).
- `npm run test:plus` verde (plus 37/37, subbots-ram 7/7,
  session-hardening 20/20, message-filters 17/17, premium 42/42,
  premium54 23/23, resolve-phone 31/31, main-speed 12/12, menu 51/51,
  fruit 195/195, fruit-runtime 21/21, slow-bots 8/8, topinactive 4/4,
  use-item 9/9, audioSticker 4/4).
- `npm run test:ai` verde (ai-fix33 98/98, ai-safety 81/81, resto igual).
- `tests/menu-runtime.test.js`: OK.

## Cómo probarlo (tras desplegar)
1. `!version` debe decir **2.6.54** (el panel sigue atascado en la
   2.6.42: nada de esto corre hasta resolver el despliegue).
2. `!menu owner` — la sección OWNER trae los comandos premium con su
   descripción.
3. `!premstats` y `!premexp` — números que cuadren con `!listprem`.
4. `!esprem <número de un sub premium>` — dice premium, tipo y vencimiento.
5. `!beneficios` — muestra la lista de beneficios sin ser premium.
6. `!transferprem <origen premium> <destino normal>` — el origen pierde
   el premium y el destino lo gana con los días restantes; `!premhistory`
   muestra el "transferido" 🔀. (Pruébalo con un sub de prueba: es
   reversible con otro `!transferprem` al revés.)
7. `!avisarprem Hola, prueba` — llega al PV de los dueños de los subs
   premium; `!avisarsub Hola, prueba` — a los normales. El resumen debe
   decir cuántos llegaron y a quiénes no.
8. Velocidad: un sub premium sin actividad 24 h sigue online (no se
   apaga); tras reiniciar el bot, los premium vuelven primero.
