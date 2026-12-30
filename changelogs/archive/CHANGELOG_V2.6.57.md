# v2.6.57 — Avisos 440 agregados, candado contra copias y !sublist sin foto

## Lo que pidió Jinn
1. El 2026-11-29 llegaron **muchos avisos de "Sesión en conflicto" a la vez**: al menos 3 sub-bots (5491156545175, 522215740498, 5493812179957) con 4 desconexiones 440 en 30 min casi a la vez (13:50–14:04). Tres dueños distintos vinculando su número en otro lado a la misma hora no cuadra: apunta a **una segunda copia entera del bot corriendo** con las mismas sesiones. Jinn preguntó si lo podíamos solucionar nosotros: sí, la parte del sistema es nuestra.
2. "`!sublist` sin foto, en un solo mensaje": hoy mandaba la tarjeta con el resumen cortado y la lista aparte en más mensajes.

## 1. Avisos de conflicto AGREGADOS (nuevo lib/conflictDigest.js)
- Cada sub-bot en conflicto mandaba SU propio aviso a Jinn. Ahora los conflictos que llegan juntos se juntan en **UN solo mensaje**: el primero abre una ventana de 15 min y el aviso sale 90 s después del ÚLTIMO conflicto (con tope en la ventana), así la ráfaga entera sale junta.
- Con 1 solo conflicto, el mensaje es el aviso individual de siempre (sin cambios de texto, salvo que ya muestra la pausa real — ver §3).
- El tope de 1 aviso por sub-bot cada 2 h se mantiene, y la pausa por sub (30 min) también.
- El aviso del bot principal pasa por el mismo digest: si el principal y varios subs entran en conflicto a la vez, salen en el mismo mensaje.

## 2. Detección de copia entera del bot
- Si **>= 3 bots** (subs, o principal + subs) entran en conflicto dentro de la ventana, el resumen lo dice CLARO: "Parece que hay una SEGUNDA COPIA ENTERA del bot corriendo", y cómo verificarlo: en el panel tiene que haber exactamente UN `node index.js` y UN `node /work/index.js`; si hay dos de alguno, apagar la copia vieja y reiniciar este bot.
- Con 2 bots el mensaje es el resumen agregado con la pista de verificación genérica (revisar 2 procesos node, comparar !version).

## 3. Backoff escalonado de la pausa (lib/sessionGuard.js)
- Si un sub vuelve a entrar en conflicto tras vencer su pausa, la siguiente pausa se alarga: **30 → 60 → 120 min (tope 120)** en vez de ciclar pausas de 30 min todo el día.
- 5 min de conexión estable resetean la escalera a 30 min (igual que ya reseteaba el conteo de 440).
- El aviso muestra la pausa real que se aplicó ("Lo pausé 60 min"), no siempre "30 min".
- NO cambia: ventana de gracia de 60 s tras el arranque, criterios de hit fuerte (socket estable > 60 s o recaída < 120 s) ni la detección 440 en sí. El guard sigue filtrando los 440 del arranque.

## 4. Candado más fuerte contra la segunda copia (lib/singleInstance.js, index.js)
- El lock de carpeta (`data/.esdeath.lock`) NO ve una segunda copia en OTRA carpeta: cada despliegue tiene su propio lock. Por eso el lanzador toma además un **lock global en el /tmp del servidor** (`/tmp/.esdeath.lock`): dos copias en el mismo contenedor comparten /tmp y la segunda se apaga limpia sin lanzar otro bot.
- El lock guarda la carpeta que lo tomó: si otra copia choca con él, el mensaje dice en qué carpeta está la copia que ya corre.
- La recuperación de lock huérfano por PID muerto sigue funcionando igual (para los dos locks), y el flujo normal (un solo despliegue, reinicios del supervisor, !restart) no cambia: el hijo (ESDEATH_CHILD) sigue sin tomar locks.
- **LÍMITE (documentado)**: si las dos copias corren en **servidores distintos**, ningún lock local ayuda — ahí solo queda el guard de sesión, que ya detecta el patrón y avisa con el resumen de copia entera.
- Vía de escape: `ESDEATH_GLOBAL_LOCK=off` desactiva el lock global (por si algún día corren dos bots distintos a propósito en el mismo servidor).

## 5. !sublist sin foto, un solo mensaje (main.js)
- Antes: si la tarjeta funcionaba, mandaba el reporte como pie de una imagen (cortado a ~1000 caracteres) y la lista completa en mensajes de texto aparte; si fallaba, el texto partido en varios mensajes.
- Ahora: **sin foto, todo el reporte en UN solo mensaje de texto** (citado, con mentions como siempre). WhatsApp admite 65.536 caracteres; con 53 subs el reporte ronda 7k y con el tope de 180 subs ~25k, así que cabe en uno. El corte a 60k es solo seguridad.
- El CONTENIDO del reporte es idéntico (cabecera, cupo, online, activos 1h, premium, RAM, heap, costo/sub, capacidad, pausados por RAM, uptime, filas por sub, tips). Se mantienen el check de solo-owner y la reacción ❄.
- `lib/sublistCard.js` se borró (ya no lo usa nadie) y se quitó su require de main.js. La línea del menú de `!sublist` no cambia (no mencionaba la foto).

## Tests
- Nuevo `tests/conflictDigest57.test.js` (28 checks): 3 subs → 1 resumen que marca copia entera; 2 subs → agregado sin marca; principal + 2 subs → copia entera; 1 sub → aviso individual; debounce y tope de 15 min; conflictos viejos no se juntan; backoff 30 → 60 → 120 (tope) y reset a 30; aviso con la pausa real; lock global (segunda copia no arranca, ruta en tmp, carpeta guardada, huérfano se recupera); cableado (digest en subs y principal, lock global en index.js, pausa en el engine, sublist sin tarjeta); `!sublist` con sock falso: exactamente 1 sendMessage de texto con el reporte completo, no-owner y flota vacía.
- `test:plus` y `test:ai` en verde. Sin cambios en el menú (siguen 21 secciones).

## Cómo probarlo
- 440: con el bot desplegado, si vuelve a haber una copia duplicada, Jinn recibe UN solo mensaje resumen que dice que es una copia entera, en vez de un aviso por sub. Para forzar la prueba sin duplicar el bot no hay un comando: hay que esperar a un incidente real o duplicar a propósito el despliegue en el panel y apagarlo enseguida.
- !sublist: `!sublist` devuelve un solo mensaje de texto con toda la flota, sin imagen.
- Después de desplegar, `!version` debe decir **2.6.57**.

## Pendientes (no entran en esta versión)
- Rutas ffmpeg aún sin `withHeavySlot` (de la 2.6.56 §6): `lib/ytdlp.js`, `lib/webpConvert.js`, `runFfmpeg` en main.js, modo video de `!smusic`.
- El planificador por muestreo de `fitStickerWebp` (2.6.56 §2): sigue sin hacerse a propósito.
- Si el dueño de un sub-bot vincula su número en OTRO bot, eso sigue siendo cosa del dueño: el guard lo pausará igual (ahora con backoff escalonado y aviso agregado).
