// ============================================
//           CONFIGURACIÓN DEL BOT
//           Desarrollador: Jinn
//           WhatsApp: 5354185002
// ============================================

require("./config"); // configuración interna (sin .env)

const settings = {

  // --- GRUPOS ---
  // v2.6.59 · Bienvenida y despedida nacen APAGADAS por defecto (decisión
  // de Jinn): solo se mandan en grupos con ajuste explícito en
  // data/botSettings.json. Los grupos que ya tienen welcome/goodbye
  // guardado conservan su valor. AntiLink ya nacía apagado.
  groups: {
    welcome: false,
    goodbye: false,
    antiLink: false,
  },

  // --- OWNER ---
  owner: {
    allowOnlyOwnersCommands: true,
  },

  // --- ALMACENAMIENTO ---
  // En Railway el disco del contenedor se borra en cada redeploy. Para que el
  // bot principal y los sub-bots reconecten solos (sin volver a vincular),
  // monta un Volume en Railway y apunta estas rutas dentro de él, ej:
  //   DATA_DIR=/data/data
  //   AUTH_FOLDER=/data/auth_info
  //   SUB_BOTS_FOLDER=/data/auth_info_subbots
  storage: {
    dataDir: process.env.DATA_DIR || "./data", // economía, perfiles, gacha, ajustes, banners
  },

  // --- BAILEYS ---
  baileys: {
    authFolder: process.env.AUTH_FOLDER || "./auth_info", // Carpeta donde se guarda la sesión
    subBotsFolder: process.env.SUB_BOTS_FOLDER || "./auth_info_subbots", // Carpeta base para sesiones de sub-bots (!code)
    printQRInTerminal: true,                              // Muestra el QR en la terminal para escanear
    // Perfil canónico para pairing code (labels raros → 400/405 de WhatsApp).
    // Perfil canónico verificado con Baileys oficial 7.0.0 (v2.6.72).
    browser: ["Chrome", "Android", "13.0.0"], // 2º campo Android → WA entrega view-once (PR #2201)
    // Perfil SOLO para generar el código de vinculación (equivale a Browsers.ubuntu("Chrome")).
    pairingBrowser: ["Ubuntu", "Chrome", "22.04.4"],
    syncFullHistory: false,                               // Sincronizar historial completo (recomendado: false)
    markOnlineOnConnect: false,                           // v2.6.28: igual que los sub-bots (true mandaba presencia en línea y tráfico extra al conectar)
    // Limpieza automática de auth_info/auth_info_subbots (ver lib/authCleanup.js):
    // Baileys nunca borra los archivos session-*.json que va generando, así
    // que sin esto la carpeta crece para siempre. Borra solo sesiones que
    // llevan más de X días sin tocarse; creds.json nunca se toca.
    authCleanupMaxAgeDays: Number(process.env.AUTH_CLEANUP_MAX_AGE_DAYS) || 30, // mínimo 30 (ver lib/authCleanup.js)
    authCleanupIntervalMinutes: Number(process.env.AUTH_CLEANUP_INTERVAL_MINUTES) || 10,
  },

  // --- PREFIJO DE COMANDOS ---
  prefix: process.env.BOT_PREFIX || "!",                 // Cambia esto en el .env

  // --- APIS EXTERNAS (v2.6.22: el panel manda; si no hay variable, usa la clave que ya traía el bot) ---
  apis: {
    alyacoreBase: process.env.ALYACORE_BASE || "https://esdeath-api.go.altare.global", // v2.6.205 · Altare por defecto
    alyacore: process.env.ALYACORE_KEY || "", // key 1 de Alyacore (IA + descargas). Si falla, se usa alyacoreYt
    alyacoreYt: process.env.ALYACORE_YT_KEY || "",
    esdeathBase: process.env.ESDEATH_API_BASE || "https://esdeath-api.go.altare.global",
    esdeathKey: process.env.ESDEATH_API_KEY || "",
    apicausas: "",
    evogb: "",
    stellarwa: "",
    optishield: process.env.OPTISHIELD_KEY || "osk_mc_dRooRyTdOfBFZPiGkVDUrdQxAv4Oi5T-bg_3Ptay2zrfI9aHmcNqtLyd0rEVpWzlIETQcm6jOKZ9-4OUJ_sVOIISCRAqX",
    // v2.6.30 · Salya (salya.alycore.xyz): APIs de respaldo para descargas
    // (video/audio de YouTube, TikTok video y slides, Facebook) y búsqueda
    // de YouTube. La clave va en el panel (SALYA_API_KEY) o queda el
    // respaldo de aquí, como las demás.
    salya: process.env.SALYA_API_KEY || "",
    optishieldBaseUrl: "https://optishield.uk/api",
    // Rule34 / Gelbooru (claves públicas de la comunidad; override con env)
    rule34Key: process.env.R34_API_KEY || "",
    rule34UserId: process.env.R34_USER_ID || "5753302",
    gelbooruKey: process.env.GEL_API_KEY || "",
    gelbooruUserId: process.env.GEL_USER_ID || "1862243",
  },


  // --- IA (texto e imagen) ---
  // 2026-11-25: se quitaron TODAS las APIs de IA anteriores. Rellena aquí
  // las nuevas (o usa las variables del .env). Mientras estén vacías, los
  // comandos de IA responden "IA no configurada" en vez de fallar.
  // Formato por defecto: compatible con OpenAI (ver lib/aiProvider.js).
  ai: {
    // Texto: Alyacore (prueba apis.alyacore y, si falla, apis.alyacoreYt). Orden de intento:
    // si uno falla, pasa al siguiente y lo salta 3 min.
    provider: "freellmapi", // v2.6.194: FreeLLMAPI principal, Alyacore respaldo
    freellm: {
      // Clave unificada en config.js del bot (sin variable del panel).
      baseUrl: process.env.FREELLMAPI_BASE_URL || "https://esdeath-freellmapi.jinnxd4.workers.dev/v1",
      apiKey: process.env.FREELLMAPI_API_KEY || "",
      // v2.6.204 · auto primero; lite de respaldo. Orden dinámico por salud en freellmapi.js
      models: ["auto", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
    },
    // Parámetros de muestreo (OpenAI-compatible / panel AI_CHAT_*)
    temperature: Number(process.env.AI_TEMPERATURE) || 0.7,
    max_tokens: Number(process.env.AI_MAX_TOKENS) || 1024,
    alyacoreChain: ["gptprompt", "chatgpt", "gemini", "gpt5", "grok", "deepseek", "gpt", "openai"], // respaldo completo tras FreeLLMAPI
    // Si TODAS fallan, Pollinations de último respaldo (ver aiProvider.chat).
    // Opcional: si llenas chat.baseUrl, se usa esa API (formato OpenAI) en vez de Alyacore.
    chat: {
      baseUrl: process.env.AI_CHAT_URL || "",   // ej. https://.../v1/chat/completions
      apiKey: process.env.AI_CHAT_KEY || "",
      model: process.env.AI_CHAT_MODEL || "",
    },
    image: {
      // v2.6.120: imagen IA por la API propia (ES-DEATH.API /api/image:
      // editar con FLUX.1 Kontext, generar con Turbo/Horde).
      baseUrl: process.env.AI_IMAGE_URL || ((process.env.ESDEATH_API_BASE || "https://esdeath-api.go.altare.global").replace(/\/$/, "") + "/api/image"),
      apiKey: process.env.AI_IMAGE_KEY || process.env.ESDEATH_API_KEY || "",
      model: process.env.AI_IMAGE_MODEL || "kontext",
    },
  },

  // --- REPORTES (!report/!reportar) ---
  // Código de invitación del grupo de staff donde caen los reportes (portado
  // de Yuta-Okotsu-Bot-MD). Se resuelve a JID en runtime vía
  // sock.groupGetInviteInfo() y se cachea, así que no hace falta el JID a
  // mano. Solo el código de invite, sin el "https://chat.whatsapp.com/".
  reports: {
    groupInviteCode: process.env.REPORT_GROUP_INVITE_CODE || "",
  },

  // --- BASE DE DATOS ---
  database: {
    type: process.env.DB_TYPE || "mysql",                // Opciones: "mysql" | "mongodb" | "sqlite"
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT || 3306,
    name: process.env.DB_NAME || "whatsapp_bot",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    // Para MongoDB usa esto en su lugar:
    // uri: process.env.MONGO_URI || "mongodb://localhost:27017/whatsapp_bot",
  },

  // --- CONFIGURACIÓN GENERAL ---
  bot: {
    name: process.env.BOT_NAME || "Esdeath",           // Nombre del bot
    language: "es",                                       // Idioma por defecto
    timezone: "America/Mexico_City",                      // Zona horaria
    maxRetries: 3,                                        // Reintentos en caso de error
    ownerNumber: process.env.OWNER_NUMBER || "5354185002", // Número del dueño principal del bot (Jinn)
    // Único owner del bot: Jinn. (Los demás owners fueron eliminados.)
    // Número del comando !angel (ya NO es owner, solo es el contacto de ese comando).
    angelNumber: process.env.ANGEL_NUMBER || "",
  },

  // ── Desborde de sub-bots a otro servidor ──────────────────────────────────
  // Cuando este servidor llega a MAX_SUBBOTS, !code redirige al usuario a
  // otro bot principal (otro VPS/panel) para que el sub se aloje allí.
  //
  // Env OVERFLOW_BOTS: lista separada por comas → número:Nombre
  // Ejemplo: OVERFLOW_BOTS=5213312345678:Esdeath-S2,50212345678:Esdeath-S3
  //
  // Nota: el código de emparejamiento solo puede generarlo el servidor que
  // hospedará la sesión; por eso se manda al usuario al otro bot.
  subbotOverflow: {
    enabled: process.env.OVERFLOW_ENABLED !== "false",
    bots: (process.env.OVERFLOW_BOTS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [number, name] = s.split(":");
        return {
          number: String(number || "").replace(/\D/g, ""),
          name: (name || "Servidor alterno").trim(),
        };
      })
      .filter((b) => b.number.length >= 7),
  },

};

module.exports = settings;
