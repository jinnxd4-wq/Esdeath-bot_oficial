# v2.6.20 — Sistema de premiums mejorado (sin cambiar nada de lo actual)

## Regla de esta versión
Nada de lo que ya existía cambia de comportamiento: `!prem` sigue
reiniciando la fecha desde hoy, los beneficios son los mismos, los códigos
siguen con el canje público desactivado y los avisos de 3 días / 1 día /
vencimiento siguen iguales. Todo lo nuevo es **aditivo**.

## Lo nuevo

### 1. `!renewprem <número|@|responder> [días]` (solo Jinn)
Renovar **sumando** días al vencimiento actual, sin perder los que quedaban.
Antes, si un sub-bot tenía 20 días y Jinn le daba 30 con `!prem`, la fecha
se reiniciaba a hoy+30 y se perdían 20 días. Ahora:
- con premium activo: los días se suman sobre su vencimiento (`vencía
  06/12 → ahora vence 05/01`).
- si no tenía premium o ya venció: cuenta desde hoy (como `!prem`).
- si ya es permanente: avisa que no necesita renovación.
- por defecto 30 días, límite 1..365. Aliases: `!renovarprem`,
  `!extendprem`, `!renovarpremium`.

### 2. `!listprem` (solo Jinn)
No existía forma de ver quién tiene premium (`!listpremium` lista
CÓDIGOS, no premiums). Ahora muestra todos los sub-bots con premium
activo, ordenados por vencimiento (los que vencen antes primero,
permanentes al final), con días restantes, fecha de vencimiento y desde
cuándo, más un aviso con cuántos vencen en 7 días o menos. Máx. 25 por
mensaje.

### 3. `!premhistory` (solo Jinn)
Historial de movimientos de premium (nuevo `lib/premiumHistory.js`,
`data/premium-history.json`, máx. 200 eventos): quién dio, renovó o
quitó premium, a qué número, cuándo y por cuántos días. Lo escriben
`!prem`, `!setpremium`, `!renewprem` y `!unsetpremium`. Si el archivo
falla, el comando sigue funcionando igual (best-effort, nunca rompe).

### 4. Aviso de vencimiento a 7 días
El watcher ya avisaba a 3 días, a 1 día y al vencer. Ahora también avisa
con 7 días de antelación (mismo DM al dueño, una sola vez por fecha de
expiración; si se renueva, cambia la fecha y los avisos se re-arman).
El flag nuevo (`premiumWarned7`) también se limpia en `!unpremiumall`.

### 5. La IA ya conoce los comandos nuevos
`lib/botKnowledge.js` documenta `!renewprem`, `!listprem` y
`!premhistory` (el catálogo automático de `cmdCatalog` los detecta solo
al leer los `case` de `main.js`). Los textos de ayuda de `!prem` y
`!setpremium` ahora mencionan `!renewprem` y `!listprem`.

## Lo que NO se tocó (a propósito)
- `!prem` / `!setpremium`: misma sintaxis, mismo efecto (reinicia desde
  hoy), mismos permisos.
- Beneficios premium de economía/gacha: mismos números.
- Códigos premium: el canje público sigue **desactivado** (decisión de
  Jinn); los códigos se siguen generando, listando y revocando igual.
  Si Jinn quiere reactivar el canje, es un cambio de política aparte:
  habría que decidir quién puede canjear y cuántos premiums puede dar
  un código, no es solo "prenderlo".
- `!mipremium`, `!unsetpremium`, `!unpremiumall`, watcher de 3 días /
  1 día / vencido: intactos.

## Tests
- Nuevo `tests/premium.test.js`: **42/42**. Cubre la suma sobre el
  vencimiento (activo/vencido/sin premium/permanente/límites de días),
  el formato de días restantes, el historial (registro, orden, tope
  200, archivo corrupto) y guardias de regresión (los comandos nuevos
  existen, `!prem` no cambió, el aviso de 7 días está cableado, la IA
  conoce los comandos).
- `tests/message-filters.test.js` (v2.6.19) y `tests/premium.test.js`
  ahora corren dentro de `npm run test:plus`.
- Suite completa sin regresiones: `test:ai` (169/169, 13/13, 17/17,
  30/30, 54/54) y `test:plus` (37/37, 7/7, 9 ok, 17 ok, 42 ok).

## Para Jinn
Actualizar el zip en el hosting y reiniciar. Probar: `!listprem` (debe
mostrar los premium actuales), `!renewprem <número> 5` (debe sumar 5
días al vencimiento, no reiniciar) y `!premhistory` (debe mostrar los
movimientos). Siguen pendientes las 5 variables del panel + las 2
rotaciones de claves de la v2.6.16.
