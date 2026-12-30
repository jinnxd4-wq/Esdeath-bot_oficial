# Esdeath v2.6.227 «Escudo» — 2026-12-30

Base: v2.6.226 «Baileys Esdeath» (acumulativa: trae todo lo de 222–226).
Librería: **baileys-esdeath@2.6.227**, instalada desde el repo de Jinn: github.com/jinnxd4-wq/baileys-esdeath.

## 0. La librería ahora viene del repo de GitHub

- Ya no hay carpeta `vendor/`: `package.json` baja Baileys Esdeath del repo `jinnxd4-wq/baileys-esdeath` (commit fijo, sin necesitar git en el servidor).
- La versión de la librería es la misma del bot (2.6.227).
- El primer arranque corre `npm install` solo. Si el panel no lo deja, corre `npm install` en la consola.
- Si te quedó la carpeta `vendor/` de la 226, puedes borrarla.

## 1. Escudo de restricción (aviso oficial de WhatsApp) — modo ligero

WhatsApp avisa cuando limita temporalmente una cuenta (`reachoutTimeLock`). Esa restricción solo
impide **empezar chats nuevos**. Antes el bot lo ignoraba y seguía intentando escribir a gente nueva,
que es justo lo que empeora la restricción.

- **Baileys Esdeath** (`lib/Esdeath/index.js` de la librería):
  - **Modo ligero (por defecto):** mientras la cuenta está limitada, solo se frenan los envíos a
    privados con los que esa cuenta **nunca habló** (error `ESDEATH_TIMELOCK`). Grupos, canales,
    estados, la propia cuenta y los privados conocidos siguen normal. El bot sigue contestando comandos.
  - La cuenta recuerda con quién habló (mensajes que llegan y envíos que salen), también al reconectar.
  - **Modo total:** `TIMELOCK_MODE=full` en el panel frena todo envío y no procesa comandos.
  - Vuelve sola cuando WhatsApp levanta el límite o llega la hora de fin. Si WhatsApp no da hora,
    se consulta cada 30 min. No se guarda nada para mandarlo después.
  - Tras un error 463 ahora se revisa la restricción (como mucho cada 5 min por cuenta).
- **Bot** (`lib/timelockWatch.js`, `main.js`, `fleet-worker.js`):
  - Principal y cada sub-bot (también en los procesos de la flota) escuchan el aviso.
  - Una línea en consola al empezar y otra al terminar.
  - **Principal limitado:** un mensaje privado a Jinn con hasta cuándo, y otro cuando termina.
  - **Sub-bot limitado:** el principal le avisa al número del sub-bot (la cuenta del dueño).
  - Los envíos frenados no llenan el log: una línea por minuto como mucho, nada al disco.

## 2. Canal de Esdeath: seguirlo una sola vez

Antes el principal y **cada sub-bot** seguían el canal en **cada arranque** (unas 236 consultas al
canal + 236 «seguir» casi a la vez por reinicio). Muy de bot.

- `lib/channelFollow.js`: cada cuenta sigue el canal **una sola vez**. Se anota en
  `data/channel-follows.json` (no en la sesión).
- La primera vez con la 227, todos los sub-bots que ya existían se anotan como ya seguidos **sin
  volver a seguir** (ya lo venían haciendo).
- Los sub-bots nuevos se siguen de a uno: 15 s después de conectar y 25–45 s entre cada uno. Nunca
  en ráfaga.
- El id real del canal se guarda la primera vez; luego ya no se consulta el canal antes de seguirlo.
- Si la cuenta está limitada no se intenta; se reintenta en su próxima conexión.
- `CHANNEL_FOLLOW=0` en el panel lo apaga.

## No cambia
Límite de 260 subs, 2 workers, caché de mensajes, admisión, gacha (sin pausas), claves, identidad
del navegador, la pausa de 1,5 s solo en álbumes.

## Instalar
1. Copia de `auth_info`, `auth_info_subbots` y `data/`.
2. Extraer el zip encima del bot y reiniciar. El primer arranque corre `npm install` solo
   (la librería cambió de versión).
3. `!version` → «2026-12-30 · v2.6.227 Escudo» y `baileys-esdeath@2.6.227`.
4. En consola, la primera vez: «📣 Canal: N sub-bots existentes anotados como ya seguidos…».

## Volver atrás
Extraer encima el zip de la v2.6.226 y reiniciar (reinstala la librería de la 226 desde su carpeta `vendor/` sola).

Ninguna librería garantiza cero baneos: WhatsApp también mira cómo se usa cada cuenta.
