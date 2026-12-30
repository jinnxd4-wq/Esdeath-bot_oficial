# Esdeath v2.6.221 · "Menos RAM"

Acumulativa sobre v2.6.204 (incluye todo hasta v2.6.220 · Tres núcleos). Sigue con **Baileys 7.3.1** y con los **3 procesos** (`FLEET_WORKERS=2`): el principal va igual de rápido.

## Qué se arregló

1. **Fuera la copia doble de mensajes.** En v2.6.220 el principal guardaba OTRA copia de los últimos mensajes de cada sub (120 recibidos + 250 enviados), igual a la que ya tiene su worker. Ahora esa copia no existe:
   - El worker guarda la lista completa **sin recortes** (los mismos topes de siempre).
   - Cuando el principal la necesita (`!sticker` sobre una foto citada o un álbum), se la **pide** al worker en ese momento.
   - Los reintentos ("Esperando mensaje") viven en el worker, igual que antes: no cambian.
   - Los mensajes de los subs ya no viajan dos veces al principal; solo pasan los nombres (pushName) para que la IA siga sabiendo quién es quién.
2. **Trozos de memoria atrapados.** Al pasar un mensaje entre procesos, cada clave o miniatura que se guardaba mantenía viva en RAM la "caja" entera en la que llegó. Ahora los trozos pequeños se copian aparte y la caja grande se libera.
3. **La RAM de `!sublist`, `!servidor` y `!version` ahora es la de verdad.** Antes `!sublist` mostraba solo el principal (por eso decía 3154 MB / 44 % mientras el panel marcaba 7 GB). Ahora muestra el **total de los 3 procesos** y lo de cada uno (principal, worker 1, worker 2, con sus subs).
4. **Costo por sub más justo.** La base ahora suma el principal y los workers recién abiertos; antes la RAM base de los workers se contaba como si fuera de los subs.
5. Nueva línea en `!sublist`: **"!code admite hasta ~N subs"**, con el mismo cálculo que el freno de RAM de `!code`.
6. `!vv` / `!revelar` y `!sticker` sobre foto citada o álbum en un sub: ahora esperan la respuesta del worker (máximo 5 s). Si el worker no contesta, el comando sigue como si el mensaje no estuviera guardado; nunca se queda colgado.

7. **`!marry` arreglado (sobre todo en privado).** WhatsApp a veces nombra a la misma persona de dos formas: con su número o con un código interno (@lid), y a veces con un sufijo de dispositivo. La propuesta se guardaba con una forma y la respuesta llegaba con la otra, así que el bot no la reconocía y hacía **otra propuesta** en vez de casarlos. Ahora el bot pasa las dos formas al número real antes de comparar (también si el que acepta es el dueño del sub escribiendo desde su propio número). En privado la propuesta vale aunque el chat llegue con una forma u otra. También se puede responder al mensaje de la persona en vez de mencionarla. La propuesta sigue expirando en 2 minutos y no cruza de un grupo a otro.
8. **`!divorce`** ahora limpia la pareja en los dos perfiles aunque uno esté guardado con la otra forma del número. Los matrimonios que ya existían no se tocan.

## Pruebas hechas (sin WhatsApp real)

- `node --check` en todos los .js del zip: OK.
- Prueba con sockets falsos en 3 procesos: 49/49 (las 38 de la v2.6.220 + 11 nuevas: pedir mensaje/álbum al worker, foto citada, id inexistente, nombres para la IA, worker caído y reiniciado, RAM total).
- `!marry`/`!divorce`: 17/17 pruebas aisladas (propuesta en privado con número y @lid mezclados → se casan, grupo con @lid y número, auto-matrimonio, ya casado, expiración, no cruza grupos, divorcio con formas distintas). Con el código viejo, el caso del privado repetía la propuesta, igual que en la captura.
- Apagado: los 2 workers se cierran, sin procesos huérfanos. `FLEET_WORKERS=0`: igual que antes.
- **No probado:** WhatsApp real ni el servidor de ByteNode. La RAM real se ve en `!sublist` después de unas horas.

## Archivos cambiados

`lib/fleetMaster.js`, `fleet-worker.js`, `lib/fleetWire.js`, `main.js`, `profiles.js`, `plugins/servidor.js`, `plugins/version.js`, `package.json`, `package-lock.json`.

## Instalar

1. En el panel de ByteNode, **apaga** el bot.
2. Copia de seguridad de **`auth_info`**, **`auth_info_subbots`** y **`data`**.
3. Sube `esdeath-v2.6.221-update.zip` y descomprímelo en la carpeta del bot, reemplazando.
4. Enciende el bot.

Comprobar:
- `!version` → **2026-12-29 · v2.6.221 Menos RAM**, `Procesos: 3` y la RAM total.
- `!sublist` → "RAM total … / 7140 MB" y debajo principal / worker 1 / worker 2.

## Volver atrás

Reinstala el zip de la v2.6.220 (mismo procedimiento). Las sesiones no cambian de formato.
