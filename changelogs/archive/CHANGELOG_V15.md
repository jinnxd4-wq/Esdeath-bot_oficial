# V15 — Sub-bots: mucha menos RAM por sub-bot

## Por qué un servidor de 1 GB aguantaba menos sub-bots
- Cada sub-bot guardaba hasta **8000 mensajes** en RAM (`lib/msgStore.js`). Con 50 sub-bots eran hasta 400.000 mensajes.
- El límite era un número fijo por tramo de RAM (1 GB → 50) que no miraba la memoria real.
- Al arrancar se cargaban TODAS las sesiones aunque la RAM ya estuviera llena → memGuard reiniciaba → bucle.

## Cambios
- **Mensajes por sub-bot: 300** (antes 8000). Configurable con `SUBBOT_MSGSTORE_MAX` en `config.js`. Bot principal: 3000 (`MSGSTORE_MAX`).
- Caché de reintentos por sub-bot: 500 entradas (antes 5000). Baileys ya no sincroniza historial (`shouldSyncHistoryMessage`).
- **Techo de sub-bots** subido (1 GB → 100, 2 GB → 200, 3 GB+ → 300). Es solo un techo: la RAM real la controlan los puntos siguientes.
- **Admisión por RAM** en `!code`: si el proceso pasa del 80% del límite no acepta más sub-bots (`SUBBOT_ADMIT_RAM_RATIO`).
- **Carga escalonada segura al arrancar**: si la RAM pasa del 88% se dejan de cargar sesiones (siguen en disco) en vez de reventar (`SUBBOT_BOOT_RAM_RATIO`).
- **memGuard** antes de reiniciar todo: detiene hasta 5 sub-bots con más de 2 h sin actividad para bajar la RAM. El log ahora muestra `subs=N`.
- Nuevas funciones del motor: `memInfo()`, `shedIdleSubBots()`, `getSubBotStats()`.

## Calibrar
Mira en el log la línea `🧠 memGuard: subs=N RSS=…MB`. (RSS con N subs − RSS sin subs) / N = MB reales por sub-bot.
