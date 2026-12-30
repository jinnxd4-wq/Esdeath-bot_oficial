# CHANGELOG v2.6.59 — Silencio de avisos al PV, toggles que no se tragan y bienvenida/despedida apagadas por defecto

> Base: v2.6.57 + 3 hotfixes (headers Alyacore `x-api-key`, parche undici 6/7
> para akinator, `MAX_SUBBOTS="100"`), el zip que Jinn mandó el 2026-11-30.
> Jinn pidió trabajar SOLO con ese zip: la auto-renovación de subs en
> conflicto y `!resetconflict` de la 2.6.58 NO están en esta versión (esa
> copia quedó archivada, sin borrar). Por eso esta versión es 2.6.59 y no
> 2.6.58: el número 2.6.58 ya existe con otro contenido.

## 1. El bot ya no hace spam al PV de Jinn (salvo saldo de API)

Jinn pidió que el bot no le mande ningún aviso a su privado de nada, solo
cuando no haya saldo en las API keys. Y decidió conservar también el aviso
de recuperación ("volvió a funcionar").

**Lo que pasaba:** el spam principal eran los errores de comandos de TODOS
los subs (cada fallo le llegaba a Jinn por PV, como mucho 1 por hora por
cada error distinto) y el resumen de conflictos 440. El aviso de saldo sí
existía y funcionaba.

**El arreglo:** puerta central en el hook `global.__esdeathNotifyOwner`
(main.js), que ahora recibe un `kind` (`"balance"`, `"recovery"`,
`"error"`, `"conflict"`). Con el filtro activo solo pasan saldo y
recuperación; lo demás se descarta del envío pero queda en log y en sus
registros, nunca se pierde en silencio. Nuevo módulo `lib/ownerNotify.js`
(`isOwnerNotifyAllowed`).

- `lib/apiHealth.js`: el aviso de saldo pasa `kind:"balance"` y el de
  recuperación `kind:"recovery"`. Siguen igual que antes: 1ª vez + como
  mucho 1 vez cada 6 h por proveedor (Alyacore, Alyacore YT, ES-DEATH.API,
  Salya; Permafrost y OptiShield no tienen chequeo de saldo).
- `lib/errorWatcher.js`: los errores de comandos pasan `kind:"error"` y ya
  no llegan al PV.
- El resumen de conflictos 440 ahora pasa por el mismo hook con
  `kind:"conflict"` (antes mandaba directo) y tampoco llega al PV.
- Interruptor: variable de entorno `OWNER_NOTIFY_BALANCE_ONLY`, por
  defecto ACTIVADA (`1`). Con `OWNER_NOTIFY_BALANCE_ONLY=0` vuelven todos
  los avisos sin tocar código.

**No se tocó:** los mensajes al PV de los DUEÑOS de sub-bots (avisos de
premium, conexión/desconexión, códigos de vinculación), los broadcasts
`!avisarprem`/`!avisarsub` (los manda Jinn a mano), ni la respuesta a
`!restart`. El registro de errores sigue igual: `data/error-log.json`,
`!listerrors` y la herramienta `list_errors` de la IA funcionan como
siempre, solo se corta el PV.

**Contrapartida (decisión de Jinn, sabiéndolo):** al silenciar los errores
ya no llega el atajo "*!IA arregla el comando X*" por PV. Los comandos
rotos se siguen viendo con `!listerrors` o preguntándole a la IA.

## 2. Los toggles ya no se tragan en silencio

Seguidor reportó: "aunque esté desactivado en todos, hay veces que manda
el !goodbye cuando uno se sale". Investigación: dentro de un solo proceso
el mecanismo de bienvenida/despedida es hermético (un solo remitente, los
gates correctos, `!goodbye off` escribe la misma clave que lee el
handler). La causa más probable es la misma sesión corriendo en dos
servidores a la vez (Elysian + OptiShield) con `botSettings.json`
distintos, o el toggle tragado en silencio:

- Con el bot apagado en un grupo (`botOff`) o con un sub opt-in bloqueado
  ahí, escribir `!goodbye off` (o `!welcome`, `!antilink`) no hacía NADA:
  los early-returns cortaban el mensaje antes del switch y el ajuste nunca
  quedaba guardado. Al volver a prender el bot, la despedida volvía con su
  default encendido y parecía que "nunca se desactivó".

**El arreglo:** nuevo módulo `lib/toggleCommands.js` (`isToggleCommand`:
`welcome`/`bienvenida`, `goodbye`/`despedida`, `antilink`). Los tres gates
de `handleMessages` dejan pasar los toggles hasta el switch, donde guardan
el ajuste y responden como siempre:

- Gate `botOff` (antes del parseo) y gate `chatBotOff` (después del parseo):
  pasan `bot` y los toggles.
- Gate de sub opt-in bloqueado: pasa los toggles.

Con el bot activo no cambia nada. Los demás comandos siguen bloqueados
igual que antes.

**Lo urgente sin código (sigue vigente):** que ninguna sesión corra a la
vez en Elysian y en OptiShield, y copiar `data/botSettings.json` junto con
las sesiones para que los ajustes viajen con el bot.

**NO se hizo (decisión de Jinn):** migrar los subs viejos (pre-2026-11-25)
a opt-in. Se quedan como están, activos en todos los grupos.

## 3. Bienvenida y despedida nacen apagadas por defecto

`settings.js`: `groups.welcome` y `groups.goodbye` de `true` a `false`
(decisión de Jinn). Solo afecta a grupos SIN ajuste explícito en
`data/botSettings.json`: los que ya tienen `welcome`/`goodbye` guardado
conservan su valor (el handler lee el ajuste del grupo si existe, si no
el default global). Afecta también al bot principal. Para prenderlas en
un grupo: `!welcome on` / `!goodbye on` (admin).

## Sin cambios

- Sin comandos nuevos ni cambios de menú. `lib/botKnowledge.js` y
  `lib/cmdCatalog.js` no se tocaron.
- `subGroupMode` / `markSubOptIn` / el gate de subs opt-in: sin cambios.
- El resto del bot funciona igual que en la 2.6.57 + hotfixes.

## Tests

- Nuevo `tests/toggles59.test.js` (42 checks): `isToggleCommand` (aliases,
  mayúsculas, no-toggles), los tres gates de main.js dejan pasar los
  toggles (aserción sobre el código + tabla de decisión), y el default
  global en `false` con los ajustes explícitos conservados.
- `tests/error-watcher.test.js` (44 checks): el stub del hook ahora imita
  el filtro real; un error de comando ya NO dispara PV (pero queda
  registrado); saldo y recuperación SÍ pasan; el interruptor
  `OWNER_NOTIFY_BALANCE_ONLY=0` reabre todo.
- `tests/conflictDigest57.test.js` (30 checks, +2): kind `"conflict"` no
  pasa con el filtro activo y sí pasa con `=0`.
- `npm run test:plus` y `npm run test:ai` en verde.

## Para probar (tras desplegar, `!version` debe decir 2.6.59)

- PV: provocar un error de comando (o un conflicto 440) → a Jinn NO le
  llega nada por PV, pero `!listerrors` lo muestra. Quedarse sin saldo en
  una API → SÍ llega el aviso de saldo, y el de recuperación cuando
  vuelva. Con `OWNER_NOTIFY_BALANCE_ONLY=0` vuelven todos los avisos.
- Toggles: en un grupo con el bot apagado (`!bot off`), escribir
  `!goodbye off` → responde confirmando y el ajuste queda guardado; al
  hacer `!bot on`, la despedida sigue apagada. Igual con sub opt-in
  bloqueado.
- Defaults: en un grupo nuevo sin ajustes, al salir alguien NO se manda
  despedida; `!goodbye on` la prende solo en ese grupo.
