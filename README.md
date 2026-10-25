# 🦇 Esdeath - Bot de WhatsApp

Bot de WhatsApp desarrollado con [Baileys](https://github.com/WhiskeySockets/Baileys) y Node.js.

---

## 👨‍💻 Desarrollador

| Dato | Info |
|------|------|
| Nombre | Jinn |
| WhatsApp | 5354185002 |

---

## 📋 Requisitos

- Node.js v18 o superior
- npm v8 o superior
- MySQL / MongoDB (según configuración)

---

## 🚀 Instalación

1. Clona el repositorio:
```bash
git clone https://github.com/tuusuario/nightdrive-bot.git
cd nightdrive-bot
```

2. Instala las dependencias:
```bash
npm install
```

3. Configura el archivo `settings.js` con tus datos.

4. Instala las dependencias:
```bash
npm install
```

5. Inicia el bot:
```bash
npm start
```

6. Escanea el código QR con WhatsApp.

---

## ⚙️ Configuración

Edita el archivo `settings.js` para personalizar el bot:

```js
BOT_PREFIX=!         // Prefijo de comandos en .env
bot.name: "Esdeath",  // Nombre del bot
database: { ... }     // Datos de tu base de datos
```

---

## 📂 Estructura del proyecto

```
nightdrive-bot/
├── index.js        # Punto de entrada
├── main.js         # Lógica principal y conexión
├── settings.js     # Configuración del bot
├── package.json    # Dependencias
└── README.md       # Documentación
```

---

## ❄️ Banners de bienvenida/despedida

Se generan **localmente** con `lib/welcomeCard.js` (`@napi-rs/canvas`), con estética de hielo estilo Esdeath: avatar con anillo de escarcha, contador de miembros y fuentes incluidas en `assets/fonts/`. No usan ninguna API externa. Si el render falla, el bot envía solo el texto.

---

## 🗂️ Comandos disponibles

| Comando | Descripción |
|---------|-------------|
| `!ping` | Verifica si el bot está activo |
| `!info` | Muestra información del bot |
| `!owner` | Muestra los owners del bot |
| `!myid` | Muestra el número que detecta el bot |
| `!help` / `!menu` / `!ayuda` | Muestra la lista de comandos |
| `!statusview <on\|off>` | Activa/desactiva que este socket marque automáticamente los estados (historias) de sus contactos como vistos. Ajuste por socket, uso libre |
| `!sticker` / `!s` | Crea un sticker desde imagen, video, GIF, sticker citado o URL. Soporta formas y efectos (`!sticker -list`) y personalizar pack/autor (`!sticker -c -blur Pack \| Autor`) |
| `!tagall` | Menciona a todos en el grupo |
| `!antilink <on\|off>` | Activa/desactiva el anti-link del grupo (solo admins). Expulsa a quien envíe enlaces, excepto admins/owner |
| `!setwelcome <mensaje>` | Cambia el mensaje de bienvenida del grupo (solo admins). Variables: `{user}` (menciona al nuevo), `{grupo}` (nombre del grupo). Sin texto muestra el mensaje actual; `!setwelcome reset` vuelve al mensaje por defecto |
| `!welcome <on\|off>` / `!bienvenida` | Activa/desactiva el mensaje de bienvenida del grupo (solo admins) |
| `!goodbye <on\|off>` / `!despedida` | Activa/desactiva el mensaje de despedida del grupo (solo admins) |
| `!warn` / `!advertir` `<razón>` | Advierte a un usuario mencionado o citado (solo admins). Al llegar al límite configurado, se expulsa automáticamente |
| `!warns` / `!advertencias` | Muestra las advertencias de un usuario mencionado o citado |
| `!delwarn` / `!borrarwarn` `<índice\|all>` | Borra una advertencia puntual o todas las de un usuario (solo admins) |
| `!setwarnlimit <número>` | Cambia el límite de advertencias del grupo (1-10), o `0` para desactivar la expulsión automática (solo admins) |
| `!estado` | Muestra el estado del bot |
| `!broadcast` / `!bc` | Envía un mensaje a los chats del bot (solo owners) |
| `!setprefix` | Indica cómo cambiar el prefijo (solo owners) |
| `!restart` / `!reiniciar` | Reinicia el bot (solo owners) |
| `!qwen` `<pregunta>` | Habla con Qwen (`lib/qwen.js`, API pública "Ellen" en `ellen-api-three.vercel.app` — POST + JSON, sin navegador). Recuerda la conversación por chat+usuario (vía `chatId`/`parentId`); `!qwen reset` la olvida |
| `!editar` `<instrucciones>`, respondiendo o enviando una imagen | Edita/genera una imagen con Qwen según tus instrucciones (misma API) |
| `!brat <texto>` | Crea un sticker estilo "brat" con el texto (o responde a un mensaje) |
| `!bratv <texto>` | Igual que `!brat` pero como video-sticker animado |
| `!emojimix <emoji1>+<emoji2>` | Combina 2 emojis en un sticker (ej: `!emojimix 👻+👀`) |
| `!qc <texto>` | Crea un sticker de "cita" con tu foto de perfil y el texto (máx. 30 caracteres) |
| `!get` / `!fetch` `<url>` | Realiza una solicitud GET a una URL y muestra o envía la respuesta |
| `!pfp` / `!getpic` | Muestra la foto de perfil de un usuario mencionado o citado |
| `!git` / `!gitclone` `<url o nombre>` | Busca un repositorio de GitHub y lo descarga en .zip |
| `!play` / `!playaudio` / `!mp3` / `!ytmp3` `<búsqueda o enlace>` | Busca en YouTube y descarga el audio (plugin → Alyacore /dl/ytmp3v2) |
| `!mp4` / `!ytmp4` `<búsqueda o enlace>` | Busca en YouTube y descarga el video (plugin → Alyacore /dl/ytmp4v2, calidad 480p) |
| `!read` / `!readvo` / `!readviewonce` | Muestra el contenido de un mensaje "ver una vez" citado |
| `!translate` / `!trad` / `!traducir` `[idioma] <texto>` | Traduce un texto (o mensaje citado) al idioma indicado (por defecto: español) |
| `!tourl` | Convierte una imagen, video o sticker citado en un enlace descargable |
| `!pvt` | Convierte un video (propio o citado) en nota de video circular |
| `!report` / `!reportar <motivo>` | Envía un reporte (o el mensaje citado) al grupo de staff configurado en `settings.reports.groupInviteCode` |
| `!say` / `!decir` `<texto>` | Repite un texto o media citado como si lo enviara el bot |
| `!spoiler` `<texto>` | Manda el texto oculto tras el "Leer más" de WhatsApp (portado de **Yuta-Okotsu-Bot-MD**). Usa `visible \| oculto` para separar la pista del spoiler |
| `!gstatus` / `!estadowa` `[texto]` | Publica un estado de WhatsApp (foto, video o texto). Responde a la foto/video/texto o adjúntalo junto al comando; también acepta texto directo. Si se ejecuta en un grupo, notifica el estado a sus participantes |
| `!toimg` / `!toimage` | Convierte un sticker citado en imagen (o video, si es animado) |
| `!hd` / `!enhance` / `!remini` `[1\|2]` | Mejora la calidad/resolución de una imagen (citada o enviada junto al comando). Usa EvoGB y StellarWA con respaldo automático entre ambas; `1` fuerza EvoGB, `2` fuerza StellarWA |
| `!scdl` / `!sc` `<link>` | Descarga una canción de SoundCloud (portado de **Yuta-Okotsu-Bot-MD**, sin API key propia — obtiene su propio `client_id` scrapeando soundcloud.com) |
| `!scsearch` / `!scbuscar` / `!scb` `<nombre>` | Busca canciones en SoundCloud y devuelve los links (descarga después con `!scdl`) |
| `!wiki` / `!wikipedia` `<búsqueda>` | Busca en Wikipedia en español y devuelve hasta 3 resultados con extracto (portado de Monkey-D-Luffy-Bot-MD) |
| `!apk` / `!aptoide` / `!apkdl` `<nombre>` | Busca una app de Android y envía el `.apk` como documento (vía alyacore, portado de Monkey-D-Luffy-Bot-MD) |
| `!shazam` / `!whatmusic` (citando audio/video) | Reconoce una canción a partir de un audio o video citado (sube el archivo a uguu.se y consulta alyacore, portado de Monkey-D-Luffy-Bot-MD) |
| `!removebg` (citando imagen) | Quita el fondo de una imagen citada (vía alyacore, portado de Monkey-D-Luffy-Bot-MD) |
| `!newpack` `<nombre>` | Crea un paquete de stickers propio y persistente |
| `!addsticker` `<nombre-pack>` (citando imagen/video/sticker) | Agrega el sticker citado al paquete indicado |
| `!delsticker` `<nombre-pack> <número>` | Borra un sticker del paquete por su número (ver números con `!getpack`) |
| `!delpack` `<nombre-pack>` | Borra un paquete completo, incluidos sus stickers |
| `!packlist` / `!mypacks` `[mención]` | Lista tus paquetes, o los paquetes públicos de otro usuario |
| `!getpack` `<nombre-pack> [mención]` | Envía todos los stickers de un paquete (el tuyo, o uno público de otra persona) |
| `!setpackname` `<actual> \| <nuevo>` | Renombra un paquete propio |
| `!setpackdesc` `<nombre-pack> <descripción>` | Pone o borra la descripción de un paquete |
| `!setpackpublic` / `!setpackprivate` `<nombre-pack>` | Hace público o privado un paquete, para permitir o no que otros lo vean con `!getpack` |
| `!close` / `!cerrar` | Cierra el grupo: solo administradores pueden enviar mensajes (solo admins) |
| `!open` / `!abrir` | Reabre el grupo para que todos los miembros puedan escribir (solo admins) |

---

## 🔌 Comandos de Socket (bot principal o sub-bot)

Estos comandos configuran el socket desde el que se ejecutan (el bot principal, o el sub-bot vinculado con `!code`). Solo puede usarlos el **owner del socket**: el owner global del bot, el propio número del socket, o quien se haya asignado con `!setowner`.

| Comando | Descripción |
|---------|-------------|
| `!code` / `!vincular` / `!serbot` `<número>` | Vincula un sub-bot por código de emparejamiento |
| `!unlink` / `!desvincular` `<número>` | Desvincula un sub-bot (borra su sesión por completo) |
| `!stopbot` / `!pararbot` `<número>` | Detiene la conexión de un sub-bot **sin** borrar su sesión (solo owners) |
| `!restartbot` / `!reiniciarbot` `<número>` | Reconecta un sub-bot detenido o caído, reutilizando su sesión (solo owners) |
| `!delsubbot` / `!deletebot` / `!delsessions` `<número>` | Owner global: borra por completo la sesión/registro de un sub-bot (útil para limpiar sesiones corruptas) |
| `!sublist` / `!listbots` | Ver los sub-bots activos y su uso de RAM |
| `!bots` / `!sockets` `<all>` | Ver los sockets activos (principal y subs) |
| `!bot` | Muestra si el bot está activado/desactivado. `!bot on` / `!bot off` lo enciende o apaga (solo owner global o el propio número del socket). **Los sub-bots quedan Desactivados por defecto al vincularse por primera vez** — hay que activarlos con `!bot on` antes de que respondan comandos |
| `!self <on\|off>` | Hacer privado o público este socket |
| `!setname` `<corto>/<largo>` | Cambiar el nombre de este socket |
| `!setowner` `<mención/número/clear>` | Cambiar el owner de este socket |
| `!setprefix` `<valor/multi/noprefix/reset>` | Cambiar el prefijo de este socket |
| `!setstatus` `<texto>` | Cambiar el estado de WhatsApp de este socket |
| `!setusername` `<texto>` | Cambiar el nombre de perfil de WhatsApp |
| `!setlink` `<url>` | Cambiar el enlace mostrado de este socket |
| `!setcurrency` `<texto>` | Cambiar el nombre de moneda mostrado (solo etiqueta) |
| `!setchannel` `<enlace>` | Cambiar el canal de WhatsApp de este socket |
| `!setpfp` / `!seticon` (citando imagen) | Cambiar la foto de perfil de este socket |
| `!setbanner` (citando imagen) | Guardar una imagen de portada para este socket |
| `!join` `<enlace de grupo>` | Unir este socket a un grupo |
| `!leave` `<id de grupo>` | Sacar este socket de un grupo |
| `!logout` | Cerrar sesión de este socket (solo sub-bots) |
| `!reload` | Reconectar la sesión de este socket (solo sub-bots, conserva el modo código/QR) |

> Nota: `!setcurrency` solo guarda una etiqueta; el sistema de economía (`economy.js`) sigue calculando en "coins" internamente. `!setbanner` guarda la imagen localmente en `data/banners/`, ya que WhatsApp no expone una "portada" de perfil vía API.
> Nota: `!code` tiene un límite de *30 sub-bots* simultáneos y un cooldown de *80s* por usuario (no aplica a owners) para evitar abuso. El mensaje con el código se autoelimina a los 60s.
> Nota: el motor de sub-bots (registro, reconexión, generación de código) fue portado desde **ELYMAS-bot** (adaptado de ESM/`@itsliaaa/baileys` a CommonJS/`@whiskeysockets/baileys`) — ver `subbots-engine.js`. La vinculación por **QR quedó retirada** (ELYMAS solo soporta código de emparejamiento).

---

## 💰 Comandos de Economía (tienda/inventario, inspirados en Ellen-Joe-Bot-MD)

Además de los comandos de economía ya existentes (`!balance`, `!daily`, `!work`, `!crime`, `!adventure`, `!dungeon`, `!hunt`, `!fish`, `!mine`, etc.), se agregó un sistema de tienda e inventario:

| Comando | Descripción |
|---------|-------------|
| `!weekly` / `!semanal` | Recompensa semanal de coins (cooldown de 7 días) |
| `!shop` / `!tienda` | Muestra los ítems disponibles para comprar |
| `!buy <id> [cantidad]` / `!comprar` | Compra un ítem de la tienda (ej: `!buy potion 2`) |
| `!inventory` / `!inventario` / `!inv` | Muestra tu inventario y efectos activos |
| `!usar <potion>` / `!use` | Usa una poción de vida del inventario |
| `!interes` / `!interest` | 🔥 *Premium:* cobra el interés diario de tu banco (ver sección Premium) |

**Ítems de la tienda:**
- 🧪 **Poción de vida** (`potion`, 300 coins): restaura 50 de salud al usarla.
- 🛡️ **Escudo anti-robo** (`shield`, 500 coins): se consume solo la próxima vez que alguien te use `!steal`, cancelando el robo automáticamente.
- 🍀 **Amuleto de suerte** (`luck_charm`, 800 coins): +15% de probabilidad de éxito en exploraciones (`!adventure`/`!dungeon`/`!hunt`/`!fish`/`!mine`) durante 1 hora.
- ⚡ **Booster de coins** (`coin_boost`, 600 coins): duplica las coins ganadas en `!work`, `!daily`, `!crime`, `!weekly` y exploraciones durante 1 hora.

> Nota: los "amuletos" y "boosters" son efectos por usuario que se activan al comprarlos (no se guardan en el inventario, se extienden si ya estaban activos). Las pociones y escudos sí se guardan en `!inventory` hasta que se usan/consumen.

---

## 🔥 Beneficios Premium (sub-bots)

El premium es **por sub-bot** (afecta a todos los usuarios de ese sub-bot). Lo otorga un owner con `!prem <número> [días]` (`0` = permanente) y se quita con `!unsetpremium <número>`. Cada usuario/dueño puede ver el estado con `!mipremium`. Los valores viven en `economy.js` (`PREMIUM`) y `gacha.js` (`PREMIUM_ROLL`); `!mipremium` los lee de ahí, así que el texto nunca queda desactualizado.

| Área | Beneficio premium |
|------|-------------------|
| 💰 Economía | Cooldowns −60% y recompensas ×2 en daily/work/crime/weekly/monthly/cofre/exploraciones |
| 🛒 Tienda | −20% en todos los ítems (`!shop` muestra el precio tachado y el nuevo) |
| 🏦 Banco | Préstamos al **8%** (normal 12%) y límite de crédito +25% |
| 🏦 `!interes` | **Exclusivo:** 1.5% diario sobre el banco, acumulable hasta 7 días. Se calcula sobre el menor entre el saldo actual y el del último cobro (anti-trampa) |
| 🏢 Negocios | +25% de ingresos y hasta 72h acumulables (normal 48h) |
| 📈 `!invertir` | 55% de ganar (normal 45%), ganancias 1.4x–2.2x y pérdidas máximas menores |
| 🌸 Gacha | Roll cada 1 min a 250 coins, **1 roll gratis cada 24h**, suerte (se sortean 2 personajes y te quedas con la mejor rareza), 10 min para reclamar, bonus de claim ×1.5 y duplicados +25% |
| 🎨 Sub-bot | `!setslogan` (lema propio en el menú), canal propio (`!setchannel`, `!enviarwaifus`, `!enviarvideos`), badge 🔥 |
| 🔔 Avisos | El dueño del sub-bot recibe un mensaje (en su propio chat) 3 días antes, el último día y al vencer el premium |

---

## 🚂 Sub-bots automáticos en Railway (persistencia)

Railway borra el disco del contenedor en cada redeploy/reinicio. Sin un
almacenamiento persistente, tanto la sesión del bot principal como las de
todos los sub-bots (`auth_info`, `auth_info_subbots`) y los datos (`data/`:
economía, perfiles, gacha, ajustes, banners, paquetes de stickers) se pierden y hay que volver a
vincular todo a mano.

Para que el bot principal y los sub-bots ya vinculados **reconecten solos**
después de cada redeploy (sin `!importsub` ni volver a escanear nada):

1. En el proyecto de Railway, ve a **Settings → Volumes** y crea un Volume
   (por ejemplo, montado en `/data`).
2. Añade estas variables de entorno para que todo se guarde dentro del Volume:

   ```
   DATA_DIR=/data/data
   AUTH_FOLDER=/data/auth_info
   SUB_BOTS_FOLDER=/data/auth_info_subbots
   ```

3. Redeploy. La primera vez tendrás que vincular el bot principal (y los
   sub-bots que quieras) como siempre; a partir de ahí, cada redeploy
   reconectará todo automáticamente al iniciar (`loadExistingSubBots`), sin
   necesitar el `.zip` de `!importsub`.

> ⚠️ Esto resuelve la **persistencia** de sesiones ya vinculadas. WhatsApp
> sigue bloqueando la generación de *códigos nuevos* de vinculación (`!code`)
> desde IPs de datacenter como las de Railway; para vincular un sub-bot por
> primera vez, hazlo desde una IP residencial (ej. Termux/tu celular) y
> luego usa `!importsub`, o simplemente vincula el bot principal ya en
> Railway antes de tener el Volume activo y a partir de ahí todo persiste.

---

## 📦 Dependencias

| Paquete | Uso |
|---------|-----|
| `@whiskeysockets/baileys` | Conexión con WhatsApp |
| `mysql2` | Base de datos MySQL |
| `mongoose` | Base de datos MongoDB |
| `nodemon` | Reinicio automático en desarrollo |
| `node-webpmux` | Escribe el nombre de pack/autor (EXIF) en los stickers |

---

## 🌐 APIs externas usadas por los stickers especiales

`!brat` / `!bratv` / `!emojimix` / `!qc` dependen de servicios públicos de terceros (no operados por este bot). Si alguno falla o está caído, el comando devolverá un error con el detalle técnico:

- `!brat` / `!bratv`: `skyzxu-brat.hf.space` (Hugging Face Space)
- `!emojimix`: API de Emoji Kitchen de Tenor/Google
- `!qc`: `bot.lyo.su` (generador de tarjetas de cita)
- `!translate` / `!trad` / `!traducir`: API pública de Google Translate
- `!tourl`: `uguu.se` (enlace temporal, ~3 horas)
- `!git` / `!gitclone`: API de GitHub
- `!play` / `!playaudio` / `!mp3` / `!ytmp3` / `!mp4` / `!ytmp4`: reconstruidos desde 0 el 2026-08-24 en `plugins/play.js` (audio) y `plugins/mp4.js` (video), portados del bot "yuta" (`plugins/dl/play.js` y `plugins/dl/play2.js`). Flujo: `yt-search` resuelve el video (o usa el link directo si ya lo es) y luego se pide la descarga a la API pública **lempi.lat** (`GET api.lempi.lat/dl/yta` para audio, `GET api.lempi.lat/dl/ytv` para video, con `apikey=TU_API_KEY`). Audio: si el video dura más de 30 min se envía como documento en vez de nota de audio. Video: si el archivo pesa 80 MB o más se envía como documento en vez de video normal. `lib/youtube-scraper.js` (cadena StellarWA/dlsrv/y2mate/EvoGB/Delirius) quedó sin uso por parte de estos comandos, aunque el archivo se conserva por si se reutiliza en el futuro.
- `!wiki` / `!wikipedia`: API pública de Wikipedia (`es.wikipedia.org/w/api.php`), sin key. Portado de Monkey-D-Luffy-Bot-MD.
- `!apk` / `!aptoide` / `!apkdl`: `https://api.alyacore.xyz/search/apk` (misma API/key que `!pinterest` y `!rw`/`!waifu`). Portado de Monkey-D-Luffy-Bot-MD.
- `!shazam` / `!whatmusic` y `!removebg`: suben el archivo citado a `uguu.se` (igual que `!tourl`) y luego llaman a `https://api.alyacore.xyz/tools/whatmusic` y `.../tools/removebg` respectivamente. Portados de Monkey-D-Luffy-Bot-MD.

---

## 🔴 Sistema Pokémon (RPG completo)

Captura, niveles, evoluciones, batallas PvP, equipo/caja, intercambios y ranking.

| Comando | Descripción |
|---------|-------------|
| `!pokemon` / `!pkm` | Menú completo |
| `!catch` / `!capturar` `<nombre>` | Capturar el Pokémon salvaje |
| `!pokehunt` / `!huntpoke` | Forzar aparición (coins + cooldown) |
| `!pokedex` / `!pd` `[página]` | Equipo (máx. 6) |
| `!box` / `!pc` `[página]` | Caja (máx. 60) |
| `!pinfo` `<nombre\|nº>` | Info + sprite + XP / evolución |
| `!select` / `!elegir` `<nº>` | Pokémon principal |
| `!nickname` / `!apodo` `<nº> <nombre>` | Poner apodo |
| `!release` / `!liberar` `<nº>` | Liberar del equipo |
| `!depositpoke` / `!guardarpoke` `<nº>` | Guardar en caja |
| `!sacarpoke` / `!withdrawpoke` `<nº>` | Sacar de caja |
| `!evolve` / `!evolucionar` `<nº>` | Evolucionar si puede |
| `!useitem` `<item> <nº>` | Usar ítem (`rarecandy`, etc.) |
| `!battle` / `!duelopoke` `@user` | Desafiar a batalla |
| `!acceptbattle` | Aceptar duelo |
| `!attack` / `!atacar` | Atacar |
| `!run` / `!huir` | Huir |
| `!tradepoke` `@user <nº>` | Ofrecer intercambio |
| `!accepttrade` / `!canceltrade` | Aceptar / cancelar trade |
| `!pokeshop` / `!pshop` | Tienda (balls + ítems) |
| `!buyball` / `!buyitem` | Comprar con coins |
| `!balls` / `!pokeitems` | Inventario |
| `!pokeprofile` / `!trainer` | Perfil de entrenador |
| `!poketop` / `!ptop` | Ranking |
| `!pcatch` / `!spawn` | Ver spawn actual |

**Rarezas:** Común · Poco común · Raro · Épico · Legendario · Mítico (+ Shiny ✨)  
**Datos:** [PokéAPI](https://pokeapi.co) · `data/pokemon.json`

---

## 🎴 Sistema Yu-Gi-Oh

Colección de cartas, sobres, duelos PvP, intercambios y ranking. API: [YGOPRODeck](https://db.ygoprodeck.com).

| Comando | Descripción |
|---------|-------------|
| `!yugioh` / `!ygo` | Menú completo |
| `!ygopack` / `!sobre` `[tipo]` | Abrir sobre (`starter`, `classic`, `premium`, `legendary`) |
| `!ygoshop` | Tienda de sobres |
| `!cartas` / `!ygodeck` `[página]` | Tu colección |
| `!ygoinfo` `<nombre\|nº>` | Info + imagen de carta |
| `!ygoclaim` | Reclamar carta suelta del grupo |
| `!ygosell` `<nº>` | Vender carta por polvo |
| `!ygofav` `<nº>` | Marcar favorita |
| `!ygoduel` `@user` | Desafiar a duelo |
| `!acceptygo` | Aceptar duelo |
| `!ygoplay` `<nº>` | Jugar una carta |
| `!ygoforfeit` | Rendirse |
| `!ygotrade` `@user <nº>` | Ofrecer intercambio |
| `!acceptygotrade` / `!cancelygotrade` | Aceptar / cancelar |
| `!ygoprofile` / `!ygostats` | Perfil de duelista |
| `!ygotop` | Ranking |

**Rarezas:** Common · Rare · Super Rare · Ultra Rare · Secret Rare · Legendary  
**Guardado:** `data/yugioh.json`

---

## ⚠️ Aviso

Este bot es de uso personal. No me hago responsable del mal uso que se le pueda dar.

---

## 📄 Licencia

MIT © Jinn

---

## 🌐 Idioma / Language (`!lang`)

Cada usuario puede elegir en qué idioma le responde el bot (solo afecta a sus respuestas):

| Comando | Efecto |
|---------|--------|
| `!lang en` / `!english` | Respuestas en inglés |
| `!lang es` / `!espanol` | Respuestas en español (por defecto) |
| `!lang` | Muestra el idioma actual |

Cómo funciona (`lib/i18n.js`):
- Los textos del bot están en español. Para quien elige inglés, cada línea saliente se traduce al enviarla: primero el glosario (`lib/i18n-glossary.js`), luego la caché (`data/i18n-en.json`) y, si es la primera vez, Google Translate (con Gemini de respaldo). Lo que ya se tradujo queda guardado y la próxima vez es instantáneo.
- Los comandos, `@menciones`, URLs y números no se traducen. Los nombres de los comandos siguen siendo los mismos.
- Si no hay red o la traducción tarda demasiado, el mensaje se envía en español (no se pierde nada).
- Los avisos automáticos de grupo (apariciones de Pokémon, drops de Yu-Gi-Oh) siempre salen en español porque no son para un usuario en particular.

Variables opcionales en `.env`: `I18N_AI=false` (solo glosario y caché, sin traducción en vivo), `I18N_TIMEOUT_MS` (espera máxima por mensaje, 8000 por defecto) e `I18N_MAX_LINES` (máximo de líneas distintas a traducir por mensaje, 200 por defecto).

Para mejorar una traducción, agrega la línea al glosario o edita `data/i18n-en.json`.
