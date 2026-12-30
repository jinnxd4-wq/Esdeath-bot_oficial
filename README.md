# 🦇 Esdeath — Bot de WhatsApp

Bot de WhatsApp creado por **Jinn**, hecho con Node.js y su propia librería
[Baileys Esdeath](https://github.com/jinnxd4-wq/baileys-esdeath).
Tema: **Esdeath** (Akame ga Kill) · estética de hielo ❄️

| | |
|---|---|
| 👨‍💻 Desarrollador | **Jinn** |
| 📱 WhatsApp | 5354185002 |
| 🏷️ Versión | **2.6.227 «Escudo»** (30-12-2026) |
| 📚 Librería | `baileys-esdeath@2.6.227` |
| 🌐 Web | https://esdeath.jinnxd4.workers.dev · comandos en `/comandos` |
| ☁️ Hosting | Patrocinado por **ByteNode** |

---

## ✨ Novedades recientes

- **2.6.227 «Escudo»** · Si WhatsApp limita una cuenta, el bot deja de escribir a chats nuevos mientras dure (grupos y chats conocidos siguen normal) y avisa al dueño. Cada cuenta sigue el canal de Esdeath **una sola vez**, no en cada reinicio.
- **2.6.226 «Baileys Esdeath»** · Librería propia: menos reintentos y más espaciados, pausa de 1,5 s solo entre fotos de un álbum, sub-bots sin «en línea» cada 2 min y menos consultas raras a WhatsApp.
- **2.6.225 «Más seguro»** · `!get`/`!fetch` con límites y sin acceso a redes internas, `!exec`/`!shell` solo para el dueño, ffmpeg con tiempo máximo, 30 comandos nuevos en el menú.
- **2.6.224 «Álbumes HD»** · `!sticker` vuelve a hacer stickers de todas las fotos de un álbum.
- **2.6.223 «Descargas firmes»** · Descargas por la API y el CDN, aviso claro si el video pasa de 1 hora.
- **2.6.222 «Reacciones exactas»** · Reacciones con GIF de la acción exacta, `!mf` (MediaFire), AFK que avisa en cada mención.
- **2.6.220–221** · Los sub-bots corren en 2 procesos aparte y usan mucha menos RAM.

Todo el detalle está en [`changelogs/`](changelogs/).

---

## ❄️ Qué trae

| Área | Qué incluye |
|------|-------------|
| **Stickers** | Imagen, video, GIF y álbumes → sticker, brat, emojimix, qc, stickers con audio |
| **IA** | Personalidad Esdeath (`!ia` / `!esdeath`), crea y ejecuta comandos, edita imágenes (`!editar`) |
| **Descargas** | YouTube (`!play`, `!mp4`), TikTok, Instagram, Facebook, Twitter/X, Spotify, MediaFire |
| **Grupos** | Anti-link, bienvenida/despedida, warns, tagall, AFK, `!report` al staff |
| **Economía y juegos** | Coins, banco, items, niveles, gacha, matrimonios, reacciones anime |
| **Sub-bots** | `!code` para vincular tu número como sub-bot, premium, hasta 260 por servidor |
| **Panel web** | Login, dashboard, gestión de sub-bots y catálogo de comandos |
| **Estabilidad** | Flota en 3 procesos, guardianes de RAM y disco, sesiones muertas que se limpian solas |

---

## 🗂️ Comandos básicos

| Comando | Qué hace |
|---------|----------|
| `!menu` | Lista de comandos por categoría |
| `!version` | Versión del bot y de la librería |
| `!ia <texto>` | Habla con Esdeath |
| `!sticker` / `!s` | Sticker de imagen, video o álbum |
| `!play <canción>` / `!mp4 <video>` | Descarga audio o video |
| `!code` | Vincula tu número como sub-bot |
| `!gacha` | Tiradas de gacha |
| `!afk <motivo>` | Te marca ausente |

La lista completa sale en `!menu` o en la web, en `/comandos`.

---

## 🚀 Instalación

**Requisitos:** Node.js 18 o más (recomendado 22 o 24), npm, y salida a internet para bajar la librería desde GitHub. FFmpeg viene incluido.

```bash
git clone https://github.com/jinnxd4-wq/Esdeath-bot_oficial.git
cd Esdeath-bot_oficial
npm install
cp .env.example .env   # pon aquí tus claves y tu número
npm start
```

Vincula con el código QR o con el código de emparejamiento que sale en consola.

> 🔑 **Este repo no trae claves.** Las APIs necesitan tus propias claves en el `.env` o en las variables del panel de tu hosting.

### Variables útiles

| Variable | Para qué |
|----------|----------|
| `OWNER_NUMBER` | Tu número (dueño del bot) |
| `BOT_PREFIX` | Prefijo de comandos (por defecto `!`) |
| `ESDEATH_API_KEY` | Clave de ES-DEATH.API (descargas, imágenes) |
| `FREELLMAPI_API_KEY` | Clave de la IA |
| `PERMAFROST_API_KEY` | Clave del CDN |
| `MAX_SUBBOTS` | Máximo de sub-bots (por defecto 260) |
| `FLEET_WORKERS` | Procesos para sub-bots (`2`; `0` = todo en uno) |
| `TIMELOCK_MODE` | `full` = frena todos los envíos de una cuenta limitada |
| `CHANNEL_FOLLOW` | `0` = no seguir el canal de Esdeath |
| `ALBUM_ITEM_DELAY_MS` | Pausa entre fotos de un álbum (por defecto 1500) |
| `TRUST_PROXY` | `1` si el panel web va detrás de un proxy o túnel |

Lo que pongas en el panel o en el `.env` siempre gana sobre `config.js`.

---

## 📂 Carpetas

```
├── index.js · main.js       # Arranque y lógica principal
├── fleet-worker.js          # Procesos de sub-bots
├── subbots-engine.js        # Motor de sub-bots
├── config.js · settings.js  # Configuración
├── plugins/                 # Comandos
├── lib/                     # IA, descargas, flota, escudo, guardianes…
├── web/                     # Panel web
├── assets/                  # Fuentes, fondos y videos del menú
├── changelogs/              # Cambios de cada versión
└── docs/                    # Web, seguridad de claves, yt-dlp
```

El bot crea al funcionar `auth_info/`, `auth_info_subbots/`, `data/` y `logs/`. No las borres: ahí están las sesiones y los datos.

Más del panel web en [`docs/WEB.md`](docs/WEB.md).

---

## 📄 Licencia

MIT · Creado por **Jinn** 🦇
