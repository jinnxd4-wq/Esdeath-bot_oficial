# Esdeath v2.6.226 «Baileys Esdeath» — 2026-12-30

Acumulativa sobre la v2.6.225 «Más seguro» (trae todo lo anterior: 222, 223, 224 y 225).
Sale de la suspensión de las 2 cuentas de Jinn (30/12) y de la comparación itsliaaa 0.5.6 vs Baileys oficial
7.3.1 (`itsliaaa-vs-oficial-baneos.md`). La idea: que las cuentas se comporten **por lo menos como con
itsliaaa**, que nunca dio suspensiones, sin perder lo que trajo el oficial.

**No cambia:** `MAX_SUBBOTS` (260), `FLEET_WORKERS` (2), la caché de mensajes, la admisión de subs, el gacha
(sin límites ni pausas), los envíos normales (todo sale al instante), la identidad del navegador
(`Chrome/Android`, necesaria para `!vv`), las claves.

> Ninguna librería puede garantizar cero baneos: WhatsApp también mira cómo se usa cada cuenta
> (reenvíos masivos, muchos grupos nuevos, reportes, varias cuentas en el mismo teléfono…).

## 1. Librería propia: Baileys Esdeath 7.3.1-esdeath.1

Va **dentro del bot**, en `vendor/baileys-esdeath/` (Baileys oficial 7.3.1 de WhiskeySockets, licencia MIT,
con créditos a WhiskeySockets y a itsliaaa). `package.json` la usa con `file:vendor/baileys-esdeath`.
El bot la instala solo al arrancar: si lo instalado no es `baileys-esdeath@7.3.1-esdeath.1`, corre
`npm install` una vez (como cuando se pasó al oficial en la 219). No baja nada de un registro raro: todo
viene en el zip. Sus cambios frente al oficial:

1. **Reintentos como itsliaaa:** máximo **3** (antes 5) y **750 ms** de espera (antes 250 ms). Son los
   avisos de "no pude descifrar, reenvía" que manda cada cuenta; con el oficial eran más y 3× más rápidos,
   en el principal y en todos los subs.
2. **Pausa de 1,5 s entre fotos/videos de un álbum** (lo que hacía itsliaaa). Solo álbumes (Pinterest,
   etc.). Un álbum de 10 fotos tarda ~13,5 s más en terminar de salir. **Nada más tiene pausa.**
   Panel: `ALBUM_ITEM_DELAY_MS=<ms>` la cambia (`0` = sin pausa).
3. **Toda vinculación exitosa queda `registered: true`** (QR o código), como itsliaaa. Con el oficial, una
   sesión vinculada por QR quedaba `registered:false` y el bot la reconectaba siempre con el perfil de
   vinculación (Ubuntu/Chrome) en vez del normal (Chrome/Android).
4. **Los atajos de mensajes van dentro** (álbum como lista, listas, botones, `interactiveButtons`, packs de
   stickers): lo que hacía `lib/baileysCompat.js`, con las mismas reglas. El adaptador del bot sigue ahí
   para los sub-bots en modo flota y por si se vuelve al oficial, pero no convierte nada dos veces.

## 2. Cambios en el bot

5. **Sub-bots: fuera el "en línea" cada 2 min.** Antes cada sub se marcaba "disponible" cada ~2 min, 24 h:
   para WhatsApp la cuenta del dueño estaba siempre conectada (y su teléfono dejaba de recibir
   notificaciones). Ahora no se repite. Se mantiene el aviso único al conectar, como siempre.
   Panel: `SUB_PRESENCE_MIN=<minutos>` lo vuelve a encender (mínimo 10).
6. **Sonda de conexión = ping de WhatsApp Web.** Antes, para detectar sockets "mudos", cada sub preguntaba
   por su propio número (`onWhatsApp`) cada 5 min, y el principal cada 2 min: muchas consultas de contactos,
   como un verificador de números. Ahora se usa el mismo ping que WhatsApp Web manda solo (`w:p`), con la
   misma frecuencia y la misma regla (2 fallos seguidos → reconectar). `onWhatsApp` queda solo de
   respaldo y mucho más espaciado (20 min subs, 10 min principal). Nuevo `lib/waPing.js`.
7. **`registered:false` se corrige solo y seguro.** Al arrancar, la consola dice cuántas sesiones
   (principal y subs) están vinculadas pero guardadas como `registered:false` (`lib/sessionAudit.js`, solo
   lee). Cuando una de esas sesiones llega a "conectado", se marca `registered:true` (si conectó, está
   registrada) y desde la siguiente reconexión entra con el perfil normal. Línea en consola:
   «🔐 … estaba como registered:false — corregida».
8. **Flota:** al reiniciarse un worker, sus subs ya se reconectaban **de a uno cada 2,5–4 s** (no de golpe);
   se deja igual.
9. **`!version`** muestra también la librería: `▸ WhatsApp: baileys-esdeath@7.3.1-esdeath.1`. Si sale otra
   cosa con «⚠️ (falta npm install)», correr `npm install` en la consola y reiniciar.

## Instalación

1. Copia de seguridad de `auth_info`, `auth_info_subbots` y `data/` (la librería cambia; la copia es parte
   de la vuelta atrás).
2. Extraer el zip de actualización encima del bot (trae la carpeta `vendor/`), reiniciar.
3. Al arrancar instala solo (`📦 Faltan dependencias… npm install`). Si el panel no deja: en la consola
   `npm install` y reiniciar.
4. `!version` → `2026-12-30 · v2.6.226 Baileys Esdeath` y `WhatsApp: baileys-esdeath@7.3.1-esdeath.1`.
5. Pendiente de la 225 si no se hizo: borrar `lib/akinatorClient.js`, `lib/deepseek.js`, `lib/ytdlp.js`, la
   carpeta `bot/` y el `esdeath.js` de la raíz (no `lib/esdeath.js`); variable `TRUST_PROXY=1`.

## Volver atrás

Extraer el zip de la **v2.6.225** encima y reiniciar: su `package.json` vuelve a `npm:baileys@7.3.1` y el
arranque reinstala el oficial solo (probado). O a mano: en `package.json` poner
`"@whiskeysockets/baileys": "npm:baileys@7.3.1"`, `npm install`, reiniciar. Si alguna sesión no descifra
bien después, restaurar la copia de `auth_info*`.

## Pruebas (sin WhatsApp real, sockets falsos)

Ver el resumen de entrega. Lo que solo se puede probar en vivo: que WhatsApp no suspenda (nadie puede
probarlo de antemano), álbumes reales de Pinterest con la pausa, la sonda ping con conexiones reales, y la
instalación automática en ByteNode.
