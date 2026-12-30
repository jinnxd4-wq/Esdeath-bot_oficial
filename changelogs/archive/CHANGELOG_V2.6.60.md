# CHANGELOG v2.6.60 — Comandos de grupo por la caché de groupMetadata

> Base: v2.6.59 (que a su vez es 2.6.57 + 3 hotfixes: headers Alyacore
> `x-api-key`, parche undici 6/7 para akinator, `MAX_SUBBOTS="100"`).
> La 2.6.59 no tocó nada de esto: el problema seguía intacto.

## 1. El problema

Jinn reportó que el bot va lento en grupos con muchos usuarios. Causa raíz
verificada en código: **15 sitios llamaban a `sock.groupMetadata()` directo,
sin caché**, descargando la lista completa de participantes en cada
invocación. Cada `!tagall`, `!hidetag`, `!bots`, `!topinactive`, `!ban`,
`!promover`, `!degradar`, `!listanum`, `!sorteo`, `!gp`, `!pareja`,
`!estadowa`, `!decir` y los plugins `!admins` / `!miembros` pedían la lista
fresca a WhatsApp, sin dedup entre sockets: si varios sub-bots respondían
en el mismo grupo, cada uno pedía su propia copia. Y como los sub-bots
procesan de 1 en 1, una descarga lenta paralizaba todo ese sub-bot.

Además `!bots` / `!sockets` tenía un bucle O(S×P): `resolveReal()` recorría
todos los participantes por cada sub-bot (~26.500 iteraciones con 53 subs ×
500 miembros). Solo el chequeo de pertenencia tenía índice (Set).

## 2. El arreglo: los comandos ahora usan las cachés que ya existían

El bot ya tenía dos cachés de metadata (el camino por mensaje y la
bienvenida/despedida las usaban); los comandos no. Ahora sí:

**Solo lectura → caché compartida de 5 min** (`groupMetaShared`, subbots-engine.js,
con dedup entre todos los sockets y respaldo con dato viejo si WhatsApp falla):
`!tagall`, `!hidetag` / `!htag` / `!tag`, `!bots` / `!sockets`,
`!topinactive`, `!sorteo`, `!gp` / `!groupinfo`, `!pareja` / `!pdd`,
`!estadowa` / `!gstatus`, `!decir` / `!say`, y los plugins
`plugins/groupinfo.js` (`!admins` / `!linkgp` / `!grupoinfo`) y
`plugins/groupplus.js` (`!miembros` y afines). Los plugins usan
`require("../subbots-engine").getGroupMetaShared` (ya había precedente:
`plugins/servidor.js`, `plugins/version.js`) con respaldo a la llamada
directa si el motor no se puede cargar.

**Sensibles a permisos → caché de 30 s** (`getGroupMetadataCached`, main.js,
con dedup de peticiones en curso y respaldo con dato viejo):
`!ban` / `!kick`, `!promover`, `!degradar`, `!kicknum` / `!listnum` /
`!listanum`. Estos leen si el objetivo es admin (o si es el creador) antes
de actuar, así que van por la caché corta.

**Consecuencia conocida y aceptada:** datos de admin con hasta 30 s de
retraso en los comandos sensibles, y lectura (lista de miembros, nombre del
grupo) con hasta 5 min. En la práctica la caché compartida se actualiza al
entrar/salir alguien (`patchGroupParticipants`), así que la lista no queda
vieja por un cambio de miembros; lo que puede tardar hasta 30 s en verse es
un cambio de admin.

**El manejo de errores de cada comando no cambió:** los que tenían
`.catch(() => null)` o try/catch propio siguen degradando igual; los que no
lo tenían siguen subiendo al catch del switch como hoy. No se añadieron
reintentos ni manejo de `rate-overlimit` (fuera de alcance).

**`!bots` ahora es O(1) por sub-bot:** nuevo `lib/participantPhoneIndex.js`
(`buildParticipantPhoneIndex` + `lookupParticipantPhone`). El índice
bareNumber → teléfono se construye UNA vez por invocación y `resolveReal`
lo consulta en O(1), conservando el desempate del bucle original (primer
participante que coincida, por lid o por id). El resultado visible del
comando es idéntico.

**Limpieza:** `createGroupCache` (`lib/msgStore.js`) eliminada — era código
muerto, exportada pero sin ninguna llamada en todo el repo (verificado con
grep). La metadata para el envío vive en la caché compartida de
subbots-engine.js y para los permisos en `getGroupMetadataCached`.

**Sin cambios:** el camino por mensaje (ya cacheado), bienvenida/despedida
(ya cacheada), `patchGroupParticipants`, el prefetch de metadata, el
procesamiento serial de los subs, subGroupMode/opt-in, el menú,
`lib/botKnowledge.js` y `lib/cmdCatalog.js` (no hay comandos nuevos).
`buildWelcomeCanvas` y el respaldo directo de `groupMetaShared` se dejan
como están (ya son solo respaldos).

## Tests

- Nuevo `tests/groupMeta60.test.js` (**61 checks**) + `tests/groupMeta60-child.js`
  (hijo con `NODE_PATH=tests/stubs`, mismo patrón que `fruit-runtime`):
  stubs mínimos nuevos de `pino` y `@itsliaaa/baileys` en `tests/stubs/`.
  - La caché compartida en vivo: 2 llamadas seguidas = 1 descarga, 2
    concurrentes = 1 descarga (dedup), otro grupo sí descarga; fallo sin
    dato previo → rechaza; `patchGroupParticipants` actualiza la caché sin
    descargar.
  - El índice O(1): equivalencia exacta con el bucle original en casos
    hechos a mano (por lid, por id, desempate por menor índice, sin
    phoneNumber, teléfono corto o con 0 inicial, lista vacía) y en **200
    listas aleatorias sin diferencias**; 53 búsquedas resuelven por el índice.
  - Aserciones sobre el código: cada comando usa la caché que le toca y ya
    no hay `await sock.groupMetadata(from)` directo en main.js; los plugins
    usan el helper (solo queda la llamada directa del respaldo);
    `createGroupCache` ya no existe.
  - LÍMITE documentado: `getGroupMetadataCached` (30 s, main.js) no se
    puede requerir en tests sin cargar main.js entero, así que su
    comportamiento se verifica por cableado, no con llamadas directas; la
    caché compartida (misma forma) sí se prueba en vivo en el hijo.
- `tests/topinactive.test.js` (4 checks): se ajustó el harness para pasar
  un stub de `groupMetaShared` al handler extraído (el test prueba la
  normalización @lid, no la metadata; la caché se prueba en groupMeta60).
- `npm run test:plus` y `npm run test:ai` en verde.

## Para probar (tras desplegar, `!version` debe decir 2.6.60)

- En un grupo grande: `!tagall` dos veces seguidas → la segunda responde
  mucho más rápido que antes (la metadata sale de caché).
- `!bots` → mismo listado de siempre (principal + subs en el grupo).
- `!ban` / `!promover` / `!degradar` → funcionan igual; un admin recién
  ascendido puede tardar hasta 30 s en verse reflejado.
- `!admins` y `!miembros` (plugins) → misma info que antes.
