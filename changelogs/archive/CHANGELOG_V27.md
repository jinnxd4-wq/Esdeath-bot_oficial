# v2.6.21 — !setpremium ya funciona respondiendo a un mensaje

## El problema
`!setpremium` (y `!prem`) decían aceptar "responder al mensaje del
usuario", pero al hacerlo el premium no llegaba al usuario real.

Causa: en los grupos WhatsApp manda al autor del mensaje citado como
`@lid`, no como número. `resolveTargetPhone()` intentaba resolverlo por
la metadata del grupo, pero si ahí no venía el número (pasa mucho: en
grupos con @lid la metadata a veces no trae `phoneNumber`), **devolvía
los dígitos del @lid como si fueran un teléfono**. El comando entonces
decía "🔥 número premium" y el premium quedaba otorgado a un número
fantasma que no es nadie. El usuario real no recibía nada y no había
ningún error que lo avisara.

## El arreglo
- **Nuevo `lib/resolvePhone.js`**: `resolvePhoneFromJid()` resuelve el
  número real de un @lid en este orden: (1) participantes del grupo
  (`id`/`jid`/`lid`/`phoneNumber`/`pn` — antes solo se miraban los tres
  primeros), (2) mapa LID→PN de Baileys
  (`signalRepository.lidMapping.getPNForLID`, que el bot ya usaba en
  otros 3 sitios pero no aquí). Si no se puede resolver, devuelve `""`:
  **nunca** los dígitos del @lid.
- **`resolveTargetPhone()` (main.js)**: usa el resolvedor nuevo y
  devuelve además `unresolved: true` cuando había mención/cita pero no
  se pudo identificar a nadie. Si hay un número válido escrito en args,
  se usa ese como antes.
- **Aviso claro**: `!prem`, `!setpremium`, `!renewprem` y
  `!unsetpremium` ahora responden "⚠️ No pude identificar a quién…"
  con las alternativas (mencionar con @ o escribir el número) en vez
  de otorgar/quitar nada a ciegas.
- El arreglo es compartido: todos los comandos que usan
  `resolveTargetPhone` (!kick, !ban, !setcoins, !givecoins, etc.) ahora
  resuelven mejor los citados con @lid. Lo que ya funcionaba
  (@mención con número, número escrito) sigue exactamente igual.

## Tests
- Nuevo `tests/resolve-phone.test.js`: **31/31**. Cubre @lid con número
  en metadata (por `phoneNumber`, `jid` y `pn`), @lid solo con mapa
  LID→PN, @lid sin resolver → `""` (el bug viejo), número directo sin
  cambios, y guardias de regresión (el fallback viejo ya no existe, los
  4 comandos premium leen `unresolved`, los avisos existen, la IA sabe
  que responder al mensaje funciona).
- `tests/resolve-phone.test.js` ahora corre dentro de
  `npm run test:plus`.
- Suite completa sin regresiones: `test:ai` (169/169, 13/13, 17/17,
  30/30, 54/54) y `test:plus` (37/37, 7/7, 9 ok, 17 ok, 42 ok, 31 ok).

## Para Jinn
Actualizar el zip en el hosting y reiniciar. Probar: responder al
mensaje de alguien con `!setpremium 30` — ahora el premium le tiene que
llegar a esa persona (compruébalo con `!mipremium` desde su número o
`!listprem`). Siguen pendientes las 5 variables del panel + las 2
rotaciones de claves de la v2.6.16.
