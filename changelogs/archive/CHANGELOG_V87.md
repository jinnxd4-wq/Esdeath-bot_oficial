# Esdeath v2.6.87 — Baileys @itsliaaa/baileys + motor de sub-bots reconstruido

## Qué cambia

- `package.json`: la dependencia `@whiskeysockets/baileys` ahora es un
  **alias a `@itsliaaa/baileys`** (`npm:@itsliaaa/baileys@latest`).
  Antes apuntaba a `npm:toxic-baileys@latest`.
- Se mantiene el nombre `@whiskeysockets/baileys` como alias a propósito:
  todos los `require("@whiskeysockets/baileys")` del bot (main.js,
  subbots-engine.js, lib/*) siguen funcionando sin tocar código.
- El log de arranque (`📦 Librería WhatsApp: ...`) muestra el nombre y la
  versión reales que quedaron instalados.
- `tests/unified79.test.js` actualizado: ya no exige el Baileys oficial
  7.0.0 ni prohíbe el fork.

## Qué NO cambia

- Formato de sesión (`creds.json` / carpeta de auth): igual, los sub-bots
  vinculados reconectan sin re-vincular.
- `lib/protoPatch.js` solo actúa si faltan los campos de sticker con sonido;
  el fork los trae, así que queda como no-op.
- La lista del menú sigue siendo `single_select` nativo (v2.6.76).

## Pendiente de confirmar en el servidor

1. `npm install` (o reiniciar con `prestart`) y comprobar en el log la línea
   `📦 Librería WhatsApp: @itsliaaa/baileys@x.y.z`.
2. **Fijar la versión exacta** en `package.json` (sin `latest`) con la que
   resulte instalada: `npm ls @whiskeysockets/baileys`.
3. `package-lock.json` sigue con la 7.0.0 oficial; `npm install` lo
   regenera con el fork.
4. Probar: conexión del principal, un sub-bot, `!smusic`, `!vv`, `!menu`
   y el emparejamiento por código.
5. `tests/baileysFullCompat.test.js` y `tests/baileys72.test.js` están
   escritos contra la 7.0.0 oficial y pueden fallar con el fork.

## Aviso histórico

En la v2.6.72 el bot salió del fork `@itsliaaa/baileys` porque había caídas
con re-vinculación; si vuelven, revisar `data/disconnect-log.json` antes de
culpar a la librería (440 = otra copia del bot con el mismo número).

## Motor de sub-bots reconstruido (`subbots-engine.js`)

Mismo contrato público (main.js, plugins y panel web no cambian). Problemas
que se corrigen:

- **Sockets viejos pisaban al nuevo.** El cierre tardío de un socket viejo
  borraba al nuevo de `ACTIVE_SUBBOTS` y podía disparar otra reconexión
  (de ahí los bucles de 440 / "se desvincula solo"). Ahora cada número
  tiene una *ranura* con contador de generación y los eventos de sockets
  retirados se ignoran. Nunca hay dos sockets vivos para el mismo número.
- **Tres caminos reconectaban a la vez** (cierre, stallWatch y salud de la
  flota). Ahora hay UN planificador de reintentos por número.
- **Reintento sin backoff**: un corte de red hacía reconectar a todos los
  subs cada 2 s. Ahora: espera base (premium 1 s, normal 2 s) que duplica
  con jitter hasta 30 s (premium) / 60 s (normal) y vuelve a cero tras 60 s
  estable. `515` (restartRequired, típico tras vincular) reconecta en 0,5 s.
- **Un intervalo por socket** → un solo vigilante global cada 30 s (zombie
  = WS cerrado 2 pasadas seguidas; si el estado del WS no se puede leer,
  no se actúa).
- **Sesión que no abre** (creds corruptos, disco): antes el sub quedaba
  bloqueado hasta reiniciar el bot (`STARTING` nunca se liberaba). Ahora se
  reintenta solo.
- **Código de emparejamiento fallido**: ya no deja un socket abierto
  eternamente; se retira y se borra la carpeta vacía.
- `main.js` sigue enterándose de las desconexiones por parada manual
  (`onDisconnected`).
- Nuevo `lib/waCompat.js`: toda la dependencia del fork (código de
  desconexión, estado del WS, cierre del socket) en un único sitio.
- Nuevo `getFleetStatus()` (estado por número) para panel/diagnóstico.

## Tests

- Nuevo `tests/subbotsEngine87.test.js` (12 pruebas; 7 de ellas fallan con
  el motor anterior). Añadido a `test:plus`.
- `subbots-ram` y `premium54` actualizados a lo que ya hacía la v2.6.86
  (sin apagado por RAM/inactividad; reintento base 2 s).
- `baileys72` y `baileysFullCompat` salen de `test:plus`: están escritos
  contra la 7.0.0 oficial y hay que re-basearlos con el paquete real del
  fork instalado.

## Sin verificar contra el paquete real

No hubo red para instalar `@itsliaaa/baileys`. El motor y los tests usan
sockets falsos; la API del fork (nombres exportados, forma de
`lastDisconnect`, `ws.readyState`) hay que confirmarla en el servidor.

## Consola ordenada

- `log.info/success/warn/error` (main.js): cada línea lleva la hora
  `HH:MM:SS` y la etiqueta tiene ancho fijo (antes ` OK ` y ` ERROR `
  medían distinto y el texto empezaba en columnas distintas). Los mensajes
  multilínea quedan alineados bajo el texto.

## Stickers con sonido (`!smusic`): duración y favoritos

Síntoma: la música dura 1 minuto pero el vídeo del sticker dura ~10 s, y
no se podía añadir a favoritos.

Causa probable (guía oficial de stickers de WhatsApp): un sticker animado
debe durar ≤10 s y pesar ≤500 KB. El bot generaba hasta 60 s de animación y
hasta 1 MB: el chat lo muestra, pero el cliente no lo trata como sticker
válido (se corta el bucle y no se puede guardar en favoritos). Aún sin
confirmar en teléfono.

- `MAX_VISUAL_S`: 10 s (antes 60). `SMUSIC_VISUAL_S` solo puede bajarlo.
- `MAX_STICKER_BYTES`: 480 KB (antes 1000 KB). `SMUSIC_MAX_KB` solo puede
  bajarlo (tope 500).
- `config.js`: `SMUSIC_VISUAL_S: "10"`, `SMUSIC_MAX_KB: "480"`.
- El AUDIO sigue hasta 60 s (va aparte como audioMessage); la animación de
  10 s se repite en bucle.
- Para ver el vídeo completo con la música: `SMUSIC_MODE: "video"` en
  config.js (nota de vídeo).
- `tests/audioSticker.test.js` actualizado (12 ok).

Si tras esto un sticker normal (`!s`, sin audio) se guarda en favoritos
pero el de `!smusic` no, la causa es el audio embebido en el sticker; en
ese caso probar `SMUSIC_MODE: "sticker-inner"`.

## Versión de Baileys: fijada a 0.3.18-final

La última de @itsliaaa/baileys (0.5.x) resultó inestable. El bot ELYMAS, con
el que antes iba bien, usa `@itsliaaa/baileys: latest`, es decir, la que
fuera la última cuando se instaló (hace ~4 meses, ago-2026).

- `package.json`: `npm:@itsliaaa/baileys@0.3.18-final` (exacta). Es el cierre
  de la línea 0.3 y figuraba como la última publicada en npm/jsDelivr
  antes de la 0.4/0.5. Supuesto razonable, no confirmado contra la que
  tenías instalada.
- OJO: el rango `~0.3.0` NO habría servido: semver excluye las
  prereleases (`-final`), así que habría instalado la 0.3.17.
- Para comprobar fechas: `npm view @itsliaaa/baileys time --json`.
- Plan B: Baileys oficial (`"@whiskeysockets/baileys": "7.0.2"` o la vigente).
