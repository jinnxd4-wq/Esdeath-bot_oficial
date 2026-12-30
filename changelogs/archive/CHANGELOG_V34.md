# v2.6.28 — El principal responde tan rápido como los subs (2026-11-27)

## Lo que reportó Jinn
"Los subs tienen más velocidad q el principal". Diagnóstico: principal y
subs comparten el mismo manejador de mensajes, así que la diferencia estaba
en lo que SOLO el principal hacía (o hacía más veces) — no en los comandos.

## La causa principal: el principal congelaba su propio bucle con disco
- `lib/msgStore.js`: el bot principal es el ÚNICO que persiste sus mensajes
  enviados en disco (`esdeath-sent-store.json`, para que los reintentos
  "Esperando mensaje" funcionen tras reiniciar). Cada 5 s guardaba hasta
  1500 mensajes con `writeFileSync` + `renameSync` — una escritura síncrona
  que congela el bucle de eventos entero. En un disco lento del panel, eso
  frenaba CADA respuesta del principal, mientras los subs (solo memoria)
  no sufrían nada. `!ping` mide justo latencia de envío, así que se notaba.
- **Arreglo:** el guardado periódico ahora es asíncrono (`fs.writeFile` +
  `fs.rename`, con guarda anti-solapamiento y reintento encolado). El
  `flush()` síncrono se conserva solo para apagado/reinicio, donde el
  proceso puede salir justo después y sí hay que esperar al disco.

## El resto: el principal con las mismas opciones ligeras que los subs
- `settings.js`: `markOnlineOnConnect: true → false` (el bot no necesita
  aparecer en línea; los subs ya lo tenían en false).
- `main.js`: `keepAliveIntervalMs: 25_000 → 60_000` (igual que los subs).
- `main.js` — `isSocketOwner()` memorizado por mensaje: se llamaba ~6 veces
  POR MENSAJE (anti-link, automod, self, anti-status...) y cada vez recorría
  todos los sub-bots + mapas de identidad. Ahora 1 escaneo por mensaje
  (guardado en el propio `msg`, sin riesgo de datos viejos).
- `main.js` — el lote de `messages.upsert` del principal se lanzaba en
  paralelo SIN LÍMITE: en una ráfaga (reconexión, grupo movido) decenas de
  mensajes a la vez saturaban el bucle. Ahora máx. 4 en paralelo (los subs
  ya procesaban de 1 en 1).

## Tests
- Nuevo `tests/main-speed.test.js` **8/8** (añadido a `test:plus`): opciones
  del socket, límite de 4, memo de isSocketOwner, persistencia asíncrona
  (el archivo aparece tras el debounce), recarga tras reinicio, guardados
  seguidos sin corromper.
- Suite completa en verde: test:ai 169/169, 13/13, 17/17, 30/30, 62/62, 97 ok,
  13 ok, 33 ok, 20 ok; test:plus 37/37, 7/7, 9 ok, 17 ok, 42 ok, 31 ok, 8 ok.
  `node --check` OK en main.js, msgStore.js y settings.js.
- Nota: el primer intento dejó `flush()` asíncrono y rompió
  session-hardening (esperaba el archivo escrito al instante); se separó
  `saveNow` (asíncrono, periódico) de `flushSync` (síncrono, apagado).

## Para Jinn
Desplegar el zip y probar `!ping` en el principal: la latencia debe bajar a
niveles parecidos a los subs. Si un grupo concreto sigue lento, dime cuál
y lo reviso (puede ser saturación de WhatsApp en ese número, no del código).
