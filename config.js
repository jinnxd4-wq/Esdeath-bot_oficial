// ============================================
//   CONFIG.JS — configuración del bot (v2.6.22: claves de vuelta en el código).
//   Las claves están aquí como respaldo: si el panel define la variable,
//   el panel gana y esto no la pisa (ver el loop de abajo).
//   Lo que dejes vacío ("") usa el valor por defecto del código.
// ============================================

const CONFIG = {
  // --- Bot ---
  BOT_PREFIX: "!",
  BOT_NAME: "Esdeath",
  HOST_CREDIT: "Powered by ByteNode Hosting", // v2.6.197: enlace de referido pedido por Jake (menú, !host, aviso de sub-bot). HOST_CREDIT=off en el panel apaga crédito y enlace; HOST_REFERRAL_URL=off solo el enlace
  HOST_REFERRAL_URL: "https://bytenode.cloud/ref/ESDEATH", // crédito del patrocinio en el menú (v2.6.82: nombre completo pedido por ByteNode Hosting; viene puesto en el bot, sin tocar el panel). Para ocultarlo en un servidor: variable del panel HOST_CREDIT=off
  OWNER_NUMBER: "5354185002",

  // --- Carpetas (déjalas así si no usas volúmenes) ---
  DATA_DIR: "",
  AUTH_FOLDER: "",
  SUB_BOTS_FOLDER: "",

  // --- APIs (vacío = usa las variables de entorno del panel) ---
  ESDEATH_API_BASE: "https://esdeath-api.go.altare.global",
  // v2.6.205 · la "segunda vía" (fetchAlyacoreDl) también va a ES-DEATH.API en Altare.
  ALYACORE_BASE: "https://esdeath-api.go.altare.global",
  ESDEATH_API_KEY: "", // ← en el panel, nunca aquí
  ALYACORE_KEY: "", // ← en el panel
  ALYACORE_YT_KEY: "", // ← en el panel
  OPTISHIELD_KEY: "",
  // v2.6.182 · FreeLLMAPI principal: todo viene en el bot, sin variable del panel.
  FREELLMAPI_BASE_URL: "https://esdeath-freellmapi.jinnxd4.workers.dev/v1",
  FREELLMAPI_API_KEY: "", // clave unificada (zip con claves: no compartir)

  // --- Panel web ---
  SESSION_SECRET: "",
  BOT_API_SECRET: "",
  GOOGLE_CLIENT_ID: "",      // opcional: login con Google
  GOOGLE_CLIENT_SECRET: "",

  // --- Canal de waifus ---
  WAIFU_CHANNEL_ID: "",
  WAIFU_CRON: "",
  VIDEO_CRON: "",

  // --- Permafrost CDN (tu CDN propio: !tourl, banners, HD, removebg) ---
  PERMAFROST_URL: "https://permafrost-cdn.duckdns.org",
  PERMAFROST_API_KEY: "", // ← tu CDN propio: en el panel, nunca aquí
  PERMAFROST_RETENTION: "1d", // v2.6.216 · 24 horas. Duración de !tourl/removebg/shazam: 1d | 7d | 15d | 30d | perm (los banners siguen permanentes)

  // --- Rendimiento ---
  // v2.6.77 · Todo vacío = AUTOMÁTICO: el bot detecta solo los núcleos
  // y la RAM del contenedor (cgroup) y de ahí salen el techo de
  // memoria (83% de la RAM) y el límite de sub-bots. El mismo
  // config.js sirve para todos los servidores. Solo rellena un valor
  // si quieres forzar ese dato en un servidor concreto.
  SERVER_RAM_GB: "",         // vacío = detecta la RAM del servidor solo
  MEM_LIMIT_MB: "",          // vacío = automático: 83% de la RAM detectada (1 GB→850, 3 GB→2550, 4 GB→3400)
  MAX_UPTIME_HOURS: "",
  // MEM_RESTART: "1" para permitir reinicio del proceso por RAM/uptime (default: no)
  // MAX_UPTIME_HOURS: horas antes de reiniciar si MEM_RESTART=1 (default 0 = nunca)
  SUBBOT_MSGSTORE_MAX: "",   // mensajes en RAM por sub-bot (vacío = 300). Menos = menos RAM
  // SUBBOT_IDLE_MS: ms sin actividad para pausar un sub (0 o vacío = NUNCA; antes 24h y no volvían solos)
  // SUBBOT_SHED_MIN_IDLE_MIN: minutos idle mínimos antes de pausar por RAM alta (defecto 360 = 6h)

  MAX_SUBBOTS: "260",           // v2.6.222 · 260 (pedido de Jinn; antes 320) · vacío = automático según RAM y núcleos detectados
  FLEET_WORKERS: "2",        // v2.6.220 · procesos extra para los SOCKETS de los sub-bots (principal aparte). "0" = todo en 1 proceso como v2.6.219. La variable del panel gana sobre esto
  SUPERVISOR: "",            // "off" = no usar el vigilante (el bot depende del auto-reinicio del panel)
  SERVER_CPUS: "",           // vacío = detecta los núcleos del servidor solo
  LOG_MESSAGES: "",          // consola: compact (1 línea, defecto) | full (recuadro) | off
  SMUSIC_MODE: "sticker",           // !smusic: sticker (con sonido, defecto) | sticker-inner | video (nota de video)
  SMUSIC_MAX_KB: "480",       // !smusic: peso máximo del sticker en KB (WhatsApp: ≤500 KB para poder guardarlo en favoritos); si no cabe ni recodificado, avisa
  SMUSIC_MAX_S: "180",        // v2.6.85 · !smusic: audio máximo en s para foto/sticker (el tope de vídeo es 60; esto solo lo sube, nunca lo baja)
  SMUSIC_VISUAL_S: "10",     // animación (s): WhatsApp admite ≤10 s en un sticker; el audio sigue hasta 60 s y la animación se repite en bucle
  SMUSIC_MAX_FRAMES: "480",  // frames máx. del webp animado (más frames = más CPU)
  SMUSIC_FIT: "cover",         // !smusic: "cover" = sticker lleno (recorta los lados) · "contain" = video entero con bordes transparentes
  SAVE_DEBOUNCE_MS: "",      // cada cuánto se guardan perfiles/economía/gacha (vacío = 2000 ms)
};

// Aplica solo los valores que escribiste (no pisa nada con vacíos, ni lo que ya viene del panel).
for (const [k, v] of Object.entries(CONFIG)) {
  if (v !== "" && v != null && !process.env[k]) process.env[k] = String(v);
}

module.exports = CONFIG;
