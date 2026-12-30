# v2.6.26 — La IA ve los errores y avisa por PV cuando se acaba el saldo (2026-11-27)

## Lo que pidió Jinn
1. Que la IA **vea los errores** de los comandos y los arregle.
2. Que el bot **escriba al PV cuando se acabe el saldo de una API key**.

## 1) La IA ve los errores (errorWatcher)
- Nuevo `lib/errorWatcher.js`: `main.js` registra cada error de comando
  (error en plugin y error no capturado del switch) en `data/error-log.json`
  (máx. 100, agrupados por comando+error con conteo).
- **Aviso al owner por PV** (hook `global.__esdeathNotifyOwner`, definido en
  `main.js` con el socket principal y el número de `settings.bot.ownerNumber`):
  - Bugs de código y módulos npm que faltan → avisan al **primer fallo**.
  - Errores de red/API (transitorios) → avisan al **3er fallo en 1h**.
  - Un mismo error avisa como mucho **1 vez por hora** (no spam).
  - El PV dice el comando, el error, la pista y cómo pedir el arreglo:
    *!IA arregla el comando X*.
- Las **pruebas en seco no se registran**: `__esdeathTestCommand` pone
  `global.__esdeathTesting = true` mientras prueba, y el watcher las ignora
  (si no, cada `!probar` fallido te llenaría el PV).
- Nueva herramienta **`list_errors`** (solo owner) en `lib/aiTools.js`: la IA
  puede ver los errores agrupados + el estado de las APIs. Cuando Jinn
  pregunta "qué está fallando" o "qué errores hay", la IA los lista en vez de
  inventar. Denegada a no-owners.
- Prompt: nueva sección **"3d) LA IA VE LOS ERRORES Y EL SALDO"** en
  `lib/esdeathPersonality.js`. El ciclo de arreglo ya existía (v2.6.24:
  test_command → read_file → write_file → test_command); ahora la IA parte
  del error real del registro, no de memoria.

## 2) Aviso por PV cuando se acaba el saldo (apiHealth)
- Nuevo `lib/apiHealth.js`: `isBalanceError()` (insufficient, saldo, quota,
  402, "solicitudes disponibles"; 429 cuenta solo para Alyacore, que lo usa
  como "key sin saldo"), `recordBalanceError()` / `recordSuccess()` /
  `getStatus()`, estado en `data/api-health.json`.
- **Aviso al owner por PV la primera vez** que una API se queda sin saldo y,
  mientras siga caída, como mucho **1 vez cada 6h**. El PV dice el proveedor
  y qué clave hay que recargar/cambiar (ALYACORE_KEY, ALYACORE_YT_KEY o
  ESDEATH_API_KEY). Cuando la API vuelve a responder, avisa de la
  recuperación ("✅ volvió a funcionar").
- Enganches (solo donde el error es autoritativo, no por cada intento):
  - `lib/alyacoreDl.js` (`fetchAlyacoreDl` y `fetchAlyacorePost`): cuando TODAS
    las keys fallan por saldo → avisa; cuando una responde bien → recuperado.
  - `lib/esdeath.js` (`esdeathRequest` / `esdeathGet`): error de saldo → avisa;
    éxito → recuperado.
  - `lib/ytVideoDl.js` (`alyacoreEndpoint`, keys YT): todas sin saldo → avisa
    como proveedor `alyacore-yt`; éxito → recuperado.
  - `recordSuccess()` no toca disco si el proveedor no estaba caído (las
    llamadas OK son el camino caliente: solo memoria).
- Si el fallo es saldo agotado, la IA **no inventa un arreglo de código**:
  le dice a Jinn que recargue saldo o cambie la clave (sección 3d del prompt).

## Tests
- Nuevo `tests/error-watcher.test.js` **33/33**: isBalanceError (8 casos),
  aviso PV + throttle 6h + recuperación, bug avisa al 1er fallo, transitorio
  al 3º, sin re-aviso en 1h, pruebas en seco no se registran, getStats,
  formatForAI, list_errors (owner OK / no-owner denegada / nivel / catálogo),
  sección 3d del prompt. Usa archivos temporales (env) para no tocar los
  datos reales.
- Suite completa en verde: test:ai 169/169, 13/13, 17/17, 30/30, 62/62, 97 ok,
  13 ok, 33 ok; test:plus 37/37, 7/7, 9 ok, 17 ok, 42 ok, 31 ok.
  `node --check` OK en main.js y todos los lib tocados.

## Para Jinn
Desplegar el zip. A partir de ahí: si un comando explota en el grupo, te
llega un PV avisándote y solo tienes que responder *!IA arregla el comando X*;
y si una API se queda sin saldo, te llega un PV diciendo cuál y qué clave
recargar. El bot también te avisa cuando vuelva a funcionar.
