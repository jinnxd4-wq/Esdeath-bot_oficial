# 🦇 Esdeath — Bot de WhatsApp

Bot de WhatsApp desarrollado con [Baileys Esdeath](https://github.com/jinnxd4-wq/baileys-esdeath) (librería propia) y Node.js.  
Tema: **Esdeath** (Akame ga Kill) · estética de hielo.

> ❄ **Panel web incluido** (mismo puerto del bot): panel clásico con login real y gestión de sub-bots en `/`, y rediseño de hielo en `/panel/`. Detalles en `WEB.md`.

---

## 👨‍💻 Desarrollador

| Dato | Info |
|------|------|
| Nombre | Jinn |
| WhatsApp | 5354185002 |
| Versión | **2.6.227 «Escudo»** |

---

## 📋 Requisitos

- **Node.js** 18 o superior (recomendado 20 / 22 LTS)
- npm 8+
- FFmpeg (viene embebido vía `ffmpeg-static`; en algunos hosts puede hacer falta el binario del sistema)
- SQLite por defecto (no hace falta servidor de BD)

---

## 🚀 Instalación

```bash
# 1. Descomprime el zip y entra en la carpeta
cd esdeath-bot

# 2. Instala dependencias
npm install

# 3. Configura el entorno (opcional pero recomendado)
cp .env.example .env
# Edita .env con tus claves, owner, etc.

# 4. Arranca
npm start
```

Escanea el código QR (o usa el código de emparejamiento) con WhatsApp.

### Variables importantes (`.env`)

| Variable | Descripción |
|----------|-------------|
| `BOT_PREFIX` | Prefijo de comandos (por defecto `!`) |
| `OWNER_NUMBER` | Número del owner principal |
| `ESDEATH_API_KEY` | Clave de la API de Esdeath |
| `ALYACORE_KEY` / `ALYACORE_YT_KEY` | Claves Alyacore |
| `DB_TYPE` | `sqlite` (recomendado) |

Si no pones claves en el `.env`, el bot usa los respaldos de `config.js` / `settings.js` (ver `docs/SEGURIDAD_CLAVES.md`).

---

## 📂 Estructura de carpetas

En la raíz solo quedan los archivos que el bot necesita para arrancar
(desde la v2.6.222 los changelogs y documentos viven en sus carpetas, y
el bot mueve solo los que queden sueltos de versiones viejas al iniciar).

```
esdeath-bot/
├── index.js            # Punto de entrada (lock de instancia, orden de la raíz, arranque)
├── main.js             # Lógica principal, conexión Baileys y comandos
├── fleet-worker.js     # Worker de sub-bots (modo 3 procesos, FLEET_WORKERS)
├── subbots-engine.js   # Motor de sub-bots
├── config.js           # Configuración interna (MAX_SUBBOTS, FLEET_WORKERS…)
├── settings.js         # Settings del bot (APIs, IA, opciones)
├── db.js · logger.js   # Persistencia y registro
├── economy.js · gacha.js · games.js · profiles.js · extras.js
├── pokemon.js · yugioh.js · stickerpacks.js
├── ai_instructions.txt # Personalidad / instrucciones de la IA
├── audios.json         # Audios automáticos por palabra clave
├── anime-fallback.json # Reacciones anime de respaldo
├── package.json · package-lock.json · nixpacks.toml
├── README.md
├── plugins/            # Comandos en plugins
├── lib/                # Librerías internas (IA, flota, guards, Baileys…)
├── web/                # Panel web (Express + EJS + estáticos)
├── assets/             # Fuentes, fondos, menú, anime
├── tools/              # Utilidades (verificar Baileys…)
├── tests/              # Pruebas
├── changelogs/         # Changelogs recientes (archive/ = historial viejo)
└── docs/               # Documentación (web, yt-dlp, seguridad de claves)
```

Carpetas que crea el bot al funcionar (no se tocan ni se borran): `auth_info/`,
`auth_info_subbots/`, `data/`, `tmp/`, `logs/`.

Orden automático de la raíz: `lib/tidyRoot.js`. Solo mueve `CHANGELOG_*.md`,
`CAMBIOS_LUCY.md` y los documentos de `docs/`; nunca toca `.js`, `.json`,
`.txt`, sesiones ni `data/`. Si ya existe una copia distinta, guarda las dos
(sufijo `.raiz`). Desactivar: variable `TIDY_ROOT=0`.

---

## ❄️ Características principales

| Área | Qué incluye |
|------|-------------|
| **Stickers** | Imagen/video/GIF → sticker, brat, emojimix, qc, audio stickers, álbumes |
| **IA** | Personalidad Esdeath (`!ia` / `!esdeath`), FreeLLMAPI + Alyacore + Pollinations |
| **Descargas** | YouTube, TikTok, Instagram, Facebook, MediaFire, etc. |
| **Grupos** | Anti-link, welcome/goodbye con canvas local, warns, tagall |
| **Economía** | Coins, banco, items, gacha, niveles |
| **Sub-bots** | Sistema de sub-bots con premium y panel web |
| **Panel web** | Login, dashboard, gestión de sub-bots, catálogo de comandos |
| **Resiliencia** | Single-instance lock, crashGuard, diskGuard, health de modelos IA |

---

## 🗂️ Comandos (resumen)

| Comando | Descripción |
|---------|-------------|
| `!menu` / `!help` / `!ayuda` | Lista de comandos |
| `!ping` | Latencia del bot |
| `!ia` / `!esdeath` `<texto>` | Habla con Esdeath (IA con personalidad) |
| `!sticker` / `!s` | Crea sticker (imagen, video, URL…) |
| `!play` / `!yt` | Buscar / descargar audio o video |
| `!tagall` | Menciona a todos (admins) |
| `!antilink on/off` | Anti-enlaces del grupo |
| `!welcome on/off` | Bienvenida del grupo |
| `!warn` / `!advertir` | Sistema de advertencias |
| `!banco` / economía | Coins, banco, items |
| `!gacha` | Tiradas de gacha |

La lista completa se genera en tiempo real desde el catálogo (`!menu` o `/comandos` en el panel).

---

## 🖥️ Panel web

Mismo proceso y puerto que el bot:

- **Clásico:** `http://TU_IP:PUERTO/` — login real, sub-bots, stats
- **Hielo:** `http://TU_IP:PUERTO/panel/` — UI rediseñada

Más detalle en **`WEB.md`**.

---

## 🔒 Seguridad de claves

Las claves de respaldo viven en `config.js` / `settings.js` para que el bot funcione sin panel.  
**El entorno (`.env` / variables del panel) siempre tiene prioridad.**

Recomendación: rota las claves personales (Esdeath API y Permafrost) y ponlas solo en el panel o en `.env`. No compartas el zip con las claves en público. Ver **`docs/SEGURIDAD_CLAVES.md`**.

---

## 🧪 Tests

```bash
npm run test:ai      # suite de IA
npm run test:plus    # suite ampliada (economía, subbots, guards…)
```

---

## 📝 Changelog

- Actual: **`changelogs/CHANGELOG_V2.6.222.md`**
- Recientes (v2.6.202 en adelante): `changelogs/`
- Histórico completo: `changelogs/archive/`

---

## 📄 Licencia

MIT · Desarrollado por **Jinn**
